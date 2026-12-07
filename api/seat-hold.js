import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';
import {
  getEventFromStore,
  getAllBookingsFromStore,
  getAllTicketsFromStore,
  getActiveSeatHoldsFromStore,
  upsertSeatHoldToStore,
  releaseSeatHoldInStore,
  expireStaleCartsAndHoldsInStore
} from '../server/services/persistenceService.js';
import { evaluateEventAvailability } from '../src/utils/availabilityUtils.js';
import { buildSeatRowsForEvent } from '../src/utils/pricingUtils.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_FILE = path.join(DATA_DIR, 'store.json');

function getSupabaseClient() {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  try {
    return createClient(url, key);
  } catch (_) {
    return null;
  }
}

// Per-session sequential mutex queue to guarantee atomic hold/confirm operations without concurrent overselling
const sessionLocks = new Map();
export async function withSessionLock(lockKey, fn) {
  const prev = sessionLocks.get(lockKey) || Promise.resolve();
  let release;
  const next = new Promise((resolve) => {
    release = resolve;
  });
  sessionLocks.set(lockKey, prev.then(() => next));

  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (sessionLocks.get(lockKey) === next) {
      sessionLocks.delete(lockKey);
    }
  }
}

export function normalizeEventId(id) {
  if (!id) return '';
  return String(id)
    .trim()
    .toLowerCase()
    .replace(/^movie-/, '')
    .replace(/[^a-z0-9]/g, '');
}

export function matchesShowtime(s1, s2) {
  if (!s1 || !s2) return true;
  const clean = (s) => {
    let str = String(s).trim().toLowerCase().replace(/\s+/g, '');
    if (/^\d:\d\d/.test(str)) {
      str = '0' + str;
    }
    return str;
  };
  return clean(s1) === clean(s2);
}

// Read all permanently sold seats from persistent store for a given event and showtime
export function getSoldSeatsFromStore(eventId, showtime) {
  const sold = new Set();
  try {
    const bookings = getAllBookingsFromStore();
    const tickets = getAllTicketsFromStore();
    const targetNormEvent = normalizeEventId(eventId);

    for (const b of bookings) {
      if (b.booking_status === 'cancelled' || b.booking_status === 'refunded') continue;
      if (normalizeEventId(b.event_id) !== targetNormEvent) continue;
      if (showtime && !matchesShowtime(b.showtime, showtime)) continue;

      if (Array.isArray(b.seats)) {
        b.seats.forEach((s) => s && sold.add(String(s).trim().toUpperCase()));
      } else if (typeof b.seats === 'string') {
        b.seats.split(',').forEach((s) => {
          const trimmed = s.trim().toUpperCase();
          if (trimmed) sold.add(trimmed);
        });
      }
    }

    for (const t of tickets) {
      if (t.status === 'cancelled' || t.status === 'refunded') continue;
      if (normalizeEventId(t.event_id) !== targetNormEvent) continue;
      if (showtime && t.events?.start_time && !matchesShowtime(t.events.start_time, showtime)) continue;

      if (t.seat) {
        sold.add(String(t.seat).trim().toUpperCase());
      }
    }

    // Also inspect disk store directly if memory store was cold
    if (sold.size === 0 && fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, 'utf8');
      const data = JSON.parse(raw);
      if (Array.isArray(data.bookings)) {
        for (const b of data.bookings) {
          if (b.booking_status === 'cancelled' || b.booking_status === 'refunded') continue;
          if (normalizeEventId(b.event_id) !== targetNormEvent) continue;
          if (showtime && !matchesShowtime(b.showtime, showtime)) continue;
          if (typeof b.seats === 'string') {
            b.seats.split(',').forEach((s) => s.trim() && sold.add(s.trim().toUpperCase()));
          }
        }
      }
    }
  } catch (err) {
    console.warn('[SeatHold] Error reading sold seats:', err.message);
  }
  return sold;
}

export async function getSoldSeatsFromSupabase(eventId, showtime, supabase) {
  const sold = new Set();
  if (!supabase) return sold;

  try {
    const targetNormEvent = normalizeEventId(eventId);

    const { data: bData } = await supabase
      .from('bookings')
      .select('event_id, seats, showtime, booking_status')
      .neq('booking_status', 'cancelled');

    if (Array.isArray(bData)) {
      for (const b of bData) {
        if (normalizeEventId(b.event_id) !== targetNormEvent) continue;
        if (showtime && !matchesShowtime(b.showtime, showtime)) continue;

        if (Array.isArray(b.seats)) {
          b.seats.forEach((s) => s && sold.add(String(s).trim().toUpperCase()));
        } else if (typeof b.seats === 'string') {
          b.seats.split(',').forEach((s) => {
            const trimmed = s.trim().toUpperCase();
            if (trimmed) sold.add(trimmed);
          });
        }
      }
    }

    const { data: tData } = await supabase
      .from('tickets')
      .select('event_id, seat, status')
      .neq('status', 'cancelled');

    if (Array.isArray(tData)) {
      for (const t of tData) {
        if (normalizeEventId(t.event_id) !== targetNormEvent) continue;
        if (t.seat) sold.add(String(t.seat).trim().toUpperCase());
      }
    }
  } catch (_) {}
  return sold;
}

// Authoritative In-Memory Seat Hold & Sold Registry
const sessionSeatsStore = new Map();

export function getSessionStore(eventId, sessionId) {
  const targetEventKey = normalizeEventId(eventId);
  const normKey = `${targetEventKey}:${sessionId}`;
  if (!sessionSeatsStore.has(normKey)) {
    sessionSeatsStore.set(normKey, {
      holds: new Map(),
      soldSeats: new Set()
    });
  }
  const session = sessionSeatsStore.get(normKey);

  // Hydrate persisted active holds from disk store/registry so holds survive server restarts & reloads
  const persisted = getActiveSeatHoldsFromStore(Date.now());
  for (const h of persisted) {
    if (h.eventKey === targetEventKey && h.sessionId === sessionId && !session.holds.has(h.holdReference)) {
      session.holds.set(h.holdReference, {
        holdReference: h.holdReference,
        cartId: h.cartId || null,
        eventId: h.eventId,
        sessionId: h.sessionId,
        seats: Array.isArray(h.seats) ? h.seats : [],
        items: Array.isArray(h.items) ? h.items : [],
        heldBy: h.heldBy || 'guest',
        heldUntil: h.expires_at,
        createdAt: h.created_at
      });
    }
  }

  return session;
}

export function pruneExpiredHolds(session, nowMs = Date.now()) {
  expireStaleCartsAndHoldsInStore(nowMs);
  for (const [ref, hold] of session.holds.entries()) {
    if (new Date(hold.heldUntil).getTime() <= nowMs) {
      session.holds.delete(ref);
      releaseSeatHoldInStore({ holdReference: ref, nextStatus: 'expired' });
    }
  }
}

export function getActiveHeldSeatsSet(session, excludeHoldRef = null, nowMs = Date.now()) {
  pruneExpiredHolds(session, nowMs);
  const activeHeld = new Set();
  for (const [ref, hold] of session.holds.entries()) {
    if (!excludeHoldRef || ref !== excludeHoldRef) {
      (hold.seats || []).forEach((s) => {
        const upper = String(s).trim().toUpperCase();
        if (!session.soldSeats.has(upper)) {
          activeHeld.add(upper);
        }
      });
    }
  }
  return activeHeld;
}

export function confirmSeatsSold({ eventId, sessionId, showtime, date, seats = [], holdReference }) {
  const effectiveSessionId = sessionId || `${date || 'upcoming'}_${(showtime || 'default').replace(/\s+/g, '')}`;
  const session = getSessionStore(eventId, effectiveSessionId);

  if (holdReference && session.holds.has(holdReference)) {
    const hold = session.holds.get(holdReference);
    if (Array.isArray(hold.seats)) {
      hold.seats.forEach((s) => s && session.soldSeats.add(String(s).trim().toUpperCase()));
    }
    session.holds.delete(holdReference);
    releaseSeatHoldInStore({ holdReference, nextStatus: 'confirmed' });
  }

  if (Array.isArray(seats)) {
    seats.forEach((s) => s && session.soldSeats.add(String(s).trim().toUpperCase()));
  }

  for (const [ref, hold] of session.holds.entries()) {
    hold.seats = hold.seats.filter((s) => !session.soldSeats.has(String(s).trim().toUpperCase()));
    if (hold.seats.length === 0) {
      session.holds.delete(ref);
    }
  }

  return Array.from(session.soldSeats);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, message: 'Method Not Allowed' });
  }

  try {
    const { action, eventId, sessionId, showtime, date, seats = [], holdReference, heldBy } = req.body || {};

    if (!eventId) {
      return res.status(400).json({ success: false, error: 'Missing eventId' });
    }

    const effectiveSessionId = sessionId || `${date || 'upcoming'}_${(showtime || 'default').replace(/\s+/g, '')}`;
    const lockKey = `${normalizeEventId(eventId)}:${effectiveSessionId}`;

    return await withSessionLock(lockKey, async () => {
      const now = Date.now();
      const session = getSessionStore(eventId, effectiveSessionId);
      pruneExpiredHolds(session, now);

      const supabase = getSupabaseClient();
      const storeSold = getSoldSeatsFromStore(eventId, showtime);
      const supabaseSold = await getSoldSeatsFromSupabase(eventId, showtime, supabase);
      storeSold.forEach((s) => session.soldSeats.add(s));
      supabaseSold.forEach((s) => session.soldSeats.add(s));

      // Resolve authoritative event record for availability/expiry validation
      let eventRecord = getEventFromStore(eventId);
      if (!eventRecord && supabase && /^[a-zA-Z0-9_-]+$/.test(String(eventId))) {
        try {
          const { data } = await supabase.from('events').select('*, ticket_types(*)').eq('id', eventId).maybeSingle();
          if (data) eventRecord = data;
        } catch (_) {}
      }

      const activeHeldOtherSet = getActiveHeldSeatsSet(session, holdReference, now);
      const allActiveHeldSet = getActiveHeldSeatsSet(session, null, now);

      // 1. GET SEAT STATUS
      if (action === 'get_seat_status') {
        const availability = eventRecord
          ? evaluateEventAvailability(eventRecord, {
              soldSeats: session.soldSeats,
              activeHeldSeats: allActiveHeldSet,
              bookings: getAllBookingsFromStore(),
              tickets: getAllTicketsFromStore(),
              showtime,
              nowMs: now
            })
          : null;

        return res.status(200).json({
          success: true,
          eventId,
          sessionId: effectiveSessionId,
          soldSeats: Array.from(session.soldSeats),
          heldSeats: Array.from(activeHeldOtherSet),
          availability,
          serverTime: now
        });
      }

      // 2. CREATE 10-MINUTE SEAT HOLD (Atomic Availability, Expiry & Category Capacity Checks)
      if (action === 'create_hold') {
        if (eventRecord) {
          const availability = evaluateEventAvailability(eventRecord, {
            soldSeats: session.soldSeats,
            activeHeldSeats: activeHeldOtherSet,
            bookings: getAllBookingsFromStore(),
            tickets: getAllTicketsFromStore(),
            showtime,
            nowMs: now
          });

          if (availability.isPastOrEnded || availability.isSalesClosed || availability.isSalesNotStarted || availability.isCancelled || availability.isDraft) {
            return res.status(403).json({
              success: false,
              code: availability.reasonCode,
              error: availability.message || 'This event is no longer open for seat reservations.'
            });
          }

          if (availability.isSoldOut) {
            return res.status(409).json({
              success: false,
              code: 'SOLD_OUT',
              error: 'This event is officially sold out.'
            });
          }
        }

        const maxSeatsForEvent = eventRecord?.max_tickets_per_booking > 0
          ? Number(eventRecord.max_tickets_per_booking)
          : 8;

        if (!Array.isArray(seats) || seats.length === 0) {
          return res.status(400).json({ success: false, error: 'Please select at least one seat.' });
        }

        if (seats.length > maxSeatsForEvent) {
          return res.status(400).json({ success: false, code: 'MAX_LIMIT_EXCEEDED', error: `Maximum ${maxSeatsForEvent} seats per reservation transaction.` });
        }

        const upperSeats = Array.from(new Set(seats.map((s) => String(s).trim().toUpperCase()).filter(Boolean)));

        // Check permanent sold conflicts
        const conflictSold = upperSeats.filter((s) => session.soldSeats.has(s));
        if (conflictSold.length > 0) {
          return res.status(409).json({
            success: false,
            code: 'SEATS_SOLD',
            error: `Seat(s) ${conflictSold.join(', ')} have already been purchased. Please choose different seats.`,
            conflictSeats: conflictSold
          });
        }

        // Check temporary hold conflicts
        const conflictHeld = upperSeats.filter((s) => activeHeldOtherSet.has(s));
        if (conflictHeld.length > 0) {
          return res.status(409).json({
            success: false,
            code: 'SEATS_HELD',
            error: `Seat(s) ${conflictHeld.join(', ')} are currently held by another customer. Please choose different seats.`,
            conflictSeats: conflictHeld
          });
        }

        // Check per-category capacity if event has configured categories
        if (eventRecord) {
          const rows = buildSeatRowsForEvent(eventRecord);
          const rowMap = new Map(rows.map((r) => [r.row, r]));
          const availability = evaluateEventAvailability(eventRecord, {
            soldSeats: session.soldSeats,
            activeHeldSeats: activeHeldOtherSet,
            bookings: getAllBookingsFromStore(),
            tickets: getAllTicketsFromStore(),
            showtime,
            nowMs: now
          });

          const requestedByCatId = new Map();
          for (const seatId of upperSeats) {
            const r = rowMap.get(seatId.charAt(0));
            const catId = r?.categoryId;
            if (catId) {
              requestedByCatId.set(catId, (requestedByCatId.get(catId) || 0) + 1);
            }
          }

          for (const [catId, count] of requestedByCatId.entries()) {
            const catAvail = availability.categories.find((c) => c.id === catId);
            if (catAvail) {
              if (catAvail.permanentlySoldOut) {
                return res.status(409).json({
                  success: false,
                  code: 'CATEGORY_SOLD_OUT',
                  error: `${catAvail.name} tickets are officially sold out.`
                });
              }
              if (catAvail.remainingAvailable < count) {
                return res.status(409).json({
                  success: false,
                  code: 'INSUFFICIENT_CATEGORY_INVENTORY',
                  error: `Only ${catAvail.remainingAvailable} seat(s) remaining in ${catAvail.name}.`
                });
              }
            }
          }
        }

        const existingHold = holdReference ? session.holds.get(holdReference) : null;
        const ref = holdReference || `HOLD-TM-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        const preserveDeadline = Boolean(req.body?.preserveExpiry) && existingHold && new Date(existingHold.heldUntil).getTime() > now;
        const heldUntil = preserveDeadline
          ? existingHold.heldUntil
          : new Date(now + 10 * 60 * 1000).toISOString();
        const remainingSeconds = Math.max(1, Math.floor((new Date(heldUntil).getTime() - now) / 1000));

        session.holds.set(ref, {
          holdReference: ref,
          cartId: req.body?.cartId || existingHold?.cartId || null,
          eventId,
          sessionId: effectiveSessionId,
          seats: upperSeats,
          heldBy: heldBy || 'guest',
          heldUntil,
          createdAt: existingHold?.createdAt || new Date(now).toISOString()
        });

        upsertSeatHoldToStore({
          cartId: req.body?.cartId || existingHold?.cartId || null,
          holdReference: ref,
          eventId,
          eventKey: normalizeEventId(eventId),
          sessionId: effectiveSessionId,
          seats: upperSeats,
          heldBy: heldBy || 'guest',
          expiresAt: heldUntil
        });

        return res.status(200).json({
          success: true,
          holdReference: ref,
          heldUntil,
          remainingSeconds,
          seats: upperSeats,
          serverTime: now
        });
      }

      // 3. RELEASE SEAT HOLD
      if (action === 'release_hold') {
        if (holdReference && session.holds.has(holdReference)) {
          session.holds.delete(holdReference);
        }
        if (holdReference) {
          releaseSeatHoldInStore({ holdReference, nextStatus: 'released' });
        }
        return res.status(200).json({ success: true, released: holdReference });
      }

      // 4. CONFIRM & CONVERT HELD SEATS TO PERMANENTLY SOLD
      if (action === 'confirm_seats') {
        const confirmed = confirmSeatsSold({
          eventId,
          sessionId: effectiveSessionId,
          showtime,
          date,
          seats,
          holdReference
        });

        return res.status(200).json({
          success: true,
          confirmedSeats: (seats || []).map((s) => String(s).trim().toUpperCase()),
          soldSeats: confirmed
        });
      }

      return res.status(400).json({ success: false, error: 'Unknown action specified.' });
    });
  } catch (err) {
    console.error('[SeatHold Error]:', err);
    return res.status(500).json({ success: false, error: err.message });
  }
}

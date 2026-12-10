import crypto from 'crypto';
import { getSupabaseAdmin, serverTicketRegistry, serverBookingRegistry, serverBookingTicketsMap } from '../server/services/fulfillmentService.js';
import {
  getAllTicketsFromStore,
  getAllBookingsFromStore,
  recordCheckInToStore
} from '../server/services/persistenceService.js';
import {
  requireStaffPermission,
  resolveVerifiedAuthUser,
  setNoStoreSecurityHeaders
} from '../server/services/adminAuthService.js';
import { executeRenewExpiredAccessLink } from '../server/services/adminBookingsOpsService.js';
import { evaluateEventAvailability } from '../src/utils/availabilityUtils.js';
import { resolveProductionAssetUrl } from '../src/utils/cancellationUtils.js';
import { logActivity } from '../server/services/activityService.js';
import { matchesShowtime, normalizeEventId } from './seat-hold.js';
import { dummyMovies } from '../src/data/dummyMovies.js';

// Per-ticket async mutex queue to guarantee atomic single-use check-in without race-condition duplicates
const checkInLocks = new Map();
export async function withTicketCheckInLock(key, fn) {
  const lockKey = String(key || '').trim();
  const prev = checkInLocks.get(lockKey) || Promise.resolve();
  let release;
  const next = new Promise((resolve) => { release = resolve; });
  checkInLocks.set(lockKey, prev.then(() => next));
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (checkInLocks.get(lockKey) === next) {
      checkInLocks.delete(lockKey);
    }
  }
}

/**
 * Pure atomic ticket verification and admission check-in transaction.
 * Callers enforcing staff admission MUST authorize via requireStaffPermission prior to calling with shouldCheckIn=true.
 */
export async function executeTicketVerifyOrCheckIn({
  token,
  expectedEventId = null,
  expectedSession = null,
  checkInMode = 'live',
  gateLabel = 'Main Entrance',
  shouldCheckIn = false,
  staffCtx = null,
}) {
  let lookupToken = String(token || '').trim();
  if (lookupToken.includes('/verify-ticket/')) {
    lookupToken = lookupToken.split('/verify-ticket/').pop().split('?')[0];
  }

  return await withTicketCheckInLock(lookupToken, async () => {
    const supabase = getSupabaseAdmin();
    const nowIso = new Date().toISOString();

    try {
      let ticketRecord = null;
      if (serverTicketRegistry.has(lookupToken)) {
        ticketRecord = serverTicketRegistry.get(lookupToken);
      } else if (serverTicketRegistry.has(String(token || '').trim())) {
        ticketRecord = serverTicketRegistry.get(String(token || '').trim());
      }

      // Also check persistence store directly (handles cold restarts / demo check-ins / test sessions)
      if (!ticketRecord) {
        const tokHash = crypto.createHash('sha256').update(lookupToken).digest('hex');
        const storeTicket = getAllTicketsFromStore().find(
          (t) =>
            (t.qr_token && t.qr_token === lookupToken) ||
            (t.ticket_number && t.ticket_number === lookupToken) ||
            (t.id && t.id === lookupToken) ||
            (t.qr_token_hash && t.qr_token_hash === tokHash)
        );
        if (storeTicket) {
          const parentBooking = getAllBookingsFromStore().find(
            (b) =>
              (storeTicket.booking_reference && b.booking_number === storeTicket.booking_reference) ||
              (storeTicket.booking_id && b.id === storeTicket.booking_id)
          );
          ticketRecord = {
            ...storeTicket,
            bookings: storeTicket.bookings || parentBooking || null,
          };
        }
      }

      if (supabase && !ticketRecord) {
        const safeLookup = /^[a-zA-Z0-9_.:/-]+$/.test(lookupToken) ? lookupToken.slice(0, 128) : '';
        let directMatch = null;
        if (safeLookup) {
          const byQr = await supabase
            .from('tickets')
            .select('*, events (*), bookings (*)')
            .eq('qr_token', safeLookup)
            .maybeSingle();
          if (byQr.data) directMatch = byQr.data;
          else {
            const byNum = await supabase
              .from('tickets')
              .select('*, events (*), bookings (*)')
              .eq('ticket_number', safeLookup)
              .maybeSingle();
            if (byNum.data) directMatch = byNum.data;
          }
        }

        if (directMatch) {
          ticketRecord = directMatch;
        } else {
          const tokenHash = crypto.createHash('sha256').update(lookupToken).digest('hex');
          const { data: hashMatch } = await supabase
            .from('tickets')
            .select('*, events (*), bookings (*)')
            .eq('qr_token_hash', tokenHash)
            .limit(1)
            .maybeSingle();
          if (hashMatch) ticketRecord = hashMatch;
        }
      }

      if (!ticketRecord) {
        return {
          httpStatus: 404,
          body: {
            valid: false,
            status: 'INVALID_TICKET',
            message: 'Invalid QR credential or unknown ticket ID.'
          }
        };
      }

      const booking = ticketRecord.bookings ||
        getAllBookingsFromStore().find((b) => b.booking_number === ticketRecord.booking_reference) || {};
      const event = ticketRecord.events || {};
      const resolvedEventId = ticketRecord.event_id || booking.event_id || event.id;
      const resolvedShowtime = booking.showtime || event.start_time || '';

      // 1. Check cancelled or refunded states
      if (ticketRecord.status === 'cancelled' || booking.booking_status === 'cancelled') {
        return {
          httpStatus: 200,
          body: {
            valid: false,
            status: 'CANCELLED',
            message: 'This ticket has been cancelled and is invalid for entry.'
          }
        };
      }
      if (ticketRecord.status === 'refunded' || booking.booking_status === 'refunded' || booking.refund_status === 'refunded') {
        return {
          httpStatus: 200,
          body: {
            valid: false,
            status: 'REFUNDED',
            message: 'This ticket has been refunded and cannot be used for admission.'
          }
        };
      }

      // 2. Validate selected Event and Session if staff scanner selected a target event/session
      if (expectedEventId && normalizeEventId(expectedEventId) !== normalizeEventId(resolvedEventId)) {
        return {
          httpStatus: 200,
          body: {
            valid: false,
            status: 'WRONG_EVENT',
            message: `Ticket belongs to a different event (${event.event_name || resolvedEventId || 'Other Event'}).`
          }
        };
      }
      if (expectedSession && resolvedShowtime && !matchesShowtime(expectedSession, resolvedShowtime)) {
        return {
          httpStatus: 200,
          body: {
            valid: false,
            status: 'WRONG_SESSION',
            message: `Ticket is for a different session/showtime (${resolvedShowtime}).`
          }
        };
      }

      // 3. Enforce Demo vs Live admission mode separation
      const isDemoTicket = Boolean(
        booking.payment_status === 'demo_paid' ||
        booking.payment_provider === 'demo' ||
        booking.payment_mode === 'demo' ||
        ticketRecord.payment_mode === 'demo'
      );
      if (checkInMode !== 'demo' && isDemoTicket) {
        return {
          httpStatus: 200,
          body: {
            valid: false,
            status: 'DEMO_TICKET_IN_LIVE_MODE',
            message: 'Demo ticket cannot be admitted in Live Admission Mode. Switch to DEMO CHECK-IN MODE for testing.'
          }
        };
      }

      // 4. Duplicate check-in protection
      const isAlreadyCheckedIn = ticketRecord.status === 'used' || ticketRecord.status === 'checked_in' || Boolean(ticketRecord.checked_in_at || ticketRecord.used_at);
      if (isAlreadyCheckedIn) {
        const auditRecord = {
          ticket_number: ticketRecord.ticket_number,
          booking_reference: ticketRecord.booking_reference,
          event_id: resolvedEventId,
          session_id: expectedSession || resolvedShowtime,
          result: 'REJECTED_DUPLICATE',
          mode: isDemoTicket ? 'demo' : 'live',
          staff_email: staffCtx?.email || 'Scanner',
          gate: gateLabel,
          checked_in_at: nowIso,
        };
        recordCheckInToStore(auditRecord);
        return {
          httpStatus: 200,
          body: {
            valid: false,
            status: 'ALREADY_USED',
            message: 'ALREADY CHECKED IN — This ticket has already been scanned.',
            ticketNumber: ticketRecord.ticket_number,
            checkedInAt: ticketRecord.checked_in_at || ticketRecord.used_at,
            checkedInBy: ticketRecord.checked_in_by || ticketRecord.gate || 'Entrance Scanner',
          }
        };
      }

      // 5. Admission window check
      const { evaluateEventAvailability } = await import('../src/utils/availabilityUtils.js');
      if (event && (event.event_date || event.status)) {
        const avail = evaluateEventAvailability(event);
        if (avail.isPastOrEnded) {
          return {
            httpStatus: 200,
            body: {
              valid: false,
              status: 'EVENT_ENDED',
              message: 'Admission window closed: this event has already completed.'
            }
          };
        }
      }

      if (shouldCheckIn) {
        // Atomic conditional update on Supabase when DB record exists
        if (supabase && ticketRecord.id) {
          try {
            const { data: updatedRows, error: updErr } = await supabase
              .from('tickets')
              .update({ status: 'used', checked_in_at: nowIso })
              .eq('id', ticketRecord.id)
              .is('checked_in_at', null)
              .select();

            if (!updErr && Array.isArray(updatedRows) && updatedRows.length === 0) {
              return {
                httpStatus: 200,
                body: {
                  valid: false,
                  status: 'ALREADY_USED',
                  message: 'ALREADY CHECKED IN — Concurrent duplicate scan rejected.'
                }
              };
            }
          } catch (_) {}
        }

        // Update memory registry & persistent store
        ticketRecord.status = 'used';
        ticketRecord.checked_in_at = nowIso;
        ticketRecord.used_at = nowIso;
        ticketRecord.checked_in_by = staffCtx?.email || 'Entrance Staff';
        ticketRecord.gate = gateLabel;

        const persistentTickets = getAllTicketsFromStore();
        const stMatch = persistentTickets.find(
          (t) =>
            (ticketRecord.ticket_number && t.ticket_number === ticketRecord.ticket_number) ||
            (ticketRecord.id && t.id === ticketRecord.id)
        );
        if (stMatch) {
          stMatch.status = 'used';
          stMatch.checked_in_at = nowIso;
          stMatch.used_at = nowIso;
          stMatch.checked_in_by = ticketRecord.checked_in_by;
          stMatch.gate = gateLabel;
        }

        recordCheckInToStore({
          ticket_number: ticketRecord.ticket_number,
          booking_reference: ticketRecord.booking_reference,
          event_id: resolvedEventId,
          event_name: event.event_name || booking.events?.event_name || 'Ticket Mahal Event',
          session_id: expectedSession || resolvedShowtime,
          category: ticketRecord.ticket_type || 'Standard',
          seat: ticketRecord.seat || 'General Admission',
          result: 'APPROVED',
          mode: isDemoTicket ? 'demo' : 'live',
          staff_email: staffCtx?.email || 'Scanner',
          gate: gateLabel,
          checked_in_at: nowIso,
        });

        try {
          await logActivity({
            action: 'ticket_checked_in',
            customer: booking.customer_name || 'Guest',
            email: booking.customer_email || '',
            event: event.event_name || 'Event',
            bookingReference: ticketRecord.booking_reference,
            status: 'success',
            details: `${isDemoTicket ? '[DEMO] ' : ''}Ticket ${ticketRecord.ticket_number} checked in at ${gateLabel} by ${staffCtx?.email || 'Scanner'}.`
          });
        } catch (_) {}

        return {
          httpStatus: 200,
          body: {
            valid: true,
            status: 'CHECKED_IN',
            isDemo: isDemoTicket,
            message: 'VALID TICKET — ENTRY APPROVED',
            ticket: {
              ...ticketRecord,
              customer_name: booking.customer_name || ticketRecord.customer_name || 'Valued Guest',
            },
            checkedInAt: nowIso,
            gate: gateLabel,
          }
        };
      }

      // Inspection-only (non-mutating scan preview): omit private PII unless staffScan authorized
      const responseTicket = staffCtx
        ? { ...ticketRecord, customer_name: booking.customer_name || ticketRecord.customer_name || 'Valued Guest' }
        : {
            ticket_number: ticketRecord.ticket_number,
            ticket_type: ticketRecord.ticket_type,
            seat: ticketRecord.seat,
            section: ticketRecord.section,
            row: ticketRecord.row,
            status: ticketRecord.status,
            events: { event_name: event.event_name, venue_name: event.venue_name, event_date: event.event_date, start_time: resolvedShowtime }
          };

      return {
        httpStatus: 200,
        body: {
          valid: true,
          status: 'VALID',
          isDemo: isDemoTicket,
          message: 'Ticket is valid and ready for admission.',
          ticket: responseTicket
        }
      };
    } catch (e) {
      return { httpStatus: 500, body: { valid: false, error: e.message } };
    }
  });
}

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');
  setNoStoreSecurityHeaders(res);
  res.setHeader('Referrer-Policy', 'no-referrer');

  // Guest/customer link renewal endpoint (rate-limited, non-enumerating, preserves original QR & ticket IDs)
  if (req.method === 'POST' && (req.query?.action === 'renew_link' || req.body?.action === 'renew_link')) {
    const out = await executeRenewExpiredAccessLink({
      email: req.body?.email,
      bookingNumber: req.body?.bookingNumber || '',
      token: req.body?.token || '',
    });
    return res.status(out.statusCode || 200).json(out);
  }

  const isVerify = req.query?.action === 'verify' || req.body?.checkIn !== undefined;
  const token = req.method === 'GET'
    ? req.query?.token || new URL(req.url, 'http://localhost').searchParams.get('token')
    : req.body?.token;

  if (!token || typeof token !== 'string') {
    return res.status(400).json({
      valid: false,
      success: false,
      error: 'Missing ticket token or credential.'
    });
  }

  // Handle Verify / Check-in Mode
  if (isVerify) {
    const expectedEventId = req.method === 'POST' ? req.body?.eventId : (req.query?.eventId || null);
    const expectedSession = req.method === 'POST' ? req.body?.sessionId : (req.query?.sessionId || null);
    const checkInMode = req.method === 'POST' ? (req.body?.mode || 'live') : (req.query?.mode || 'live');
    const gateLabel = req.body?.gate || 'Main Entrance';
    const shouldCheckIn = req.method === 'POST' && req.body?.checkIn === true;

    // Require verified staff permission for check-in admission or admin scanner inspection
    let staffCtx = null;
    if (shouldCheckIn || req.body?.staffScan === true || req.query?.staffScan === '1') {
      const authCheck = await requireStaffPermission(req, res, 'scan_tickets', { eventId: expectedEventId || null });
      if (!authCheck.authorized) return;
      staffCtx = authCheck.staff;
    }

    const result = await executeTicketVerifyOrCheckIn({
      token,
      expectedEventId,
      expectedSession,
      checkInMode,
      gateLabel,
      shouldCheckIn,
      staffCtx,
    });
    return res.status(result.httpStatus).json(result.body);
  }

  const cleanToken = token.trim();
  const tokenHash = crypto.createHash('sha256').update(cleanToken).digest('hex');
  const supabase = getSupabaseAdmin();

  try {
    let booking = null;
    let tickets = [];
    let event = null;
    let matchedBySecretCredential = false;

    // 1. Check in-memory authoritative registry + persistence store
    if (serverBookingRegistry?.has(cleanToken)) {
      booking = serverBookingRegistry.get(cleanToken);
      if (booking && (booking.access_token === cleanToken || booking.access_token_hash === tokenHash)) {
        matchedBySecretCredential = true;
      }
    } else if (serverBookingRegistry?.has(tokenHash)) {
      booking = serverBookingRegistry.get(tokenHash);
      matchedBySecretCredential = true;
    }

    if (!booking) {
      const storeMatch = getAllBookingsFromStore().find(
        (b) =>
          (b.access_token && b.access_token === cleanToken) ||
          (b.access_token_hash && b.access_token_hash === tokenHash) ||
          (b.booking_number && b.booking_number === cleanToken) ||
          (b.id && b.id === cleanToken)
      );
      if (storeMatch) {
        booking = storeMatch;
        if (
          (storeMatch.access_token && storeMatch.access_token === cleanToken) ||
          (storeMatch.access_token_hash && storeMatch.access_token_hash === tokenHash)
        ) {
          matchedBySecretCredential = true;
        }
      }
    }

    if (serverBookingTicketsMap?.has(cleanToken)) {
      tickets = serverBookingTicketsMap.get(cleanToken);
    } else if (serverBookingTicketsMap?.has(tokenHash)) {
      tickets = serverBookingTicketsMap.get(tokenHash);
      matchedBySecretCredential = true;
    } else if (booking?.booking_number && serverBookingTicketsMap?.has(booking.booking_number)) {
      tickets = serverBookingTicketsMap.get(booking.booking_number);
    } else if (serverTicketRegistry?.has(cleanToken)) {
      const singleTicket = serverTicketRegistry.get(cleanToken);
      tickets = [singleTicket];
      if (singleTicket.qr_token === cleanToken || singleTicket.qr_token_hash === tokenHash) {
        matchedBySecretCredential = true;
      }
      if (!booking && singleTicket.booking_reference) {
        booking = serverBookingRegistry?.get(singleTicket.booking_reference) ||
          getAllBookingsFromStore().find((b) => b.booking_number === singleTicket.booking_reference) || {
          booking_number: singleTicket.booking_reference,
          customer_name: singleTicket.customer_name || 'Valued Guest',
          total_amount: singleTicket.price || 0,
          payment_mode: singleTicket.payment_mode || 'demo',
          showtime: singleTicket.events?.start_time || '07:30 PM'
        };
      }
    }

    if ((!tickets || tickets.length === 0) && booking?.booking_number) {
      const storeTickets = getAllTicketsFromStore().filter((t) => t.booking_reference === booking.booking_number);
      if (storeTickets.length > 0) tickets = storeTickets;
    }

    if (!booking && (!tickets || tickets.length === 0)) {
      const storeSingle = getAllTicketsFromStore().find(
        (t) =>
          (t.qr_token && t.qr_token === cleanToken) ||
          (t.qr_token_hash && t.qr_token_hash === tokenHash) ||
          (t.ticket_number && t.ticket_number === cleanToken) ||
          (t.id && t.id === cleanToken)
      );
      if (storeSingle) {
        tickets = [storeSingle];
        if (storeSingle.qr_token === cleanToken || storeSingle.qr_token_hash === tokenHash) {
          matchedBySecretCredential = true;
        }
        booking = (storeSingle.booking_reference && getAllBookingsFromStore().find((b) => b.booking_number === storeSingle.booking_reference)) || {
          booking_number: storeSingle.booking_reference,
          customer_name: storeSingle.customer_name || 'Valued Guest',
          total_amount: storeSingle.price || 0,
          payment_mode: storeSingle.payment_mode || 'demo',
          showtime: storeSingle.events?.start_time || '07:30 PM'
        };
      }
    }

    // 2. Query Supabase safely without string interpolation inside .or()
    if (!booking && supabase) {
      const safeTok = /^[a-zA-Z0-9_=-]+$/.test(cleanToken) ? cleanToken.slice(0, 128) : '';
      if (safeTok) {
        const byTok = await supabase.from('bookings').select('*').eq('access_token', safeTok).maybeSingle();
        if (byTok.data) {
          booking = byTok.data;
          matchedBySecretCredential = true;
        } else {
          const byNum = await supabase.from('bookings').select('*').eq('booking_number', safeTok).maybeSingle();
          if (byNum.data) booking = byNum.data;
        }
      }
      if (!booking) {
        const byHash = await supabase.from('bookings').select('*').eq('access_token_hash', tokenHash).maybeSingle();
        if (byHash.data) {
          booking = byHash.data;
          matchedBySecretCredential = true;
        }
      }
    }

    if ((!tickets || tickets.length === 0) && booking && supabase) {
      const { data: dbTickets } = await supabase
        .from('tickets')
        .select(`
          *,
          events (
            id,
            event_name,
            event_image,
            venue_name,
            city,
            event_date,
            start_time,
            category,
            status
          )
        `)
        .eq('booking_reference', booking.booking_number);

      if (dbTickets && dbTickets.length > 0) {
        tickets = dbTickets;
      }
    }

    // 3. Fallback: single ticket direct lookup if token was a ticket ID or qr hash
    if ((!tickets || tickets.length === 0) && supabase) {
      const safeTok = /^[a-zA-Z0-9_=-]+$/.test(cleanToken) ? cleanToken.slice(0, 128) : '';
      const selectStr = `
        *,
        events (
          id,
          event_name,
          event_image,
          venue_name,
          city,
          event_date,
          start_time,
          category,
          status
        ),
        bookings (
          id,
          user_id,
          booking_number,
          customer_name,
          customer_email,
          booking_status,
          refund_status,
          cancellation_status,
          subtotal,
          discount_amount,
          promo_code,
          service_fee,
          taxable_amount,
          vat,
          vat_rate,
          vat_inclusive,
          total_amount,
          currency,
          payment_mode,
          payment_status,
          purchased_at,
          confirmed_at,
          showtime,
          access_token_expires_at,
          created_at
        )
      `;
      let singleTicket = null;
      const resByHash = await supabase.from('tickets').select(selectStr).eq('qr_token_hash', tokenHash).maybeSingle();
      if (resByHash.data) {
        singleTicket = resByHash.data;
        matchedBySecretCredential = true;
      } else if (safeTok) {
        const resByNum = await supabase.from('tickets').select(selectStr).eq('ticket_number', safeTok).maybeSingle();
        if (resByNum.data) singleTicket = resByNum.data;
      }

      if (singleTicket) {
        tickets = [singleTicket];
        booking = singleTicket.bookings || booking || {
          booking_number: singleTicket.booking_reference,
          customer_name: singleTicket.customer_name || 'Valued Guest',
          total_amount: singleTicket.price || 0,
          payment_mode: singleTicket.payment_mode || 'demo',
          showtime: singleTicket.events?.start_time || '07:30 PM'
        };
      }
    }

    if (!tickets || tickets.length === 0) {
      return res.status(404).json({
        success: false,
        code: 'TICKET_NOT_FOUND',
        error: 'We couldn\'t find that ticket link or booking.'
      });
    }

    // 4. Server-side Authorization & Expiry Verification (QA #74)
    // Public identifiers (booking_number / ticket_number) MUST require authenticated owner or staff JWT.
    // Secret access_token links must pass expiry validation.
    let callerAuthorizedAsOwnerOrStaff = false;
    const authHeader = req.headers?.authorization || req.headers?.Authorization || '';
    if (authHeader.startsWith('Bearer ')) {
      const auth = await resolveVerifiedAuthUser(req);
      if (auth.user) {
        const ownsBooking =
          (booking?.user_id && booking.user_id === auth.user.id) ||
          (booking?.customer_email && auth.user.email && String(booking.customer_email).toLowerCase() === String(auth.user.email).toLowerCase()) ||
          tickets.some((t) => t.user_id && t.user_id === auth.user.id);
        if (ownsBooking) {
          callerAuthorizedAsOwnerOrStaff = true;
        } else {
          const staffCheck = await requireStaffPermission(req, res, ['view_bookings', 'scan_tickets'], { silent: true });
          if (staffCheck.authorized) callerAuthorizedAsOwnerOrStaff = true;
        }
      }
    }

    if (!matchedBySecretCredential && !callerAuthorizedAsOwnerOrStaff) {
      if (!authHeader.startsWith('Bearer ')) {
        return res.status(401).json({
          success: false,
          code: 'AUTH_REQUIRED_FOR_REFERENCE',
          error: 'Please sign in or open the secure access link from your booking confirmation email to view this ticket.'
        });
      }
      return res.status(403).json({
        success: false,
        code: 'FORBIDDEN_TICKET_ACCESS',
        error: 'You do not have permission to view this booking\'s E-Tickets.'
      });
    }

    if (
      matchedBySecretCredential &&
      !callerAuthorizedAsOwnerOrStaff &&
      booking?.access_token_expires_at &&
      new Date(booking.access_token_expires_at).getTime() <= Date.now()
    ) {
      return res.status(410).json({
        success: false,
        code: 'ACCESS_LINK_EXPIRED',
        expired: true,
        error: 'Your ticket access link has expired.'
      });
    }

    // Resolve event details (from ticket attachment or local catalog)
    const firstTicket = tickets[0];
    const eventId = firstTicket.event_id || booking?.event_id;
    const attachedEvent = firstTicket.events;

    if (attachedEvent && attachedEvent.event_name) {
      event = attachedEvent;
    } else {
      const movie = dummyMovies.find(m => m.id === eventId || m.slug === eventId);
      if (movie) {
        event = {
          id: movie.id,
          event_name: movie.title,
          event_image: resolveProductionAssetUrl(movie.image),
          venue_name: movie.venue,
          city: movie.city,
          event_date: movie.releaseDate,
          start_time: booking?.showtime || '07:30 PM',
          category: movie.category
        };
      } else {
        event = {
          id: eventId || 'event-tm',
          event_name: 'Ticket Mahal Live Event',
          event_image: resolveProductionAssetUrl('/1.png'),
          venue_name: 'Ticket Mahal Main Stage',
          city: 'Dubai',
          event_date: 'Upcoming',
          start_time: booking?.showtime || '07:30 PM',
          category: 'Events'
        };
      }
    }

    const availStatus = evaluateEventAvailability(event);
    const isBookingCancelled = booking?.booking_status === 'cancelled' || booking?.booking_status === 'refunded';

    // Sanitize output (Do not expose internal secrets or active QR codes on cancelled passes)
    const sanitizedBooking = {
      booking_number: booking?.booking_number || firstTicket.booking_reference,
      customer_name: booking?.customer_name || firstTicket.customer_name || 'Valued Guest',
      booking_status: booking?.booking_status || 'confirmed',
      refund_status: booking?.refund_status || 'not_requested',
      cancellation_status: booking?.cancellation_status || 'none',
      subtotal: booking?.subtotal ?? booking?.total_amount ?? firstTicket.price * tickets.length,
      discount_amount: booking?.discount_amount ?? 0,
      promo_code: booking?.promo_code || null,
      service_fee: booking?.service_fee ?? 0,
      taxable_amount: booking?.taxable_amount ?? booking?.subtotal ?? booking?.total_amount ?? firstTicket.price * tickets.length,
      vat: booking?.vat ?? null,
      vat_rate: booking?.vat_rate ?? 0.05,
      vat_inclusive: Boolean(booking?.vat_inclusive),
      total_amount: booking?.total_amount || firstTicket.price * tickets.length,
      currency: booking?.currency || 'AED',
      payment_mode: booking?.payment_mode || firstTicket.payment_mode || 'demo',
      purchased_at: booking?.purchased_at || booking?.confirmed_at || booking?.created_at || firstTicket.created_at,
      showtime: booking?.showtime || event?.start_time || '07:30 PM',
      created_at: booking?.created_at || firstTicket.created_at
    };

    const sanitizedTickets = tickets.map(t => {
      const ticketCancelled = isBookingCancelled || t.status === 'cancelled' || t.status === 'refunded';
      return {
        id: t.id || t.ticket_number,
        ticket_number: t.ticket_number,
        booking_reference: t.booking_reference || sanitizedBooking.booking_number,
        ticket_type: t.ticket_type || 'Standard Admission',
        seat: t.seat || null,
        row: t.row || (t.seat ? t.seat.charAt(0) : null),
        seat_number: t.seat_number || (t.seat ? t.seat.slice(1) : null),
        price: t.price || 0,
        qr_token: ticketCancelled ? null : t.qr_token,
        status: ticketCancelled ? (t.status === 'refunded' ? 'refunded' : 'cancelled') : (t.status || 'valid'),
        checked_in_at: t.checked_in_at || null,
        created_at: t.created_at,
        events: event
      };
    });

    return res.status(200).json({
      success: true,
      eventCompleted: Boolean(availStatus.isPastOrEnded),
      bookingCancelled: isBookingCancelled,
      booking: sanitizedBooking,
      event,
      tickets: sanitizedTickets
    });

  } catch (error) {
    console.error('Ticket Access Error:', error);
    return res.status(500).json({
      success: false,
      error: 'Error loading ticket access: ' + error.message
    });
  }
}

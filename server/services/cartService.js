import crypto from 'crypto';
import {
  getAllBookingsFromStore,
  getAllTicketsFromStore,
  getAllCartsFromStore,
  getCartFromStore,
  getActiveCartsByUserFromStore,
  saveCartToStore,
  getActiveSeatHoldsFromStore,
  upsertSeatHoldToStore,
  releaseSeatHoldInStore,
  expireStaleCartsAndHoldsInStore,
  getBlockedSeatsForSession
} from './persistenceService.js';
import { validatePromoCodeServer } from './promoService.js';
import { logActivity } from './activityService.js';
import {
  getSessionStore,
  getSoldSeatsFromStore,
  getSoldSeatsFromSupabase,
  getActiveHeldSeatsSet,
  withSessionLock,
  normalizeEventId
} from '../../api/seat-hold.js';
import {
  getAuthoritativeEventRecord,
  getSupabaseClient
} from './fulfillmentService.js';
import { evaluateEventAvailability } from '../../src/utils/availabilityUtils.js';
import {
  calculateOrderTotals,
  buildSeatRowsForEvent,
  getEventTicketCategories,
  matchTicketCategory,
  toFils
} from '../../src/utils/pricingUtils.js';
import { validateAndNormalizeMobileNumber } from '../../src/utils/phoneUtils.js';
import { normalizeEmailAddress, isValidEmailAddress } from '../../src/utils/emailUtils.js';

export const CART_RESERVATION_MS = 10 * 60 * 1000;
export const MAX_TICKETS_PER_CART = 8;

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token || '')).digest('hex');
}

function timingSafeHexEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch (_) {
    return false;
  }
}

export function buildSessionId(eventRecord, showtime, eventDate) {
  const datePart = eventDate || eventRecord?.event_date || eventRecord?.releaseDate || 'upcoming';
  const showPart = String(showtime || eventRecord?.start_time || '07:30 PM').replace(/\s+/g, '');
  return `${datePart}_${showPart}`;
}

export function verifyCartOwnership(cart, { verifiedUserId = null, guestSessionToken = null } = {}) {
  if (!cart) return false;
  if (verifiedUserId && cart.user_id && cart.user_id === verifiedUserId) {
    return true;
  }
  if (guestSessionToken && cart.guest_session_token_hash) {
    return timingSafeHexEqual(hashToken(guestSessionToken), cart.guest_session_token_hash);
  }
  return false;
}

/**
 * Resolves GA held quantities from other active carts/holds on the same event+session.
 */
function getOtherActiveGaHoldsMap(eventKey, sessionId, excludeCartId = null, nowMs = Date.now()) {
  const holds = getActiveSeatHoldsFromStore(nowMs);
  const map = new Map();
  for (const h of holds) {
    if (h.eventKey !== eventKey || h.sessionId !== sessionId) continue;
    if (excludeCartId && h.cartId === excludeCartId) continue;
    if (Array.isArray(h.items)) {
      for (const item of h.items) {
        if (item.ticketTypeId && !item.seat) {
          map.set(item.ticketTypeId, (map.get(item.ticketTypeId) || 0) + (Number(item.quantity) || 0));
        }
      }
    }
  }
  return map;
}

/**
 * Authoritatively builds and validates line items and pricing for a cart from live event data.
 */
async function buildValidatedCartSummary(cart, eventRecord, { nowMs = Date.now(), promoNotice = null, persistChanges = true } = {}) {
  const items = [];
  const categories = getEventTicketCategories(eventRecord);
  const rows = buildSeatRowsForEvent(eventRecord);
  const rowMap = new Map(rows.map((r) => [r.row, r]));

  if (cart.seating_mode === 'general_admission') {
    for (const rawItem of cart.items || []) {
      const qty = Math.max(0, parseInt(rawItem.quantity, 10) || 0);
      if (qty <= 0) continue;
      const matchedCat =
        categories.find((c) => c.id === rawItem.ticketTypeId) ||
        matchTicketCategory(categories, rawItem.categoryName) ||
        categories[0];

      const unitPriceAed = matchedCat ? Number(matchedCat.price) : Number(eventRecord.starting_price ?? 120);
      const unitPriceFils = toFils(unitPriceAed);
      const itemSubtotalFils = unitPriceFils * qty;

      items.push({
        id: `${cart.id}_${matchedCat?.id || 'ga'}`,
        ticketTypeId: matchedCat?.id || rawItem.ticketTypeId || 'ga',
        categoryName: matchedCat?.name || rawItem.categoryName || 'General Admission',
        section: matchedCat?.section || 'General Admission',
        seat: null,
        row: null,
        seatNumber: null,
        quantity: qty,
        unitPriceAed,
        unitPriceFils,
        subtotalAed: itemSubtotalFils / 100,
        subtotalFils: itemSubtotalFils
      });
    }
  } else {
    for (const rawSeat of cart.seats || []) {
      const seatId = String(rawSeat).trim().toUpperCase();
      if (!seatId) continue;
      const rowLabel = seatId.charAt(0);
      const rowCfg = rowMap.get(rowLabel);
      const matchedCat =
        (rowCfg && categories.find((c) => c.id === rowCfg.categoryId)) ||
        categories[0];

      const unitPriceAed = matchedCat ? Number(matchedCat.price) : Number(eventRecord.starting_price ?? 120);
      const unitPriceFils = toFils(unitPriceAed);

      items.push({
        id: `${cart.id}_${seatId}`,
        ticketTypeId: matchedCat?.id || rowCfg?.categoryId || 'std',
        categoryName: matchedCat?.name || rowCfg?.tier || 'Standard Admission',
        section: matchedCat?.section || 'Main Hall',
        seat: seatId,
        row: rowLabel,
        seatNumber: seatId.slice(1),
        quantity: 1,
        unitPriceAed,
        unitPriceFils,
        subtotalAed: unitPriceAed,
        subtotalFils: unitPriceFils
      });
    }
  }

  const baseTotals = calculateOrderTotals({
    items: items.map((i) => ({ price: i.unitPriceAed, quantity: i.quantity })),
    discountFils: 0,
    vatInclusive: Boolean(eventRecord.vat_inclusive),
    vatRate: Number(eventRecord.vat_rate ?? 0.05),
    serviceFee: Number(eventRecord.service_fee ?? 0),
    serviceFeeType: eventRecord.service_fee_type || 'fixed_per_booking',
    serviceFeeVatInclusive: Boolean(eventRecord.service_fee_vat_inclusive)
  });

  // Authoritative Promo Revalidation using centralized promoService
  let appliedPromo = null;
  let discountFils = 0;
  let effectivePromoNotice = promoNotice;

  if (cart.promo_code && baseTotals.subtotalFils > 0) {
    const promoResult = validatePromoCodeServer({
      code: cart.promo_code,
      subtotalFils: baseTotals.subtotalFils,
      eventRecord,
      customerEmail: cart.customer_email || null,
      nowMs
    });

    if (!promoResult.valid) {
      cart.promo_code = null;
      if (persistChanges) saveCartToStore(cart);
      effectivePromoNotice = promoResult.error;
    } else if (promoResult.discountFils > 0) {
      discountFils = promoResult.discountFils;
      appliedPromo = promoResult.appliedCode;
    } else {
      cart.promo_code = null;
      if (persistChanges) saveCartToStore(cart);
    }
  }

  const finalTotals = calculateOrderTotals({
    items: items.map((i) => ({ price: i.unitPriceAed, quantity: i.quantity })),
    discountFils,
    vatInclusive: Boolean(eventRecord.vat_inclusive),
    vatRate: Number(eventRecord.vat_rate ?? 0.05),
    serviceFee: Number(eventRecord.service_fee ?? 0),
    serviceFeeType: eventRecord.service_fee_type || 'fixed_per_booking',
    serviceFeeVatInclusive: Boolean(eventRecord.service_fee_vat_inclusive)
  });

  const expiresMs = new Date(cart.expires_at).getTime();
  const remainingSeconds = cart.status === 'active'
    ? Math.max(0, Math.floor((expiresMs - nowMs) / 1000))
    : 0;

  return {
    id: cart.id,
    status: cart.status,
    userId: cart.user_id || null,
    seatingMode: cart.seating_mode || 'assigned',
    holdReference: cart.hold_reference,
    bookingNumber: cart.booking_number || null,
    reservedAt: cart.reserved_at,
    expiresAt: cart.expires_at,
    remainingSeconds,
    serverTime: nowMs,
    event: {
      id: eventRecord.id,
      slug: eventRecord.slug || eventRecord.id,
      title: eventRecord.event_name || eventRecord.title,
      image: eventRecord.event_image || eventRecord.image,
      venue: eventRecord.venue_name || eventRecord.venue,
      city: eventRecord.city || 'Dubai',
      date: cart.event_date || eventRecord.event_date || eventRecord.releaseDate,
      showtime: cart.showtime,
      category: eventRecord.category || 'Events',
      vatInclusive: Boolean(eventRecord.vat_inclusive),
      vatRate: Number(eventRecord.vat_rate ?? 0.05),
      serviceFee: Number(eventRecord.service_fee ?? 0),
      serviceFeeType: eventRecord.service_fee_type || 'fixed_per_booking',
      maxTicketsPerBooking: Number(eventRecord.max_tickets_per_booking) > 0 ? Number(eventRecord.max_tickets_per_booking) : MAX_TICKETS_PER_CART,
      seatingMode: cart.seating_mode || eventRecord.seating_mode || 'assigned'
    },
    items,
    seats: items.map((i) => i.seat).filter(Boolean),
    totalQuantity: items.reduce((sum, i) => sum + i.quantity, 0),
    appliedPromo,
    promoNotice: effectivePromoNotice,
    pricing: {
      currency: 'AED',
      subtotalAed: finalTotals.subtotalAed,
      discountAed: finalTotals.discountAed,
      taxableAed: finalTotals.taxableAed,
      vatAed: finalTotals.vatAed,
      vatRate: finalTotals.vatRate,
      vatInclusive: finalTotals.vatInclusive,
      feeAed: finalTotals.feeAed,
      serviceFeeType: finalTotals.serviceFeeType,
      totalAed: finalTotals.totalAed,
      totalFils: finalTotals.totalFils,
      pricingVersion: finalTotals.pricingVersion
    },
    customerInfo: {
      name: cart.customer_name || '',
      email: cart.customer_email || '',
      phone: cart.customer_phone || ''
    }
  };
}

/**
 * Synchronizes cart & holds safely into Supabase if configured (non-fatal if tables aren't migrated yet).
 */
async function syncCartToSupabase(cart, items = [], supabase) {
  if (!supabase || !cart) return;
  try {
    await supabase.from('carts').upsert({
      id: cart.id,
      user_id: cart.user_id || null,
      guest_session_token_hash: cart.guest_session_token_hash || null,
      event_id: cart.event_id,
      session_id: cart.session_id,
      showtime: cart.showtime,
      event_date: cart.event_date,
      seating_mode: cart.seating_mode || 'assigned',
      hold_reference: cart.hold_reference,
      promo_code: cart.promo_code || null,
      customer_name: cart.customer_name || null,
      customer_email: cart.customer_email || null,
      customer_phone: cart.customer_phone || null,
      status: cart.status,
      idempotency_key: cart.idempotency_key || null,
      booking_number: cart.booking_number || null,
      reserved_at: cart.reserved_at,
      expires_at: cart.expires_at,
      completed_at: cart.completed_at || null,
      updated_at: new Date().toISOString()
    });

    await supabase.from('cart_items').delete().eq('cart_id', cart.id);
    if (Array.isArray(items) && items.length > 0) {
      await supabase.from('cart_items').insert(
        items.map((item) => ({
          id: item.id,
          cart_id: cart.id,
          event_id: cart.event_id,
          ticket_type_id: item.ticketTypeId,
          category_name: item.categoryName,
          section: item.section,
          seat: item.seat,
          row_label: item.row,
          seat_number: item.seatNumber,
          quantity: item.quantity,
          unit_price_fils: item.unitPriceFils
        }))
      );
    }
  } catch (_) {}
}

async function expireCartInternal(cart, eventRecord, session) {
  const nowIso = new Date().toISOString();
  const wasActive = cart.status === 'active';
  cart.status = 'expired';
  cart.updated_at = nowIso;
  saveCartToStore(cart);

  if (cart.hold_reference && session?.holds?.has(cart.hold_reference)) {
    session.holds.delete(cart.hold_reference);
  }
  releaseSeatHoldInStore({ holdReference: cart.hold_reference, cartId: cart.id, nextStatus: 'expired' });

  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      await supabase.from('carts').update({ status: 'expired', updated_at: nowIso }).eq('id', cart.id);
      await supabase.from('seat_holds').update({ status: 'expired', updated_at: nowIso }).eq('cart_id', cart.id);
    } catch (_) {}
  }

  if (wasActive) {
    await logActivity({
      action: 'cart_expired',
      customer: cart.customer_name || 'Guest User',
      email: cart.customer_email || 'anonymous',
      event: eventRecord?.event_name || eventRecord?.title || cart.event_id,
      status: 'warning',
      details: `Cart ${cart.id} expired at ${cart.expires_at}. Associated holds released.`
    }).catch(() => {});

    await logActivity({
      action: 'seat_hold_released',
      customer: cart.customer_name || 'Guest User',
      email: cart.customer_email || 'anonymous',
      event: eventRecord?.event_name || eventRecord?.title || cart.event_id,
      status: 'info',
      details: `Released expired seat hold ${cart.hold_reference || cart.id}.`
    }).catch(() => {});
  }

  return {
    success: false,
    code: 'CART_EXPIRED',
    status: 'expired',
    error: 'Your Seat Reservation Has Expired',
    message: 'Your selected seats have been released. Please select your tickets again to continue.',
    expiredEvent: {
      id: eventRecord?.id || cart.event_id,
      slug: eventRecord?.slug || cart.event_id,
      title: eventRecord?.event_name || eventRecord?.title || 'Ticket Mahal Event',
      showtime: cart.showtime
    }
  };
}

/**
 * Creates or updates an active cart atomically under a per-session lock.
 */
export async function upsertCartSelection({
  cartId = null,
  guestSessionToken = null,
  verifiedUserId = null,
  eventId,
  showtime = '07:30 PM',
  eventDate = null,
  seatingMode = null,
  seats = [],
  items = [],
  customerInfo = {}
}) {
  const supabase = getSupabaseClient();
  const eventRecord = await getAuthoritativeEventRecord(eventId, supabase);
  if (!eventRecord) {
    return { statusCode: 404, success: false, code: 'EVENT_NOT_FOUND', error: 'Event not found.' };
  }

  const effectiveShowtime = showtime || eventRecord.start_time || '07:30 PM';
  const effectiveDate = eventDate || eventRecord.event_date || eventRecord.releaseDate || 'upcoming';
  const effectiveSessionId = buildSessionId(eventRecord, effectiveShowtime, effectiveDate);
  const eventKey = normalizeEventId(eventRecord.id || eventId);
  const lockKey = `${eventKey}:${effectiveSessionId}`;

  return await withSessionLock(lockKey, async () => {
    const now = Date.now();
    expireStaleCartsAndHoldsInStore(now);

    let existingCart = cartId ? getCartFromStore(cartId) : null;
    if (existingCart) {
      if (!verifyCartOwnership(existingCart, { verifiedUserId, guestSessionToken })) {
        return { statusCode: 403, success: false, code: 'UNAUTHORIZED_CART_ACCESS', error: 'You do not have permission to modify this cart.' };
      }
      if (existingCart.status === 'completed') {
        return { statusCode: 409, success: false, code: 'CART_ALREADY_COMPLETED', error: 'This booking is already confirmed.' };
      }
      if (existingCart.status === 'expired' || new Date(existingCart.expires_at).getTime() <= now) {
        const session = getSessionStore(eventRecord.id || eventId, existingCart.session_id || effectiveSessionId);
        const exp = await expireCartInternal(existingCart, eventRecord, session);
        return { statusCode: 410, ...exp };
      }
    }

    const session = getSessionStore(eventRecord.id || eventId, effectiveSessionId);
    pruneExpiredHolds(session, now);

    const storeSold = getSoldSeatsFromStore(eventRecord.id || eventId, effectiveShowtime);
    const supabaseSold = await getSoldSeatsFromSupabase(eventRecord.id || eventId, effectiveShowtime, supabase);
    storeSold.forEach((s) => session.soldSeats.add(s));
    supabaseSold.forEach((s) => session.soldSeats.add(s));

    // Release old cart hold if switching to a different event/showtime within the same cartId
    const isSameSession = existingCart &&
      normalizeEventId(existingCart.event_id) === eventKey &&
      existingCart.session_id === effectiveSessionId &&
      existingCart.status === 'active';

    const excludeHoldRef = isSameSession ? existingCart.hold_reference : null;
    if (existingCart && !isSameSession && existingCart.hold_reference) {
      const oldSession = getSessionStore(existingCart.event_id, existingCart.session_id);
      oldSession.holds.delete(existingCart.hold_reference);
      releaseSeatHoldInStore({ holdReference: existingCart.hold_reference, cartId: existingCart.id, nextStatus: 'released' });
    }

    const activeHeldOtherSet = getActiveHeldSeatsSet(session, excludeHoldRef, now);
    const blockedSeatsList = getBlockedSeatsForSession(eventKey, effectiveSessionId);
    const blockedSeatsSet = new Set(blockedSeatsList);
    const unavailableSeatsSet = new Set([...session.soldSeats, ...blockedSeatsSet]);

    // Availability & Sales Window Check
    const availability = evaluateEventAvailability(eventRecord, {
      soldSeats: unavailableSeatsSet,
      activeHeldSeats: activeHeldOtherSet,
      bookings: getAllBookingsFromStore(),
      tickets: getAllTicketsFromStore(),
      showtime: effectiveShowtime,
      nowMs: now
    });

    if (availability.isPastOrEnded || availability.isSalesClosed || availability.isSalesNotStarted || availability.isCancelled || availability.isDraft) {
      return {
        statusCode: 403,
        success: false,
        code: availability.reasonCode,
        error: availability.message || 'This event is no longer open for booking.'
      };
    }

    if (availability.isSoldOut) {
      return { statusCode: 409, success: false, code: 'SOLD_OUT', error: 'This event is officially sold out.' };
    }

    const effectiveSeatingMode =
      seatingMode ||
      (Array.isArray(seats) && seats.length > 0 ? 'assigned' : eventRecord.seating_mode || 'assigned');

    const eventMaxPerBooking = availability.maxTicketsPerBooking || MAX_TICKETS_PER_CART;
    const otherGaHolds = getOtherActiveGaHoldsMap(eventKey, effectiveSessionId, isSameSession ? existingCart.id : null, now);
    const categories = getEventTicketCategories(eventRecord);
    const rows = buildSeatRowsForEvent(eventRecord);
    const rowMap = new Map(rows.map((r) => [r.row, r]));

    let cleanSeats = [];
    let cleanGaItems = [];
    let requestedByCatId = new Map();
    let totalRequestedCount = 0;

    if (effectiveSeatingMode === 'general_admission') {
      const mergedMap = new Map();
      for (const item of items || []) {
        const qty = Math.max(0, parseInt(item.quantity, 10) || 0);
        if (qty <= 0) continue;
        const matchedCat =
          categories.find((c) => c.id === item.ticketTypeId) ||
          matchTicketCategory(categories, item.categoryName || item.name) ||
          categories[0];
        if (!matchedCat) continue;
        mergedMap.set(matchedCat.id, (mergedMap.get(matchedCat.id) || 0) + qty);
      }

      for (const [catId, qty] of mergedMap.entries()) {
        totalRequestedCount += qty;
        const cat = categories.find((c) => c.id === catId);
        cleanGaItems.push({ ticketTypeId: catId, categoryName: cat?.name || 'General Admission', quantity: qty });
        requestedByCatId.set(catId, qty);
      }

      if (totalRequestedCount === 0) {
        if (existingCart) {
          return await clearCartSelection({
            cartId: existingCart.id,
            guestSessionToken,
            verifiedUserId
          });
        }
        return { statusCode: 400, success: false, code: 'EMPTY_SELECTION', error: 'Please select at least 1 ticket.' };
      }
    } else {
      cleanSeats = Array.from(new Set((seats || []).map((s) => String(s).trim().toUpperCase()).filter(Boolean)));
      totalRequestedCount = cleanSeats.length;
      if (cleanSeats.length === 0) {
        if (existingCart) {
          return await clearCartSelection({
            cartId: existingCart.id,
            guestSessionToken,
            verifiedUserId
          });
        }
        return { statusCode: 400, success: false, code: 'EMPTY_SELECTION', error: 'Please select at least one seat.' };
      }

      const blockedConflict = cleanSeats.filter((s) => blockedSeatsSet.has(s));
      if (blockedConflict.length > 0) {
        return {
          statusCode: 409,
          success: false,
          code: 'SEATS_BLOCKED',
          error: `Seat(s) ${blockedConflict.join(', ')} are currently blocked by the event organizer. Please choose other seats.`,
          conflictSeats: blockedConflict
        };
      }

      const soldConflict = cleanSeats.filter((s) => session.soldSeats.has(s));
      if (soldConflict.length > 0) {
        return {
          statusCode: 409,
          success: false,
          code: 'SEATS_SOLD',
          error: `Seat(s) ${soldConflict.join(', ')} have already been purchased. Please choose other seats.`,
          conflictSeats: soldConflict
        };
      }

      const heldConflict = cleanSeats.filter((s) => activeHeldOtherSet.has(s));
      if (heldConflict.length > 0) {
        return {
          statusCode: 409,
          success: false,
          code: 'SEATS_HELD',
          error: `Seat(s) ${heldConflict.join(', ')} are currently reserved by another customer. Please choose available seats.`,
          conflictSeats: heldConflict
        };
      }

      for (const s of cleanSeats) {
        const rowCfg = rowMap.get(s.charAt(0));
        if (rowCfg?.categoryId) {
          requestedByCatId.set(rowCfg.categoryId, (requestedByCatId.get(rowCfg.categoryId) || 0) + 1);
        }
      }
    }

    // Validate category inventory limits FIRST so insufficient inventory message is exact before max-booking cap
    for (const [catId, count] of requestedByCatId.entries()) {
      const catAvail = availability.categories.find((c) => c.id === catId);
      if (catAvail) {
        const otherGaCount = otherGaHolds.get(catId) || 0;
        const effectiveRemaining = Math.max(0, catAvail.remainingAvailable - otherGaCount);
        if (catAvail.permanentlySoldOut || effectiveRemaining <= 0) {
          return {
            statusCode: 409,
            success: false,
            code: 'CATEGORY_SOLD_OUT',
            error: `${catAvail.name} tickets are currently sold out or held by other customers.`
          };
        }
        if (effectiveRemaining < count) {
          return {
            statusCode: 409,
            success: false,
            code: 'INSUFFICIENT_INVENTORY',
            error: `Only ${effectiveRemaining} ${effectiveRemaining === 1 ? 'ticket is' : 'tickets are'} currently available. Please adjust your selection.`
          };
        }
      }
    }

    // Validate configured per-booking and per-customer limits
    if (totalRequestedCount > eventMaxPerBooking) {
      return {
        statusCode: 400,
        success: false,
        code: 'MAX_LIMIT_EXCEEDED',
        error: `Maximum ${eventMaxPerBooking} tickets allowed per booking for this event.`
      };
    }

    if (availability.maxTicketsPerCustomer && (customerInfo?.email || verifiedUserId)) {
      const targetEmail = String(customerInfo?.email || '').trim().toLowerCase();
      const existingPurchasedQty = getAllBookingsFromStore()
        .filter((b) =>
          b.booking_status !== 'cancelled' &&
          b.booking_status !== 'refunded' &&
          normalizeEventId(b.event_id) === eventKey &&
          ((verifiedUserId && b.user_id === verifiedUserId) ||
            (targetEmail && (b.customer_email || '').toLowerCase() === targetEmail))
        )
        .reduce((sum, b) => sum + (Number(b.quantity || b.ticket_quantity) || 0), 0);

      if (existingPurchasedQty + totalRequestedCount > availability.maxTicketsPerCustomer) {
        const remainingForCust = Math.max(0, availability.maxTicketsPerCustomer - existingPurchasedQty);
        return {
          statusCode: 400,
          success: false,
          code: 'MAX_CUSTOMER_LIMIT_EXCEEDED',
          error: `This event limits purchases to ${availability.maxTicketsPerCustomer} tickets per customer (${remainingForCust} remaining).`
        };
      }
    }

    // Generate/preserve cart identity and STRICTLY preserve original 10-min expiry if updating active cart!
    const isNewCart = !existingCart || existingCart.status !== 'active';
    const newCartId = existingCart?.id || `cart-tm-${crypto.randomBytes(6).toString('hex')}`;
    let issuedGuestToken = null;
    let guestTokenHash = existingCart?.guest_session_token_hash || null;
    if (!verifiedUserId && !guestTokenHash) {
      issuedGuestToken = crypto.randomBytes(32).toString('base64url');
      guestTokenHash = hashToken(issuedGuestToken);
    }

    const reservedAt = existingCart && isSameSession ? existingCart.reserved_at : new Date(now).toISOString();
    const expiresAt =
      existingCart && existingCart.status === 'active' && new Date(existingCart.expires_at).getTime() > now
        ? existingCart.expires_at
        : new Date(now + CART_RESERVATION_MS).toISOString();

    const holdRef =
      (isSameSession && existingCart.hold_reference) ||
      `HOLD-TM-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    const cartRecord = {
      id: newCartId,
      user_id: verifiedUserId || existingCart?.user_id || null,
      guest_session_token_hash: guestTokenHash,
      event_id: eventRecord.id || eventId,
      session_id: effectiveSessionId,
      showtime: effectiveShowtime,
      event_date: effectiveDate,
      seating_mode: effectiveSeatingMode,
      hold_reference: holdRef,
      seats: cleanSeats,
      items: cleanGaItems,
      promo_code: existingCart?.promo_code || null,
      customer_name: customerInfo?.name || existingCart?.customer_name || '',
      customer_email: customerInfo?.email || existingCart?.customer_email || '',
      customer_phone: customerInfo?.phone || existingCart?.customer_phone || '',
      status: 'active',
      booking_number: null,
      idempotency_key: existingCart?.idempotency_key || null,
      reserved_at: reservedAt,
      expires_at: expiresAt,
      created_at: existingCart?.created_at || new Date(now).toISOString()
    };

    // Atomically write active seat hold into both memory session store & disk persistence
    session.holds.set(holdRef, {
      holdReference: holdRef,
      cartId: newCartId,
      eventId: cartRecord.event_id,
      sessionId: effectiveSessionId,
      seats: cleanSeats,
      items: cleanGaItems,
      heldBy: cartRecord.customer_email || cartRecord.user_id || 'guest',
      heldUntil: expiresAt,
      createdAt: reservedAt
    });

    upsertSeatHoldToStore({
      cartId: newCartId,
      holdReference: holdRef,
      eventId: cartRecord.event_id,
      eventKey,
      sessionId: effectiveSessionId,
      seats: cleanSeats,
      items: cleanGaItems,
      heldBy: cartRecord.customer_email || cartRecord.user_id || 'guest',
      expiresAt
    });

    const saved = saveCartToStore(cartRecord);
    const summary = await buildValidatedCartSummary(saved, eventRecord, { nowMs: now });
    await syncCartToSupabase(saved, summary.items, supabase);

    const prevSeatsCount = existingCart?.seats?.length || 0;
    const actionType = isNewCart
      ? 'cart_created'
      : cleanSeats.length > prevSeatsCount
        ? 'ticket_added'
        : cleanSeats.length < prevSeatsCount
          ? 'ticket_removed'
          : 'cart_updated';

    await logActivity({
      action: actionType,
      customer: cartRecord.customer_name || 'Guest User',
      email: cartRecord.customer_email || 'anonymous',
      event: summary.event.title,
      status: 'success',
      details: `${summary.totalQuantity} ticket(s) [${cleanSeats.join(', ') || 'GA'}] reserved until ${expiresAt}. Total AED ${summary.pricing.totalAed}`
    }).catch(() => {});

    if (isNewCart) {
      await logActivity({
        action: 'seat_hold_created',
        customer: cartRecord.customer_name || 'Guest User',
        email: cartRecord.customer_email || 'anonymous',
        event: summary.event.title,
        status: 'info',
        details: `Created hold ${holdRef} for ${summary.totalQuantity} ticket(s).`
      }).catch(() => {});
    }

    return {
      statusCode: 200,
      success: true,
      cart: summary,
      ...(issuedGuestToken ? { guestSessionToken: issuedGuestToken } : {})
    };
  });
}

function pruneExpiredHolds(session, nowMs) {
  for (const [ref, hold] of session.holds.entries()) {
    if (new Date(hold.heldUntil).getTime() <= nowMs) {
      session.holds.delete(ref);
      releaseSeatHoldInStore({ holdReference: ref, nextStatus: 'expired' });
    }
  }
}

/**
 * Restores and revalidates an existing cart (used across reloads, tab changes, logins, and pre-checkout).
 */
export async function getAndValidateCart({
  cartId = null,
  guestSessionToken = null,
  verifiedUserId = null,
  logRestore = false
}) {
  const now = Date.now();
  expireStaleCartsAndHoldsInStore(now);

  let cart = cartId ? getCartFromStore(cartId) : null;
  if (cart) {
    if (!verifyCartOwnership(cart, { verifiedUserId, guestSessionToken })) {
      return { statusCode: 403, success: false, code: 'UNAUTHORIZED_CART_ACCESS', error: 'Unauthorized cart access.' };
    }
  } else if (verifiedUserId) {
    const userCarts = getActiveCartsByUserFromStore(verifiedUserId, now);
    cart = userCarts[0] || null;
  }

  if (!cart) {
    return { statusCode: 200, success: true, cart: null };
  }

  const supabase = getSupabaseClient();
  const eventRecord = await getAuthoritativeEventRecord(cart.event_id, supabase);

  if (cart.status === 'completed') {
    const summary = eventRecord ? await buildValidatedCartSummary(cart, eventRecord, { nowMs: now }) : null;
    return { statusCode: 200, success: true, status: 'completed', cart: summary };
  }

  if (cart.status === 'abandoned') {
    return { statusCode: 200, success: true, cart: null };
  }

  const session = getSessionStore(cart.event_id, cart.session_id);
  if (cart.status === 'expired' || new Date(cart.expires_at).getTime() <= now) {
    const exp = await expireCartInternal(cart, eventRecord, session);
    return { statusCode: 200, ...exp, cart: null };
  }

  if (!eventRecord) {
    await clearCartSelection({ cartId: cart.id, guestSessionToken, verifiedUserId });
    return { statusCode: 200, success: true, cart: null };
  }

  // Re-verify none of the seats became permanently sold externally
  const storeSold = getSoldSeatsFromStore(eventRecord.id || cart.event_id, cart.showtime);
  const supabaseSold = await getSoldSeatsFromSupabase(eventRecord.id || cart.event_id, cart.showtime, supabase);
  storeSold.forEach((s) => session.soldSeats.add(s));
  supabaseSold.forEach((s) => session.soldSeats.add(s));

  if (cart.seating_mode !== 'general_admission' && Array.isArray(cart.seats)) {
    const unavailable = cart.seats.filter((s) => session.soldSeats.has(String(s).trim().toUpperCase()));
    if (unavailable.length > 0) {
      cart.seats = cart.seats.filter((s) => !unavailable.includes(String(s).trim().toUpperCase()));
      if (cart.seats.length === 0) {
        await clearCartSelection({ cartId: cart.id, guestSessionToken, verifiedUserId });
        return {
          statusCode: 200,
          success: false,
          code: 'SEATS_NO_LONGER_AVAILABLE',
          error: `Seat(s) ${unavailable.join(', ')} are no longer available.`,
          cart: null
        };
      }
      saveCartToStore(cart);
    }
  }

  const summary = await buildValidatedCartSummary(cart, eventRecord, { nowMs: now });
  if (logRestore) {
    await logActivity({
      action: 'cart_restored',
      customer: cart.customer_name || 'Guest User',
      email: cart.customer_email || 'anonymous',
      event: summary.event.title,
      status: 'info',
      details: `Restored active cart ${cart.id} (${summary.remainingSeconds}s remaining).`
    }).catch(() => {});
  }

  return { statusCode: 200, success: true, cart: summary };
}

/**
 * Removes a single seat from an assigned-seating cart cleanly without releasing remaining holds or resetting countdown.
 */
export async function removeSeatFromCart({ cartId, seat, guestSessionToken = null, verifiedUserId = null }) {
  const existing = getCartFromStore(cartId);
  if (!existing) return { statusCode: 404, success: false, error: 'Cart not found.' };
  if (!verifyCartOwnership(existing, { verifiedUserId, guestSessionToken })) {
    return { statusCode: 403, success: false, code: 'UNAUTHORIZED_CART_ACCESS', error: 'Unauthorized cart access.' };
  }

  const targetSeat = String(seat || '').trim().toUpperCase();
  const nextSeats = (existing.seats || []).filter((s) => String(s).trim().toUpperCase() !== targetSeat);

  if (nextSeats.length === 0) {
    return await clearCartSelection({ cartId, guestSessionToken, verifiedUserId });
  }

  return await upsertCartSelection({
    cartId: existing.id,
    guestSessionToken,
    verifiedUserId,
    eventId: existing.event_id,
    showtime: existing.showtime,
    eventDate: existing.event_date,
    seatingMode: existing.seating_mode,
    seats: nextSeats,
    customerInfo: {
      name: existing.customer_name,
      email: existing.customer_email,
      phone: existing.customer_phone
    }
  });
}

/**
 * Adjusts quantity for a General Admission category item while enforcing live capacity & max purchase limits.
 */
export async function updateGaCategoryQuantity({ cartId, ticketTypeId, delta, quantity = null, guestSessionToken = null, verifiedUserId = null }) {
  const existing = getCartFromStore(cartId);
  if (!existing) return { statusCode: 404, success: false, error: 'Cart not found.' };
  if (!verifyCartOwnership(existing, { verifiedUserId, guestSessionToken })) {
    return { statusCode: 403, success: false, code: 'UNAUTHORIZED_CART_ACCESS', error: 'Unauthorized cart access.' };
  }
  if (existing.seating_mode !== 'general_admission') {
    return {
      statusCode: 400,
      success: false,
      code: 'ASSIGNED_SEATING_REQUIRES_SEAT_MAP',
      error: 'Assigned seating requires selecting or removing specific seats from the seat map.'
    };
  }

  const currentItems = [...(existing.items || [])];
  const idx = currentItems.findIndex((i) => i.ticketTypeId === ticketTypeId);
  const currentQty = idx !== -1 ? Number(currentItems[idx].quantity) || 0 : 0;
  const nextQty = quantity !== null && quantity !== undefined ? Number(quantity) : currentQty + Number(delta || 0);

  if (nextQty <= 0) {
    if (idx !== -1) currentItems.splice(idx, 1);
  } else if (idx !== -1) {
    currentItems[idx] = { ...currentItems[idx], quantity: nextQty };
  } else {
    currentItems.push({ ticketTypeId, quantity: nextQty });
  }

  return await upsertCartSelection({
    cartId: existing.id,
    guestSessionToken,
    verifiedUserId,
    eventId: existing.event_id,
    showtime: existing.showtime,
    eventDate: existing.event_date,
    seatingMode: 'general_admission',
    items: currentItems,
    customerInfo: {
      name: existing.customer_name,
      email: existing.customer_email,
      phone: existing.customer_phone
    }
  });
}

/**
 * Releases all holds for a cart and clears its active status.
 */
export async function clearCartSelection({ cartId, guestSessionToken = null, verifiedUserId = null }) {
  const cart = getCartFromStore(cartId);
  if (!cart) return { statusCode: 200, success: true, cart: null };
  if (!verifyCartOwnership(cart, { verifiedUserId, guestSessionToken })) {
    return { statusCode: 403, success: false, code: 'UNAUTHORIZED_CART_ACCESS', error: 'Unauthorized cart access.' };
  }

  const nowIso = new Date().toISOString();
  cart.status = 'abandoned';
  cart.seats = [];
  cart.items = [];
  cart.promo_code = null;
  cart.updated_at = nowIso;
  saveCartToStore(cart);

  const session = getSessionStore(cart.event_id, cart.session_id);
  if (cart.hold_reference) {
    session.holds.delete(cart.hold_reference);
  }
  releaseSeatHoldInStore({ holdReference: cart.hold_reference, cartId: cart.id, nextStatus: 'released' });

  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      await supabase.from('carts').update({ status: 'abandoned', promo_code: null, updated_at: nowIso }).eq('id', cart.id);
      await supabase.from('cart_items').delete().eq('cart_id', cart.id);
      await supabase.from('seat_holds').update({ status: 'released', updated_at: nowIso }).eq('cart_id', cart.id);
    } catch (_) {}
  }

  await logActivity({
    action: 'seat_hold_released',
    customer: cart.customer_name || 'Guest User',
    email: cart.customer_email || 'anonymous',
    event: cart.event_id,
    status: 'info',
    details: `Customer cleared cart ${cart.id} and released seat hold ${cart.hold_reference || ''}.`
  }).catch(() => {});

  return { statusCode: 200, success: true, cart: null };
}

/**
 * Applies or removes a promo code directly against the authoritative cart record.
 */
export async function updateCartPromoCode({ cartId, promoCode = null, customerEmail = null, guestSessionToken = null, verifiedUserId = null }) {
  const now = Date.now();
  expireStaleCartsAndHoldsInStore(now);
  const cart = getCartFromStore(cartId);
  if (!cart) return { statusCode: 404, success: false, error: 'Cart not found.' };
  if (!verifyCartOwnership(cart, { verifiedUserId, guestSessionToken })) {
    return { statusCode: 403, success: false, code: 'UNAUTHORIZED_CART_ACCESS', error: 'Unauthorized cart access.' };
  }

  const supabase = getSupabaseClient();
  const eventRecord = await getAuthoritativeEventRecord(cart.event_id, supabase);
  if (cart.status === 'expired' || new Date(cart.expires_at).getTime() <= now) {
    const session = getSessionStore(cart.event_id, cart.session_id);
    const exp = await expireCartInternal(cart, eventRecord, session);
    return { statusCode: 410, ...exp };
  }

  if (customerEmail && !cart.customer_email) {
    cart.customer_email = customerEmail;
  }

  if (!promoCode) {
    cart.promo_code = null;
    saveCartToStore(cart);
    const summary = await buildValidatedCartSummary(cart, eventRecord, { nowMs: now });
    await syncCartToSupabase(cart, summary.items, supabase);
    return { statusCode: 200, success: true, cart: summary };
  }

  const cleanCode = String(promoCode).trim().toUpperCase();
  const candidateCart = { ...cart, promo_code: cleanCode };
  const testSummary = await buildValidatedCartSummary(candidateCart, eventRecord, { nowMs: now, persistChanges: false });

  if (!testSummary.appliedPromo) {
    return {
      statusCode: 200,
      success: false,
      valid: false,
      error: testSummary.promoNotice || 'This promo code is invalid. Please check the code and try again.'
    };
  }

  cart.promo_code = testSummary.appliedPromo;
  saveCartToStore(cart);
  await syncCartToSupabase(cart, testSummary.items, supabase);

  return {
    statusCode: 200,
    success: true,
    valid: true,
    message: 'Promo code applied successfully.',
    cart: testSummary
  };
}

/**
 * Updates Quick Order / Customer contact metadata on a valid active cart without altering expiry or pricing.
 */
export async function updateCartCustomerInfo({ cartId, customerInfo = {}, guestSessionToken = null, verifiedUserId = null }) {
  const now = Date.now();
  const cart = getCartFromStore(cartId);
  if (!cart) return { statusCode: 404, success: false, error: 'Cart not found.' };
  if (!verifyCartOwnership(cart, { verifiedUserId, guestSessionToken })) {
    return { statusCode: 403, success: false, code: 'UNAUTHORIZED_CART_ACCESS', error: 'Unauthorized cart access.' };
  }

  const supabase = getSupabaseClient();
  const eventRecord = await getAuthoritativeEventRecord(cart.event_id, supabase);
  if (cart.status === 'expired' || new Date(cart.expires_at).getTime() <= now) {
    const session = getSessionStore(cart.event_id, cart.session_id);
    const exp = await expireCartInternal(cart, eventRecord, session);
    return { statusCode: 410, ...exp };
  }

  if (customerInfo.email !== undefined && String(customerInfo.email).trim() !== '') {
    const normEmail = normalizeEmailAddress(customerInfo.email);
    if (!isValidEmailAddress(normEmail)) {
      return { statusCode: 400, success: false, code: 'INVALID_EMAIL', error: 'Please enter a valid email address.' };
    }
    cart.customer_email = normEmail;
  }

  if (customerInfo.phone !== undefined && String(customerInfo.phone).trim() !== '') {
    const phoneCheck = validateAndNormalizeMobileNumber(customerInfo.phone, { required: true });
    if (!phoneCheck.valid || !phoneCheck.e164) {
      return { statusCode: 400, success: false, code: 'INVALID_MOBILE_NUMBER', error: phoneCheck.error || 'Please enter a valid mobile number.' };
    }
    cart.customer_phone = phoneCheck.e164;
  }

  if (customerInfo.name !== undefined && String(customerInfo.name).trim() !== '') {
    cart.customer_name = String(customerInfo.name).trim();
  }
  saveCartToStore(cart);

  const summary = await buildValidatedCartSummary(cart, eventRecord, { nowMs: now });
  await syncCartToSupabase(cart, summary.items, supabase);
  return { statusCode: 200, success: true, cart: summary };
}

/**
 * Securely transfers an active guest cart to an authenticated Supabase user without resetting its 10-min expiry.
 * Detects and reports conflicts explicitly if the user already holds a different active cart.
 */
export async function transferGuestCartToUser({
  guestCartId,
  guestSessionToken,
  verifiedUserId,
  userEmail = '',
  userName = '',
  userPhone = '',
  conflictResolution = null // null | 'keep_guest' | 'keep_account'
}) {
  if (!verifiedUserId) {
    return { statusCode: 401, success: false, error: 'Authentication required to transfer cart.' };
  }

  const now = Date.now();
  expireStaleCartsAndHoldsInStore(now);

  const guestCart = getCartFromStore(guestCartId);
  if (!guestCart) {
    // Nothing to transfer; restore account cart if present
    return await getAndValidateCart({ verifiedUserId, logRestore: true });
  }

  // Must own the guest cart (either already owned by this user or verified via guestSessionToken)
  if (!verifyCartOwnership(guestCart, { verifiedUserId, guestSessionToken })) {
    return { statusCode: 403, success: false, code: 'UNAUTHORIZED_CART_TRANSFER', error: 'Unauthorized cart transfer attempt rejected.' };
  }

  const supabase = getSupabaseClient();
  if (guestCart.status === 'expired' || new Date(guestCart.expires_at).getTime() <= now) {
    const eventRecord = await getAuthoritativeEventRecord(guestCart.event_id, supabase);
    const session = getSessionStore(guestCart.event_id, guestCart.session_id);
    const exp = await expireCartInternal(guestCart, eventRecord, session);
    return { statusCode: 200, ...exp, cart: null };
  }

  if (guestCart.status !== 'active') {
    return await getAndValidateCart({ verifiedUserId, logRestore: true });
  }

  // Check if user already has ANOTHER active cart
  const existingAccountCarts = getActiveCartsByUserFromStore(verifiedUserId, now).filter((c) => c.id !== guestCart.id);
  if (existingAccountCarts.length > 0) {
    const accountCart = existingAccountCarts[0];

    if (!conflictResolution) {
      const [guestEv, acctEv] = await Promise.all([
        getAuthoritativeEventRecord(guestCart.event_id, supabase),
        getAuthoritativeEventRecord(accountCart.event_id, supabase)
      ]);
      const [guestSummary, acctSummary] = await Promise.all([
        guestEv ? buildValidatedCartSummary(guestCart, guestEv, { nowMs: now }) : null,
        acctEv ? buildValidatedCartSummary(accountCart, acctEv, { nowMs: now }) : null
      ]);

      return {
        statusCode: 200,
        success: true,
        conflict: true,
        guestCart: guestSummary,
        accountCart: acctSummary
      };
    }

    if (conflictResolution === 'keep_account') {
      await clearCartSelection({ cartId: guestCart.id, guestSessionToken, verifiedUserId });
      return await getAndValidateCart({ cartId: accountCart.id, verifiedUserId, logRestore: true });
    }

    if (conflictResolution === 'keep_guest') {
      await clearCartSelection({ cartId: accountCart.id, verifiedUserId });
    }
  }

  // Associate guest cart with verified user while keeping original expiry & held seats intact
  guestCart.user_id = verifiedUserId;
  guestCart.customer_email = guestCart.customer_email || userEmail || '';
  guestCart.customer_name = guestCart.customer_name || userName || '';
  guestCart.customer_phone = guestCart.customer_phone || userPhone || '';
  saveCartToStore(guestCart);

  const eventRecord = await getAuthoritativeEventRecord(guestCart.event_id, supabase);
  const summary = await buildValidatedCartSummary(guestCart, eventRecord, { nowMs: now });
  await syncCartToSupabase(guestCart, summary.items, supabase);

  return { statusCode: 200, success: true, conflict: false, cart: summary };
}

/**
 * Authoritative pre-checkout validator called inside fulfillConfirmedOrder before payment/issuance.
 */
export async function validateCartForCheckout({
  cartId,
  guestSessionToken = null,
  verifiedUserId = null,
  nowMs = Date.now()
}) {
  expireStaleCartsAndHoldsInStore(nowMs);
  const cart = getCartFromStore(cartId);
  if (!cart) {
    const err = new Error('Your cart session could not be found.');
    err.statusCode = 404;
    err.code = 'CART_NOT_FOUND';
    throw err;
  }

  if (!verifyCartOwnership(cart, { verifiedUserId, guestSessionToken })) {
    const err = new Error('Unauthorized cart checkout request.');
    err.statusCode = 403;
    err.code = 'UNAUTHORIZED_CART_ACCESS';
    throw err;
  }

  if (cart.status === 'completed' && cart.booking_number) {
    return { alreadyCompleted: true, cart };
  }

  const supabase = getSupabaseClient();
  const eventRecord = await getAuthoritativeEventRecord(cart.event_id, supabase);
  if (cart.status === 'expired' || new Date(cart.expires_at).getTime() <= nowMs) {
    const session = getSessionStore(cart.event_id, cart.session_id);
    await expireCartInternal(cart, eventRecord, session);
    const err = new Error('Your Seat Reservation Has Expired. Please select your tickets again to continue.');
    err.statusCode = 410;
    err.code = 'CART_EXPIRED';
    throw err;
  }

  if (cart.status !== 'active') {
    const err = new Error('Your cart is empty. Please select tickets before checking out.');
    err.statusCode = 400;
    err.code = 'CART_EMPTY';
    throw err;
  }

  const hasItems =
    cart.seating_mode === 'general_admission'
      ? (cart.items || []).some((i) => Number(i.quantity) > 0)
      : (cart.seats || []).length > 0;

  if (!hasItems) {
    const err = new Error('Zero-ticket checkout is not permitted.');
    err.statusCode = 400;
    err.code = 'CART_EMPTY';
    throw err;
  }

  return { alreadyCompleted: false, cart };
}

export async function markCartCompleted({ cartId, bookingNumber, idempotencyKey }) {
  const cart = getCartFromStore(cartId);
  if (!cart) return null;
  const nowIso = new Date().toISOString();
  cart.status = 'completed';
  cart.booking_number = bookingNumber;
  cart.idempotency_key = idempotencyKey || cart.idempotency_key;
  cart.completed_at = nowIso;
  cart.updated_at = nowIso;
  saveCartToStore(cart);

  releaseSeatHoldInStore({ holdReference: cart.hold_reference, cartId: cart.id, nextStatus: 'confirmed' });

  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      await supabase.from('carts').update({
        status: 'completed',
        booking_number: bookingNumber,
        idempotency_key: cart.idempotency_key,
        completed_at: nowIso,
        updated_at: nowIso
      }).eq('id', cart.id);

      await supabase.from('seat_holds').update({
        status: 'confirmed',
        updated_at: nowIso
      }).eq('cart_id', cart.id);
    } catch (_) {}
  }

  return cart;
}

/**
 * Returns Admin Workspace summary metrics & lists for active/expired reservations without counting them as sales.
 */
export function getAdminReservationsSnapshot(nowMs = Date.now()) {
  expireStaleCartsAndHoldsInStore(nowMs);
  const allCarts = getAllCartsFromStore();
  const activeCarts = allCarts.filter((c) => c.status === 'active');
  const expiredCarts = allCarts.filter((c) => c.status === 'expired');

  const reservedSeatsCount = activeCarts.reduce((sum, c) => {
    if (c.seating_mode === 'general_admission') {
      return sum + (c.items || []).reduce((q, i) => q + (Number(i.quantity) || 0), 0);
    }
    return sum + (c.seats?.length || 0);
  }, 0);

  return {
    activeCartsCount: activeCarts.length,
    expiredCartsCount: expiredCarts.length,
    reservedSeatsCount,
    carts: allCarts.slice(0, 50).map((c) => ({
      id: c.id,
      event_id: c.event_id,
      showtime: c.showtime,
      seating_mode: c.seating_mode,
      seats: c.seats || [],
      items: c.items || [],
      quantity:
        c.seating_mode === 'general_admission'
          ? (c.items || []).reduce((q, i) => q + (Number(i.quantity) || 0), 0)
          : (c.seats?.length || 0),
      customer_name: c.customer_name || 'Guest',
      customer_email: c.customer_email || '—',
      status: c.status,
      booking_number: c.booking_number || null,
      reserved_at: c.reserved_at,
      expires_at: c.expires_at,
      remaining_seconds: c.status === 'active' ? Math.max(0, Math.floor((new Date(c.expires_at).getTime() - nowMs) / 1000)) : 0,
      created_at: c.created_at,
      updated_at: c.updated_at
    }))
  };
}

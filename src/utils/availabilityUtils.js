/**
 * Authoritative Event Availability, Expiry & Sold-Out Inventory Engine (QA #22, #23, #24).
 * Works identically on frontend & server using server-compatible time and Asia/Dubai timestamps.
 */

import { parseUaeDateTime, formatGstDateTime } from './dateUtils.js';
import { getEventTicketCategories, buildSeatRowsForEvent, matchTicketCategory } from './pricingUtils.js';

// Existing cinema catalog IDs that use theatrical release dates unless explicitly configured with a closing date
export const ONGOING_CINEMA_IDS = new Set([
  'movie-spiderman-brand-new-day',
  'movie-the-odyssey',
  'movie-toy-story-5',
  'movie-practical-magic-2',
  'movie-insidious-out-of-the-further',
]);

export function normalizeEventKey(id) {
  if (!id) return '';
  return String(id)
    .trim()
    .toLowerCase()
    .replace(/^movie-/, '')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Counts confirmed sold tickets & active holds per category for an event (optionally scoped to showtime).
 */
export function computeCategoryInventory(event, {
  bookings = [],
  tickets = [],
  activeHeldSeats = [], // string[] or Set<string>
  soldSeats = [],       // string[] or Set<string>
  showtime = null,
} = {}) {
  const categories = getEventTicketCategories(event);
  const rows = buildSeatRowsForEvent(event);
  const targetEventNorm = normalizeEventKey(event.id || event.slug);

  const normalizeShowtime = (s) => (s ? String(s).trim().toLowerCase().replace(/\s+/g, '') : '');
  const targetShow = normalizeShowtime(showtime);

  // Build seat->categoryId map from dynamic seat rows
  const seatToCatId = new Map();
  rows.forEach((r) => {
    for (let i = 1; i <= r.seats; i++) {
      seatToCatId.set(`${r.row}${i}`, r.categoryId);
    }
  });

  // Track sold count per category from persisted bookings/tickets if provided
  const soldSeatsSet = new Set(Array.from(soldSeats).map((s) => String(s).trim().toUpperCase()));
  const heldSeatsSet = new Set(Array.from(activeHeldSeats).map((s) => String(s).trim().toUpperCase()));

  const confirmedFromRecords = new Map(); // catId -> count
  if (Array.isArray(tickets) && tickets.length > 0) {
    tickets.forEach((t) => {
      if (!t || t.status === 'cancelled' || t.status === 'refunded') return;
      if (normalizeEventKey(t.event_id) !== targetEventNorm) return;
      if (targetShow && t.events?.start_time && normalizeShowtime(t.events.start_time) !== targetShow) return;

      if (t.seat) {
        soldSeatsSet.add(String(t.seat).trim().toUpperCase());
      } else {
        const matched = matchTicketCategory(categories, t.ticket_type);
        if (matched) {
          confirmedFromRecords.set(matched.id, (confirmedFromRecords.get(matched.id) || 0) + (Number(t.quantity) || 1));
        }
      }
    });
  } else if (Array.isArray(bookings) && bookings.length > 0) {
    bookings.forEach((b) => {
      if (!b || b.booking_status === 'cancelled' || b.booking_status === 'refunded') return;
      if (normalizeEventKey(b.event_id) !== targetEventNorm) return;
      if (targetShow && b.showtime && normalizeShowtime(b.showtime) !== targetShow) return;

      if (b.seats) {
        const list = Array.isArray(b.seats) ? b.seats : String(b.seats).split(',');
        list.forEach((s) => s && soldSeatsSet.add(String(s).trim().toUpperCase()));
      } else {
        const matched = matchTicketCategory(categories, b.ticket_category || b.ticket_type);
        if (matched) {
          confirmedFromRecords.set(matched.id, (confirmedFromRecords.get(matched.id) || 0) + (Number(b.quantity) || 1));
        }
      }
    });
  }

  // Count seated sold/held seats per category
  const seatedSoldByCat = new Map();
  const seatedHeldByCat = new Map();

  soldSeatsSet.forEach((seatId) => {
    const catId = seatToCatId.get(seatId);
    if (catId) {
      seatedSoldByCat.set(catId, (seatedSoldByCat.get(catId) || 0) + 1);
    }
  });

  heldSeatsSet.forEach((seatId) => {
    if (soldSeatsSet.has(seatId)) return;
    const catId = seatToCatId.get(seatId);
    if (catId) {
      seatedHeldByCat.set(catId, (seatedHeldByCat.get(catId) || 0) + 1);
    }
  });

  return categories.map((cat) => {
    const recordSold = Math.max(
      cat.sold_quantity || 0,
      (seatedSoldByCat.get(cat.id) || 0) + (confirmedFromRecords.get(cat.id) || 0)
    );
    const activeHeld = seatedHeldByCat.get(cat.id) || 0;
    const adminBlocked = cat.admin_blocked || 0;
    const capacity = cat.capacity;

    const totalOccupied = recordSold + adminBlocked + activeHeld;
    const remainingAvailable = Math.max(0, capacity - totalOccupied);

    const isCategoryStatusSoldOut = cat.status === 'sold_out';
    const isInactive = cat.status === 'inactive' || cat.status === 'disabled';
    const permanentlySoldOut = !isInactive && (isCategoryStatusSoldOut || recordSold + adminBlocked >= capacity);
    const temporarilyHeldOnly = !isInactive && !permanentlySoldOut && remainingAvailable === 0 && activeHeld > 0;
    const isPurchasable = !isInactive && !permanentlySoldOut && !temporarilyHeldOnly && remainingAvailable > 0;

    return {
      ...cat,
      confirmedSold: recordSold,
      adminBlocked,
      activeHeld,
      remainingAvailable,
      permanentlySoldOut,
      temporarilyHeldOnly,
      isPurchasable,
      availabilityLabel: isInactive
        ? 'UNAVAILABLE'
        : permanentlySoldOut
          ? 'SOLD OUT'
          : temporarilyHeldOnly
            ? 'TEMPORARILY HELD'
            : `${remainingAvailable} available`,
    };
  });
}

/**
 * Evaluates full lifecycle status, expiry, sales window, sold-out state, and lowest purchasable price
 * in Asia/Dubai (UTC+04:00) using server/authoritative time.
 */
export function evaluateEventAvailability(event, options = {}) {
  if (!event) {
    return {
      isBookable: false,
      isPastOrEnded: true,
      isSoldOut: false,
      isAllTemporarilyHeld: false,
      isCancelled: false,
      isDraft: false,
      reasonCode: 'NOT_FOUND',
      statusBadge: 'UNAVAILABLE',
      lifecycleStatus: 'Unavailable',
      message: 'Event could not be found.',
      categories: [],
      lowestPurchasablePrice: 0,
      requiresScheduleConfirmation: false,
    };
  }

  const nowMs = options.nowMs ?? Date.now();
  const rawStatus = String(event.status || 'published').toLowerCase();

  // Check if ongoing cinema catalog film lacking an explicit fixed end cutoff
  const isCatalogMovie = ONGOING_CINEMA_IDS.has(event.id) || ONGOING_CINEMA_IDS.has(`movie-${event.slug}`);
  const isOngoingCinema =
    event.schedule_type === 'ongoing_cinema' ||
    (isCatalogMovie && event.schedule_type !== 'fixed_date' && !event.sales_end_at && !event.event_end_at);

  // Flag missing schedule verification (QA #21)
  const requiresScheduleConfirmation = Boolean(
    isOngoingCinema || !event.organizer_verified
  );

  // Parse authoritative timestamps in Asia/Dubai
  const eventDateRaw = event.event_date || event.releaseDate;
  const startTimeRaw = event.start_time || '07:30 PM';
  const endTimeRaw = event.end_time || null;

  const eventStartDateObj = parseUaeDateTime(eventDateRaw, startTimeRaw);
  const eventEndDateObj = event.event_end_at
    ? parseUaeDateTime(event.event_end_at)
    : parseUaeDateTime(eventDateRaw, endTimeRaw || startTimeRaw || '23:59');

  const salesStartObj = event.sales_start_at ? parseUaeDateTime(event.sales_start_at) : null;
  const salesEndObj = event.sales_end_at ? parseUaeDateTime(event.sales_end_at) : null;

  // Inventory per category
  const categoryStats = computeCategoryInventory(event, options);
  const activeCategories = categoryStats.filter((c) => c.status !== 'inactive');

  const totalCapacity = activeCategories.reduce((sum, c) => sum + c.capacity, 0);
  const totalConfirmedSold = activeCategories.reduce((sum, c) => sum + c.confirmedSold, 0);
  const totalAdminBlocked = activeCategories.reduce((sum, c) => sum + c.adminBlocked, 0);
  const totalActiveHeld = activeCategories.reduce((sum, c) => sum + c.activeHeld, 0);
  const totalRemaining = activeCategories.reduce((sum, c) => sum + c.remainingAvailable, 0);

  // Determine lowest currently purchasable ticket category price (QA #24)
  const purchasableCats = activeCategories.filter((c) => c.isPurchasable);
  const lowestPurchasablePrice =
    purchasableCats.length > 0
      ? Math.min(...purchasableCats.map((c) => c.price))
      : activeCategories.length > 0
        ? Math.min(...activeCategories.map((c) => c.price))
        : Number(event.starting_price || event.startingPrice || 120);

  // Status determination
  const isDraft = ['draft', 'unpublished', 'private', 'deleted', 'hidden', 'archived'].includes(rawStatus);
  const isCancelled = rawStatus === 'cancelled';

  // Expiry determination (QA #22):
  // An event is ended if explicitly marked 'completed'/'expired', OR sales_end_at <= nowMs,
  // OR if non-ongoing-cinema and eventEndDateObj < nowMs.
  const isExplicitlyCompleted = rawStatus === 'completed' || rawStatus === 'expired';
  const isSalesClosedByCutoff = rawStatus === 'sales_closed' || rawStatus === 'closed' || Boolean(salesEndObj && salesEndObj.getTime() <= nowMs);
  const isPastBySchedule = Boolean(
    !isOngoingCinema &&
    eventEndDateObj &&
    eventEndDateObj.getTime() <= nowMs
  );
  const isSalesNotStarted = Boolean(salesStartObj && salesStartObj.getTime() > nowMs);

  const isPastOrEnded = isExplicitlyCompleted || isPastBySchedule;
  const isSoldOut =
    !isCancelled &&
    !isPastOrEnded &&
    (rawStatus === 'sold_out' ||
      (activeCategories.length > 0 && activeCategories.every((c) => c.permanentlySoldOut)) ||
      (totalCapacity > 0 && totalConfirmedSold + totalAdminBlocked >= totalCapacity));

  const isAllTemporarilyHeld =
    !isCancelled &&
    !isPastOrEnded &&
    !isSoldOut &&
    totalRemaining === 0 &&
    totalActiveHeld > 0;

  let reasonCode = 'OPEN';
  let statusBadge = null;
  let lifecycleStatus = 'Sales Open';
  let message = null;

  if (isDraft) {
    reasonCode = 'UNPUBLISHED';
    statusBadge = rawStatus.toUpperCase();
    lifecycleStatus = rawStatus === 'archived' ? 'Archived' : 'Draft';
    message = 'This event is not currently published.';
  } else if (isCancelled) {
    reasonCode = 'EVENT_CANCELLED';
    statusBadge = 'CANCELLED';
    lifecycleStatus = 'Cancelled';
    message = 'This event has been cancelled.';
  } else if (isPastOrEnded) {
    reasonCode = 'EVENT_ENDED';
    statusBadge = 'EVENT ENDED';
    lifecycleStatus = 'Completed';
    message = 'This event has already ended and tickets are no longer available for booking.';
  } else if (isSalesClosedByCutoff) {
    reasonCode = 'SALES_CLOSED';
    statusBadge = 'SALES CLOSED';
    lifecycleStatus = 'Sales Closed';
    message = salesEndObj
      ? `Ticket sales closed on ${formatGstDateTime(salesEndObj)} GST.`
      : 'Ticket sales are currently closed for this event.';
  } else if (isSalesNotStarted) {
    reasonCode = 'SALES_NOT_STARTED';
    statusBadge = 'COMING SOON';
    lifecycleStatus = 'Upcoming';
    message = `Ticket sales open on ${formatGstDateTime(salesStartObj)} GST.`;
  } else if (isSoldOut) {
    reasonCode = 'SOLD_OUT';
    statusBadge = 'SOLD OUT';
    lifecycleStatus = 'Sold Out';
    message = 'All tickets for this event are officially sold out.';
  } else if (isAllTemporarilyHeld) {
    reasonCode = 'TEMPORARILY_HELD';
    statusBadge = 'TEMPORARILY HELD';
    lifecycleStatus = 'Sales Open';
    message =
      'All remaining seats are temporarily held in active customer checkouts. Uncompleted reservations automatically release after 10 minutes.';
  }

  const isBookable = reasonCode === 'OPEN';
  const configuredMaxBooking = parseInt(event.max_tickets_per_booking, 10);
  const maxTicketsPerBooking = Number.isFinite(configuredMaxBooking) && configuredMaxBooking > 0
    ? configuredMaxBooking
    : 8;
  const configuredMaxCustomer = parseInt(event.max_tickets_per_customer, 10);
  const maxTicketsPerCustomer = Number.isFinite(configuredMaxCustomer) && configuredMaxCustomer > 0
    ? configuredMaxCustomer
    : null;

  return {
    isBookable,
    isPastOrEnded,
    isSalesClosed: isSalesClosedByCutoff,
    isSalesNotStarted,
    isSoldOut,
    isAllTemporarilyHeld,
    isCancelled,
    isDraft,
    isOngoingCinema,
    requiresScheduleConfirmation,
    reasonCode,
    statusBadge,
    lifecycleStatus,
    message,
    maxTicketsPerBooking,
    maxTicketsPerCustomer,
    eventStartMs: eventStartDateObj ? eventStartDateObj.getTime() : null,
    eventEndMs: eventEndDateObj ? eventEndDateObj.getTime() : null,
    salesStartMs: salesStartObj ? salesStartObj.getTime() : null,
    salesEndMs: salesEndObj ? salesEndObj.getTime() : null,
    totalCapacity,
    totalConfirmedSold,
    totalAdminBlocked,
    totalActiveHeld,
    totalRemaining,
    categories: categoryStats,
    lowestPurchasablePrice,
  };
}

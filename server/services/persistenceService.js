import fs from 'fs';
import path from 'path';
import { dummyMovies } from '../../src/data/dummyMovies.js';
import { VERIFIED_UAE_VENUES } from '../../src/data/verifiedVenues.js';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_FILE = path.join(DATA_DIR, 'store.json');

// Initial Venues synced from verified UAE venue metadata
const defaultVenues = VERIFIED_UAE_VENUES.map((v) => ({
  ...v,
  created_at: '2026-01-10T08:00:00.000Z'
}));

// Initial Categories
const defaultCategories = [
  {
    id: 'cat-movies',
    name: 'Movies',
    slug: 'movies',
    description: 'Exclusive blockbuster screenings, IMAX laser & VIP cinema experiences',
    icon: 'Film',
    display_order: 1,
    status: 'active',
    created_at: '2026-01-10T08:00:00.000Z'
  },
  {
    id: 'cat-concerts',
    name: 'Live In Rhythm',
    slug: 'live-in-rhythm',
    description: 'Electrifying concerts, symphony performances & acoustic festival nights',
    icon: 'Music',
    display_order: 2,
    status: 'active',
    created_at: '2026-01-10T08:00:00.000Z'
  },
  {
    id: 'cat-comedy',
    name: 'The Laugh Lounge',
    slug: 'the-laugh-lounge',
    description: 'Hilarious stand-up specials, international headliners & comedy clubs',
    icon: 'Smile',
    display_order: 3,
    status: 'active',
    created_at: '2026-01-10T08:00:00.000Z'
  },
  {
    id: 'cat-theatre',
    name: 'Theatre & Plays',
    slug: 'theatre-and-plays',
    description: 'Acclaimed broadway touring productions, classical drama & stage plays',
    icon: 'Theater',
    display_order: 4,
    status: 'active',
    created_at: '2026-01-10T08:00:00.000Z'
  },
  {
    id: 'cat-experiences',
    name: 'Experiences & Attractions',
    slug: 'experiences-and-attractions',
    description: 'Curated luxury adventures, theme park admissions & iconic city tours',
    icon: 'Compass',
    display_order: 5,
    status: 'active',
    created_at: '2026-01-10T08:00:00.000Z'
  },
  {
    id: 'cat-outdoor',
    name: 'Beyond The Walls',
    slug: 'beyond-the-walls',
    description: 'Rooftop cinema under the stars, desert safaris & open-air spectacles',
    icon: 'Sun',
    display_order: 6,
    status: 'active',
    created_at: '2026-01-10T08:00:00.000Z'
  }
];

// Initial Promo Codes
const defaultPromoCodes = [
  {
    id: 'promo-welcome10',
    code: 'WELCOME10',
    description: '10% Welcome discount on all premier event tickets',
    discount_type: 'percentage', // 'percentage' | 'fixed'
    discount_value: 10,
    min_order_amount: 100,
    max_discount: 60,
    usage_limit: 500,
    per_customer_limit: 1,
    uses_count: 0,
    valid_from: '2026-01-01',
    valid_until: '2026-12-31',
    status: 'active',
    applicable_events: ['all'],
    created_at: '2026-01-10T08:00:00.000Z'
  },
  {
    id: 'promo-mahal50',
    code: 'MAHAL50',
    description: 'AED 50 Flat Discount for VIP & Premium Reservations',
    discount_type: 'fixed',
    discount_value: 50,
    min_order_amount: 250,
    max_discount: 50,
    usage_limit: 100,
    per_customer_limit: 2,
    uses_count: 0,
    valid_from: '2026-01-01',
    valid_until: '2026-12-31',
    status: 'active',
    applicable_events: ['all'],
    created_at: '2026-01-10T08:00:00.000Z'
  },
  {
    id: 'promo-vippass20',
    code: 'VIPPASS20',
    description: '20% Off Royal Tier & Diamond Seating',
    discount_type: 'percentage',
    discount_value: 20,
    min_order_amount: 350,
    max_discount: 120,
    usage_limit: 50,
    per_customer_limit: 1,
    uses_count: 0,
    valid_from: '2026-01-01',
    valid_until: '2026-12-31',
    status: 'active',
    applicable_events: ['all'],
    created_at: '2026-01-10T08:00:00.000Z'
  }
];

// Initial Events from dummyMovies with structured ticket types
function buildInitialEvents() {
  return dummyMovies.map((m) => ({
    id: m.id,
    event_name: m.title,
    slug: m.slug,
    event_image: m.image,
    backdrop_image: m.backdrop,
    category: m.category || 'Movies',
    venue_name: m.venue,
    city: m.city || 'Dubai',
    event_date: m.releaseDate,
    schedule_type: 'ongoing_cinema',
    organizer_verified: false, // Flagged for owner schedule confirmation
    start_time: '07:30 PM',
    end_time: '10:00 PM',
    doors_open: '07:00 PM',
    description: m.shortDescription,
    short_description: m.shortDescription,
    age_restriction: m.certificate || 'PG-13',
    language: m.language || 'English',
    duration: m.runtime || '2h 15m',
    organizer: 'Ticket Mahal Live Entertainment',
    starting_price: Number(m.startingPrice) || 120,
    currency: m.currency || 'AED',
    vat_inclusive: false,
    vat_rate: 0.05,
    service_fee: 0,
    entry_instructions: 'Present your valid digital QR E-Ticket upon arrival at the cinema entrance.',
    terms_and_conditions: 'Tickets are valid only for the specified screening date and showtime. Subject to Ticket Mahal Terms & Conditions and Refund Policy.',
    status: 'published',
    featured: m.badge === 'BLOCKBUSTER' || m.demandStatus === 'MOST BOOKED',
    created_at: '2026-01-10T08:00:00.000Z',
    ticket_types: [
      { id: `${m.id}-std`, name: 'Standard Admission', price: Number(m.startingPrice) || 120, capacity: 60, sold_quantity: 0, status: 'active', section: 'Main Hall' },
      { id: `${m.id}-prem`, name: 'Premium Tier', price: (Number(m.startingPrice) || 120) + 40, capacity: 40, sold_quantity: 0, status: 'active', section: 'Balcony' },
      { id: `${m.id}-vip`, name: 'VIP Royal Box', price: (Number(m.startingPrice) || 120) + 100, capacity: 20, sold_quantity: 0, status: 'active', section: 'Royal Box' }
    ]
  }));
}

// Memory store
const store = {
  bookings: [],
  tickets: [],
  activities: [],
  carts: [],
  seatHolds: [],
  staff: [],
  emailLogs: [],
  emailOutbox: [],
  checkIns: [],
  blockedSeats: {},
  events: buildInitialEvents(),
  venues: [...defaultVenues],
  categories: [...defaultCategories],
  promoCodes: [...defaultPromoCodes]
};

// Load existing data from store.json and enrich missing coordinates/tax defaults
try {
  if (fs.existsSync(STORE_FILE)) {
    const raw = fs.readFileSync(STORE_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed.bookings)) store.bookings = parsed.bookings;
    if (Array.isArray(parsed.tickets)) store.tickets = parsed.tickets;
    if (Array.isArray(parsed.activities)) store.activities = parsed.activities;
    if (Array.isArray(parsed.carts)) store.carts = parsed.carts;
    if (Array.isArray(parsed.seatHolds)) store.seatHolds = parsed.seatHolds;
    if (Array.isArray(parsed.staff)) store.staff = parsed.staff;
    if (Array.isArray(parsed.emailLogs)) store.emailLogs = parsed.emailLogs;
    if (Array.isArray(parsed.emailOutbox)) store.emailOutbox = parsed.emailOutbox;
    if (Array.isArray(parsed.checkIns)) store.checkIns = parsed.checkIns;
    if (parsed.blockedSeats && typeof parsed.blockedSeats === 'object' && !Array.isArray(parsed.blockedSeats)) {
      store.blockedSeats = parsed.blockedSeats;
    }
    if (Array.isArray(parsed.events) && parsed.events.length > 0) {
      store.events = parsed.events.map((ev) => ({
        vat_inclusive: false,
        vat_rate: 0.05,
        service_fee: 0,
        ...ev
      }));
    }
    if (Array.isArray(parsed.venues) && parsed.venues.length > 0) {
      store.venues = parsed.venues.map((v) => {
        const def = defaultVenues.find((dv) => dv.id === v.id || dv.name?.toLowerCase() === v.name?.toLowerCase());
        return def
          ? {
              ...def,
              ...v,
              latitude: v.latitude ?? def.latitude,
              longitude: v.longitude ?? def.longitude,
              address: v.address || def.address,
              map_url: v.map_url && !v.map_url.includes('maps.google.com/?q=') ? v.map_url : def.map_url
            }
          : v;
      });
    }
    if (Array.isArray(parsed.categories) && parsed.categories.length > 0) store.categories = parsed.categories;
    if (Array.isArray(parsed.promoCodes) && parsed.promoCodes.length > 0) store.promoCodes = parsed.promoCodes;
  }
} catch (err) {
  console.warn('[PersistenceService] Error loading store.json:', err.message);
}

function persistToDisk() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STORE_FILE, JSON.stringify(store, null, 2), 'utf8');
  } catch (err) {
    // Ephemeral runtime fallback
  }
}

// --- BOOKINGS & TICKETS ---
export function saveBookingToStore(booking, tickets = []) {
  if (!booking || !booking.booking_number) return;

  const bIdx = store.bookings.findIndex(b => b.booking_number === booking.booking_number);
  if (bIdx !== -1) {
    store.bookings[bIdx] = { ...store.bookings[bIdx], ...booking };
  } else {
    store.bookings.unshift(booking);
  }

  if (Array.isArray(tickets)) {
    tickets.forEach(t => {
      const tIdx = store.tickets.findIndex(existing => existing.ticket_number === t.ticket_number);
      if (tIdx !== -1) {
        store.tickets[tIdx] = { ...store.tickets[tIdx], ...t };
      } else {
        store.tickets.unshift(t);
      }
    });
  }

  persistToDisk();
}

export function getAllBookingsFromStore() {
  return [...store.bookings];
}

export function getAllTicketsFromStore() {
  return [...store.tickets];
}

export function getBookingFromStore(lookup) {
  if (!lookup) return null;
  return store.bookings.find(b => 
    b.booking_number === lookup || 
    b.id === lookup || 
    b.access_token === lookup || 
    b.access_token_hash === lookup
  ) || null;
}

export function updateBookingStatusInStore(bookingNumber, newStatus) {
  const b = store.bookings.find(item => item.booking_number === bookingNumber);
  if (b) {
    b.booking_status = newStatus;
    if (newStatus === 'cancelled') {
      store.tickets.forEach(t => {
        if (t.booking_reference === bookingNumber) t.status = 'cancelled';
      });
    }
    persistToDisk();
    return b;
  }
  return null;
}

export function updateTicketStatusInStore(ticketNumber, newStatus, usedAt = null) {
  const t = store.tickets.find(item => item.ticket_number === ticketNumber);
  if (t) {
    t.status = newStatus;
    if (newStatus === 'used' || newStatus === 'checked_in') {
      t.used_at = usedAt || new Date().toISOString();
      t.checked_in_at = t.used_at;
    }
    persistToDisk();
    return t;
  }
  return null;
}

// --- ACTIVITIES ---
export function recordActivityToStore(activity) {
  if (!activity) return;
  store.activities.unshift(activity);
  if (store.activities.length > 300) store.activities.pop();
  persistToDisk();
}

export function getAllActivitiesFromStore() {
  return [...store.activities];
}

// --- EVENTS ---
export function getAllEventsFromStore() {
  return [...store.events];
}

export function getEventFromStore(idOrSlug) {
  if (!idOrSlug) return null;
  return store.events.find(e => e.id === idOrSlug || e.slug === idOrSlug) || null;
}

export function saveEventToStore(eventData, ticketTypes = []) {
  if (!eventData) return null;
  const id = eventData.id || `event-${Date.now()}`;
  const slug = eventData.slug || (eventData.event_name ? eventData.event_name.toLowerCase().replace(/[^a-z0-9]+/g, '-') : id);

  const mergedEvent = {
    ...eventData,
    id,
    slug,
    ticket_types: Array.isArray(ticketTypes) && ticketTypes.length > 0 
      ? ticketTypes 
      : eventData.ticket_types || [
          { id: `${id}-std`, name: 'Standard', price: eventData.starting_price || 120, capacity: 100, sold_quantity: 0, status: 'active' }
        ],
    updated_at: new Date().toISOString()
  };

  const idx = store.events.findIndex(e => e.id === id || e.slug === slug);
  if (idx !== -1) {
    store.events[idx] = { ...store.events[idx], ...mergedEvent };
  } else {
    store.events.unshift({ ...mergedEvent, created_at: new Date().toISOString() });
  }

  persistToDisk();
  return mergedEvent;
}

export function deleteEventFromStore(id) {
  const idx = store.events.findIndex(e => e.id === id || e.slug === id);
  if (idx !== -1) {
    const deleted = store.events.splice(idx, 1)[0];
    persistToDisk();
    return deleted;
  }
  return null;
}

// --- VENUES ---
export function getAllVenuesFromStore() {
  return [...store.venues];
}

export function saveVenueToStore(venueData) {
  if (!venueData || !venueData.name) return null;
  const id = venueData.id || `venue-${Date.now()}`;
  const venue = {
    ...venueData,
    id,
    status: venueData.status || 'active',
    updated_at: new Date().toISOString()
  };

  const idx = store.venues.findIndex(v => v.id === id);
  if (idx !== -1) {
    store.venues[idx] = { ...store.venues[idx], ...venue };
  } else {
    store.venues.push({ ...venue, created_at: new Date().toISOString() });
  }

  persistToDisk();
  return venue;
}

export function deleteVenueFromStore(id) {
  // Archive instead of hard delete to preserve historical integrity
  const venue = store.venues.find(v => v.id === id);
  if (venue) {
    venue.status = 'archived';
    persistToDisk();
    return venue;
  }
  return null;
}

// --- CATEGORIES ---
export function getAllCategoriesFromStore() {
  return [...store.categories].sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
}

export function saveCategoryToStore(catData) {
  if (!catData || !catData.name) return null;
  const id = catData.id || `cat-${catData.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  const slug = catData.slug || catData.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

  const cat = {
    ...catData,
    id,
    slug,
    status: catData.status || 'active',
    updated_at: new Date().toISOString()
  };

  const idx = store.categories.findIndex(c => c.id === id || c.slug === slug);
  if (idx !== -1) {
    store.categories[idx] = { ...store.categories[idx], ...cat };
  } else {
    store.categories.push({ ...cat, created_at: new Date().toISOString() });
  }

  persistToDisk();
  return cat;
}

export function deleteCategoryFromStore(id) {
  const cat = store.categories.find(c => c.id === id || c.slug === id);
  if (cat) {
    cat.status = 'inactive';
    persistToDisk();
    return cat;
  }
  return null;
}

// --- PROMO CODES ---
export function getAllPromoCodesFromStore() {
  return [...store.promoCodes];
}

export function getPromoCodeFromStore(code) {
  if (!code) return null;
  const clean = code.trim().toUpperCase();
  return store.promoCodes.find(p => p.code === clean) || null;
}

export function savePromoCodeToStore(promoData) {
  if (!promoData || !promoData.code) return null;
  const code = promoData.code.trim().toUpperCase();
  const id = promoData.id || `promo-${Date.now()}`;

  const promo = {
    ...promoData,
    id,
    code,
    uses_count: Number(promoData.uses_count) || 0,
    status: promoData.status || 'active',
    updated_at: new Date().toISOString()
  };

  const idx = store.promoCodes.findIndex(p => p.id === id || p.code === code);
  if (idx !== -1) {
    store.promoCodes[idx] = { ...store.promoCodes[idx], ...promo };
  } else {
    store.promoCodes.unshift({ ...promo, created_at: new Date().toISOString() });
  }

  persistToDisk();
  return promo;
}

export function deletePromoCodeFromStore(id) {
  const promo = store.promoCodes.find(p => p.id === id);
  if (promo) {
    promo.status = 'inactive';
    persistToDisk();
    return promo;
  }
  return null;
}

export function recordPromoUsage(code, orderAmount = 0) {
  const promo = getPromoCodeFromStore(code);
  if (promo) {
    promo.uses_count = (Number(promo.uses_count) || 0) + 1;
    persistToDisk();
  }
}

export function getBookingByIdempotencyKey(idempotencyKey) {
  if (!idempotencyKey) return null;
  const booking = store.bookings.find((b) => b.idempotency_key === idempotencyKey) || null;
  if (!booking) return null;
  const tickets = store.tickets.filter((t) => t.booking_reference === booking.booking_number);
  return { booking, tickets };
}

// --- PERSISTENT CARTS & SEAT HOLDS (QA #33 & #34) ---
export function getAllCartsFromStore() {
  return [...store.carts];
}

export function getCartFromStore(cartId) {
  if (!cartId) return null;
  return store.carts.find((c) => c.id === cartId) || null;
}

export function getActiveCartsByUserFromStore(userId, nowMs = Date.now()) {
  if (!userId) return [];
  return store.carts
    .filter((c) => c.user_id === userId && c.status === 'active' && new Date(c.expires_at).getTime() > nowMs)
    .sort((a, b) => new Date(b.updated_at || b.created_at).getTime() - new Date(a.updated_at || a.created_at).getTime());
}

export function saveCartToStore(cartRecord) {
  if (!cartRecord || !cartRecord.id) return null;
  const nowIso = new Date().toISOString();
  const next = {
    ...cartRecord,
    updated_at: nowIso,
    created_at: cartRecord.created_at || nowIso
  };
  const idx = store.carts.findIndex((c) => c.id === cartRecord.id);
  if (idx !== -1) {
    store.carts[idx] = { ...store.carts[idx], ...next };
  } else {
    store.carts.unshift(next);
    if (store.carts.length > 500) store.carts.pop();
  }
  persistToDisk();
  return store.carts.find((c) => c.id === cartRecord.id);
}

export function getAllSeatHoldsFromStore() {
  return [...store.seatHolds];
}

export function getActiveSeatHoldsFromStore(nowMs = Date.now()) {
  let mutated = false;
  for (const h of store.seatHolds) {
    if (h.status === 'active' && new Date(h.expires_at).getTime() <= nowMs) {
      h.status = 'expired';
      h.updated_at = new Date(nowMs).toISOString();
      mutated = true;
    }
  }
  if (mutated) persistToDisk();
  return store.seatHolds.filter((h) => h.status === 'active');
}

export function upsertSeatHoldToStore({
  cartId = null,
  holdReference,
  eventId,
  eventKey,
  sessionId,
  seats = [],
  items = [],
  heldBy = 'guest',
  expiresAt
}) {
  if (!holdReference) return null;
  const nowIso = new Date().toISOString();
  const cleanSeats = Array.from(new Set((seats || []).map((s) => String(s).trim().toUpperCase()).filter(Boolean)));
  const record = {
    holdReference,
    cartId,
    eventId,
    eventKey,
    sessionId,
    seats: cleanSeats,
    items: Array.isArray(items) ? items : [],
    heldBy,
    status: 'active',
    expires_at: expiresAt,
    created_at: nowIso,
    updated_at: nowIso
  };

  const idx = store.seatHolds.findIndex((h) => h.holdReference === holdReference || (cartId && h.cartId === cartId && h.status === 'active'));
  if (idx !== -1) {
    store.seatHolds[idx] = { ...store.seatHolds[idx], ...record, created_at: store.seatHolds[idx].created_at };
  } else {
    store.seatHolds.unshift(record);
    if (store.seatHolds.length > 1000) store.seatHolds.pop();
  }
  persistToDisk();
  return record;
}

export function releaseSeatHoldInStore({ holdReference, cartId, nextStatus = 'released' }) {
  let updated = false;
  const nowIso = new Date().toISOString();
  for (const h of store.seatHolds) {
    if (h.status === 'active' && ((holdReference && h.holdReference === holdReference) || (cartId && h.cartId === cartId))) {
      h.status = nextStatus;
      h.updated_at = nowIso;
      updated = true;
    }
  }
  if (updated) persistToDisk();
  return updated;
}

export function expireStaleCartsAndHoldsInStore(nowMs = Date.now()) {
  const nowIso = new Date(nowMs).toISOString();
  const expiredCarts = [];
  let mutated = false;

  for (const c of store.carts) {
    if (c.status === 'active' && new Date(c.expires_at).getTime() <= nowMs) {
      c.status = 'expired';
      c.updated_at = nowIso;
      expiredCarts.push({ ...c });
      mutated = true;
    }
  }
  for (const h of store.seatHolds) {
    if (h.status === 'active' && new Date(h.expires_at).getTime() <= nowMs) {
      h.status = 'expired';
      h.updated_at = nowIso;
      mutated = true;
    }
  }
  if (mutated) persistToDisk();
  return expiredCarts;
}

// --- STAFF & RBAC ---
export function getAllStaffMembersFromStore() {
  return [...store.staff];
}

export function getStaffMemberByEmailOrId(email = null, userId = null) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  return store.staff.find(
    (s) =>
      (userId && (s.user_id === userId || s.id === userId)) ||
      (cleanEmail && String(s.email || '').trim().toLowerCase() === cleanEmail)
  ) || null;
}

export function upsertStaffMemberToStore(staffData) {
  if (!staffData || (!staffData.email && !staffData.user_id && !staffData.id)) return null;
  const cleanEmail = String(staffData.email || '').trim().toLowerCase();
  const id = staffData.id || `staff-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const nowIso = new Date().toISOString();

  const idx = store.staff.findIndex(
    (s) =>
      s.id === id ||
      (staffData.user_id && s.user_id === staffData.user_id) ||
      (cleanEmail && String(s.email || '').trim().toLowerCase() === cleanEmail)
  );

  if (idx !== -1) {
    store.staff[idx] = {
      ...store.staff[idx],
      ...staffData,
      email: cleanEmail || store.staff[idx].email,
      updated_at: nowIso,
    };
    persistToDisk();
    return store.staff[idx];
  }

  const created = {
    id,
    ...staffData,
    email: cleanEmail,
    status: staffData.is_disabled ? 'disabled' : (staffData.status || 'active'),
    is_disabled: Boolean(staffData.is_disabled || staffData.status === 'disabled'),
    assigned_events: Array.isArray(staffData.assigned_events) ? staffData.assigned_events : [],
    custom_permissions: Array.isArray(staffData.custom_permissions) ? staffData.custom_permissions : [],
    revoked_permissions: Array.isArray(staffData.revoked_permissions) ? staffData.revoked_permissions : [],
    created_at: staffData.created_at || nowIso,
    updated_at: nowIso,
  };
  store.staff.unshift(created);
  persistToDisk();
  return created;
}

export function deleteStaffMemberFromStore(idOrEmail) {
  const clean = String(idOrEmail || '').trim().toLowerCase();
  const idx = store.staff.findIndex((s) => s.id === idOrEmail || String(s.email || '').toLowerCase() === clean);
  if (idx !== -1) {
    const removed = store.staff.splice(idx, 1)[0];
    persistToDisk();
    return removed;
  }
  return null;
}

// --- EMAIL DELIVERY AUDIT LOGS ---
export function getAllEmailLogsFromStore() {
  return [...store.emailLogs];
}

export function recordEmailLogToStore(entry) {
  if (!entry) return null;
  const record = {
    id: entry.id || `eml-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    created_at: entry.created_at || new Date().toISOString(),
    ...entry,
  };
  store.emailLogs.unshift(record);
  if (store.emailLogs.length > 500) store.emailLogs.pop();
  persistToDisk();
  return record;
}

export function updateEmailLogStatusInStore(providerMessageId, nextStatus, { failureReason = null, eventType = null } = {}) {
  if (!providerMessageId) return null;
  const nowIso = new Date().toISOString();
  let updated = null;
  for (const log of store.emailLogs) {
    if (log.resend_message_id === providerMessageId || log.provider_message_id === providerMessageId) {
      log.status = nextStatus;
      log.updated_at = nowIso;
      if (eventType) log.last_webhook_event = eventType;
      if (nextStatus === 'delivered') log.delivered_at = nowIso;
      if (nextStatus === 'bounced' || nextStatus === 'failed') {
        log.bounced_at = nowIso;
        if (failureReason) log.failure_reason = failureReason;
      }
      updated = log;
    }
  }
  if (updated) persistToDisk();
  return updated;
}

// --- CHECK-IN AUDIT RECORDS ---
export function getAllCheckInsFromStore() {
  return [...store.checkIns];
}

export function recordCheckInToStore(entry) {
  if (!entry) return null;
  const record = {
    id: entry.id || `chk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    checked_in_at: entry.checked_in_at || new Date().toISOString(),
    ...entry,
  };
  store.checkIns.unshift(record);
  if (store.checkIns.length > 1000) store.checkIns.pop();
  persistToDisk();
  return record;
}

// --- ADMIN ASSIGNED SEAT BLOCKING ---
function normalizeBlockedEventKey(eventKey) {
  return String(eventKey || '')
    .trim()
    .toLowerCase()
    .replace(/^movie-/, '')
    .replace(/[^a-z0-9]/g, '');
}

function normalizeBlockedSeatKey(eventKey, sessionId = 'default') {
  return `${normalizeBlockedEventKey(eventKey)}::${String(sessionId || 'default').toLowerCase().replace(/\s+/g, '')}`;
}

export function getBlockedSeatsForSession(eventKey, sessionId = 'default') {
  const key = normalizeBlockedSeatKey(eventKey, sessionId);
  const exact = store.blockedSeats?.[key];
  if (Array.isArray(exact)) return [...exact];
  // Also allow matching any normalized showtime fallback
  const fallbackKey = `${normalizeBlockedEventKey(eventKey)}::all`;
  const all = store.blockedSeats?.[fallbackKey];
  return Array.isArray(all) ? [...all] : [];
}

export function setBlockedSeatsForSession(eventKey, sessionId = 'default', seats = [], actor = 'Admin') {
  if (!store.blockedSeats || typeof store.blockedSeats !== 'object') {
    store.blockedSeats = {};
  }
  const key = normalizeBlockedSeatKey(eventKey, sessionId);
  const cleanSeats = Array.from(new Set((seats || []).map((s) => String(s || '').trim().toUpperCase()).filter(Boolean)));
  store.blockedSeats[key] = cleanSeats;
  store.blockedSeats[`${key}__meta`] = { updated_at: new Date().toISOString(), updated_by: actor };
  persistToDisk();
  return cleanSeats;
}

// --- DURABLE TRANSACTIONAL EMAIL OUTBOX (QA #65) ---
export function getAllEmailOutboxFromStore() {
  if (!Array.isArray(store.emailOutbox)) store.emailOutbox = [];
  return [...store.emailOutbox];
}

export function getEmailOutboxByIdempotencyKey(idempotencyKey) {
  if (!idempotencyKey || !Array.isArray(store.emailOutbox)) return null;
  return store.emailOutbox.find((item) => item.idempotency_key === idempotencyKey) || null;
}

export function upsertEmailOutboxItemToStore(item) {
  if (!item?.idempotency_key) return null;
  if (!Array.isArray(store.emailOutbox)) store.emailOutbox = [];
  const nowIso = new Date().toISOString();
  const idx = store.emailOutbox.findIndex((x) => x.idempotency_key === item.idempotency_key);
  if (idx !== -1) {
    store.emailOutbox[idx] = {
      ...store.emailOutbox[idx],
      ...item,
      updated_at: nowIso,
    };
    persistToDisk();
    return store.emailOutbox[idx];
  }
  const created = {
    id: item.id || `out-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    created_at: item.created_at || nowIso,
    updated_at: nowIso,
    attempt_count: 0,
    max_attempts: 4,
    permanent_failure: false,
    ...item,
  };
  store.emailOutbox.unshift(created);
  if (store.emailOutbox.length > 500) store.emailOutbox.pop();
  persistToDisk();
  return created;
}

export function updateEmailOutboxByProviderId(providerMessageId, patch = {}) {
  if (!providerMessageId || !Array.isArray(store.emailOutbox)) return null;
  const nowIso = new Date().toISOString();
  const idx = store.emailOutbox.findIndex((x) => x.provider_message_id === providerMessageId);
  if (idx === -1) return null;
  store.emailOutbox[idx] = {
    ...store.emailOutbox[idx],
    ...patch,
    updated_at: nowIso,
  };
  persistToDisk();
  return store.emailOutbox[idx];
}

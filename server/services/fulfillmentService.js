import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';
import { dummyMovies } from '../../src/data/dummyMovies.js';
import { logActivity, sendOwnerBookingNotification } from './activityService.js';
import {
  saveBookingToStore,
  getEventFromStore,
  saveEventToStore,
  getAllBookingsFromStore,
  getAllTicketsFromStore,
  getBookingFromStore,
  getBookingByIdempotencyKey,
  getActiveSeatHoldsFromStore
} from './persistenceService.js';
import { validateCartForCheckout, markCartCompleted } from './cartService.js';
import {
  validatePromoCodeServer,
  recordConfirmedPromoRedemption,
  withPromoLock
} from './promoService.js';
import {
  confirmSeatsSold,
  getSessionStore,
  getSoldSeatsFromStore,
  getSoldSeatsFromSupabase,
  getActiveHeldSeatsSet,
  withSessionLock,
  normalizeEventId
} from '../../api/seat-hold.js';
import { evaluateEventAvailability } from '../../src/utils/availabilityUtils.js';
import {
  calculateOrderTotals,
  buildSeatRowsForEvent,
  getEventTicketCategories,
  matchTicketCategory,
  formatAed
} from '../../src/utils/pricingUtils.js';
import { formatGstDate, formatGstTime, formatGstDateTime, GST_TIMEZONE } from '../../src/utils/dateUtils.js';
import { enqueueAndDispatchConfirmationEmail, processDueEmailOutbox } from './emailOutboxService.js';
import { resolveProductionAssetUrl } from '../../src/utils/cancellationUtils.js';
import { validateAndNormalizeMobileNumber } from '../../src/utils/phoneUtils.js';
import { normalizeEmailAddress, isValidEmailAddress } from '../../src/utils/emailUtils.js';
import {
  TERMS_VERSION,
  REFUND_POLICY_VERSION,
  TERMS_REQUIRED_ERROR,
  buildEventPolicySummary
} from '../../src/utils/policyConfig.js';

function cleanValidEmail(raw) {
  const s = normalizeEmailAddress(String(raw || ''));
  if (!isValidEmailAddress(s)) return null;
  if (s === 'guest@ticketmahal.ae' || s === 'anonymous' || s === 'noreply@example.com') return null;
  return s;
}

export function getSupabaseClient() {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  try {
    return createClient(url, key);
  } catch (e) {
    console.warn('Supabase client init warning:', e.message);
    return null;
  }
}

export const getSupabaseAdmin = getSupabaseClient;

export const serverTicketRegistry = new Map();
export const serverBookingRegistry = new Map();
export const serverBookingTicketsMap = new Map();

/**
 * Resolves full authoritative event record (including ticket_types, tax settings, schedule)
 */
export async function getAuthoritativeEventRecord(eventId, supabase) {
  const storeEvent = getEventFromStore(eventId);
  if (storeEvent) {
    return storeEvent;
  }

  if (supabase && /^[a-zA-Z0-9_-]+$/.test(String(eventId || ''))) {
    try {
      const { data: bySlug } = await supabase.from('events').select('*, ticket_types(*)').eq('slug', eventId).maybeSingle();
      if (bySlug) return bySlug;

      const { data: byId } = await supabase.from('events').select('*, ticket_types(*)').eq('id', eventId).maybeSingle();
      if (byId) return byId;
    } catch (e) {
      console.warn('Supabase event query notice:', e.message);
    }
  }

  const movie = dummyMovies.find((m) => m.id === eventId || m.slug === eventId);
  if (movie) {
    return {
      id: movie.id,
      event_name: movie.title,
      slug: movie.slug,
      event_image: movie.image,
      venue_name: movie.venue,
      city: movie.city,
      event_date: movie.releaseDate,
      schedule_type: 'ongoing_cinema',
      start_time: '07:30 PM',
      end_time: '10:00 PM',
      category: movie.category || 'Movies',
      starting_price: Number(movie.startingPrice) || 120,
      currency: movie.currency || 'AED',
      vat_inclusive: false,
      vat_rate: 0.05,
      service_fee: 0,
      status: 'published',
      ticket_types: [
        { id: `${movie.id}-std`, name: 'Standard Admission', price: Number(movie.startingPrice) || 120, capacity: 60, sold_quantity: 0, status: 'active', section: 'Main Hall' },
        { id: `${movie.id}-prem`, name: 'Premium Tier', price: (Number(movie.startingPrice) || 120) + 40, capacity: 40, sold_quantity: 0, status: 'active', section: 'Balcony' },
        { id: `${movie.id}-vip`, name: 'VIP Royal Box', price: (Number(movie.startingPrice) || 120) + 100, capacity: 20, sold_quantity: 0, status: 'active', section: 'Royal Box' }
      ]
    };
  }

  return null;
}

export async function getAuthoritativeEventDetails(eventId, supabase) {
  const rec = await getAuthoritativeEventRecord(eventId, supabase);
  if (!rec) return null;
  return {
    id: rec.id,
    title: rec.event_name || rec.title,
    image: rec.event_image || rec.image,
    startingPrice: Number(rec.starting_price ?? rec.startingPrice ?? 120),
    currency: rec.currency || 'AED',
    venue: rec.venue_name || rec.venue || 'Ticket Mahal Main Stage',
    city: rec.city || 'Dubai',
    date: rec.event_date || rec.releaseDate || 'Upcoming Show',
    category: rec.category || 'Events',
    vat_inclusive: Boolean(rec.vat_inclusive),
    vat_rate: Number(rec.vat_rate ?? 0.05),
    service_fee: Number(rec.service_fee ?? 0)
  };
}

export function generateSecureTicketId() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const randomBytes = crypto.randomBytes(6);
  let id = 'TM-';
  for (let i = 0; i < 6; i++) {
    id += chars[randomBytes[i] % chars.length];
  }
  return id;
}

export async function sendConfirmationEmail({ customerEmail, customerName, event, showtime, booking, tickets, paymentMode, guestAccessToken }) {
  const resendApiKey = process.env.RESEND_API_KEY;
  if (!resendApiKey) {
    console.log('[Email Notice] RESEND_API_KEY not configured. Email confirmation skipped safely.');
    return { sent: false, httpStatus: 503, reason: 'RESEND_API_KEY_NOT_SET' };
  }

  const fromAddress = process.env.RESEND_FROM_EMAIL || process.env.FROM_EMAIL || 'Ticket Mahal <tickets@ticketmahal.ae>';
  const toAddress = cleanValidEmail(customerEmail);
  if (!toAddress) {
    return { sent: false, httpStatus: 422, reason: 'INVALID_RECIPIENT', error: 'A valid customer email address is required.' };
  }

  const isDemo = paymentMode === 'demo';
  const subject = isDemo
    ? 'Demo Booking Confirmed — Your E-Tickets Are Ready | Ticket Mahal'
    : 'Booking Confirmed — Your E-Tickets Are Ready | Ticket Mahal';

  const appBaseUrl = (process.env.APP_URL || 'https://ticketmahal.com').replace(/\/+$/, '');
  const ticketAccessUrl = guestAccessToken
    ? `${appBaseUrl}/tickets/access/${guestAccessToken}`
    : `${appBaseUrl}/view-ticket/${booking.booking_number}`;

  const firstName = String(customerName || 'Valued Guest').trim().split(/\s+/)[0] || 'Guest';
  const posterUrl = resolveProductionAssetUrl(event.image || event.event_image);
  const seatsDisplay = tickets.map((t) => t.seat || 'Admission').join(', ');
  const formattedEventDate = formatGstDate(event.date || event.event_date);
  const formattedShowtime = formatGstTime(showtime || event.start_time || '07:30 PM');
  const primaryCategory = booking.ticket_category || tickets[0]?.ticket_type || 'Standard Admission';

  const textBody = [
    isDemo ? 'DEMO BOOKING CONFIRMED — Ticket Mahal (No actual payment was collected)' : 'BOOKING CONFIRMED — Ticket Mahal',
    '',
    `Hello ${firstName},`,
    '',
    `Your reservation #${booking.booking_number} is confirmed.`,
    `Event: ${event.title}`,
    `Date & Time: ${formattedEventDate} at ${formattedShowtime} GST`,
    `Venue: ${event.venue}, ${event.city}`,
    `Ticket Category: ${primaryCategory}`,
    `Seats / Admissions: ${seatsDisplay} (${tickets.length} Ticket(s))`,
    `Ticket IDs: ${tickets.map((t) => `${t.ticket_number}${t.seat ? ` [Seat ${t.seat}]` : ''}`).join(', ')}`,
    '',
    `Subtotal: ${formatAed(booking.subtotal ?? booking.total_amount)}`,
    `Discount${booking.promo_code ? ` (${booking.promo_code})` : ''}: ${Number(booking.discount_amount) > 0 ? `-${formatAed(booking.discount_amount)}` : formatAed(0)}`,
    `Service Fee: ${formatAed(booking.service_fee || 0)}`,
    `VAT: ${formatAed(booking.vat || 0)}`,
    `Total (${booking.currency || 'AED'}): ${formatAed(booking.total_amount)}`,
    `Payment Mode: ${isDemo ? 'Demo Checkout (No Payment Collected)' : (booking.payment_provider || 'N-Genius')}`,
    '',
    `View Digital E-Tickets: ${ticketAccessUrl}`,
    '',
    'Important: Arrive at least 30 minutes early and present your digital QR pass upon arrival at the venue entrance.',
    'Support: support@ticketmahal.com | https://ticketmahal.com/contact',
  ].join('\n');

  const htmlContent = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #FDFBF7; color: #1c1c1c; margin: 0; padding: 20px; }
        .container { max-width: 580px; margin: 0 auto; background: #ffffff; border-radius: 20px; border: 1px solid #EFE9DE; overflow: hidden; box-shadow: 0 4px 20px rgba(0,0,0,0.05); }
        .header { background: linear-gradient(135deg, #1c1c1c 0%, #2d181e 60%, #7A1F2B 100%); padding: 35px 30px; text-align: center; color: #ffffff; }
        .header h1 { margin: 0; font-family: Georgia, serif; font-size: 26px; color: #F5A300; letter-spacing: 1px; }
        .badge { display: inline-block; padding: 4px 12px; font-size: 11px; font-weight: bold; text-transform: uppercase; border-radius: 20px; background: rgba(245,163,0,0.2); color: #F5A300; margin-top: 8px; border: 1px solid rgba(245,163,0,0.4); }
        .demo-flag { display: inline-block; padding: 3px 10px; font-size: 10px; font-weight: bold; text-transform: uppercase; border-radius: 6px; background: #FEF3C7; color: #92400E; margin-bottom: 12px; border: 1px solid #FCD34D; }
        .body { padding: 30px; }
        .greeting { font-size: 18px; font-weight: 600; margin-bottom: 15px; color: #1c1c1c; }
        .event-card { background: #FDFBF7; border: 1px solid #EFE9DE; border-radius: 16px; padding: 20px; margin: 20px 0; }
        .event-title { font-size: 20px; font-weight: bold; color: #7A1F2B; margin: 0 0 10px 0; font-family: Georgia, serif; }
        .details-table { width: 100%; border-collapse: collapse; font-size: 14px; }
        .details-table td { padding: 8px 0; border-bottom: 1px solid #F4EFE6; }
        .details-table td.label { color: #736E65; width: 40%; font-weight: 500; }
        .details-table td.value { color: #1c1c1c; font-weight: 600; text-align: right; }
        .tickets-list { margin: 20px 0; }
        .ticket-item { background: #FFFFFF; border: 1px dashed #D5CBB9; border-radius: 12px; padding: 12px 16px; margin-bottom: 10px; display: flex; justify-content: space-between; align-items: center; font-size: 13px; }
        .btn-container { text-align: center; margin: 30px 0 15px 0; }
        .btn { display: inline-block; background: #7A1F2B; color: #ffffff !important; text-decoration: none; font-weight: bold; font-size: 14px; padding: 14px 32px; border-radius: 12px; box-shadow: 0 4px 12px rgba(122,31,43,0.3); }
        .footer { background: #FDFBF7; border-top: 1px solid #EFE9DE; padding: 20px 30px; text-align: center; font-size: 12px; color: #A39D93; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>TICKET MAHAL</h1>
          <div class="badge">Booking Confirmed ✓</div>
        </div>
        <div class="body">
          ${isDemo ? '<div class="demo-flag">This is a demonstration booking. No actual payment has been collected.</div>' : ''}
          <div class="greeting">Hello ${firstName},</div>
          <p style="color: #57524A; line-height: 1.5; margin: 0 0 15px 0;">
            ${isDemo
              ? 'Your demonstration reservation is confirmed. Your digital E-Tickets are ready below for testing purposes (not valid for genuine live event entry).'
              : 'Your reservation is officially confirmed. Your digital ticket pass with secure QR entry is now ready.'}
          </p>

          <div style="text-align: center; margin: 20px 0;">
            <img src="${posterUrl}" alt="${event.title} Official Event Poster" style="width: 150px; height: 210px; object-fit: contain; background: #1c1c1c; border-radius: 12px; box-shadow: 0 4px 14px rgba(0,0,0,0.12); border: 1px solid #EFE9DE;" />
          </div>

          <div class="event-card">
            <div class="event-title">${event.title}</div>
            <table class="details-table">
              <tr>
                <td class="label">Event Date & Time:</td>
                <td class="value">${formattedEventDate} · ${formattedShowtime} GST</td>
              </tr>
              <tr>
                <td class="label">Venue:</td>
                <td class="value">${event.venue}, ${event.city}</td>
              </tr>
              <tr>
                <td class="label">Seats:</td>
                <td class="value" style="color: #7A1F2B; font-weight: bold;">${seatsDisplay}</td>
              </tr>
              <tr>
                <td class="label">Admissions:</td>
                <td class="value">${tickets.length} Ticket(s)</td>
              </tr>
              <tr>
                <td class="label">Booking Ref:</td>
                <td class="value" style="font-family: monospace; color: #7A1F2B;">${booking.booking_number}</td>
              </tr>
              <tr>
                <td class="label">Purchased At:</td>
                <td class="value">${formatGstDateTime(booking.purchased_at || booking.confirmed_at || booking.created_at)}</td>
              </tr>
              <tr>
                <td class="label">Payment Mode:</td>
                <td class="value" style="text-transform: uppercase;">${isDemo ? 'Demo Checkout' : (booking.payment_provider || 'N-Genius')}</td>
              </tr>
              <tr>
                <td class="label">Ticket Subtotal:</td>
                <td class="value">${formatAed(booking.subtotal)}</td>
              </tr>
              <tr>
                <td class="label">Discount${booking.promo_code ? ` (${booking.promo_code})` : ''}:</td>
                <td class="value" style="color: ${Number(booking.discount_amount) > 0 ? '#047857' : '#57524A'};">${Number(booking.discount_amount) > 0 ? `-${formatAed(booking.discount_amount)}` : formatAed(0)}</td>
              </tr>
              <tr>
                <td class="label">Service Fee:</td>
                <td class="value">${formatAed(booking.service_fee || 0)}</td>
              </tr>
              <tr>
                <td class="label">${booking.vat_inclusive ? `VAT (${((Number(booking.vat_rate ?? 0.05)) * 100).toFixed(0)}% Included in total):` : `VAT (${((Number(booking.vat_rate ?? 0.05)) * 100).toFixed(0)}%):`}</td>
                <td class="value">${formatAed(booking.vat || 0)}</td>
              </tr>
              <tr>
                <td class="label">Total Paid (${booking.currency || 'AED'}):</td>
                <td class="value" style="color: #10B981; font-size: 16px;">${formatAed(booking.total_amount)}</td>
              </tr>
            </table>
          </div>

          <div class="tickets-list">
            <p style="font-size: 12px; font-weight: bold; text-transform: uppercase; letter-spacing: 1px; color: #736E65; margin-bottom: 8px;">
              Individual Ticket Passes:
            </p>
            ${tickets.map((t) => `
              <div class="ticket-item">
                <span><strong>${t.seat ? `Seat ${t.seat}` : 'Admission'}:</strong> ${t.ticket_type}</span>
                <span style="font-family: monospace; font-weight: bold; color: #7A1F2B;">${t.ticket_number}</span>
              </div>
            `).join('')}
          </div>

          <div class="btn-container">
            <a href="${ticketAccessUrl}" class="btn" style="letter-spacing: 1px;">VIEW DIGITAL E-TICKETS</a>
          </div>

          <p style="font-size: 11px; color: #736E65; text-align: center; word-break: break-all; margin: 8px 0 16px 0;">
            Direct E-Ticket link: <a href="${ticketAccessUrl}" style="color: #7A1F2B;">${ticketAccessUrl}</a>
          </p>

          <p style="font-size: 12px; color: #736E65; text-align: center; margin-top: 20px;">
            Please present your digital QR code pass upon arrival at the venue entrance.
          </p>
        </div>
        <div class="footer">
          &copy; ${new Date().getFullYear()} Ticket Mahal L.L.C. Dubai, UAE.<br>
          Need assistance? Contact support@ticketmahal.com
        </div>
      </div>
    </body>
    </html>
  `;

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(8500) : undefined,
      headers: {
        'Authorization': `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [toAddress],
        reply_to: 'support@ticketmahal.com',
        subject: subject,
        html: htmlContent,
        text: textBody,
        headers: booking?.booking_number ? { 'X-Entity-Ref-ID': String(booking.booking_number) } : undefined
      })
    });

    if (!res.ok) {
      const errBody = await res.text();
      return { sent: false, httpStatus: res.status, error: errBody };
    }

    const data = await res.json();
    return { sent: true, httpStatus: res.status, id: data.id, messageId: data.id };
  } catch (err) {
    return { sent: false, httpStatus: 504, error: err.message };
  }
}

/**
 * Authoritatively computes validated order pricing in integer fils from event configuration
 */
export async function computeAuthoritativePricing({
  eventRecord,
  seats = [],
  cartItems = [],
  ticketQuantity = 1,
  ticketType = 'Standard Admission',
  ticketTier = '',
  promoCode = null,
  customerEmail = null,
  isDemo = false,
  strictPromoCheck = false
}) {
  const categories = getEventTicketCategories(eventRecord);
  const rows = buildSeatRowsForEvent(eventRecord);
  const rowMap = new Map(rows.map((r) => [r.row, r]));

  const seatsList = Array.isArray(seats) && seats.length > 0 ? seats : [];
  const lineItems = [];
  const categoryBreakdown = new Map(); // catId -> { category, count }

  if (seatsList.length > 0) {
    for (const rawSeat of seatsList) {
      const seatId = String(rawSeat).trim().toUpperCase();
      const rowCfg = rowMap.get(seatId.charAt(0));
      const matchedCat =
        (rowCfg && categories.find((c) => c.id === rowCfg.categoryId)) ||
        matchTicketCategory(categories, ticketTier || ticketType) ||
        categories[0];

      const unitPrice = matchedCat ? matchedCat.price : Number(eventRecord.starting_price ?? 120);
      const catName = matchedCat ? matchedCat.name : (ticketTier || ticketType || 'Standard Admission');

      lineItems.push({ seat: seatId, categoryId: matchedCat?.id, categoryName: catName, price: unitPrice, quantity: 1 });
      const prevCount = categoryBreakdown.get(matchedCat?.id || catName)?.count || 0;
      categoryBreakdown.set(matchedCat?.id || catName, { category: matchedCat, count: prevCount + 1, name: catName });
    }
  } else if (Array.isArray(cartItems) && cartItems.length > 0) {
    for (const item of cartItems) {
      const qty = Math.max(0, parseInt(item.quantity, 10) || 0);
      if (qty <= 0) continue;
      const matchedCat =
        categories.find((c) => c.id === item.ticketTypeId) ||
        matchTicketCategory(categories, item.categoryName || ticketTier || ticketType) ||
        categories[0];
      const unitPrice = matchedCat ? matchedCat.price : Number(eventRecord.starting_price ?? 120);
      const catName = matchedCat ? matchedCat.name : (item.categoryName || 'General Admission');

      for (let q = 0; q < qty; q++) {
        lineItems.push({ seat: null, categoryId: matchedCat?.id, categoryName: catName, price: unitPrice, quantity: 1 });
      }
      const prevCount = categoryBreakdown.get(matchedCat?.id || catName)?.count || 0;
      categoryBreakdown.set(matchedCat?.id || catName, { category: matchedCat, count: prevCount + qty, name: catName });
    }
  } else {
    const qty = Math.max(1, parseInt(ticketQuantity, 10) || 1);
    const matchedCat = matchTicketCategory(categories, ticketTier || ticketType) || categories[0];
    const unitPrice = matchedCat ? matchedCat.price : Number(eventRecord.starting_price ?? 120);
    const catName = matchedCat ? matchedCat.name : (ticketTier || ticketType || 'Standard Admission');

    lineItems.push({ seat: null, categoryId: matchedCat?.id, categoryName: catName, price: unitPrice, quantity: qty });
    categoryBreakdown.set(matchedCat?.id || catName, { category: matchedCat, count: qty, name: catName });
  }

  const baseTotals = calculateOrderTotals({
    items: lineItems.map((i) => ({ price: i.price, quantity: i.quantity })),
    discountFils: 0,
    vatInclusive: Boolean(eventRecord.vat_inclusive),
    vatRate: Number(eventRecord.vat_rate ?? 0.05),
    serviceFee: Number(eventRecord.service_fee ?? 0),
    serviceFeeType: eventRecord.service_fee_type || 'fixed_per_booking',
    serviceFeeVatInclusive: Boolean(eventRecord.service_fee_vat_inclusive)
  });

  // Authoritative Server-Side Promo Validation via centralized promoService
  let discountFils = 0;
  let appliedPromo = null;
  if (promoCode) {
    const promoRes = validatePromoCodeServer({
      code: promoCode,
      subtotalFils: baseTotals.subtotalFils,
      eventRecord,
      customerEmail,
      isDemo
    });

    if (!promoRes.valid) {
      if (strictPromoCheck) {
        const pErr = new Error(promoRes.error || 'This promo code is no longer valid for this booking.');
        pErr.statusCode = 409;
        pErr.code = promoRes.code || 'PROMO_INVALID';
        throw pErr;
      }
    } else if (promoRes.discountFils > 0) {
      discountFils = promoRes.discountFils;
      appliedPromo = promoRes.appliedCode;
    }
  }

  const finalTotals = calculateOrderTotals({
    items: lineItems.map((i) => ({ price: i.price, quantity: i.quantity })),
    discountFils,
    vatInclusive: Boolean(eventRecord.vat_inclusive),
    vatRate: Number(eventRecord.vat_rate ?? 0.05),
    serviceFee: Number(eventRecord.service_fee ?? 0),
    serviceFeeType: eventRecord.service_fee_type || 'fixed_per_booking',
    serviceFeeVatInclusive: Boolean(eventRecord.service_fee_vat_inclusive)
  });

  return {
    lineItems,
    categoryBreakdown,
    appliedPromo,
    ...finalTotals
  };
}

/**
 * THE SINGLE, AUTHORITATIVE FULFILLMENT SERVICE.
 * Atomically enforces availability, expiry, inventory limits, and minor-unit pricing before confirming any booking.
 */
export async function fulfillConfirmedOrder({
  eventId,
  showtime,
  ticketQuantity = 1,
  ticketType = 'Standard Admission',
  ticketTier = '',
  seats = [],
  customerInfo = {},
  userId = null,
  verifiedUserId = null,
  verifiedEmail = null,
  verifiedAuthProvider = null,
  cartId = null,
  guestSessionToken = null,
  idempotencyKey = null,
  paymentProvider = 'demo',
  paymentMode = 'demo',
  paymentStatus = 'demo_paid',
  paymentRef = null,
  promoCode = null,
  holdReference = null,
  termsAccepted = false,
  termsVersion = null,
  refundPolicyVersion = null,
  checkoutType = null
}) {
  const supabase = getSupabaseClient();
  const appBaseUrl = (process.env.APP_URL || 'https://ticketmahal.com').replace(/\/+$/, '');

  // Mandatory Terms & Conditions Acceptance Server Enforcement (QA #42)
  if (termsAccepted !== true) {
    const err = new Error(TERMS_REQUIRED_ERROR);
    err.statusCode = 400;
    err.code = 'TERMS_NOT_ACCEPTED';
    throw err;
  }

  // 0A. Idempotency replay protection (by idempotencyKey)
  if (idempotencyKey) {
    const existingByIdem = getBookingByIdempotencyKey(idempotencyKey);
    if (existingByIdem?.booking) {
      const existingEvent = await getAuthoritativeEventRecord(existingByIdem.booking.event_id, supabase);
      return {
        success: true,
        idempotentReplay: true,
        booking: existingByIdem.booking,
        tickets: existingByIdem.tickets,
        event: existingEvent ? {
          id: existingEvent.id,
          title: existingEvent.event_name || existingEvent.title,
          image: existingEvent.event_image || existingEvent.image,
          venue: existingEvent.venue_name || existingEvent.venue,
          city: existingEvent.city || 'Dubai',
          date: existingEvent.event_date || existingEvent.releaseDate,
          category: existingEvent.category || 'Events'
        } : null,
        guestAccessToken: existingByIdem.booking.access_token,
        ticketAccessUrl: `${appBaseUrl}/tickets/access/${existingByIdem.booking.access_token}`,
        emailResult: { sent: false, skippedDuplicate: true },
        ownerEmailResult: { sent: false, skippedDuplicate: true }
      };
    }
  }

  // 0B. Authoritative Cart Validation & Expiry Enforcement when checking out a persisted cart
  let validatedCart = null;
  let effectiveCartItems = [];
  if (cartId) {
    const cartCheck = await validateCartForCheckout({
      cartId,
      guestSessionToken,
      verifiedUserId: verifiedUserId || userId || null
    });

    if (cartCheck.alreadyCompleted && cartCheck.cart?.booking_number) {
      const existingBooking = getBookingFromStore(cartCheck.cart.booking_number);
      if (existingBooking) {
        const existingTickets = getAllTicketsFromStore().filter((t) => t.booking_reference === existingBooking.booking_number);
        const existingEvent = await getAuthoritativeEventRecord(existingBooking.event_id, supabase);
        return {
          success: true,
          idempotentReplay: true,
          booking: existingBooking,
          tickets: existingTickets,
          event: existingEvent ? {
            id: existingEvent.id,
            title: existingEvent.event_name || existingEvent.title,
            image: existingEvent.event_image || existingEvent.image,
            venue: existingEvent.venue_name || existingEvent.venue,
            city: existingEvent.city || 'Dubai',
            date: existingEvent.event_date || existingEvent.releaseDate,
            category: existingEvent.category || 'Events'
          } : null,
          guestAccessToken: existingBooking.access_token,
          ticketAccessUrl: `${appBaseUrl}/tickets/access/${existingBooking.access_token}`,
          emailResult: { sent: false, skippedDuplicate: true },
          ownerEmailResult: { sent: false, skippedDuplicate: true }
        };
      }
    }

    validatedCart = cartCheck.cart;
    effectiveCartItems = validatedCart.items || [];
  }

  const authoritativeEventId = validatedCart?.event_id || eventId;
  const effectiveShowtime = validatedCart?.showtime || showtime || '07:30 PM';
  const authoritativeHoldRef = validatedCart?.hold_reference || holdReference;
  const authoritativePromo = validatedCart ? validatedCart.promo_code : promoCode;
  const authoritativeSeats = validatedCart
    ? (validatedCart.seating_mode === 'general_admission' ? [] : (validatedCart.seats || []))
    : seats;
  const authoritativeQty = validatedCart
    ? (validatedCart.seating_mode === 'general_admission'
        ? effectiveCartItems.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0)
        : (validatedCart.seats?.length || 0))
    : ticketQuantity;

  const eventRecord = await getAuthoritativeEventRecord(authoritativeEventId, supabase);
  if (!eventRecord) {
    const err = new Error('Event record not found.');
    err.statusCode = 404;
    err.code = 'EVENT_NOT_FOUND';
    throw err;
  }

  const effectiveSessionId = validatedCart?.session_id || `${eventRecord.event_date || 'upcoming'}_${effectiveShowtime.replace(/\s+/g, '')}`;
  const lockKey = `${normalizeEventId(eventRecord.id || authoritativeEventId)}:${effectiveSessionId}`;

  return await withSessionLock(lockKey, () => withPromoLock(authoritativePromo, async () => {
    const now = Date.now();
    const isDemoTx = paymentMode === 'demo' || paymentStatus === 'demo_paid';
    const eventKey = normalizeEventId(eventRecord.id || authoritativeEventId);
    const session = getSessionStore(eventRecord.id || authoritativeEventId, effectiveSessionId);
    const storeSold = getSoldSeatsFromStore(eventRecord.id || authoritativeEventId, effectiveShowtime);
    const supabaseSold = await getSoldSeatsFromSupabase(eventRecord.id || authoritativeEventId, effectiveShowtime, supabase);
    storeSold.forEach((s) => session.soldSeats.add(s));
    supabaseSold.forEach((s) => session.soldSeats.add(s));

    const activeHeldOtherSet = getActiveHeldSeatsSet(session, authoritativeHoldRef, now);

    // 1. Authoritative Availability & Expiry Validation (QA #22, #23, #38)
    const availability = evaluateEventAvailability(eventRecord, {
      soldSeats: session.soldSeats,
      activeHeldSeats: activeHeldOtherSet,
      bookings: getAllBookingsFromStore(),
      tickets: getAllTicketsFromStore(),
      showtime: effectiveShowtime,
      nowMs: now
    });

    if (availability.isPastOrEnded || availability.isSalesClosed || availability.isSalesNotStarted || availability.isCancelled || availability.isDraft) {
      const err = new Error(availability.message || 'This event is closed for booking.');
      err.statusCode = 403;
      err.code = availability.reasonCode;
      throw err;
    }

    if (availability.isSoldOut) {
      const err = new Error('This event is officially sold out.');
      err.statusCode = 409;
      err.code = 'SOLD_OUT';
      throw err;
    }

    const seatsList = Array.isArray(authoritativeSeats) && authoritativeSeats.length > 0
      ? Array.from(new Set(authoritativeSeats.map((s) => String(s).trim().toUpperCase()).filter(Boolean)))
      : [];

    if (seatsList.length > 0) {
      const soldConflict = seatsList.filter((s) => session.soldSeats.has(s));
      if (soldConflict.length > 0) {
        const err = new Error(`Seat(s) ${soldConflict.join(', ')} are already sold.`);
        err.statusCode = 409;
        err.code = 'SEATS_SOLD';
        throw err;
      }

      const heldConflict = seatsList.filter((s) => activeHeldOtherSet.has(s));
      if (heldConflict.length > 0) {
        const err = new Error(`Seat(s) ${heldConflict.join(', ')} are currently reserved by another customer.`);
        err.statusCode = 409;
        err.code = 'SEATS_HELD';
        throw err;
      }
    }

    // 2. Authoritative Server-Side Minor-Unit Pricing & Inventory Validation (QA #36, #37, #38)
    const pricing = await computeAuthoritativePricing({
      eventRecord,
      seats: seatsList,
      cartItems: effectiveCartItems,
      ticketQuantity: authoritativeQty,
      ticketType,
      ticketTier,
      promoCode: authoritativePromo,
      customerEmail: customerInfo?.email || validatedCart?.customer_email || null,
      isDemo: isDemoTx,
      strictPromoCheck: Boolean(authoritativePromo)
    });

    const requestedTotalQty = seatsList.length > 0 ? seatsList.length : Math.max(1, parseInt(authoritativeQty, 10) || 1);

    // Account for other customers' active GA holds so concurrent GA purchases cannot oversell
    const activeHolds = getActiveSeatHoldsFromStore(now);
    const otherGaHolds = new Map();
    for (const h of activeHolds) {
      if (h.eventKey !== eventKey || h.sessionId !== effectiveSessionId) continue;
      if (cartId && h.cartId === cartId) continue;
      if (authoritativeHoldRef && h.holdReference === authoritativeHoldRef) continue;
      (h.items || []).forEach((it) => {
        if (it.ticketTypeId && !it.seat) {
          otherGaHolds.set(it.ticketTypeId, (otherGaHolds.get(it.ticketTypeId) || 0) + (Number(it.quantity) || 0));
        }
      });
    }

    for (const [, entry] of pricing.categoryBreakdown.entries()) {
      if (entry.category) {
        const catAvail = availability.categories.find((c) => c.id === entry.category.id);
        if (catAvail) {
          const otherHeldQty = otherGaHolds.get(catAvail.id) || 0;
          const trueRemaining = Math.max(0, catAvail.remainingAvailable - otherHeldQty);
          if (catAvail.permanentlySoldOut || trueRemaining <= 0) {
            const err = new Error(`${catAvail.name} is officially sold out.`);
            err.statusCode = 409;
            err.code = 'CATEGORY_SOLD_OUT';
            throw err;
          }
          if (trueRemaining < entry.count) {
            const err = new Error(`Only ${trueRemaining} ${trueRemaining === 1 ? 'ticket is' : 'tickets are'} currently available. Please adjust your selection.`);
            err.statusCode = 409;
            err.code = 'INSUFFICIENT_INVENTORY';
            throw err;
          }
        }
      }
    }

    if (requestedTotalQty > availability.maxTicketsPerBooking) {
      const err = new Error(`Maximum ${availability.maxTicketsPerBooking} tickets allowed per booking for this event.`);
      err.statusCode = 400;
      err.code = 'MAX_LIMIT_EXCEEDED';
      throw err;
    }

    if (availability.maxTicketsPerCustomer && (customerInfo?.email || verifiedUserId || userId)) {
      const targetEmail = String(customerInfo?.email || validatedCart?.customer_email || '').trim().toLowerCase();
      const targetUid = verifiedUserId || userId || validatedCart?.user_id || null;
      const prevCustomerQty = getAllBookingsFromStore()
        .filter((b) =>
          b.booking_status !== 'cancelled' &&
          b.booking_status !== 'refunded' &&
          normalizeEventId(b.event_id) === eventKey &&
          ((targetUid && b.user_id === targetUid) ||
            (targetEmail && (b.customer_email || '').toLowerCase() === targetEmail))
        )
        .reduce((sum, b) => sum + (Number(b.quantity || b.ticket_quantity) || 0), 0);

      if (prevCustomerQty + requestedTotalQty > availability.maxTicketsPerCustomer) {
        const err = new Error(`Purchase limit of ${availability.maxTicketsPerCustomer} tickets per customer reached for this event.`);
        err.statusCode = 400;
        err.code = 'MAX_CUSTOMER_LIMIT_EXCEEDED';
        throw err;
      }
    }

    const qty = requestedTotalQty;
    const primaryCatName = pricing.lineItems[0]?.categoryName || ticketTier || ticketType || 'Standard Admission';

    // 3. Generate Unique Booking Identifier & Secure Access Token
    const bookingNumber = 'TM-' + Math.floor(100000 + Math.random() * 900000);
    const assignedPaymentRef = paymentRef || (paymentMode === 'demo'
      ? `DEMO-TM-${crypto.randomBytes(4).toString('hex').toUpperCase()}`
      : `TM-ORD-${bookingNumber}`);

    const guestAccessToken = crypto.randomBytes(32).toString('base64url');
    const guestTokenHash = crypto.createHash('sha256').update(guestAccessToken).digest('hex');
    const nowIso = new Date().toISOString();
    const accessExpiresIso = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();
    const resolvedCustomerEmail =
      cleanValidEmail(customerInfo?.email) ||
      cleanValidEmail(validatedCart?.customer_email) ||
      cleanValidEmail(verifiedEmail) ||
      null;

    if (!resolvedCustomerEmail) {
      const err = new Error('Please enter a valid email address.');
      err.statusCode = 400;
      err.code = 'INVALID_EMAIL';
      throw err;
    }

    const rawPhoneCandidate = String(customerInfo?.phone || validatedCart?.customer_phone || '').trim();
    const phoneValidation = validateAndNormalizeMobileNumber(rawPhoneCandidate, { required: true });
    if (!phoneValidation.valid || !phoneValidation.e164 || phoneValidation.e164 === '+971500000000') {
      const err = new Error(phoneValidation.error || 'Please enter a valid mobile number.');
      err.statusCode = 400;
      err.code = 'INVALID_MOBILE_NUMBER';
      throw err;
    }
    const resolvedCustomerPhone = phoneValidation.e164;
    const effectiveUserId = verifiedUserId || (checkoutType === 'guest' ? null : (userId || validatedCart?.user_id || null));
    const resolvedCheckoutType = effectiveUserId ? 'registered' : 'guest';
    const resolvedAuthProvider = effectiveUserId ? (verifiedAuthProvider || 'email') : 'guest';
    const eventPolicySummary = buildEventPolicySummary(eventRecord);
    const recordedTermsVersion = String(termsVersion || eventPolicySummary.termsVersion || TERMS_VERSION).slice(0, 64);
    const recordedRefundVersion = String(refundPolicyVersion || eventPolicySummary.refundPolicyVersion || REFUND_POLICY_VERSION).slice(0, 64);

    if (pricing.appliedPromo) {
      await recordConfirmedPromoRedemption({
        code: pricing.appliedPromo,
        discountAed: pricing.discountAed,
        isDemo: isDemoTx,
        bookingNumber,
        supabase
      });
    }

    const eventSummary = {
      id: eventRecord.id,
      title: eventRecord.event_name || eventRecord.title,
      image: eventRecord.event_image || eventRecord.image,
      venue: eventRecord.venue_name || eventRecord.venue || 'Ticket Mahal Main Stage',
      city: eventRecord.city || 'Dubai',
      date: eventRecord.event_date || eventRecord.releaseDate,
      category: eventRecord.category || 'Events'
    };

    const bookingRecord = {
      booking_number: bookingNumber,
      cart_id: cartId || null,
      idempotency_key: idempotencyKey || null,
      access_token: guestAccessToken,
      access_token_hash: guestTokenHash,
      access_token_expires_at: accessExpiresIso,
      user_id: effectiveUserId,
      checkout_type: resolvedCheckoutType,
      auth_provider: resolvedAuthProvider,
      event_id: eventRecord.id || authoritativeEventId,
      showtime: effectiveShowtime,
      quantity: qty,
      seats: seatsList.join(', ') || null,
      ticket_category: primaryCatName,
      subtotal: pricing.subtotalAed,
      discount_amount: pricing.discountAed,
      promo_code: pricing.appliedPromo,
      taxable_amount: pricing.taxableAed,
      vat: pricing.vatAed,
      vat_rate: pricing.vatRate,
      vat_inclusive: pricing.vatInclusive,
      service_fee: pricing.feeAed,
      service_fee_type: pricing.serviceFeeType,
      pricing_version: pricing.pricingVersion,
      tax_incomplete_historical: false,
      total_price: pricing.totalAed,
      total_amount: pricing.totalAed,
      total_fils: pricing.totalFils,
      currency: 'AED',
      booking_status: 'confirmed',
      payment_provider: paymentProvider || 'demo',
      payment_mode: paymentMode || 'demo',
      payment_status: paymentStatus,
      payment_method: paymentProvider === 'demo' ? 'Ticket Mahal Demo Checkout' : 'N-Genius Payment Gateway',
      payment_ref: assignedPaymentRef,
      customer_name: customerInfo.name || validatedCart?.customer_name || 'Valued Guest',
      customer_email: resolvedCustomerEmail,
      customer_phone: resolvedCustomerPhone,
      terms_accepted: true,
      terms_accepted_at: nowIso,
      terms_version: recordedTermsVersion,
      refund_policy_version: recordedRefundVersion,
      confirmation_email_status: 'pending',
      confirmation_email_attempts: 0,
      purchased_at: nowIso,
      created_at: nowIso,
      confirmed_at: nowIso,
      timezone: GST_TIMEZONE
    };

    let insertedBooking = bookingRecord;
    if (supabase) {
      try {
        const { data, error } = await supabase
          .from('bookings')
          .insert([bookingRecord])
          .select()
          .single();
        if (!error && data) {
          insertedBooking = { ...bookingRecord, ...data, purchased_at: data.purchased_at || bookingRecord.purchased_at };
        } else if (error && (error.message?.includes('column') || error.code === 'PGRST204')) {
          const {
            purchased_at,
            vat_inclusive,
            service_fee,
            service_fee_type,
            taxable_amount,
            vat_rate,
            pricing_version,
            tax_incomplete_historical,
            total_fils,
            timezone,
            cart_id,
            idempotency_key,
            terms_accepted,
            terms_accepted_at,
            terms_version,
            refund_policy_version,
            checkout_type,
            auth_provider,
            ...cleanRecord
          } = bookingRecord;
          const { data: retryData } = await supabase.from('bookings').insert([cleanRecord]).select().single();
          if (retryData) {
            insertedBooking = { ...bookingRecord, ...retryData, purchased_at: bookingRecord.purchased_at };
          }
        }
      } catch (e) {
        console.warn('[Fulfillment] Supabase booking exception:', e.message);
      }
    }

    // 4. Generate INDIVIDUAL Tickets with Secure Unique QR Tokens (ONE PER SEAT/ADMISSION)
    const generatedTickets = [];
    for (let i = 0; i < qty; i++) {
      const lineItem = pricing.lineItems[i] || pricing.lineItems[0];
      const seatId = seatsList[i] || null;
      const ticketId = generateSecureTicketId();
      const rawQrSecret = crypto.randomBytes(24).toString('base64url');
      const qrPayload = `https://ticketmahal.com/verify-ticket/${rawQrSecret}`;
      const tokenHash = crypto.createHash('sha256').update(rawQrSecret).digest('hex');

      const ticketRecord = {
        ticket_number: ticketId,
        booking_id: insertedBooking.id || insertedBooking.booking_number,
        booking_reference: bookingNumber,
        user_id: effectiveUserId,
        event_id: eventRecord.id || eventId,
        ticket_type: lineItem?.categoryName || primaryCatName,
        seat: seatId,
        row: seatId ? seatId.charAt(0) : null,
        seat_number: seatId ? seatId.slice(1) : null,
        quantity: 1,
        price: lineItem?.price ?? pricing.subtotalAed / qty,
        qr_token: qrPayload,
        qr_token_hash: tokenHash,
        status: 'valid',
        checked_in_at: null,
        created_at: nowIso,
        purchased_at: nowIso,
        events: {
          id: eventRecord.id,
          event_name: eventSummary.title,
          event_image: eventSummary.image,
          venue_name: eventSummary.venue,
          city: eventSummary.city,
          event_date: eventSummary.date,
          start_time: effectiveShowtime,
          category: eventSummary.category
        }
      };

      generatedTickets.push(ticketRecord);
      serverTicketRegistry.set(ticketId, ticketRecord);
      serverTicketRegistry.set(ticketRecord.qr_token, ticketRecord);
      serverTicketRegistry.set(rawQrSecret, ticketRecord);
    }

    // 5. Increment persistent sold_quantity per category on event record to prevent overselling
    if (Array.isArray(eventRecord.ticket_types)) {
      const updatedTypes = eventRecord.ticket_types.map((tt) => {
        const usedEntry = pricing.categoryBreakdown.get(tt.id) || pricing.categoryBreakdown.get(tt.name);
        if (usedEntry) {
          return {
            ...tt,
            sold_quantity: (Number(tt.sold_quantity) || 0) + usedEntry.count
          };
        }
        return tt;
      });
      saveEventToStore({ ...eventRecord, ticket_types: updatedTypes }, updatedTypes);

      // Atomic Supabase RPC inventory deduction if applicable
      if (supabase) {
        for (const [, entry] of pricing.categoryBreakdown.entries()) {
          if (entry.category?.id && /^[0-9a-f-]{36}$/i.test(entry.category.id)) {
            try {
              await supabase.rpc('reserve_ticket_category_inventory', {
                p_ticket_type_id: entry.category.id,
                p_qty: entry.count
              });
            } catch (_) {}
          }
        }
      }
    }

    // Register booking and tickets
    serverBookingRegistry.set(bookingNumber, insertedBooking);
    serverBookingRegistry.set(guestAccessToken, insertedBooking);
    serverBookingRegistry.set(guestTokenHash, insertedBooking);
    serverBookingTicketsMap.set(bookingNumber, generatedTickets);
    serverBookingTicketsMap.set(guestAccessToken, generatedTickets);
    serverBookingTicketsMap.set(guestTokenHash, generatedTickets);
    saveBookingToStore(insertedBooking, generatedTickets);

    confirmSeatsSold({
      eventId: eventRecord.id || authoritativeEventId,
      sessionId: effectiveSessionId,
      showtime: effectiveShowtime,
      date: eventSummary.date,
      seats: seatsList,
      holdReference: authoritativeHoldRef
    });

    if (cartId) {
      await markCartCompleted({ cartId, bookingNumber, idempotencyKey });
    }

    if (supabase) {
      try {
        const dbTickets = generatedTickets.map(({ events, ...rest }) => rest);
        const { error: tErr } = await supabase.from('tickets').insert(dbTickets);
        if (tErr && (tErr.message?.includes('column') || tErr.code === 'PGRST204')) {
          const cleanDbTickets = dbTickets.map(({ purchased_at, ...tRest }) => tRest);
          await supabase.from('tickets').insert(cleanDbTickets);
        }
      } catch (e) {
        console.warn('[Fulfillment] Supabase tickets insert exception:', e.message);
      }
    }

    // 6. Audit Log & Independent Transactional Email Dispatch (Outbox + Owner Notification)
    try {
      await logActivity({
        action: 'booking_confirmed',
        customer: insertedBooking.customer_name || 'Guest User',
        email: resolvedCustomerEmail || 'anonymous',
        event: eventSummary.title,
        bookingReference: bookingNumber,
        status: 'success',
        details: `${qty} seat(s) [${seatsList.join(', ') || 'General'}] confirmed via ${paymentMode} mode. Total: AED ${pricing.totalAed}`
      });
    } catch (_) {}

    const [custSettled, ownerSettled] = await Promise.allSettled([
      enqueueAndDispatchConfirmationEmail({
        booking: insertedBooking,
        tickets: generatedTickets,
        event: eventSummary,
        customerEmail: resolvedCustomerEmail,
        customerName: insertedBooking.customer_name,
        showtime: effectiveShowtime,
        paymentMode,
        guestAccessToken,
        sendFn: sendConfirmationEmail,
        supabase,
      }),
      sendOwnerBookingNotification({
        booking: insertedBooking,
        tickets: generatedTickets,
        event: eventSummary,
        seats: seatsList,
      }),
    ]);

    const emailResult = custSettled.status === 'fulfilled'
      ? custSettled.value
      : { sent: false, status: 'failed', error: custSettled.reason?.message || 'Confirmation dispatch exception' };

    const ownerEmailResult = ownerSettled.status === 'fulfilled'
      ? ownerSettled.value
      : { sent: false, error: ownerSettled.reason?.message || 'Owner notification exception' };

    // Record accurate email lifecycle status on the authoritative booking
    insertedBooking.confirmation_email_status = emailResult.status || (emailResult.sent ? 'accepted' : 'failed');
    insertedBooking.last_email_status = insertedBooking.confirmation_email_status;
    insertedBooking.confirmation_email_sent_at = emailResult.sentAt || nowIso;
    insertedBooking.last_email_sent_at = insertedBooking.confirmation_email_sent_at;
    insertedBooking.confirmation_email_accepted_at = emailResult.acceptedAt || null;
    insertedBooking.confirmation_email_attempts = emailResult.attemptCount || 1;
    insertedBooking.confirmation_email_error = emailResult.sent ? null : (emailResult.error || emailResult.reason || null);
    insertedBooking.last_resend_id = emailResult.id || emailResult.messageId || null;
    insertedBooking.owner_email_status = ownerEmailResult.sent ? 'accepted' : 'failed';

    saveBookingToStore(insertedBooking);
    serverBookingRegistry.set(bookingNumber, insertedBooking);
    serverBookingRegistry.set(guestAccessToken, insertedBooking);
    serverBookingRegistry.set(guestTokenHash, insertedBooking);

    if (supabase) {
      try {
        await supabase
          .from('bookings')
          .update({
            confirmation_email_status: insertedBooking.confirmation_email_status,
            last_email_status: insertedBooking.last_email_status,
            confirmation_email_sent_at: insertedBooking.confirmation_email_sent_at,
            confirmation_email_accepted_at: insertedBooking.confirmation_email_accepted_at,
            confirmation_email_attempts: insertedBooking.confirmation_email_attempts,
            confirmation_email_error: insertedBooking.confirmation_email_error,
            last_resend_id: insertedBooking.last_resend_id,
            owner_email_status: insertedBooking.owner_email_status,
            access_token_expires_at: accessExpiresIso,
          })
          .eq('booking_number', bookingNumber);
      } catch (_) {}
    }

    // Drain any previously delayed due outbox tasks in background cleanly
    processDueEmailOutbox({ sendFn: sendConfirmationEmail, getEventFn: getAuthoritativeEventRecord, supabase }).catch(() => {});

    const ticketAccessUrl = `${appBaseUrl}/tickets/access/${guestAccessToken}`;

    return {
      success: true,
      booking: insertedBooking,
      tickets: generatedTickets,
      event: eventSummary,
      guestAccessToken,
      ticketAccessUrl,
      emailResult,
      ownerEmailResult
    };
  }));
}

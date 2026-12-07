import {
  getPromoCodeFromStore,
  savePromoCodeToStore,
  getAllBookingsFromStore
} from './persistenceService.js';
import {
  calculatePromoDiscountFils,
  toFils,
  fromFils,
  formatAed
} from '../../src/utils/pricingUtils.js';

// Per-promo async mutex queue to prevent concurrent overselling of limited promo codes
const promoLocks = new Map();
export async function withPromoLock(code, fn) {
  const key = String(code || '').trim().toUpperCase();
  if (!key) return fn();
  const prev = promoLocks.get(key) || Promise.resolve();
  let release;
  const next = new Promise((resolve) => {
    release = resolve;
  });
  promoLocks.set(key, prev.then(() => next));
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (promoLocks.get(key) === next) {
      promoLocks.delete(key);
    }
  }
}

function isBookingDemo(b) {
  return Boolean(
    b.payment_status === 'demo_paid' ||
    b.payment_provider === 'demo' ||
    b.payment_mode === 'demo'
  );
}

function matchesPromoEventEligibility(promo, eventRecord) {
  const eventId = eventRecord?.id;
  const eventSlug = eventRecord?.slug;
  const configuredList = Array.isArray(promo.applicable_events)
    ? promo.applicable_events.filter(Boolean)
    : [];

  if (promo.event_id) {
    configuredList.push(promo.event_id);
  }

  if (
    configuredList.length === 0 ||
    configuredList.some((target) => ['all', '*'].includes(String(target).trim().toLowerCase()))
  ) {
    return true;
  }

  return configuredList.some(
    (target) =>
      target === eventId ||
      target === eventSlug ||
      String(target).toLowerCase() === String(eventId || '').toLowerCase() ||
      String(target).toLowerCase() === String(eventSlug || '').toLowerCase()
  );
}

/**
 * Authoritative server-side promo code validation engine used by Cart, Checkout, and Admin validate endpoint.
 */
export function validatePromoCodeServer({
  code,
  subtotalFils = 0,
  eventRecord = null,
  customerEmail = null,
  isDemo = false,
  nowMs = Date.now()
}) {
  if (!code || !String(code).trim()) {
    return {
      valid: false,
      code: 'PROMO_REQUIRED',
      error: 'Please enter a promo code.'
    };
  }

  const cleanCode = String(code).trim().toUpperCase();
  const promo = getPromoCodeFromStore(cleanCode);

  if (!promo) {
    return {
      valid: false,
      code: 'PROMO_INVALID',
      error: 'This promo code is invalid. Please check the code and try again.'
    };
  }

  if (promo.status && promo.status !== 'active') {
    return {
      valid: false,
      code: 'PROMO_INACTIVE',
      error: 'This promo code is currently inactive and cannot be used.'
    };
  }

  const nowDate = new Date(nowMs);
  if (promo.valid_from) {
    const startMs = new Date(promo.valid_from).getTime();
    if (Number.isFinite(startMs) && startMs > nowMs) {
      return {
        valid: false,
        code: 'PROMO_NOT_STARTED',
        error: 'This promo code is not active yet.'
      };
    }
  }

  if (promo.valid_until) {
    // Support YYYY-MM-DD end-of-day inclusive check in UAE GST (+04:00)
    const rawUntil = String(promo.valid_until).trim();
    const parsedEnd = /^\d{4}-\d{2}-\d{2}$/.test(rawUntil)
      ? new Date(`${rawUntil}T23:59:59+04:00`)
      : new Date(rawUntil);
    if (Number.isFinite(parsedEnd.getTime()) && parsedEnd < nowDate) {
      return {
        valid: false,
        code: 'PROMO_EXPIRED',
        error: 'This promo code has expired and can no longer be used.'
      };
    }
  }

  if (eventRecord && !matchesPromoEventEligibility(promo, eventRecord)) {
    return {
      valid: false,
      code: 'PROMO_EVENT_INELIGIBLE',
      error: 'This promo code is not applicable to the selected event.'
    };
  }

  const safeSubtotalFils = Math.max(0, Math.round(subtotalFils));
  const minOrderFils = toFils(promo.min_order_amount || 0);
  if (minOrderFils > 0 && safeSubtotalFils < minOrderFils) {
    return {
      valid: false,
      code: 'PROMO_MIN_ORDER',
      error: `Minimum purchase amount of ${formatAed(promo.min_order_amount)} is required for this promo code.`
    };
  }

  // Enforce usage limits cleanly separating live campaign limit from uncontrolled demo tests
  const allBookings = getAllBookingsFromStore().filter(
    (b) => b.booking_status !== 'cancelled' && b.booking_status !== 'refunded'
  );
  const matchingBookings = allBookings.filter(
    (b) =>
      (b.promo_code && b.promo_code.toUpperCase() === cleanCode) ||
      (b.discount_code && b.discount_code.toUpperCase() === cleanCode)
  );
  const liveBookings = matchingBookings.filter((b) => !isBookingDemo(b));
  const demoBookings = matchingBookings.filter((b) => isBookingDemo(b));

  const liveUses = Math.max(Number(promo.live_uses_count || 0), liveBookings.length);
  const demoUses = Math.max(Number(promo.demo_uses_count || 0), demoBookings.length);

  if (promo.usage_limit) {
    const limit = Number(promo.usage_limit);
    if (liveUses >= limit) {
      return {
        valid: false,
        code: 'PROMO_USAGE_LIMIT',
        error: 'This promo code has reached its usage limit.'
      };
    }
    if (promo.enforce_demo_limit && demoUses >= limit) {
      return {
        valid: false,
        code: 'PROMO_USAGE_LIMIT',
        error: 'This promo code has reached its usage limit.'
      };
    }
  }

  if (customerEmail && promo.per_customer_limit) {
    const custLimit = Number(promo.per_customer_limit);
    const relevantPool = promo.enforce_demo_limit ? matchingBookings : liveBookings;
    const customerUses = relevantPool.filter(
      (b) => (b.customer_email || '').toLowerCase() === String(customerEmail).trim().toLowerCase()
    ).length;

    if (customerUses >= custLimit) {
      return {
        valid: false,
        code: 'PROMO_CUSTOMER_LIMIT',
        error: 'You have already reached the usage limit for this promo code.'
      };
    }
  }

  const discountFils = calculatePromoDiscountFils(safeSubtotalFils, promo);
  return {
    valid: true,
    promo,
    appliedCode: promo.code,
    discountFils,
    discountAed: fromFils(discountFils),
    discountType: promo.discount_type,
    discountValue: promo.discount_value,
    message: 'Promo code applied successfully.'
  };
}

/**
 * Records promo redemption atomically & idempotently at booking confirmation ONLY.
 * Strictly separates demo usage from genuine live campaign limits.
 */
export async function recordConfirmedPromoRedemption({
  code,
  discountAed = 0,
  isDemo = false,
  bookingNumber,
  supabase = null
}) {
  if (!code) return null;
  const cleanCode = String(code).trim().toUpperCase();
  const promo = getPromoCodeFromStore(cleanCode);
  if (!promo) return null;

  const recorded = Array.isArray(promo.recorded_bookings) ? promo.recorded_bookings : [];
  if (bookingNumber && recorded.includes(bookingNumber)) {
    return promo; // Idempotent retry guard: never double-count the same booking
  }

  const nextRecorded = bookingNumber ? [...recorded, bookingNumber] : recorded;

  if (isDemo) {
    savePromoCodeToStore({
      ...promo,
      live_uses_count: Number(promo.live_uses_count || 0),
      demo_uses_count: Number(promo.demo_uses_count || 0) + 1,
      demo_discount_aed: Math.round((Number(promo.demo_discount_aed || 0) + Number(discountAed || 0)) * 100) / 100,
      recorded_bookings: nextRecorded
    });
  } else {
    if (supabase) {
      try {
        await supabase.rpc('consume_live_promo_usage', {
          p_promo_code: cleanCode,
          p_discount_aed: Number(discountAed || 0)
        });
      } catch (_) {}
    }

    savePromoCodeToStore({
      ...promo,
      live_uses_count: Number(promo.live_uses_count || 0) + 1,
      uses_count: Number(promo.live_uses_count || 0) + 1,
      total_discount_aed: Math.round((Number(promo.total_discount_aed || 0) + Number(discountAed || 0)) * 100) / 100,
      recorded_bookings: nextRecorded
    });
  }

  return getPromoCodeFromStore(cleanCode);
}

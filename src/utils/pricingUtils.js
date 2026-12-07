/**
 * Authoritative Integer Minor-Unit (Fils) Pricing & VAT Calculation Engine for Ticket Mahal.
 * Authoritative booking currency: AED (1 AED = 100 Fils).
 * Never uses floating-point sums for checkout totals.
 */

export const UAE_VAT_RATE = 0.05; // 5% UAE Federal Value Added Tax
export const AUTHORITATIVE_CURRENCY = 'AED';
export const PRICING_VERSION = '2026.1-fils';

export function toFils(amountAed) {
  const num = Number(amountAed);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

export function fromFils(fils) {
  const num = Math.round(Number(fils) || 0);
  return num / 100;
}

/**
 * Formats any monetary amount strictly in AED with exactly two decimal places (e.g. AED 200.00).
 */
export function formatAed(amountAed, { includeCurrency = true } = {}) {
  const num = Number(amountAed);
  const safe = Number.isFinite(num) ? num : 0;
  const formatted = safe.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return includeCurrency ? `${AUTHORITATIVE_CURRENCY} ${formatted}` : formatted;
}

/**
 * Resolves the authoritative ticket categories configured for an event.
 * Supports custom category names (never hardcodes Standard/Premium/VIP when event defines its own).
 */
export function getEventTicketCategories(event) {
  if (!event) return [];

  const rawCategories = event.ticket_types || event.ticketCategories;
  if (Array.isArray(rawCategories) && rawCategories.length > 0) {
    return rawCategories.map((cat, idx) => ({
      id: cat.id || `${event.id || 'ev'}-cat-${idx}`,
      name: cat.name || `Category ${idx + 1}`,
      price: Math.max(0, Number(cat.price ?? event.starting_price ?? event.startingPrice ?? 0)),
      priceFils: toFils(cat.price ?? event.starting_price ?? event.startingPrice ?? 0),
      capacity: Math.max(0, parseInt(cat.capacity ?? 100, 10) || 0),
      sold_quantity: Math.max(0, parseInt(cat.sold_quantity ?? 0, 10) || 0),
      admin_blocked: Math.max(0, parseInt(cat.admin_blocked ?? 0, 10) || 0),
      section: cat.section || cat.name || 'Main Hall',
      description: cat.description || '',
      status: (cat.status || 'active').toLowerCase(),
    }));
  }

  // Fallback for legacy single-price records without explicit ticket_types array
  const basePrice = Math.max(0, Number(event.starting_price ?? event.startingPrice ?? 120));
  return [
    {
      id: `${event.id || 'ev'}-std`,
      name: 'Standard Admission',
      price: basePrice,
      priceFils: toFils(basePrice),
      capacity: Math.max(0, parseInt(event.capacity ?? 120, 10) || 120),
      sold_quantity: 0,
      admin_blocked: 0,
      section: 'Main Hall',
      description: 'Standard reserved entry',
      status: 'active',
    },
  ];
}

/**
 * Matches a seat or tier selection to a configured event ticket category.
 */
export function matchTicketCategory(categories = [], tierOrCategoryName = '') {
  if (!Array.isArray(categories) || categories.length === 0) return null;
  if (!tierOrCategoryName) return categories[0];

  const target = String(tierOrCategoryName).trim().toLowerCase();

  // 1. Exact ID or name match
  const exact = categories.find(
    (c) => String(c.id).toLowerCase() === target || String(c.name).toLowerCase() === target
  );
  if (exact) return exact;

  // 2. Partial match (e.g. "VIP" -> "VIP Royal Box", "Standard" -> "Standard Admission")
  const partial = categories.find(
    (c) =>
      String(c.name).toLowerCase().includes(target) ||
      target.includes(String(c.name).toLowerCase()) ||
      (c.section && String(c.section).toLowerCase().includes(target))
  );
  if (partial) return partial;

  return null;
}

/**
 * Maps seat rows cleanly onto whatever ticket categories the event has configured.
 * Supports 1, 2, 3, or N custom categories cleanly without hardcoding Standard/Premium/VIP names.
 */
export function buildSeatRowsForEvent(event) {
  const categories = getEventTicketCategories(event).filter((c) => c.status !== 'inactive');
  const sortedByPrice = [...categories].sort((a, b) => a.price - b.price);

  // Standard 8-row auditorium layout (A-H) distributed across configured categories from lowest price (front/main) to highest (back/royal)
  const ROW_LAYOUTS = [
    { row: 'H', seats: 10 },
    { row: 'G', seats: 12 },
    { row: 'F', seats: 14 },
    { row: 'E', seats: 14 },
    { row: 'D', seats: 14 },
    { row: 'C', seats: 14 },
    { row: 'B', seats: 14 },
    { row: 'A', seats: 12 },
  ];

  if (sortedByPrice.length === 0) {
    return ROW_LAYOUTS.map((r) => ({ ...r, categoryId: 'std', tier: 'Standard Admission', price: 120 }));
  }

  if (sortedByPrice.length === 1) {
    const only = sortedByPrice[0];
    return ROW_LAYOUTS.map((r) => ({ ...r, categoryId: only.id, tier: only.name, price: only.price }));
  }

  if (sortedByPrice.length === 2) {
    return ROW_LAYOUTS.map((r, idx) => {
      const cat = idx < 3 ? sortedByPrice[1] : sortedByPrice[0]; // Back 3 rows higher tier, front 5 lower tier
      return { ...r, categoryId: cat.id, tier: cat.name, price: cat.price };
    });
  }

  // 3 or more categories: distribute proportionally from highest price (Row H, G) down to lowest (Row C, B, A)
  return ROW_LAYOUTS.map((r, idx) => {
    let cat;
    if (sortedByPrice.length === 3) {
      if (idx < 2) cat = sortedByPrice[2];      // H, G -> Highest tier
      else if (idx < 5) cat = sortedByPrice[1]; // F, E, D -> Mid tier
      else cat = sortedByPrice[0];              // C, B, A -> Entry tier
    } else {
      const catIdx = Math.min(
        sortedByPrice.length - 1,
        Math.floor(((ROW_LAYOUTS.length - 1 - idx) / ROW_LAYOUTS.length) * sortedByPrice.length)
      );
      cat = sortedByPrice[catIdx];
    }
    return { ...r, categoryId: cat.id, tier: cat.name, price: cat.price };
  });
}

/**
 * Calculates promo discount in fils strictly from authoritative promo rules.
 */
export function calculatePromoDiscountFils(subtotalFils, promo) {
  if (!promo || promo.status !== 'active' || subtotalFils <= 0) return 0;

  const minOrderFils = toFils(promo.min_order_amount || 0);
  if (subtotalFils < minOrderFils) return 0;

  let discountFils = 0;
  if (promo.discount_type === 'percentage') {
    const pct = Math.max(0, Math.min(100, Number(promo.discount_value) || 0));
    discountFils = Math.round((subtotalFils * pct) / 100);
    if (promo.max_discount) {
      discountFils = Math.min(discountFils, toFils(promo.max_discount));
    }
  } else {
    discountFils = Math.min(toFils(promo.discount_value || 0), subtotalFils);
  }

  return Math.max(0, Math.min(subtotalFils, discountFils));
}

/**
 * Computes authoritative service fee in integer fils from approved event configuration:
 * Supports: 'none' | 'fixed_per_booking' | 'fixed_per_ticket' | 'percentage'.
 */
export function computeServiceFeeFils({
  taxableTicketFils = 0,
  ticketCount = 0,
  serviceFee = 0,
  serviceFeeType = 'fixed_per_booking'
}) {
  const rawVal = Number(serviceFee);
  if (!Number.isFinite(rawVal) || rawVal <= 0 || serviceFeeType === 'none' || ticketCount <= 0) {
    return 0;
  }

  switch (serviceFeeType) {
    case 'fixed_per_ticket':
      return toFils(rawVal) * Math.max(0, parseInt(ticketCount, 10) || 0);
    case 'percentage': {
      const pct = Math.max(0, Math.min(100, rawVal));
      return Math.round((Math.max(0, taxableTicketFils) * pct) / 100);
    }
    case 'fixed_per_booking':
    default:
      return toFils(rawVal);
  }
}

/**
 * Authoritative Integer Minor-Unit (Fils) Order Total Calculation.
 * Supports:
 * - VAT-exclusive tickets (+5% UAE VAT on taxable discounted ticket amount + fee where applicable)
 * - VAT-inclusive ticket prices (extracts embedded VAT accurately without double-charging)
 * - Fixed per booking, fixed per ticket, percentage, or zero service fee
 */
export function calculateOrderTotals({
  items = [], // Array of { price, quantity }
  discountFils = 0,
  vatInclusive = false,
  vatRate = UAE_VAT_RATE,
  serviceFeeFils = 0,
  serviceFee = null,
  serviceFeeType = 'fixed_per_booking',
  serviceFeeVatInclusive = false
}) {
  const ticketCount = items.reduce((sum, item) => sum + Math.max(0, parseInt(item.quantity ?? 1, 10) || 0), 0);

  const subtotalFils = items.reduce((sum, item) => {
    const unitFils = toFils(item.price);
    const qty = Math.max(0, parseInt(item.quantity ?? 1, 10) || 0);
    return sum + unitFils * qty;
  }, 0);

  const safeDiscountFils = Math.max(0, Math.min(subtotalFils, Math.round(discountFils)));
  const discountedTicketsFils = Math.max(0, subtotalFils - safeDiscountFils);

  const resolvedFeeFils =
    serviceFee !== null && serviceFee !== undefined
      ? computeServiceFeeFils({
          taxableTicketFils: discountedTicketsFils,
          ticketCount,
          serviceFee,
          serviceFeeType
        })
      : Math.max(0, Math.round(serviceFeeFils));

  let netTicketsFils = 0;
  let ticketVatFils = 0;
  let feeVatFils = 0;
  let taxableFils = 0;
  let vatFils = 0;
  let totalFils = 0;

  if (vatInclusive) {
    // VAT is already embedded inside advertised ticket price — extract included VAT without adding it again
    ticketVatFils = Math.round(discountedTicketsFils - discountedTicketsFils / (1 + vatRate));
    netTicketsFils = Math.max(0, discountedTicketsFils - ticketVatFils);

    if (resolvedFeeFils > 0) {
      if (serviceFeeVatInclusive || vatRate === 0) {
        feeVatFils = Math.round(resolvedFeeFils - resolvedFeeFils / (1 + vatRate));
        taxableFils = netTicketsFils + Math.max(0, resolvedFeeFils - feeVatFils);
        vatFils = ticketVatFils + feeVatFils;
        totalFils = discountedTicketsFils + resolvedFeeFils;
      } else {
        // Tickets are VAT-inclusive while separately itemized service fee is taxable VAT-exclusive
        taxableFils = netTicketsFils + resolvedFeeFils;
        feeVatFils = Math.round(resolvedFeeFils * vatRate);
        vatFils = ticketVatFils + feeVatFils;
        totalFils = discountedTicketsFils + resolvedFeeFils + feeVatFils;
      }
    } else {
      taxableFils = netTicketsFils;
      vatFils = ticketVatFils;
      totalFils = discountedTicketsFils;
    }
  } else {
    // Standard VAT-exclusive ticket pricing + applicable VAT on discounted taxable amount
    taxableFils = discountedTicketsFils + (serviceFeeVatInclusive ? Math.round(resolvedFeeFils / (1 + vatRate)) : resolvedFeeFils);
    ticketVatFils = Math.round(discountedTicketsFils * vatRate);
    feeVatFils = serviceFeeVatInclusive
      ? Math.max(0, resolvedFeeFils - Math.round(resolvedFeeFils / (1 + vatRate)))
      : Math.round(resolvedFeeFils * vatRate);
    vatFils = Math.round((discountedTicketsFils + (serviceFeeVatInclusive ? 0 : resolvedFeeFils)) * vatRate) +
      (serviceFeeVatInclusive ? feeVatFils : 0);
    totalFils = discountedTicketsFils + resolvedFeeFils + (serviceFeeVatInclusive ? ticketVatFils : vatFils);
  }

  return {
    ticketCount,
    subtotalFils,
    discountFils: safeDiscountFils,
    discountedTicketsFils,
    taxableFils,
    vatFils,
    feeFils: resolvedFeeFils,
    totalFils,
    subtotalAed: fromFils(subtotalFils),
    discountAed: fromFils(safeDiscountFils),
    taxableAed: fromFils(taxableFils),
    vatAed: fromFils(vatFils),
    feeAed: fromFils(resolvedFeeFils),
    totalAed: fromFils(totalFils),
    vatInclusive: Boolean(vatInclusive),
    vatRate,
    serviceFeeType: resolvedFeeFils > 0 ? (serviceFeeType || 'fixed_per_booking') : 'none',
    pricingVersion: PRICING_VERSION,
    currency: AUTHORITATIVE_CURRENCY,
  };
}

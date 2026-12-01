/**
 * Authoritative Integer Minor-Unit (Fils) Pricing & VAT Calculation Engine for Ticket Mahal.
 * Authoritative booking currency: AED (1 AED = 100 Fils).
 * Never uses floating-point sums for checkout totals.
 */

export const UAE_VAT_RATE = 0.05; // 5% UAE Federal Value Added Tax
export const AUTHORITATIVE_CURRENCY = 'AED';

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
 * Authoritative Integer Minor-Unit (Fils) Order Total Calculation.
 * Handles both VAT-exclusive (standard +5% UAE VAT) and VAT-inclusive configurations
 * without double-taxation or floating-point rounding drift.
 */
export function calculateOrderTotals({
  items = [], // Array of { price, quantity }
  discountFils = 0,
  vatInclusive = false,
  vatRate = UAE_VAT_RATE,
  serviceFeeFils = 0,
}) {
  const subtotalFils = items.reduce((sum, item) => {
    const unitFils = toFils(item.price);
    const qty = Math.max(0, parseInt(item.quantity ?? 1, 10) || 0);
    return sum + unitFils * qty;
  }, 0);

  const safeDiscountFils = Math.max(0, Math.min(subtotalFils, Math.round(discountFils)));
  const taxableFils = Math.max(0, subtotalFils - safeDiscountFils);
  const safeFeeFils = Math.max(0, Math.round(serviceFeeFils));

  let vatFils = 0;
  let totalFils = 0;

  if (vatInclusive) {
    // VAT is already embedded inside ticket price — never add VAT a second time
    vatFils = Math.round(taxableFils - taxableFils / (1 + vatRate));
    totalFils = taxableFils + safeFeeFils;
  } else {
    // Standard VAT-exclusive ticket pricing + 5% UAE VAT
    vatFils = Math.round(taxableFils * vatRate);
    totalFils = taxableFils + vatFils + safeFeeFils;
  }

  return {
    subtotalFils,
    discountFils: safeDiscountFils,
    taxableFils,
    vatFils,
    feeFils: safeFeeFils,
    totalFils,
    subtotalAed: fromFils(subtotalFils),
    discountAed: fromFils(safeDiscountFils),
    vatAed: fromFils(vatFils),
    feeAed: fromFils(safeFeeFils),
    totalAed: fromFils(totalFils),
    vatInclusive: Boolean(vatInclusive),
    vatRate,
    currency: AUTHORITATIVE_CURRENCY,
  };
}

/**
 * Unified, Reusable Event Filtering, Dynamic Options & Allowlisted Sorting Engine (QA #18 & #19).
 * All date comparisons use Asia/Dubai (UTC+04:00).
 * All price filtering & sorting use authoritative numeric AED values.
 */

import { getUaePresetBounds, parseUaeDateTime } from './dateUtils.js';
import { getEventTicketCategories } from './pricingUtils.js';

export const SORT_OPTIONS = [
  { value: 'relevance', label: 'Relevance' },
  { value: 'date-asc', label: 'Date: Soonest First' },
  { value: 'date-desc', label: 'Date: Latest First' },
  { value: 'price-low', label: 'Price: Low to High' },
  { value: 'price-high', label: 'Price: High to Low' },
  { value: 'title-asc', label: 'Event Name: A–Z' },
  { value: 'title-desc', label: 'Event Name: Z–A' },
];

export const VALID_SORT_KEYS = new Set(SORT_OPTIONS.map((o) => o.value));

export const DATE_PRESETS = [
  { value: 'all', label: 'All Upcoming Dates' },
  { value: 'today', label: 'Today' },
  { value: 'tomorrow', label: 'Tomorrow' },
  { value: 'weekend', label: 'This Weekend' },
  { value: 'next7days', label: 'Next 7 Days' },
  { value: 'thisMonth', label: 'This Month' },
  { value: 'custom', label: 'Custom Date Range' },
];

export const VALID_DATE_PRESETS = new Set(DATE_PRESETS.map((p) => p.value));

/**
 * Dynamically extracts unique non-empty categories from published event records (no hardcoded duplicates).
 */
export function extractAvailableCategories(events = []) {
  const seen = new Map();
  events.forEach((ev) => {
    const raw = (ev.category || '').trim();
    if (!raw) return;
    const key = raw.toLowerCase();
    if (!seen.has(key)) {
      seen.set(key, raw);
    }
  });
  return Array.from(seen.values());
}

/**
 * Dynamically extracts actual supported cities from published events (no empty/fake cities).
 */
export function extractAvailableCities(events = []) {
  const seen = new Map();
  events.forEach((ev) => {
    const raw = (ev.city || '').trim();
    if (!raw) return;
    const key = raw.toLowerCase();
    if (!seen.has(key)) {
      seen.set(key, raw);
    }
  });
  return Array.from(seen.values());
}

/**
 * Computes authoritative min and max AED ticket price bounds dynamically across existing events.
 */
export function extractPriceBoundsAed(events = []) {
  const prices = [];
  events.forEach((ev) => {
    const p = Number(ev.startingPrice ?? ev.starting_price);
    if (Number.isFinite(p) && p >= 0) prices.push(p);

    const cats = getEventTicketCategories(ev);
    cats.forEach((c) => {
      if (c.status !== 'inactive' && Number.isFinite(c.price) && c.price >= 0) {
        prices.push(c.price);
      }
    });
  });

  if (prices.length === 0) return { min: 0, max: 500 };
  return {
    min: Math.floor(Math.min(...prices)),
    max: Math.ceil(Math.max(...prices)),
  };
}

/**
 * Resolves sortable numeric timestamp (UTC ms in Asia/Dubai) for an event.
 */
export function getEventTimestampMs(event) {
  if (event.availability?.eventStartMs) return event.availability.eventStartMs;
  const d = parseUaeDateTime(event.event_date || event.releaseDate, event.start_time || '19:30');
  return d ? d.getTime() : Number.MAX_SAFE_INTEGER;
}

/**
 * Filters events against all active filter groups using AND across groups and OR within multi-categories.
 */
export function filterEvents(events = [], filters = {}, nowMs = Date.now()) {
  const {
    categories = [],
    city = 'All Cities',
    venue = '',
    datePreset = 'all',
    dateFrom = '',
    dateTo = '',
    minPriceAed = '',
    maxPriceAed = '',
  } = filters;

  const hasCategories = Array.isArray(categories) && categories.length > 0;
  const catLowerSet = new Set((categories || []).map((c) => String(c).trim().toLowerCase()));

  const hasCity = city && city !== 'All' && city !== 'All Cities' && city !== 'All UAE Locations';
  const targetCityLower = hasCity ? String(city).trim().toLowerCase() : '';

  const hasVenue = Boolean(venue && String(venue).trim());
  const targetVenueLower = hasVenue ? String(venue).trim().toLowerCase() : '';

  const minVal = minPriceAed !== '' && minPriceAed !== null && minPriceAed !== undefined ? Number(minPriceAed) : null;
  const maxVal = maxPriceAed !== '' && maxPriceAed !== null && maxPriceAed !== undefined ? Number(maxPriceAed) : null;

  const hasDateFilter = datePreset && datePreset !== 'all';
  const dateBounds = hasDateFilter ? getUaePresetBounds(datePreset, nowMs, dateFrom, dateTo) : null;

  return events.filter((ev) => {
    // 1. Category (OR matching across selected categories)
    if (hasCategories) {
      const evCat = (ev.category || '').trim().toLowerCase();
      const evGenre = (ev.genre || '').trim().toLowerCase();
      const matched = Array.from(catLowerSet).some(
        (sel) => evCat === sel || evCat.includes(sel) || sel.includes(evCat) || evGenre.includes(sel)
      );
      if (!matched) return false;
    }

    // 2. City
    if (hasCity) {
      const evCity = (ev.city || '').trim().toLowerCase();
      if (evCity !== targetCityLower && !evCity.includes(targetCityLower)) {
        return false;
      }
    }

    // 3. Optional Venue filter
    if (hasVenue) {
      const evVenue = (ev.venue || ev.venue_name || '').trim().toLowerCase();
      if (!evVenue.includes(targetVenueLower)) {
        return false;
      }
    }

    // 4. Date filter in Asia/Dubai
    if (hasDateFilter && dateBounds) {
      // Ongoing cinema films have daily showtimes while not completed/ended, unless checking strict scheduled date
      const isOngoingDailyCinema =
        Boolean(ev.availability?.isOngoingCinema || ev.schedule_type === 'ongoing_cinema') &&
        !ev.availability?.isPastOrEnded;

      const ts = getEventTimestampMs(ev);
      if (!isOngoingDailyCinema) {
        if (!Number.isFinite(ts) || ts === Number.MAX_SAFE_INTEGER) return false;
        if (ts < dateBounds.startMs || ts > dateBounds.endMs) return false;
      }
      // Ongoing daily screenings play today/tomorrow/weekend/next7days/thisMonth unless user picked a specific past custom range before release
      else if (datePreset === 'custom' && dateBounds.endMs < nowMs - 86400000) {
        if (ts < dateBounds.startMs || ts > dateBounds.endMs) return false;
      }
    }

    // 5. Authoritative AED Price filter (supports free events price === 0)
    const evPrice = Number(ev.startingPrice ?? ev.starting_price ?? 0);
    if (minVal !== null && Number.isFinite(minVal) && minVal >= 0) {
      if (evPrice < minVal) return false;
    }
    if (maxVal !== null && Number.isFinite(maxVal) && maxVal >= 0) {
      if (evPrice > maxVal) return false;
    }

    return true;
  });
}

/**
 * Sorts events across the entire matching dataset using an allowlisted sort key.
 * Uses numeric prices (never string comparison) and UAE timestamps (never formatted strings).
 */
export function sortEvents(events = [], sortBy = 'date-asc') {
  const safeSort = VALID_SORT_KEYS.has(sortBy) ? sortBy : 'date-asc';
  const copy = [...events];

  switch (safeSort) {
    case 'relevance':
      return copy.sort((a, b) => (b._relevanceScore || 0) - (a._relevanceScore || 0));

    case 'date-asc':
      return copy.sort((a, b) => getEventTimestampMs(a) - getEventTimestampMs(b));

    case 'date-desc':
      return copy.sort((a, b) => {
        const tsA = getEventTimestampMs(a);
        const tsB = getEventTimestampMs(b);
        if (tsA === Number.MAX_SAFE_INTEGER && tsB === Number.MAX_SAFE_INTEGER) return 0;
        if (tsA === Number.MAX_SAFE_INTEGER) return 1;
        if (tsB === Number.MAX_SAFE_INTEGER) return -1;
        return tsB - tsA;
      });

    case 'price-low':
      return copy.sort((a, b) => {
        const pA = Number(a.startingPrice ?? a.starting_price);
        const pB = Number(b.startingPrice ?? b.starting_price);
        const nA = Number.isFinite(pA) ? pA : Number.MAX_SAFE_INTEGER;
        const nB = Number.isFinite(pB) ? pB : Number.MAX_SAFE_INTEGER;
        return nA - nB;
      });

    case 'price-high':
      return copy.sort((a, b) => {
        const pA = Number(a.startingPrice ?? a.starting_price);
        const pB = Number(b.startingPrice ?? b.starting_price);
        const nA = Number.isFinite(pA) ? pA : -1;
        const nB = Number.isFinite(pB) ? pB : -1;
        return nB - nA;
      });

    case 'title-asc':
      return copy.sort((a, b) =>
        (a.title || a.event_name || '').localeCompare(b.title || b.event_name || '', 'en', { sensitivity: 'base' })
      );

    case 'title-desc':
      return copy.sort((a, b) =>
        (b.title || b.event_name || '').localeCompare(a.title || a.event_name || '', 'en', { sensitivity: 'base' })
      );

    default:
      return copy;
  }
}

/**
 * Safely reads and validates filters + sort state from URLSearchParams.
 * Handles invalid/malformed parameters gracefully without crashing.
 */
export function parseFiltersFromUrl(searchParams, defaultSort = 'date-asc') {
  const safeDefaultSort = VALID_SORT_KEYS.has(defaultSort) ? defaultSort : 'date-asc';
  if (!searchParams) {
    return {
      categories: [],
      city: 'All Cities',
      venue: '',
      datePreset: 'all',
      dateFrom: '',
      dateTo: '',
      minPriceAed: '',
      maxPriceAed: '',
      sort: safeDefaultSort,
    };
  }

  // Categories can be comma-separated (`categories=Movies,Concerts`) or single (`category=Movies`)
  const rawCats = searchParams.get('categories') || searchParams.get('category') || '';
  const categories = rawCats
    .split(',')
    .map((c) => c.trim())
    .filter((c) => c && c.toLowerCase() !== 'all');

  const rawCity = searchParams.get('city') || searchParams.get('location') || 'All Cities';
  const city =
    rawCity === 'All UAE Locations' || rawCity === 'All' || !rawCity.trim()
      ? 'All Cities'
      : rawCity.trim().slice(0, 60);

  const venue = (searchParams.get('venue') || '').trim().slice(0, 100);

  const rawDatePreset = searchParams.get('date') || 'all';
  const datePreset = VALID_DATE_PRESETS.has(rawDatePreset) ? rawDatePreset : 'all';

  const isValidIsoDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s);
  const rawFrom = (searchParams.get('from') || '').trim();
  const rawTo = (searchParams.get('to') || '').trim();
  const dateFrom = isValidIsoDate(rawFrom) ? rawFrom : '';
  const dateTo = isValidIsoDate(rawTo) ? rawTo : '';

  const parseNumParam = (val) => {
    if (val === null || val === undefined || val === '') return '';
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 && n <= 1000000 ? String(n) : '';
  };

  const minPriceAed = parseNumParam(searchParams.get('minPrice'));
  const maxPriceAed = parseNumParam(searchParams.get('maxPrice'));

  const rawSort = searchParams.get('sort') || safeDefaultSort;
  const sort = VALID_SORT_KEYS.has(rawSort) ? rawSort : safeDefaultSort;

  return {
    categories,
    city,
    venue,
    datePreset,
    dateFrom,
    dateTo,
    minPriceAed,
    maxPriceAed,
    sort,
  };
}

/**
 * Serializes active filters & sort state back into URLSearchParams while preserving query `q`.
 */
export function buildUpdatedSearchParams(existingParams, updates, defaultSort = 'date-asc') {
  const next = new URLSearchParams(existingParams);

  if (updates.categories !== undefined) {
    next.delete('category');
    if (Array.isArray(updates.categories) && updates.categories.length > 0) {
      next.set('categories', updates.categories.join(','));
    } else {
      next.delete('categories');
    }
  }

  if (updates.city !== undefined) {
    next.delete('location');
    if (updates.city && updates.city !== 'All Cities' && updates.city !== 'All UAE Locations' && updates.city !== 'All') {
      next.set('city', updates.city);
    } else {
      next.delete('city');
    }
  }

  if (updates.venue !== undefined) {
    if (updates.venue) next.set('venue', updates.venue);
    else next.delete('venue');
  }

  if (updates.datePreset !== undefined) {
    if (updates.datePreset && updates.datePreset !== 'all') next.set('date', updates.datePreset);
    else {
      next.delete('date');
      next.delete('from');
      next.delete('to');
    }
  }

  if (updates.dateFrom !== undefined) {
    if (updates.dateFrom) next.set('from', updates.dateFrom);
    else next.delete('from');
  }

  if (updates.dateTo !== undefined) {
    if (updates.dateTo) next.set('to', updates.dateTo);
    else next.delete('to');
  }

  if (updates.minPriceAed !== undefined) {
    if (updates.minPriceAed !== '' && updates.minPriceAed !== null) next.set('minPrice', String(updates.minPriceAed));
    else next.delete('minPrice');
  }

  if (updates.maxPriceAed !== undefined) {
    if (updates.maxPriceAed !== '' && updates.maxPriceAed !== null) next.set('maxPrice', String(updates.maxPriceAed));
    else next.delete('maxPrice');
  }

  if (updates.sort !== undefined) {
    if (updates.sort && updates.sort !== defaultSort && VALID_SORT_KEYS.has(updates.sort)) {
      next.set('sort', updates.sort);
    } else {
      next.delete('sort');
    }
  }

  return next;
}

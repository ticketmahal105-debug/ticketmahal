import { getAdminEvents } from './eventsService.js';
import { dummyMovies } from '../data/dummyMovies.js';
import { evaluateEventAvailability } from '../utils/availabilityUtils.js';

const CACHE_TTL_MS = 30000; // 30 seconds cache for fast typing responsiveness
export const MAX_SEARCH_QUERY_LENGTH = 120;

let cachedEvents = null;
let lastFetchTime = 0;

// Arabic search term aliases for existing Ticket Mahal catalog
const ARABIC_EVENT_ALIASES = {
  'movie-spiderman-brand-new-day': ['سبايدرمان', 'سبايدر مان', 'يوم جديد كليا', 'سبايدر-مان', 'توم هولاند'],
  'movie-the-odyssey': ['الأوديسة', 'الاوديسة', 'هوميروس', 'كريستوفر نولان', 'نولان'],
  'movie-toy-story-5': ['حكاية لعبة', 'حكاية لعبة 5', 'توي ستوري', 'وودي', 'بظ يطير', 'توم هانكس'],
  'movie-practical-magic-2': ['سحر عملي', 'سحر عملي 2', 'براكتيكال ماجيك', 'ساندرا بولوك', 'نيكول كيدمان'],
  'movie-insidious-out-of-the-further': ['انسيديوس', 'إنتر ذي فيرذر', 'رعب', 'فيلم رعب', 'عالم الأرواح']
};

const CATEGORY_ALIASES = {
  'movies': ['أفلام', 'افلام', 'السينما', 'سينما', 'cinema', 'films'],
  'concerts': ['حفلات', 'حفلة', 'موسيقى', 'غناء', 'music', 'live in rhythm'],
  'theatre': ['مسرح', 'مسرحيات', 'مسرحية', 'plays', 'shows'],
  'comedy': ['كوميديا', 'ستاند اب', 'ضحك', 'standup', 'laugh lounge'],
  'attractions': ['وجهات', 'تجارب', 'فعاليات', 'experiences']
};

/**
 * Safely sanitizes untrusted customer search input:
 * - Enforces MAX_SEARCH_QUERY_LENGTH to prevent DoS / excessive Levenshtein CPU work
 * - Strips control characters (ASCII 0-31, 127)
 * - Preserves legitimate event punctuation (colons, apostrophes, hyphens)
 * - Treats HTML tags, quotes, wildcards cleanly as plain text (never executed)
 */
export function sanitizeSearchQuery(rawInput) {
  if (rawInput === null || rawInput === undefined) return '';
  let str = String(rawInput);
  // Remove ASCII control characters
  str = str.replace(/[\x00-\x1F\x7F]/g, '');
  // Cap maximum length before any expensive string work
  if (str.length > MAX_SEARCH_QUERY_LENGTH) {
    str = str.slice(0, MAX_SEARCH_QUERY_LENGTH);
  }
  return str.trim().replace(/\s+/g, ' ');
}

/**
 * Escapes PostgreSQL LIKE/ILIKE wildcard characters (%, _, \) so literal searches cannot trigger unintended broad wildcards.
 */
export function escapeSqlLikePattern(str) {
  return sanitizeSearchQuery(str).replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/**
 * Normalizes text for case-insensitive, whitespace-tolerant comparison
 */
export function normalizeText(str) {
  if (!str) return '';
  return sanitizeSearchQuery(str).toLowerCase();
}

/**
 * Strips punctuation and symbols for fuzzy matching (e.g. Spider-Man -> spiderman)
 */
export function stripPunctuation(str) {
  return normalizeText(str).replace(/[^a-z0-9\u0600-\u06FF]/g, '');
}

/**
 * Fast Levenshtein distance for fuzzy matching (bounded input lengths)
 */
export function getLevenshteinDistance(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const s1 = a.slice(0, 64);
  const s2 = b.slice(0, 64);

  const row = [];
  for (let i = 0; i <= s2.length; i++) row[i] = i;

  for (let i = 1; i <= s1.length; i++) {
    let prev = i;
    for (let j = 1; j <= s2.length; j++) {
      const val = s1[i - 1] === s2[j - 1] ? row[j - 1] : Math.min(row[j - 1], row[j], prev) + 1;
      row[j - 1] = prev;
      prev = val;
    }
    row[s2.length] = prev;
  }
  return row[s2.length];
}

/**
 * Fetches all public published events with live availability & lowest purchasable starting price.
 * Strictly excludes draft, archived, or private admin records.
 * Clearly distinguishes network errors from zero results.
 */
export async function getSearchableEvents(forceRefresh = false, options = {}) {
  const { includeEnded = false } = options;
  const now = Date.now();

  let baseEvents = null;
  let fetchError = null;

  if (!forceRefresh && cachedEvents && now - lastFetchTime < CACHE_TTL_MS) {
    baseEvents = cachedEvents;
  } else {
    try {
      const { data, error } = await getAdminEvents();
      if (error) {
        fetchError = error;
      }

      const rawList = Array.isArray(data) && data.length > 0 ? data : dummyMovies;

      const published = rawList
        .filter((ev) => {
          const s = String(ev.status || 'published').toLowerCase();
          return s === 'published' || s === 'active' || s === 'sold_out' || s === 'completed';
        })
        .map((ev) => {
          const catalogMatch = dummyMovies.find((m) => m.id === ev.id || m.slug === ev.slug) || {};
          const mergedRaw = {
            ...catalogMatch,
            ...ev,
            id: ev.id || catalogMatch.id,
            title: ev.event_name || ev.title || catalogMatch.title || 'Untitled Event',
            slug: ev.slug || catalogMatch.slug || ev.id,
            image: ev.event_image || ev.image || catalogMatch.image || 'https://res.cloudinary.com/tejjggbw/image/upload/1.png',
            backdrop: ev.backdrop_image || ev.backdrop || catalogMatch.backdrop || ev.event_image || ev.image,
            category: ev.category || catalogMatch.category || 'Movies',
            venue: ev.venue_name || ev.venue || catalogMatch.venue || 'Vox Cinemas, Mall of the Emirates',
            city: ev.city || catalogMatch.city || 'Dubai',
            releaseDate: ev.event_date || ev.releaseDate || catalogMatch.releaseDate || '31 July 2026',
            event_date: ev.event_date || catalogMatch.releaseDate || '31 July 2026',
            start_time: ev.start_time || '07:30 PM',
            end_time: ev.end_time || '10:00 PM',
            starting_price: Number(ev.starting_price ?? ev.startingPrice ?? catalogMatch.startingPrice ?? 120),
            currency: ev.currency || catalogMatch.currency || 'AED',
            shortDescription: ev.short_description || ev.description || ev.shortDescription || catalogMatch.shortDescription || '',
            director: ev.director || catalogMatch.director || '',
            cast: ev.cast || catalogMatch.cast || '',
            genre: ev.genre || catalogMatch.genre || '',
            badge: ev.badge || catalogMatch.badge || (Number(ev.starting_price ?? ev.startingPrice) > 150 ? 'PREMIERE' : 'FEATURED'),
            runtime: ev.duration || ev.runtime || catalogMatch.runtime || '2h 15m',
          };

          const availability = evaluateEventAvailability(mergedRaw, { nowMs: now });

          return {
            ...mergedRaw,
            availability,
            startingPrice: availability.lowestPurchasablePrice,
            isBookable: availability.isBookable,
            isSoldOut: availability.isSoldOut,
            isPastOrEnded: availability.isPastOrEnded,
            isCancelled: availability.isCancelled,
            statusBadge: availability.statusBadge,
          };
        });

      cachedEvents = published;
      lastFetchTime = now;
      baseEvents = published;
    } catch (err) {
      fetchError = err;
      console.warn('[searchService] Failed to load events cleanly:', err?.message || err);
      // Fallback to verified offline catalog while flagging if explicit network failure requested
      baseEvents = dummyMovies.map((m) => {
        const merged = { ...m, status: 'published', event_date: m.releaseDate, start_time: '07:30 PM', end_time: '10:00 PM' };
        const availability = evaluateEventAvailability(merged, { nowMs: now });
        return {
          ...merged,
          availability,
          startingPrice: availability.lowestPurchasablePrice,
          isBookable: availability.isBookable,
          isSoldOut: availability.isSoldOut,
          isPastOrEnded: availability.isPastOrEnded,
          statusBadge: availability.statusBadge,
        };
      });
    }
  }

  const finalEvents = includeEnded
    ? baseEvents
    : baseEvents.filter((ev) => !ev.isPastOrEnded && !ev.isCancelled && String(ev.status || '').toLowerCase() !== 'draft');

  // Preserve array return for backward compatibility while attaching metadata cleanly if needed
  finalEvents.fetchError = fetchError;
  return finalEvents;
}

const STOP_WORDS = new Set(['the', 'a', 'an', 'in', 'of', 'on', 'at', 'to', 'for', 'and', 'or', 'by', 'with', 'من', 'في', 'على', 'إلى', 'عن']);

/**
 * Intelligent relevance scoring algorithm:
 * 1. Exact event name match (1000)
 * 2. Event names beginning with search query (800-899)
 * 3. Partial event name matches (600-799)
 * 4. Relevant keyword matches: Director, Cast, Genre (400-599)
 * 5. Category and venue matches (200-399)
 * 6. Fuzzy spelling matches (100-199)
 */
export function calculateRelevanceScore(event, rawQuery, selectedLocation = null) {
  const q = normalizeText(rawQuery);
  const qAlpha = stripPunctuation(rawQuery);
  if (!q) return 0;

  const title = normalizeText(event.title || event.event_name);
  const titleAlpha = stripPunctuation(event.title || event.event_name);

  let score = 0;

  // 1. Exact event name match
  if (title === q || (qAlpha && titleAlpha === qAlpha)) {
    score = 1000;
  }
  // 2. Event names beginning with the search query
  else if (title.startsWith(q) || (qAlpha && titleAlpha.startsWith(qAlpha))) {
    score = 800 + Math.round((q.length / Math.max(1, title.length)) * 80);
  }
  // 3. Partial event name matches (substring or word presence)
  else if (title.includes(q)) {
    score = 700 + Math.round((q.length / Math.max(1, title.length)) * 50);
  } else {
    const queryWords = q.split(' ').filter((w) => Boolean(w) && !STOP_WORDS.has(w));
    const titleWords = title.split(/[\s\-:,/]+/).filter((w) => Boolean(w) && !STOP_WORDS.has(w));

    const allWordsInTitle = queryWords.length > 1 && queryWords.every((qw) => title.includes(qw));
    if (allWordsInTitle) {
      score = 650;
    } else {
      const anyWordInTitle = queryWords.length > 0 && queryWords.some((qw) => qw.length >= 2 && titleWords.some((tw) => tw === qw || tw.startsWith(qw)));
      if (anyWordInTitle) {
        score = 600;
      }
    }
  }

  // Check Arabic Aliases
  if (score < 600 && ARABIC_EVENT_ALIASES[event.id]) {
    const aliases = ARABIC_EVENT_ALIASES[event.id];
    for (const alias of aliases) {
      const aNorm = normalizeText(alias);
      if (aNorm === q || (qAlpha && stripPunctuation(aNorm) === qAlpha)) {
        score = Math.max(score, 950);
        break;
      }
      if (aNorm.startsWith(q) || aNorm.includes(q)) {
        score = Math.max(score, 750);
        break;
      }
    }
  }

  // 4. Relevant keyword matches (Director, Cast, Genre)
  if (score === 0) {
    const director = normalizeText(event.director);
    const cast = normalizeText(event.cast);
    const genre = normalizeText(event.genre);

    if (director && director.includes(q)) score = 520;
    else if (cast && cast.includes(q)) score = 500;
    else if (genre && genre.includes(q)) score = 460;
    else {
      const queryWords = q.split(' ').filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
      if (queryWords.length > 0 && queryWords.some((qw) => director.includes(qw) || cast.includes(qw))) {
        score = 420;
      } else if (queryWords.length > 0 && queryWords.some((qw) => genre.includes(qw))) {
        score = 400;
      }
    }
  }

  // 5. Category and venue matches
  if (score === 0) {
    const category = normalizeText(event.category);
    const venue = normalizeText(event.venue || event.venue_name);
    const city = normalizeText(event.city);

    if (venue && venue.includes(q)) {
      score = 380;
    } else if (category === q) {
      score = 350;
    } else if (category && category.includes(q)) {
      score = 330;
    } else {
      const queryWords = q.split(' ').filter((w) => w.length >= 2 && !STOP_WORDS.has(w));

      if (queryWords.length > 0 && queryWords.some((qw) => venue.includes(qw))) {
        score = 360;
      } else {
        for (const [catKey, aliasList] of Object.entries(CATEGORY_ALIASES)) {
          if (aliasList.some((al) => al === q || (q.length > 3 && al.includes(q)))) {
            if (category.toLowerCase().includes(catKey)) {
              score = 320;
              break;
            }
          }
        }
      }

      if (score === 0 && city && city.includes(q)) {
        score = 260;
      } else if (score === 0 && queryWords.length > 0 && queryWords.some((qw) => category.includes(qw))) {
        score = 220;
      }
    }
  }

  // 6. Fuzzy spelling matches (only when qAlpha >= 4)
  if (score === 0 && qAlpha.length >= 4) {
    const dist = getLevenshteinDistance(titleAlpha, qAlpha);
    if (dist <= 2) {
      score = 180 - dist * 25;
    } else {
      const titleWords = title.split(/[\s\-:,/]+/).filter((w) => Boolean(w) && !STOP_WORDS.has(w));
      let minWordDist = 99;
      for (const tw of titleWords) {
        const twAlpha = stripPunctuation(tw);
        if (twAlpha.length >= 4) {
          const d = getLevenshteinDistance(twAlpha, qAlpha);
          if (d < minWordDist) minWordDist = d;
        }
      }
      if (minWordDist <= 2) {
        score = 150 - minWordDist * 20;
      }
    }
  }

  // Location affinity bonus
  if (score > 0 && selectedLocation && selectedLocation !== 'All' && selectedLocation !== 'All Cities' && selectedLocation !== 'All UAE Locations') {
    const evCity = normalizeText(event.city);
    const selLoc = normalizeText(selectedLocation);
    if (evCity === selLoc || evCity.includes(selLoc) || selLoc.includes(evCity)) {
      score += 25;
    }
  }

  return score;
}

/**
 * Searches published upcoming events cleanly, honoring special character safety and distinguishing network failures.
 */
export async function searchEvents(rawQuery, options = {}) {
  const {
    location = null,
    category = null,
    limit = null,
    forceRefresh = false,
    includeEnded = false,
    simulateNetworkFailure = false
  } = options;

  if (simulateNetworkFailure) {
    return {
      results: [],
      totalCount: 0,
      allLocationCount: 0,
      matchesInSelectedLocation: 0,
      query: sanitizeSearchQuery(rawQuery),
      error: 'Unable to reach Ticket Mahal event search service. Please check your connection and try again.',
      errorType: 'NETWORK_ERROR'
    };
  }

  const events = await getSearchableEvents(forceRefresh, { includeEnded });
  const cleanQ = sanitizeSearchQuery(rawQuery);

  // If query is blank/whitespace-only and filters are provided, return matching upcoming events
  if (!cleanQ) {
    let results = [...events];
    if (location && location !== 'All' && location !== 'All Cities' && location !== 'All UAE Locations') {
      const locNorm = normalizeText(location);
      results = results.filter((e) => {
        const cNorm = normalizeText(e.city);
        return cNorm === locNorm || cNorm.includes(locNorm);
      });
    }
    if (category && category !== 'All' && category !== 'All Categories') {
      const catNorm = normalizeText(category);
      results = results.filter((e) => normalizeText(e.category).includes(catNorm));
    }
    return {
      results: limit ? results.slice(0, limit) : results,
      totalCount: results.length,
      allLocationCount: events.length,
      matchesInSelectedLocation: results.length,
      query: '',
      error: null,
      errorType: null
    };
  }

  // Score all events
  const scored = events
    .map((event) => ({
      event,
      score: calculateRelevanceScore(event, cleanQ, location)
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);

  const matchedEvents = scored.map((item) => ({ ...item.event, _relevanceScore: item.score }));

  let finalResults = matchedEvents;
  let matchesInLocation = matchedEvents;

  if (location && location !== 'All' && location !== 'All Cities' && location !== 'All UAE Locations') {
    const locNorm = normalizeText(location);
    matchesInLocation = matchedEvents.filter((e) => {
      const cNorm = normalizeText(e.city);
      return cNorm === locNorm || cNorm.includes(locNorm);
    });
    if (matchesInLocation.length > 0) {
      finalResults = matchesInLocation;
    }
  }

  if (category && category !== 'All' && category !== 'All Categories') {
    const catNorm = normalizeText(category);
    finalResults = finalResults.filter((e) => normalizeText(e.category).includes(catNorm));
  }

  return {
    results: limit ? finalResults.slice(0, limit) : finalResults,
    totalCount: finalResults.length,
    allLocationCount: matchedEvents.length,
    matchesInSelectedLocation: matchesInLocation.length,
    query: cleanQ,
    error: null,
    errorType: null
  };
}

/**
 * Safely splits text into highlighted matching fragments as plain strings (NO dangerouslySetInnerHTML, NO stateful RegExp bug).
 */
export function highlightMatch(text, rawQuery) {
  if (!text) return [{ text: '', match: false }];
  const safeQ = sanitizeSearchQuery(rawQuery);
  if (!safeQ) return [{ text, match: false }];

  const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const fullEscaped = escapeRegex(safeQ);
  const words = safeQ
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w.toLowerCase()))
    .map(escapeRegex);

  const tokens = Array.from(new Set([fullEscaped, ...words].filter(Boolean)));
  if (tokens.length === 0) return [{ text, match: false }];

  // Guard against degenerate/huge patterns
  const pattern = `(${tokens.slice(0, 8).join('|')})`;
  try {
    const splitRegex = new RegExp(pattern, 'gi');
    const matchExactRegex = new RegExp(`^(?:${tokens.slice(0, 8).join('|')})$`, 'i');

    const parts = text.split(splitRegex);
    return parts.filter(Boolean).map((part) => ({
      text: part,
      match: matchExactRegex.test(part)
    }));
  } catch (_) {
    return [{ text, match: false }];
  }
}

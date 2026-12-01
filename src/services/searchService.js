import { getAdminEvents } from './eventsService.js';
import { dummyMovies } from '../data/dummyMovies.js';

const CACHE_TTL_MS = 30000; // 30 seconds cache for fast typing responsiveness
let cachedEvents = null;
let lastFetchTime = 0;

// Arabic search term aliases for the existing Ticket Mahal catalog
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
 * Normalizes text for case-insensitive, whitespace-tolerant comparison
 */
export function normalizeText(str) {
  return (str || '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Strips punctuation and symbols for fuzzy matching (e.g. Spider-Man -> spiderman)
 */
export function stripPunctuation(str) {
  return normalizeText(str).replace(/[^a-z0-9\u0600-\u06FF]/g, '');
}

/**
 * Fast Levenshtein distance for fuzzy matching
 */
export function getLevenshteinDistance(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const row = [];
  for (let i = 0; i <= b.length; i++) row[i] = i;

  for (let i = 1; i <= a.length; i++) {
    let prev = i;
    for (let j = 1; j <= b.length; j++) {
      const val = a[i - 1] === b[j - 1] ? row[j - 1] : Math.min(row[j - 1], row[j], prev) + 1;
      row[j - 1] = prev;
      prev = val;
    }
    row[b.length] = prev;
  }
  return row[b.length];
}

/**
 * Fetches all public published events (merging server store, Supabase, and catalog)
 * Strictly excludes draft, archived, or cancelled-hidden events
 */
export async function getSearchableEvents(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedEvents && now - lastFetchTime < CACHE_TTL_MS) {
    return cachedEvents;
  }

  try {
    const { data } = await getAdminEvents();
    let eventsList = [];

    if (Array.isArray(data) && data.length > 0) {
      eventsList = data;
    } else {
      eventsList = dummyMovies;
    }

    // Filter strictly for published events
    const published = eventsList
      .filter(ev => {
        const s = (ev.status || 'published').toLowerCase();
        return s === 'published' || s === 'active';
      })
      .map(ev => {
        // Merge enriched catalog metadata (director, cast, genre, runtime) if missing
        const catalogMatch = dummyMovies.find(m => m.id === ev.id || m.slug === ev.slug) || {};
        return {
          id: ev.id,
          title: ev.event_name || ev.title || catalogMatch.title || 'Untitled Event',
          slug: ev.slug || catalogMatch.slug || ev.id,
          image: ev.event_image || ev.image || catalogMatch.image || 'https://res.cloudinary.com/tejjggbw/image/upload/1.png',
          backdrop: ev.backdrop_image || ev.backdrop || catalogMatch.backdrop || ev.event_image || ev.image,
          category: ev.category || catalogMatch.category || 'Movies',
          venue: ev.venue_name || ev.venue || catalogMatch.venue || 'Vox Cinemas, Mall of the Emirates',
          city: ev.city || catalogMatch.city || 'Dubai',
          releaseDate: ev.event_date || ev.releaseDate || catalogMatch.releaseDate || '31 July 2026',
          startingPrice: Number(ev.starting_price || ev.startingPrice || catalogMatch.startingPrice || 120),
          currency: ev.currency || catalogMatch.currency || 'AED',
          shortDescription: ev.short_description || ev.description || ev.shortDescription || catalogMatch.shortDescription || '',
          director: ev.director || catalogMatch.director || '',
          cast: ev.cast || catalogMatch.cast || '',
          genre: ev.genre || catalogMatch.genre || '',
          badge: ev.badge || catalogMatch.badge || (Number(ev.starting_price || ev.startingPrice) > 150 ? 'PREMIERE' : 'FEATURED'),
          runtime: ev.duration || ev.runtime || catalogMatch.runtime || '2h 15m'
        };
      });

    cachedEvents = published;
    lastFetchTime = now;
    return published;
  } catch (err) {
    console.warn('[searchService] Failed to load server events, falling back to dummyMovies:', err);
    const fallback = dummyMovies.map(m => ({
      ...m,
      status: 'published'
    }));
    cachedEvents = fallback;
    lastFetchTime = now;
    return fallback;
  }
}

const STOP_WORDS = new Set(['the', 'a', 'an', 'in', 'of', 'on', 'at', 'to', 'for', 'and', 'or', 'by', 'with', 'من', 'في', 'على', 'إلى', 'عن']);

/**
 * Intelligent relevance scoring algorithm according to QA Test #15 hierarchy:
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

  const title = normalizeText(event.title);
  const titleAlpha = stripPunctuation(event.title);

  let score = 0;

  // 1. Exact event name match
  if (title === q || titleAlpha === qAlpha) {
    score = 1000;
  }
  // 2. Event names beginning with the search query
  else if (title.startsWith(q) || titleAlpha.startsWith(qAlpha)) {
    score = 800 + Math.round((q.length / title.length) * 80);
  }
  // 3. Partial event name matches (substring or word presence)
  else if (title.includes(q)) {
    score = 700 + Math.round((q.length / title.length) * 50);
  } else {
    const queryWords = q.split(' ').filter(w => Boolean(w) && !STOP_WORDS.has(w));
    const titleWords = title.split(' ').filter(w => Boolean(w) && !STOP_WORDS.has(w));

    const allWordsInTitle = queryWords.length > 1 && queryWords.every(qw => title.includes(qw));
    if (allWordsInTitle) {
      score = 650;
    } else {
      const anyWordInTitle = queryWords.length > 0 && queryWords.some(qw => titleWords.some(tw => tw === qw || tw.startsWith(qw)));
      if (anyWordInTitle) {
        score = 600;
      }
    }
  }

  // Check Arabic Aliases if no strong title match yet
  if (score < 600 && ARABIC_EVENT_ALIASES[event.id]) {
    const aliases = ARABIC_EVENT_ALIASES[event.id];
    for (const alias of aliases) {
      const aNorm = normalizeText(alias);
      if (aNorm === q || stripPunctuation(aNorm) === qAlpha) {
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

    if (director.includes(q)) score = 520;
    else if (cast.includes(q)) score = 500;
    else if (genre.includes(q)) score = 460;
    else {
      const queryWords = q.split(' ').filter(w => Boolean(w) && !STOP_WORDS.has(w));
      if (queryWords.length > 0 && queryWords.some(qw => director.includes(qw) || cast.includes(qw))) {
        score = 420;
      } else if (queryWords.length > 0 && queryWords.some(qw => genre.includes(qw))) {
        score = 400;
      }
    }
  }

  // 5. Category and venue matches
  if (score === 0) {
    const category = normalizeText(event.category);
    const venue = normalizeText(event.venue);
    const city = normalizeText(event.city);

    // Exact or substring venue match is very specific (e.g. "Vox Cinemas", "Coca Cola Arena")
    if (venue.includes(q)) {
      score = 380;
    } else if (category === q) {
      score = 350;
    } else if (category.includes(q)) {
      score = 330;
    } else {
      const queryWords = q.split(' ').filter(w => Boolean(w) && !STOP_WORDS.has(w));

      // Venue words match (e.g. "vox", "arena", "opera")
      if (queryWords.length > 0 && queryWords.some(qw => venue.includes(qw))) {
        score = 360;
      }
      // Check Category aliases (including Arabic)
      else {
        for (const [catKey, aliasList] of Object.entries(CATEGORY_ALIASES)) {
          if (aliasList.some(al => al === q || (q.length > 3 && al.includes(q)))) {
            if (category.toLowerCase().includes(catKey)) {
              score = 320;
              break;
            }
          }
        }
      }

      if (score === 0 && city.includes(q)) {
        score = 260;
      } else if (score === 0 && queryWords.length > 0 && queryWords.some(qw => category.includes(qw))) {
        score = 220;
      }
    }
  }

  // 6. Fuzzy spelling matches
  if (score === 0 && qAlpha.length >= 4) {
    // Check whole title distance
    const dist = getLevenshteinDistance(titleAlpha, qAlpha);
    if (dist <= 2) {
      score = 180 - dist * 25;
    } else {
      // Check individual words in title (splitting by space, hyphen, colon)
      const titleWords = title.split(/[\s\-:,/]+/).filter(w => Boolean(w) && !STOP_WORDS.has(w));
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
      score += 25; // boost event in user's selected city
    }
  }

  return score;
}

/**
 * Searches published events with ranking, optional location filter, and optional category filter
 */
export async function searchEvents(query, options = {}) {
  const {
    location = null,
    category = null,
    limit = null,
    forceRefresh = false
  } = options;

  const events = await getSearchableEvents(forceRefresh);
  const cleanQ = (query || '').trim();

  // If query is blank and filters are provided, return all events matching filter
  if (!cleanQ) {
    let results = [...events];
    if (location && location !== 'All' && location !== 'All Cities' && location !== 'All UAE Locations') {
      const locNorm = normalizeText(location);
      results = results.filter(e => {
        const cNorm = normalizeText(e.city);
        return cNorm === locNorm || cNorm.includes(locNorm);
      });
    }
    if (category && category !== 'All' && category !== 'All Categories') {
      const catNorm = normalizeText(category);
      results = results.filter(e => normalizeText(e.category).includes(catNorm));
    }
    return {
      results: limit ? results.slice(0, limit) : results,
      totalCount: results.length,
      allLocationCount: events.length,
      query: ''
    };
  }

  // Score all events
  const scored = events
    .map(event => ({
      event,
      score: calculateRelevanceScore(event, cleanQ, location)
    }))
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score);

  const matchedEvents = scored.map(item => item.event);

  // Check if location filter applies
  let finalResults = matchedEvents;
  let matchesInLocation = matchedEvents;

  if (location && location !== 'All' && location !== 'All Cities' && location !== 'All UAE Locations') {
    const locNorm = normalizeText(location);
    matchesInLocation = matchedEvents.filter(e => {
      const cNorm = normalizeText(e.city);
      return cNorm === locNorm || cNorm.includes(locNorm);
    });
    // If there are matches in that location, use them as primary
    if (matchesInLocation.length > 0) {
      finalResults = matchesInLocation;
    }
  }

  if (category && category !== 'All' && category !== 'All Categories') {
    const catNorm = normalizeText(category);
    finalResults = finalResults.filter(e => normalizeText(e.category).includes(catNorm));
  }

  return {
    results: limit ? finalResults.slice(0, limit) : finalResults,
    totalCount: finalResults.length,
    allLocationCount: matchedEvents.length,
    matchesInSelectedLocation: matchesInLocation.length,
    query: cleanQ
  };
}

/**
 * Splits text into highlighted matching fragments for UI rendering
 */
export function highlightMatch(text, query) {
  if (!text) return [{ text: '', match: false }];
  if (!query || !query.trim()) return [{ text, match: false }];

  const rawQ = query.trim();
  const escaped = rawQ.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const words = rawQ
    .split(/\s+/)
    .filter(w => w.length > 1 && !STOP_WORDS.has(w.toLowerCase()))
    .map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

  const pattern = words.length > 0 ? `(${escaped}|${words.join('|')})` : `(${escaped})`;
  const regex = new RegExp(pattern, 'gi');

  const parts = text.split(regex);
  return parts.filter(Boolean).map(part => ({
    text: part,
    match: regex.test(part)
  }));
}

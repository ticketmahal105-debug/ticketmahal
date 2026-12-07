import { createClient } from '@supabase/supabase-js';
import { getAllEventsFromStore } from './persistenceService.js';
import { dummyMovies } from '../../src/data/dummyMovies.js';
import { buildPublicEventUrl } from '../../src/utils/shareUtils.js';
import { STATIC_SITEMAP_PATHS, buildCanonicalUrl } from '../../src/utils/seoUtils.js';

export const SITEMAP_MAX_URLS_PER_FILE = 45000;
export const PUBLIC_SITEMAP_STATUSES = new Set(['published', 'active', 'sold_out', 'completed']);
export const EXCLUDED_SITEMAP_STATUSES = new Set([
  'draft',
  'unpublished',
  'private',
  'deleted',
  'hidden',
  'archived',
  'cancelled',
]);

let cachedSnapshot = null;
let cachedAtMs = 0;
const CACHE_TTL_MS = 60 * 1000; // 60 seconds short server cache + immediate invalidation on admin mutations

export function invalidateSitemapCache() {
  cachedSnapshot = null;
  cachedAtMs = 0;
}

export function escapeXml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizeValidIsoDate(rawDate) {
  if (!rawDate) return null;
  const ms = Date.parse(String(rawDate));
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

function getSafePublicSupabaseClient() {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;

  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function fetchPublicEventsFromSupabase(supabaseClient) {
  if (!supabaseClient) return [];

  const withTimeout = (promise, ms = 3500) =>
    Promise.race([
      promise,
      new Promise((_, reject) => setTimeout(() => reject(new Error('Supabase sitemap query timeout')), ms)),
    ]);

  try {
    const { data, error } = await withTimeout(
      supabaseClient
        .from('events')
        .select('id, slug, event_name, status, updated_at, created_at')
        .order('created_at', { ascending: false })
    );
    if (!error && Array.isArray(data)) return data;
  } catch (_) {
    // Retry cleanly without updated_at in case table schema is minimal, or fail safely
  }

  try {
    const { data, error } = await withTimeout(
      supabaseClient
        .from('events')
        .select('id, slug, event_name, status, created_at')
    );
    if (!error && Array.isArray(data)) return data;
  } catch (_) {
    // Graceful degradation to store + catalog
  }

  return [];
}

function isEligiblePublicEvent(ev) {
  if (!ev) return false;
  if (ev.is_private === true || String(ev.visibility || '').trim().toLowerCase() === 'private') {
    return false;
  }
  const status = String(ev.status || 'published').trim().toLowerCase();
  if (EXCLUDED_SITEMAP_STATUSES.has(status)) return false;
  return PUBLIC_SITEMAP_STATUSES.has(status);
}

/**
 * Resolves all eligible canonical public event entries from catalog, store, and Supabase.
 * Authoritative DB/store records override fallback catalog status cleanly (removing unpublished/deleted events).
 */
export async function resolveSitemapEntries({ nowMs = Date.now(), bypassCache = false } = {}) {
  if (!bypassCache && cachedSnapshot && nowMs - cachedAtMs < CACHE_TTL_MS) {
    return cachedSnapshot;
  }

  const supabasePublic = getSafePublicSupabaseClient();
  const [storeEvents, dbEvents] = await Promise.all([
    Promise.resolve(getAllEventsFromStore()),
    fetchPublicEventsFromSupabase(supabasePublic),
  ]);

  const mergedByKey = new Map();

  // 1. Baseline catalog (lowest priority)
  for (const movie of dummyMovies) {
    const key = String(movie.slug || movie.id || '').trim().toLowerCase();
    if (!key) continue;
    mergedByKey.set(key, {
      id: movie.id,
      slug: movie.slug,
      event_name: movie.title,
      status: movie.status || 'published',
    });
  }

  // 2. Persistence store overrides catalog
  for (const ev of storeEvents || []) {
    const key = String(ev.slug || ev.id || '').trim().toLowerCase();
    if (!key) continue;
    mergedByKey.set(key, { ...(mergedByKey.get(key) || {}), ...ev });
  }

  // 3. Live Supabase overrides store/catalog
  for (const ev of dbEvents || []) {
    const key = String(ev.slug || ev.id || '').trim().toLowerCase();
    if (!key) continue;
    mergedByKey.set(key, { ...(mergedByKey.get(key) || {}), ...ev });
  }

  const seenUrls = new Set();
  const staticEntries = [];
  for (const routePath of STATIC_SITEMAP_PATHS) {
    const loc = buildCanonicalUrl(routePath);
    if (!seenUrls.has(loc)) {
      seenUrls.add(loc);
      staticEntries.push({ loc });
    }
  }

  const eventEntries = [];
  for (const ev of mergedByKey.values()) {
    if (!isEligiblePublicEvent(ev)) continue;

    const loc = buildPublicEventUrl(ev);
    if (!loc || !loc.startsWith('https://ticketmahal.com/events/') || seenUrls.has(loc)) {
      continue;
    }
    seenUrls.add(loc);

    const lastmod = normalizeValidIsoDate(ev.updated_at || ev.created_at);
    eventEntries.push({
      loc,
      ...(lastmod ? { lastmod } : {}),
    });
  }

  const snapshot = {
    staticEntries,
    eventEntries,
    totalCount: staticEntries.length + eventEntries.length,
  };

  cachedSnapshot = snapshot;
  cachedAtMs = nowMs;
  return snapshot;
}

export function renderUrlSetXml(entries = []) {
  const urlNodes = entries
    .map((entry) => {
      const lastmodTag = entry.lastmod ? `\n    <lastmod>${escapeXml(entry.lastmod)}</lastmod>` : '';
      return `  <url>\n    <loc>${escapeXml(entry.loc)}</loc>${lastmodTag}\n  </url>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlNodes}\n</urlset>\n`;
}

export function renderSitemapIndexXml(sitemapLocations = []) {
  const nodes = sitemapLocations
    .map((loc) => `  <sitemap>\n    <loc>${escapeXml(loc)}</loc>\n  </sitemap>`)
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${nodes}\n</sitemapindex>\n`;
}

/**
 * Generates authoritative XML sitemap or partitioned sitemap index / sub-sitemaps above protocol limits.
 */
export async function generateSitemapResponse({ part = null, page = 1, bypassCache = false } = {}) {
  const { staticEntries, eventEntries, totalCount } = await resolveSitemapEntries({ bypassCache });

  if (part === 'pages') {
    return {
      xml: renderUrlSetXml(staticEntries),
      isIndex: false,
      staticCount: staticEntries.length,
      eventCount: 0,
    };
  }

  if (part && /^events(?:-\d+)?$/.test(String(part))) {
    const explicitPageMatch = String(part).match(/^events-(\d+)$/);
    const pageNum = Math.max(1, explicitPageMatch ? parseInt(explicitPageMatch[1], 10) : parseInt(page, 10) || 1);
    const startIdx = (pageNum - 1) * SITEMAP_MAX_URLS_PER_FILE;
    const slice = eventEntries.slice(startIdx, startIdx + SITEMAP_MAX_URLS_PER_FILE);
    return {
      xml: renderUrlSetXml(slice),
      isIndex: false,
      staticCount: 0,
      eventCount: slice.length,
    };
  }

  // Automatically switch to sitemap index when total URLs exceed split threshold
  if (totalCount > SITEMAP_MAX_URLS_PER_FILE) {
    const eventPages = Math.max(1, Math.ceil(eventEntries.length / SITEMAP_MAX_URLS_PER_FILE));
    const childSitemaps = [buildCanonicalUrl('/sitemap-pages.xml')];
    for (let p = 1; p <= eventPages; p++) {
      childSitemaps.push(buildCanonicalUrl(`/sitemap-events-${p}.xml`));
    }
    return {
      xml: renderSitemapIndexXml(childSitemaps),
      isIndex: true,
      staticCount: staticEntries.length,
      eventCount: eventEntries.length,
    };
  }

  return {
    xml: renderUrlSetXml([...staticEntries, ...eventEntries]),
    isIndex: false,
    staticCount: staticEntries.length,
    eventCount: eventEntries.length,
  };
}

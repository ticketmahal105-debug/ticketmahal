import fs from 'fs';
import path from 'path';
import { getEventFromStore, getAllVenuesFromStore } from '../server/services/persistenceService.js';
import { getSupabaseAdmin } from '../server/services/fulfillmentService.js';
import { dummyMovies } from '../src/data/dummyMovies.js';
import { resolveVenueDetails } from '../src/data/verifiedVenues.js';
import { evaluateEventAvailability } from '../src/utils/availabilityUtils.js';
import { buildEventStructuredData } from '../src/utils/seoUtils.js';
import {
  PRODUCTION_ORIGIN,
  DEFAULT_PUBLIC_POSTER,
  buildPublicEventUrl,
  ensureAbsoluteHttpsImage,
  buildCleanEventDescription,
  normalizePublicEventSlug,
} from '../src/utils/shareUtils.js';

const PUBLIC_EVENT_STATUSES = new Set(['published', 'sold_out', 'completed', 'active']);

export function escapeHtmlAttr(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function isPubliclyShareableEvent(event) {
  if (!event) return false;
  if (!event.status) return true;
  return PUBLIC_EVENT_STATUSES.has(String(event.status).trim().toLowerCase());
}

/**
 * Resolves a published public event cleanly from persistence store, Supabase, or catalog fallback.
 * Never exposes draft/archived event titles, private customer bookings, or credentials.
 */
export async function resolvePublicEventForMeta(rawSlug) {
  const slug = normalizePublicEventSlug(rawSlug);
  if (!slug) return null;

  let candidate = getEventFromStore(slug);

  const supabase = getSupabaseAdmin();
  if (supabase) {
    try {
      const bySlug = await supabase
        .from('events')
        .select('id, slug, event_name, short_description, description, event_image, venue_name, city, category, status, seo_title, seo_description, event_date, start_time, end_time, starting_price, organizer, ticket_types(*)')
        .eq('slug', slug)
        .maybeSingle();

      if (!bySlug.error && bySlug.data) {
        candidate = { ...(candidate || {}), ...bySlug.data };
      } else {
        const byId = await supabase
          .from('events')
          .select('id, slug, event_name, short_description, description, event_image, venue_name, city, category, status, seo_title, seo_description, event_date, start_time, end_time, starting_price, organizer, ticket_types(*)')
          .eq('id', slug)
          .maybeSingle();
        if (!byId.error && byId.data) {
          candidate = { ...(candidate || {}), ...byId.data };
        }
      }
    } catch (_) {
      // Non-fatal fallback to store/catalog
    }
  }

  if (!candidate) {
    const fallback = dummyMovies.find(
      (m) => m.slug?.toLowerCase() === slug.toLowerCase() || m.id?.toLowerCase() === slug.toLowerCase()
    );
    if (fallback) candidate = fallback;
  }

  if (!candidate || !isPubliclyShareableEvent(candidate)) {
    return null;
  }

  return candidate;
}

/**
 * Builds escaped Open Graph, Twitter Card & Canonical metadata tags for an event or site fallback.
 */
export function buildEventMetaPayload(event, fallbackSlug = '') {
  if (!event) {
    const fallbackUrl = fallbackSlug
      ? `${PRODUCTION_ORIGIN}/events/${encodeURIComponent(normalizePublicEventSlug(fallbackSlug))}`
      : `${PRODUCTION_ORIGIN}/`;
    return {
      isEventFound: false,
      title: 'Ticket Mahal — Premier Live Events, Cinema & Entertainment Across the UAE',
      description:
        'Book official tickets for cinema premieres, live concerts, theatre productions, comedy nights, and iconic UAE experiences on Ticket Mahal.',
      image: DEFAULT_PUBLIC_POSTER,
      imageAlt: 'Ticket Mahal UAE Entertainment',
      url: fallbackUrl,
      type: 'website',
      siteName: 'Ticket Mahal',
    };
  }

  const eventTitle = String(event.event_name || event.title || 'Ticket Mahal Event').trim();
  const title = event.seoTitle || event.seo_title || `${eventTitle} – Tickets & Details | Ticket Mahal`;
  const description = buildCleanEventDescription(event, 200);
  const image = ensureAbsoluteHttpsImage(event.event_image || event.image);
  const url = buildPublicEventUrl(event);
  const liveVenues = getAllVenuesFromStore();
  const venueDetails = resolveVenueDetails(event, liveVenues);
  const availability = evaluateEventAvailability(event);
  const structuredData = buildEventStructuredData(event, venueDetails, availability);

  return {
    isEventFound: true,
    title,
    description,
    image,
    imageAlt: `${eventTitle} Official Poster`,
    url,
    type: 'website',
    siteName: 'Ticket Mahal',
    structuredData,
  };
}

/**
 * Strips conflicting static SEO/OG/Twitter/canonical/JSON-LD tags and injects clean event-specific head metadata.
 */
export function injectMetaIntoHtml(templateHtml, meta) {
  const cleanedHead = templateHtml
    .replace(/<title\b[^>]*>[\s\S]*?<\/title>\s*/gi, '')
    .replace(/<link\b[^>]*?rel=["']canonical["'][^>]*\/?>\s*/gi, '')
    .replace(/<script\b[^>]*?type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>\s*/gi, '')
    .replace(
      /<meta\b[^>]*?(?:property=["']og:[^"']*["']|name=["'](?:description|robots|twitter:[^"']*)["'])[^>]*\/?>\s*/gi,
      ''
    );

  const metaLines = [
    `  <title>${escapeHtmlAttr(meta.title)}</title>`,
    `  <meta name="description" content="${escapeHtmlAttr(meta.description)}" />`,
    ...(meta.isEventFound
      ? [`  <link rel="canonical" href="${escapeHtmlAttr(meta.url)}" />`]
      : [`  <meta name="robots" content="noindex, nofollow" />`]),
    `  <meta property="og:title" content="${escapeHtmlAttr(meta.title)}" />`,
    `  <meta property="og:description" content="${escapeHtmlAttr(meta.description)}" />`,
    `  <meta property="og:image" content="${escapeHtmlAttr(meta.image)}" />`,
    `  <meta property="og:image:alt" content="${escapeHtmlAttr(meta.imageAlt)}" />`,
    `  <meta property="og:url" content="${escapeHtmlAttr(meta.url)}" />`,
    `  <meta property="og:type" content="${escapeHtmlAttr(meta.type)}" />`,
    `  <meta property="og:site_name" content="${escapeHtmlAttr(meta.siteName)}" />`,
    `  <meta name="twitter:card" content="summary_large_image" />`,
    `  <meta name="twitter:title" content="${escapeHtmlAttr(meta.title)}" />`,
    `  <meta name="twitter:description" content="${escapeHtmlAttr(meta.description)}" />`,
    `  <meta name="twitter:image" content="${escapeHtmlAttr(meta.image)}" />`,
  ];

  if (meta.structuredData) {
    const safeJson = JSON.stringify(meta.structuredData).replace(/</g, '\\u003c');
    metaLines.push(`  <script id="tm-structured-data" type="application/ld+json">${safeJson}</script>`);
  }

  const metaBlock = metaLines.join('\n');

  if (/<\/head>/i.test(cleanedHead)) {
    return cleanedHead.replace(/<\/head>/i, `${metaBlock}\n</head>`);
  }

  return `${metaBlock}\n${cleanedHead}`;
}

async function loadHtmlTemplate(req) {
  const distIndexPath = path.resolve(process.cwd(), 'dist', 'index.html');
  if (fs.existsSync(distIndexPath)) {
    return fs.readFileSync(distIndexPath, 'utf-8');
  }

  // On Vercel serverless deployments where static dist/index.html sits on the edge CDN, fetch it safely
  const host = req?.headers?.['x-forwarded-host'] || req?.headers?.host;
  const proto = req?.headers?.['x-forwarded-proto'] || 'https';
  if (host && !String(host).includes('localhost') && !String(host).includes('127.0.0.1')) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3000);
      const response = await fetch(`${proto}://${host}/index.html`, {
        signal: controller.signal,
        headers: { 'x-tm-meta-template': '1' },
      });
      clearTimeout(timeout);
      if (response.ok) {
        const html = await response.text();
        if (html && html.includes('<div id="root">')) {
          return html;
        }
      }
    } catch (_) {
      // Fallback cleanly to workspace index.html
    }
  }

  const rootIndexPath = path.resolve(process.cwd(), 'index.html');
  if (fs.existsSync(rootIndexPath)) {
    return fs.readFileSync(rootIndexPath, 'utf-8');
  }

  return '<!doctype html><html lang="en"><head><meta charset="UTF-8" /></head><body><div id="root"></div></body></html>';
}

export async function renderEventMetaHtml({ slug, templateHtml, req }) {
  const event = await resolvePublicEventForMeta(slug);
  const meta = buildEventMetaPayload(event, slug);
  const baseHtml = templateHtml || (await loadHtmlTemplate(req));
  return {
    html: injectMetaIntoHtml(baseHtml, meta),
    meta,
  };
}

export default async function handler(req, res) {
  try {
    let rawSlug = req.query?.slug || '';
    if (!rawSlug && req.url) {
      try {
        const parsed = new URL(req.url, PRODUCTION_ORIGIN);
        rawSlug = parsed.searchParams.get('slug') || parsed.pathname;
      } catch (_) {
        rawSlug = req.url;
      }
    }

    const decodedSlug = (() => {
      try {
        return decodeURIComponent(String(rawSlug || ''));
      } catch (_) {
        return String(rawSlug || '');
      }
    })();

    const { html } = await renderEventMetaHtml({ slug: decodedSlug, req });

    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
    res.end(html);
  } catch (err) {
    console.error('[Event Meta Handler Error]:', err);
    const fallbackHtml = await loadHtmlTemplate(req);
    const fallbackMeta = buildEventMetaPayload(null);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(injectMetaIntoHtml(fallbackHtml, fallbackMeta));
  }
}

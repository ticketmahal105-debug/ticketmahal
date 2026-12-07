import { useEffect } from 'react';
import {
  PRODUCTION_ORIGIN,
  buildPublicEventUrl,
  ensureAbsoluteHttpsImage,
  buildCleanEventDescription,
} from './shareUtils.js';
import { toUaeIsoString } from './dateUtils.js';

export { PRODUCTION_ORIGIN };

export const CANONICAL_CATEGORY_SLUGS = [
  'movies-cinema',
  'concerts',
  'theatre-shows',
  'comedy',
  'sports',
  'family-attractions',
  'dining-experiences',
  'festivals',
  'arabic-events',
  'exhibitions',
  'workshops',
];

export const STATIC_SITEMAP_PATHS = [
  '/',
  '/events',
  '/categories',
  ...CANONICAL_CATEGORY_SLUGS.map((slug) => `/category/${slug}`),
  '/venues',
  '/become-an-organizer',
  '/about',
  '/contact',
  '/faqs',
  '/terms',
  '/privacy',
  '/refund-policy',
];

export function normalizeCategorySlugForCanonical(slug) {
  if (!slug || slug === 'all') return 'all';
  const clean = String(slug).toLowerCase().trim();
  if (clean === 'music') return 'concerts';
  if (clean === 'theatre' || clean === 'plays') return 'theatre-shows';
  if (clean === 'attractions' || clean === 'family') return 'family-attractions';
  if (clean === 'dining' || clean === 'food') return 'dining-experiences';
  if (clean === 'movies' || clean === 'cinema') return 'movies-cinema';
  return clean;
}

export function buildCanonicalUrl(path = '/') {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return normalized === '/' ? `${PRODUCTION_ORIGIN}/` : `${PRODUCTION_ORIGIN}${normalized}`;
}

/**
 * Builds Schema.org Event JSON-LD using strictly verified event, venue, and availability records.
 * Never fabricates dates, organizer details, addresses, or ticket availability.
 */
export function buildEventStructuredData(event, venueDetails = null, availability = null) {
  if (!event) return null;
  const status = String(event.status || 'published').trim().toLowerCase();
  if (['draft', 'unpublished', 'private', 'deleted', 'hidden', 'archived'].includes(status)) {
    return null;
  }

  const name = String(event.event_name || event.title || '').trim();
  if (!name) return null;

  const url = buildPublicEventUrl(event);
  const image = ensureAbsoluteHttpsImage(event.event_image || event.image);
  const description = buildCleanEventDescription(event, 300);

  const rawDate = event.event_date || event.releaseDate;
  const startIso = rawDate ? toUaeIsoString(rawDate, event.start_time || '19:30') : null;
  const endIso = rawDate && event.end_time ? toUaeIsoString(rawDate, event.end_time) : null;

  let eventStatus = 'https://schema.org/EventScheduled';
  if (status === 'cancelled' || availability?.isCancelled) {
    eventStatus = 'https://schema.org/EventCancelled';
  } else if (status === 'postponed') {
    eventStatus = 'https://schema.org/EventPostponed';
  }

  const venueName = String(venueDetails?.name || event.venue_name || event.venue || '').trim();
  const streetAddress = String(venueDetails?.address || event.venue_address || '').trim();
  const city = String(venueDetails?.city || event.city || '').trim();

  const location = venueName
    ? {
        '@type': 'Place',
        name: venueName,
        address: {
          '@type': 'PostalAddress',
          ...(streetAddress ? { streetAddress } : {}),
          ...(city ? { addressLocality: city } : {}),
          addressCountry: 'AE',
        },
      }
    : undefined;

  const organizerName = String(
    event.organizer_name || event.organizer || event.productionCompany || ''
  ).trim();
  const organizer = organizerName
    ? {
        '@type': 'Organization',
        name: organizerName,
      }
    : undefined;

  const resolveOfferAvailability = (soldOutFlag) => {
    if (status === 'cancelled' || availability?.isCancelled || availability?.isPastOrEnded) {
      return 'https://schema.org/Discontinued';
    }
    if (soldOutFlag || status === 'sold_out' || availability?.isSoldOut) {
      return 'https://schema.org/SoldOut';
    }
    return 'https://schema.org/InStock';
  };

  let offers;
  if (Array.isArray(availability?.categories) && availability.categories.length > 0) {
    offers = availability.categories
      .filter((c) => c && c.status !== 'inactive' && Number.isFinite(Number(c.price)))
      .map((cat) => ({
        '@type': 'Offer',
        name: cat.name,
        url,
        price: Number(cat.price).toFixed(2),
        priceCurrency: 'AED',
        availability: resolveOfferAvailability(cat.permanentlySoldOut || Number(cat.remainingAvailable) <= 0),
      }));
  } else {
    const rawPrice = Number(
      availability?.lowestPurchasablePrice ?? event.starting_price ?? event.startingPrice
    );
    if (Number.isFinite(rawPrice) && rawPrice >= 0) {
      offers = {
        '@type': 'Offer',
        url,
        price: rawPrice.toFixed(2),
        priceCurrency: 'AED',
        availability: resolveOfferAvailability(false),
      };
    }
  }

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name,
    url,
    image: [image],
    description,
    eventStatus,
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    ...(startIso ? { startDate: startIso } : {}),
    ...(endIso && startIso && endIso > startIso ? { endDate: endIso } : {}),
    ...(location ? { location } : {}),
    ...(organizer ? { organizer } : {}),
    ...(offers && (!Array.isArray(offers) || offers.length > 0) ? { offers } : {}),
  };

  return jsonLd;
}

function upsertHeadMeta(selector, attrs, content) {
  if (typeof document === 'undefined') return;
  let el = document.head.querySelector(selector);
  if (!el) {
    el = document.createElement('meta');
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

/**
 * Synchronizes page title, description, canonical link, robots meta directive, and optional JSON-LD.
 */
export function applyDocumentSeo({
  title,
  description,
  canonicalPath,
  canonicalUrl,
  noindex = false,
  jsonLd = null,
} = {}) {
  if (typeof document === 'undefined') return;

  if (title) {
    document.title = title;
  }

  if (description) {
    upsertHeadMeta('meta[name="description"]', { name: 'description' }, description);
  }

  if (noindex) {
    upsertHeadMeta('meta[name="robots"]', { name: 'robots' }, 'noindex, nofollow');
    const canonical = document.head.querySelector('link[rel="canonical"]');
    if (canonical) canonical.remove();
  } else {
    const robotsEl = document.head.querySelector('meta[name="robots"]');
    if (robotsEl) {
      robotsEl.setAttribute('content', 'index, follow');
    }

    const resolvedCanonical = canonicalUrl || (canonicalPath ? buildCanonicalUrl(canonicalPath) : null);
    if (resolvedCanonical) {
      let link = document.head.querySelector('link[rel="canonical"]');
      if (!link) {
        link = document.createElement('link');
        link.setAttribute('rel', 'canonical');
        document.head.appendChild(link);
      }
      link.setAttribute('href', resolvedCanonical);
    }
  }

  const existingScript = document.getElementById('tm-structured-data');
  if (jsonLd) {
    const scriptEl = existingScript || document.createElement('script');
    scriptEl.id = 'tm-structured-data';
    scriptEl.type = 'application/ld+json';
    scriptEl.textContent = JSON.stringify(jsonLd);
    if (!existingScript) {
      document.head.appendChild(scriptEl);
    }
  } else if (existingScript) {
    existingScript.remove();
  }
}

/**
 * React hook for declarative page-level canonical, metadata, and noindex synchronization.
 */
export function usePageSeo(config) {
  const title = config?.title;
  const description = config?.description;
  const canonicalPath = config?.canonicalPath;
  const canonicalUrl = config?.canonicalUrl;
  const noindex = Boolean(config?.noindex);
  const jsonLdString = config?.jsonLd ? JSON.stringify(config.jsonLd) : '';

  useEffect(() => {
    const parsedJsonLd = jsonLdString ? JSON.parse(jsonLdString) : null;
    applyDocumentSeo({
      title,
      description,
      canonicalPath,
      canonicalUrl,
      noindex,
      jsonLd: parsedJsonLd,
    });

    return () => {
      if (noindex) {
        const robotsEl = document.head.querySelector('meta[name="robots"]');
        if (robotsEl) robotsEl.remove();
      }
      const scriptEl = document.getElementById('tm-structured-data');
      if (scriptEl) scriptEl.remove();
    };
  }, [title, description, canonicalPath, canonicalUrl, noindex, jsonLdString]);
}

/**
 * Canonical public event URL and Open Graph sharing utilities for Ticket Mahal (QA #26).
 * Always generates clean public production links without auth tokens, booking refs, or localhost origins.
 */

export const PRODUCTION_ORIGIN = 'https://ticketmahal.com';
export const DEFAULT_PUBLIC_POSTER = 'https://res.cloudinary.com/tejjggbw/image/upload/1.png';

/**
 * Extracts a clean, path-safe public event slug (stripping query params, hashes, or accidental prefixes).
 */
export function normalizePublicEventSlug(eventOrSlug) {
  const raw =
    typeof eventOrSlug === 'string'
      ? eventOrSlug
      : eventOrSlug?.slug || eventOrSlug?.id || '';

  return String(raw)
    .trim()
    .replace(/^https?:\/\/[^/]+/i, '')
    .replace(/^\/?events\//i, '')
    .split(/[?#]/)[0]
    .replace(/^\/+|\/+$/g, '');
}

/**
 * Builds the canonical production URL for sharing and og:url / link[rel="canonical"].
 */
export function buildPublicEventUrl(eventOrSlug) {
  const slug = normalizePublicEventSlug(eventOrSlug);
  if (!slug) return `${PRODUCTION_ORIGIN}/events`;
  return `${PRODUCTION_ORIGIN}/events/${encodeURIComponent(slug)}`;
}

/**
 * Resolves a publicly accessible absolute HTTPS image URL for Open Graph / Twitter crawlers.
 */
export function ensureAbsoluteHttpsImage(imageUrl) {
  if (!imageUrl || typeof imageUrl !== 'string') return DEFAULT_PUBLIC_POSTER;
  const trimmed = imageUrl.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return DEFAULT_PUBLIC_POSTER;
  }
  if (/^https:\/\/(localhost|127\.0\.0\.1)/i.test(trimmed) || /^http:\/\/(localhost|127\.0\.0\.1)/i.test(trimmed)) {
    return DEFAULT_PUBLIC_POSTER;
  }
  if (trimmed.startsWith('https://')) {
    return trimmed;
  }
  if (trimmed.startsWith('http://')) {
    return trimmed.replace(/^http:\/\//i, 'https://');
  }
  if (trimmed.startsWith('//')) {
    return `https:${trimmed}`;
  }
  const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return `${PRODUCTION_ORIGIN}${normalizedPath}`;
}

/**
 * Strips HTML tags and normalizes whitespace for clean OG descriptions and share text.
 */
export function buildCleanEventDescription(event, maxLength = 200) {
  const venue = event?.venue_name || event?.venue || '';
  const city = event?.city || 'UAE';
  const raw =
    event?.seoDescription ||
    event?.seo_description ||
    event?.shortDescription ||
    event?.short_description ||
    event?.description ||
    `Book official tickets on Ticket Mahal${venue ? ` — ${venue}, ${city}` : ` across ${city}`}.`;

  const cleaned = String(raw).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, maxLength - 1).trimEnd()}…`;
}

/**
 * Builds deterministic share links for WhatsApp, Facebook, X / Twitter, Telegram, Email, and Web Share API.
 */
export function buildShareTargets(event, { language = 'en' } = {}) {
  const url = buildPublicEventUrl(event);
  const title = (event?.title || event?.event_name || 'Ticket Mahal Event').trim();
  const venue = (event?.venue_name || event?.venue || '').trim();
  const isArabic = String(language).startsWith('ar');

  const headline = isArabic
    ? `${title}${venue ? ` في ${venue}` : ''}`
    : `${title}${venue ? ` at ${venue}` : ''}`;

  const shareText = isArabic
    ? `${headline} — احجز التذاكر الآن عبر Ticket Mahal`
    : `${headline} — Book official tickets on Ticket Mahal`;

  const emailSubject = isArabic
    ? `${title} | Ticket Mahal`
    : `${title} — Tickets & Event Details | Ticket Mahal`;

  return {
    url,
    title,
    shareText,
    channels: {
      whatsapp: `https://wa.me/?text=${encodeURIComponent(`${shareText}\n${url}`)}`,
      facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
      twitter: `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(url)}`,
      telegram: `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(shareText)}`,
      email: `mailto:?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(`${shareText}\n\n${url}`)}`,
    },
  };
}

/**
 * Copies text to clipboard and verifies genuine copy success before returning { ok: true }.
 */
export async function copyTextToClipboard(text) {
  if (!text) return { ok: false, error: 'Nothing to copy' };

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return { ok: true };
    } catch (_) {
      // Fall through to execCommand fallback if Clipboard API permission was rejected
    }
  }

  if (typeof document !== 'undefined') {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);

    try {
      textarea.focus();
      textarea.select();
      textarea.setSelectionRange(0, text.length);
      const copied = document.execCommand('copy');
      document.body.removeChild(textarea);
      if (copied) return { ok: true };
      return { ok: false, error: 'Clipboard access blocked' };
    } catch (err) {
      document.body.removeChild(textarea);
      return { ok: false, error: err?.message || 'Clipboard access blocked' };
    }
  }

  return { ok: false, error: 'Clipboard unavailable' };
}

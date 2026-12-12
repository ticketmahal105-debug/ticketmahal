/**
 * Centralized Email Normalization & Provider-Neutral Validation (QA #41 & #56)
 * Preserves local-part characters (never strips Gmail dots or +tags) while
 * consistently trimming whitespace and normalizing casing.
 */

export function normalizeEmailAddress(email) {
  if (typeof email !== 'string') return '';
  return email.trim().toLowerCase();
}

export function isValidEmailAddress(email) {
  const clean = normalizeEmailAddress(email);
  if (!clean || clean.length > 254) return false;
  if (/[\s\r\n\0<>]/.test(clean)) return false;

  const atIndex = clean.indexOf('@');
  if (atIndex <= 0 || atIndex !== clean.lastIndexOf('@')) return false;

  const local = clean.slice(0, atIndex);
  const domain = clean.slice(atIndex + 1);

  if (!local || local.length > 64 || local.startsWith('.') || local.endsWith('.') || local.includes('..')) {
    return false;
  }

  if (!domain || domain.length > 253 || domain.startsWith('.') || domain.endsWith('.') || domain.includes('..')) {
    return false;
  }

  const domainParts = domain.split('.');
  if (domainParts.length < 2) return false;
  const tld = domainParts[domainParts.length - 1];
  if (!/^[a-z]{2,63}$/.test(tld)) return false;

  for (const label of domainParts) {
    if (!label || label.length > 63 || !/^[a-z0-9-]+$/.test(label) || label.startsWith('-') || label.endsWith('-')) {
      return false;
    }
  }

  if (!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)) return false;

  return true;
}

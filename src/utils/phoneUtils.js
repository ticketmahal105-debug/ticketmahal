/**
 * Centralized International & UAE Mobile Number Validation / Normalization (QA #40)
 * Uses libphonenumber-js/max on both frontend and Node.js backend.
 */

import {
  parsePhoneNumberFromString,
  getCountries,
  getCountryCallingCode,
} from 'libphonenumber-js/max';

export const DEFAULT_PHONE_COUNTRY = 'AE';
export const INVALID_PHONE_ERROR = 'Please enter a valid mobile number.';

function isoToFlagEmoji(isoCode) {
  const code = String(isoCode || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return '🌐';
  return String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + (c.charCodeAt(0) - 65)));
}

let cachedCountriesList = null;

/**
 * Returns searchable metadata for all supported countries with UAE prioritized first.
 */
export function getPhoneCountryOptions() {
  if (cachedCountriesList) return cachedCountriesList;

  let regionNames = null;
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function') {
      regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
    }
  } catch (_) {}

  const priorityOrder = ['AE', 'SA', 'KW', 'QA', 'BH', 'OM', 'GB', 'US', 'IN', 'PK', 'EG', 'JO', 'LB'];
  const all = getCountries().map((iso) => {
    const callingCode = getCountryCallingCode(iso);
    let name = iso;
    try {
      name = regionNames?.of(iso) || iso;
    } catch (_) {}
    return {
      iso,
      name,
      callingCode: `+${callingCode}`,
      dialDigits: callingCode,
      flag: isoToFlagEmoji(iso),
      priority: priorityOrder.indexOf(iso),
    };
  });

  all.sort((a, b) => {
    if (a.priority !== -1 && b.priority !== -1) return a.priority - b.priority;
    if (a.priority !== -1) return -1;
    if (b.priority !== -1) return 1;
    return a.name.localeCompare(b.name);
  });

  cachedCountriesList = all;
  return all;
}

/**
 * Validates and normalizes mobile numbers to strict E.164 (e.g., +971501234567).
 * Note: format validation never asserts ownership of the number (no SMS OTP assumed).
 */
export function validateAndNormalizeMobileNumber(
  rawInput,
  { defaultCountry = DEFAULT_PHONE_COUNTRY, required = true } = {}
) {
  const trimmed = String(rawInput ?? '').trim();

  if (!trimmed) {
    return {
      valid: !required,
      e164: '',
      country: defaultCountry,
      callingCode: `+${getCountryCallingCode(defaultCountry || DEFAULT_PHONE_COUNTRY)}`,
      nationalNumber: '',
      formattedNational: '',
      formattedInternational: '',
      error: required ? INVALID_PHONE_ERROR : null,
    };
  }

  // Reject alphabetic characters, emojis, or disallowed punctuation before parsing
  if (/[a-zA-Z]/.test(trimmed) || !/^[+\d\s\-().]+$/.test(trimmed)) {
    return {
      valid: false,
      e164: null,
      country: defaultCountry,
      callingCode: null,
      nationalNumber: '',
      formattedNational: '',
      formattedInternational: '',
      error: INVALID_PHONE_ERROR,
    };
  }

  // Convert international 00 prefix (e.g., 00971501234567 -> +971501234567)
  let candidate = trimmed;
  if (candidate.startsWith('00')) {
    candidate = `+${candidate.slice(2).trim()}`;
  }

  // Reject impossible multiple pluses or non-leading '+'
  if ((candidate.match(/\+/g) || []).length > 1 || (candidate.includes('+') && !candidate.startsWith('+'))) {
    return {
      valid: false,
      e164: null,
      country: defaultCountry,
      callingCode: null,
      nationalNumber: '',
      formattedNational: '',
      formattedInternational: '',
      error: INVALID_PHONE_ERROR,
    };
  }

  const countryCode = String(defaultCountry || DEFAULT_PHONE_COUNTRY).toUpperCase();
  const parsed = candidate.startsWith('+')
    ? parsePhoneNumberFromString(candidate)
    : parsePhoneNumberFromString(candidate, countryCode);

  if (!parsed || !parsed.isValid()) {
    return {
      valid: false,
      e164: null,
      country: parsed?.country || countryCode,
      callingCode: null,
      nationalNumber: '',
      formattedNational: '',
      formattedInternational: '',
      error: INVALID_PHONE_ERROR,
    };
  }

  // Enforce mobile-compatible number type where unambiguous (e.g., reject UAE fixed-line 04/02 as mobile)
  const numType = parsed.getType();
  const allowedTypes = new Set(['MOBILE', 'FIXED_LINE_OR_MOBILE', undefined]);
  if (parsed.country === 'AE') {
    if (numType !== 'MOBILE') {
      return {
        valid: false,
        e164: null,
        country: parsed.country,
        callingCode: `+${parsed.countryCallingCode}`,
        nationalNumber: parsed.nationalNumber,
        formattedNational: parsed.formatNational(),
        formattedInternational: parsed.formatInternational(),
        error: INVALID_PHONE_ERROR,
      };
    }
  } else if (!allowedTypes.has(numType)) {
    return {
      valid: false,
      e164: null,
      country: parsed.country,
      callingCode: `+${parsed.countryCallingCode}`,
      nationalNumber: parsed.nationalNumber,
      formattedNational: parsed.formatNational(),
      formattedInternational: parsed.formatInternational(),
      error: INVALID_PHONE_ERROR,
    };
  }

  return {
    valid: true,
    e164: parsed.number,
    country: parsed.country || countryCode,
    callingCode: `+${parsed.countryCallingCode}`,
    nationalNumber: parsed.nationalNumber,
    formattedNational: parsed.formatNational(),
    formattedInternational: parsed.formatInternational(),
    error: null,
  };
}

/**
 * Safely normalizes stored phone strings for display/exports without fabricating numbers.
 */
export function normalizePhoneForDisplay(rawPhone) {
  const s = String(rawPhone ?? '').trim();
  if (!s || s === '—' || s === '+971500000000') return '—';
  const res = validateAndNormalizeMobileNumber(s, { required: false });
  return res.valid && res.e164 ? res.e164 : s;
}

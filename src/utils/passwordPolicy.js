/**
 * Centralized Ticket Mahal Password Policy & Strength Estimator (QA #57)
 * Shared identically by React frontend forms and Node.js backend endpoints.
 */

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;
export const PASSWORD_WEAK_ERROR = 'Please choose a stronger password to protect your account.';

const COMMON_BASE_PASSWORDS = new Set([
  '123456',
  '1234567',
  '12345678',
  '123456789',
  '1234567890',
  '123456789012',
  '0123456789',
  'password',
  'password1',
  'password12',
  'password123',
  'password1234',
  'passw0rd',
  'p@ssword',
  'p@ssw0rd',
  'qwerty',
  'qwerty123',
  'qwerty1234',
  'qwerty12345',
  'qwerty123456',
  'qwertyuiop',
  'qwertyuiop12',
  'qwertyuiop123',
  'admin',
  'admin123',
  'admin1234',
  'administrator',
  'letmein',
  'welcome',
  'welcome123',
  'welcome1234',
  'iloveyou',
  'sunshine',
  'princess',
  'football',
  'baseball',
  'dragon',
  'monkey',
  'master',
  'abc123',
  'abc123456',
  '1q2w3e4r',
  '1q2w3e4r5t',
  '1qaz2wsx',
  '1qaz2wsx3edc',
  'zaq12wsx',
  'asdfghjkl',
  'zxcvbnm',
  'changeme',
  'trustno1',
  'dubai',
  'dubai123',
  'dubai2026',
  'uae12345',
  'ticketmahal',
  'ticketmahal1',
  'ticketmahal123',
]);

function normalizeForDictionaryCheck(pwd) {
  return String(pwd || '')
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/7/g, 't')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's')
    .replace(/!/g, 'i')
    .replace(/[^a-z0-9]/g, '');
}

function hasKeyboardOrSequentialPattern(pwd) {
  const lower = String(pwd || '').toLowerCase();
  if (/^(.)\1+$/.test(lower)) return true;
  if (/^(.{1,3})\1{3,}$/.test(lower)) return true;

  const sequences = [
    '01234567890123456789',
    '98765432109876543210',
    'abcdefghijklmnopqrstuvwxyz',
    'zyxwvutsrqponmlkjihgfedcba',
    'qwertyuiopasdfghjklzxcvbnm',
  ];
  const stripped = lower.replace(/[^a-z0-9]/g, '');
  if (stripped.length >= 6) {
    for (const seq of sequences) {
      for (let i = 0; i <= stripped.length - 6; i += 1) {
        const slice = stripped.slice(i, i + 6);
        if (seq.includes(slice)) return true;
      }
    }
  }
  return false;
}

export function isCommonOrPredictablePassword(password, context = {}) {
  const raw = String(password || '');
  const lower = raw.toLowerCase().trim();
  if (!lower) return true;

  if (COMMON_BASE_PASSWORDS.has(lower)) return true;

  // Strip trailing digits/punctuation to catch patterns like Password123!, Welcome2026!
  const alphaStem = lower.replace(/[^a-z]/g, '');
  if (alphaStem.length >= 4 && COMMON_BASE_PASSWORDS.has(alphaStem)) return true;

  const leetNorm = normalizeForDictionaryCheck(lower);
  if (COMMON_BASE_PASSWORDS.has(leetNorm)) return true;
  const leetStem = leetNorm.replace(/[0-9]+$/g, '');
  if (leetStem.length >= 4 && COMMON_BASE_PASSWORDS.has(leetStem)) return true;

  if (hasKeyboardOrSequentialPattern(lower)) return true;

  // Check if password matches customer's email local-part or name tokens (>= 4 chars)
  const email = String(context.email || '').trim().toLowerCase();
  const localPart = email.includes('@') ? email.split('@')[0].replace(/[^a-z0-9]/g, '') : '';
  if (localPart.length >= 4 && leetNorm.includes(localPart) && lower.length < 18) {
    return true;
  }

  const nameTokens = String(context.name || context.fullName || '')
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9]/g, ''))
    .filter((t) => t.length >= 4);
  for (const token of nameTokens) {
    if (leetNorm === token || (leetNorm.startsWith(token) && lower.length < 16 && /^[a-z]+[0-9!@#$%^&*]*$/.test(lower))) {
      return true;
    }
  }

  return false;
}

export function evaluatePasswordStrength(password, context = {}) {
  const raw = typeof password === 'string' ? password : String(password || '');
  const guidance = [];

  if (!raw) {
    return {
      valid: false,
      score: 0,
      label: 'Weak',
      percent: 0,
      error: 'Please enter a password.',
      guidance: [
        'Use at least 12 characters.',
        'Avoid common or easily guessed passwords.',
        'Consider using a longer passphrase.',
      ],
    };
  }

  if (raw.length > MAX_PASSWORD_LENGTH) {
    return {
      valid: false,
      score: 0,
      label: 'Weak',
      percent: 15,
      error: `Password must be ${MAX_PASSWORD_LENGTH} characters or fewer.`,
      guidance: [`Keep password length at or under ${MAX_PASSWORD_LENGTH} characters.`],
    };
  }

  const meetsMinLength = raw.length >= MIN_PASSWORD_LENGTH;
  const predictable = isCommonOrPredictablePassword(raw, context);

  const hasLower = /[a-z]/.test(raw);
  const hasUpper = /[A-Z]/.test(raw);
  const hasDigit = /[0-9]/.test(raw);
  const hasSymbolOrSpace = /[^A-Za-z0-9]/.test(raw);
  const uniqueChars = new Set(raw).size;
  const words = raw.trim().split(/\s+/).filter(Boolean);
  const isPassphrase = words.length >= 3 && raw.length >= 16 && uniqueChars >= 8;

  const classes = [hasLower, hasUpper, hasDigit, hasSymbolOrSpace].filter(Boolean).length;

  let points = 0;
  if (raw.length >= MIN_PASSWORD_LENGTH) points += 2;
  if (raw.length >= 16) points += 1;
  if (raw.length >= 22) points += 1;
  if (classes >= 3) points += 1;
  if (classes === 4) points += 1;
  if (isPassphrase) points += 1;
  if (uniqueChars < 6) points -= 2;

  if (!meetsMinLength) {
    guidance.push(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  if (predictable) {
    guidance.push('Avoid common or easily guessed passwords.');
  }
  if (classes < 3 && !isPassphrase) {
    guidance.push('Consider using a longer passphrase or mixing words, numbers, and symbols.');
  }

  if (predictable) {
    return {
      valid: false,
      score: 0,
      label: 'Weak',
      percent: 20,
      error: PASSWORD_WEAK_ERROR,
      guidance: guidance.length > 0 ? guidance : ['Avoid common or easily guessed passwords.'],
    };
  }

  if (!meetsMinLength) {
    return {
      valid: false,
      score: raw.length >= 8 ? 1 : 0,
      label: raw.length >= 8 ? 'Fair' : 'Weak',
      percent: Math.min(45, Math.round((raw.length / MIN_PASSWORD_LENGTH) * 45)),
      error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
      guidance,
    };
  }

  if (uniqueChars < 5 || (classes === 1 && raw.length < 18)) {
    return {
      valid: false,
      score: 1,
      label: 'Fair',
      percent: 45,
      error: PASSWORD_WEAK_ERROR,
      guidance: [
        'Use a mix of characters or multiple unrelated words.',
        'Consider using a longer passphrase.',
      ],
    };
  }

  if (points >= 6 || (raw.length >= 18 && classes >= 3) || (words.length >= 4 && raw.length >= 20)) {
    return {
      valid: true,
      score: 4,
      label: 'Very Strong',
      percent: 100,
      error: null,
      guidance: [],
    };
  }

  if (points >= 3 || isPassphrase || (classes >= 2 && raw.length >= 14)) {
    return {
      valid: true,
      score: 3,
      label: 'Strong',
      percent: 80,
      error: null,
      guidance: [],
    };
  }

  return {
    valid: true,
    score: 2,
    label: 'Fair',
    percent: 60,
    error: null,
    guidance: ['Consider using a longer passphrase for extra security.'],
  };
}

export function validateStrongPassword(password, context = {}) {
  const result = evaluatePasswordStrength(password, context);
  return {
    valid: result.valid,
    error: result.error,
    strength: result,
  };
}

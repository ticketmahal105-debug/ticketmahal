/**
 * Timezone-Safe Date & Time Utility for Ticket Mahal.
 * Authoritative timezone: Asia/Dubai (Gulf Standard Time, UTC+04:00).
 * Never manually adds 4 hours to already-zoned ISO timestamps.
 * Never relies on customer/server device timezone for date boundaries.
 */

export const GST_TIMEZONE = 'Asia/Dubai';
export const UAE_OFFSET_MS = 4 * 60 * 60 * 1000; // UAE does not observe DST; fixed UTC+04:00

const MONTH_MAP = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

/**
 * Extracts { year, month, day, hour, minute, second, weekdayIndex } in Asia/Dubai.
 */
export function getUaePartsFromDate(dateOrMs = Date.now()) {
  const d = dateOrMs instanceof Date ? dateOrMs : new Date(dateOrMs);
  if (isNaN(d.getTime())) return null;

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: GST_TIMEZONE,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    weekday: 'short',
    hour12: false,
  });

  const parts = formatter.formatToParts(d);
  const map = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }

  const weekdayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const hourVal = parseInt(map.hour, 10);

  return {
    year: parseInt(map.year, 10),
    month: parseInt(map.month, 10),
    day: parseInt(map.day, 10),
    hour: hourVal === 24 ? 0 : hourVal,
    minute: parseInt(map.minute, 10),
    second: parseInt(map.second, 10),
    weekdayIndex: weekdayMap[map.weekday] ?? 0,
  };
}

/**
 * Parses common event date strings into { year, month, day }.
 * Supports ISO ("2026-12-05", "2026-12-05T19:30:00+04:00") and display strings ("31 July 2026", "July 31, 2026").
 */
export function parseDateParts(dateInput) {
  if (!dateInput) return null;
  if (dateInput instanceof Date) {
    return getUaePartsFromDate(dateInput);
  }

  const str = String(dateInput).trim();
  if (!str) return null;

  // 1. Strict ISO timestamp with time/zone (e.g. 2026-12-05T19:30:00Z or +04:00)
  if (/^\d{4}-\d{2}-\d{2}T/.test(str)) {
    const d = new Date(str);
    if (!isNaN(d.getTime())) {
      return getUaePartsFromDate(d);
    }
  }

  // 2. Date-only ISO "YYYY-MM-DD" (interpret in UAE calendar directly)
  const isoDateOnly = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoDateOnly) {
    return {
      year: parseInt(isoDateOnly[1], 10),
      month: parseInt(isoDateOnly[2], 10),
      day: parseInt(isoDateOnly[3], 10),
    };
  }

  // 3. "31 July 2026" or "5 Dec 2026"
  const dmy = str.match(/^(\d{1,2})\s+([A-Za-z]+)[,\s]+(\d{4})$/);
  if (dmy) {
    const m = MONTH_MAP[dmy[2].toLowerCase()];
    if (m) {
      return {
        year: parseInt(dmy[3], 10),
        month: m,
        day: parseInt(dmy[1], 10),
      };
    }
  }

  // 4. "July 31, 2026" or "Jul 31 2026"
  const mdy = str.match(/^([A-Za-z]+)\s+(\d{1,2})[,\s]+(\d{4})$/);
  if (mdy) {
    const m = MONTH_MAP[mdy[1].toLowerCase()];
    if (m) {
      return {
        year: parseInt(mdy[3], 10),
        month: m,
        day: parseInt(mdy[2], 10),
      };
    }
  }

  // Fallback
  const fallback = new Date(str);
  if (!isNaN(fallback.getTime())) {
    return getUaePartsFromDate(fallback);
  }
  return null;
}

/**
 * Parses time strings like "07:30 PM", "7:30 pm", "19:30", "19:30:00" into { hour24, minute }.
 */
export function parseTimeParts(timeInput) {
  if (!timeInput) return null;
  const str = String(timeInput).trim().toUpperCase();
  if (!str) return null;

  // 12-hour format with AM/PM
  const match12 = str.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/);
  if (match12) {
    let h = parseInt(match12[1], 10);
    const min = parseInt(match12[2], 10);
    const period = match12[3];
    if (period === 'PM' && h < 12) h += 12;
    if (period === 'AM' && h === 12) h = 0;
    return { hour: h, minute: min };
  }

  // 24-hour format HH:mm or HH:mm:ss
  const match24 = str.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (match24) {
    const h = parseInt(match24[1], 10);
    const min = parseInt(match24[2], 10);
    if (h >= 0 && h <= 23 && min >= 0 && min <= 59) {
      return { hour: h, minute: min };
    }
  }

  return null;
}

/**
 * Converts an event date string + optional UAE time string into an exact UTC Date object
 * representing that wall-clock moment in Asia/Dubai (UTC+04:00).
 */
export function parseUaeDateTime(dateInput, timeInput = null) {
  if (!dateInput) return null;

  // If dateInput already includes explicit ISO timestamp with timezone (Z or +HH:MM / -HH:MM)
  // and no separate timeInput override is passed, return its exact Date directly without shifting.
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$/.test(dateInput.trim()) && !timeInput) {
    const d = new Date(dateInput.trim());
    return isNaN(d.getTime()) ? null : d;
  }

  const dp = parseDateParts(dateInput);
  if (!dp) return null;

  const tp = parseTimeParts(timeInput) || {
    hour: dp.hour !== undefined ? dp.hour : 0,
    minute: dp.minute !== undefined ? dp.minute : 0,
  };

  // Convert UAE local wall time to UTC epoch ms: UAE = UTC + 4h => UTC = UAE - 4h
  const utcMs = Date.UTC(dp.year, dp.month - 1, dp.day, tp.hour - 4, tp.minute, 0, 0);
  return new Date(utcMs);
}

/**
 * Converts admin form date ("YYYY-MM-DD") and time ("HH:mm") entered in UAE local time
 * to a timezone-aware ISO-8601 string with +04:00 offset for authoritative DB storage.
 */
export function toUaeIsoString(dateStr, timeStr = '00:00') {
  const dp = parseDateParts(dateStr);
  if (!dp) return null;
  const tp = parseTimeParts(timeStr) || { hour: 0, minute: 0 };
  const pad = (n) => String(n).padStart(2, '0');
  return `${dp.year}-${pad(dp.month)}-${pad(dp.day)}T${pad(tp.hour)}:${pad(tp.minute)}:00+04:00`;
}

/**
 * Returns "YYYY-MM-DD" in Asia/Dubai timezone.
 */
export function getUaeDateKey(dateOrIso = Date.now()) {
  const p = parseDateParts(dateOrIso) || getUaePartsFromDate(dateOrIso);
  if (!p) return null;
  const pad = (n) => String(n).padStart(2, '0');
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/**
 * Computes [startUtcMs, endUtcMs] boundaries in Asia/Dubai for date filter presets:
 * - 'today'
 * - 'tomorrow'
 * - 'weekend' (UAE weekend: Saturday 00:00 - Sunday 23:59:59.999 GST)
 * - 'next7days'
 * - 'thisMonth'
 * - 'custom' (requires dateFrom and/or dateTo in YYYY-MM-DD)
 */
export function getUaePresetBounds(preset, nowMs = Date.now(), customFrom = null, customTo = null) {
  const nowParts = getUaePartsFromDate(nowMs);
  if (!nowParts) return null;

  const uaeStartOfDayUtcMs = (y, m, d) => Date.UTC(y, m - 1, d, -4, 0, 0, 0);
  const uaeEndOfDayUtcMs = (y, m, d) => Date.UTC(y, m - 1, d, 23 - 4, 59, 59, 999);

  const todayStart = uaeStartOfDayUtcMs(nowParts.year, nowParts.month, nowParts.day);
  const todayEnd = uaeEndOfDayUtcMs(nowParts.year, nowParts.month, nowParts.day);
  const DAY_MS = 24 * 60 * 60 * 1000;

  switch (preset) {
    case 'today':
      return { startMs: todayStart, endMs: todayEnd };

    case 'tomorrow':
      return { startMs: todayStart + DAY_MS, endMs: todayEnd + DAY_MS };

    case 'weekend': {
      // Weekday: 0=Sun, 1=Mon, ..., 5=Fri, 6=Sat
      const wd = nowParts.weekdayIndex;
      if (wd === 6) {
        // Saturday: today + tomorrow (Sat-Sun)
        return { startMs: todayStart, endMs: todayEnd + DAY_MS };
      }
      if (wd === 0) {
        // Sunday: today only
        return { startMs: todayStart, endMs: todayEnd };
      }
      // Mon-Fri: upcoming Saturday & Sunday
      const daysUntilSat = 6 - wd;
      const satStart = todayStart + daysUntilSat * DAY_MS;
      const sunEnd = todayEnd + (daysUntilSat + 1) * DAY_MS;
      return { startMs: satStart, endMs: sunEnd };
    }

    case 'next7days':
      return { startMs: todayStart, endMs: todayEnd + 6 * DAY_MS };

    case 'thisMonth': {
      const monthStart = uaeStartOfDayUtcMs(nowParts.year, nowParts.month, 1);
      // Last day of month: day 0 of next month
      const lastDay = new Date(Date.UTC(nowParts.year, nowParts.month, 0)).getUTCDate();
      const monthEnd = uaeEndOfDayUtcMs(nowParts.year, nowParts.month, lastDay);
      return { startMs: monthStart, endMs: monthEnd };
    }

    case 'custom': {
      const fromParts = customFrom ? parseDateParts(customFrom) : null;
      const toParts = customTo ? parseDateParts(customTo) : null;
      const startMs = fromParts ? uaeStartOfDayUtcMs(fromParts.year, fromParts.month, fromParts.day) : 0;
      const endMs = toParts ? uaeEndOfDayUtcMs(toParts.year, toParts.month, toParts.day) : Number.MAX_SAFE_INTEGER;
      return { startMs, endMs };
    }

    default:
      return null;
  }
}

/**
 * Returns formatted Date & Time in GST: e.g. "31 Oct 2026 · 11:42 AM"
 */
export function formatGstDateTime(dateOrIso) {
  if (!dateOrIso) return '—';
  try {
    const d = dateOrIso instanceof Date ? dateOrIso : new Date(dateOrIso);
    if (isNaN(d.getTime())) return '—';

    const datePart = new Intl.DateTimeFormat('en-GB', {
      timeZone: GST_TIMEZONE,
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(d);

    const timePart = new Intl.DateTimeFormat('en-US', {
      timeZone: GST_TIMEZONE,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(d);

    return `${datePart} · ${timePart}`;
  } catch (_) {
    return '—';
  }
}

/**
 * Returns formatted Date in GST: e.g. "31 Oct 2026"
 */
export function formatGstDate(dateOrIso) {
  if (!dateOrIso) return '—';
  try {
    // Handle date-only or display strings without timezone shift
    const parts = parseDateParts(dateOrIso);
    if (parts) {
      const d = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 8, 0, 0));
      return new Intl.DateTimeFormat('en-GB', {
        timeZone: GST_TIMEZONE,
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }).format(d);
    }

    const d = new Date(dateOrIso);
    if (isNaN(d.getTime())) return String(dateOrIso);

    return new Intl.DateTimeFormat('en-GB', {
      timeZone: GST_TIMEZONE,
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(d);
  } catch (_) {
    return '—';
  }
}

/**
 * Returns short Day/Month badge parts in GST: { month: "JUL", day: 31 }
 */
export function formatGstDateBadge(dateStr) {
  const parts = parseDateParts(dateStr);
  if (!parts) return { month: 'TBD', day: '—' };
  const d = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 8, 0, 0));
  const month = new Intl.DateTimeFormat('en-US', {
    timeZone: GST_TIMEZONE,
    month: 'short',
  }).format(d).toUpperCase();
  return { month, day: parts.day };
}

/**
 * Returns formatted Time in GST: e.g. "7:30 PM"
 */
export function formatGstTime(timeOrIso) {
  if (!timeOrIso) return '—';
  try {
    // If it's a pure time string like "19:30" or "07:30 PM"
    const tp = parseTimeParts(timeOrIso);
    if (tp) {
      const h12 = tp.hour % 12 || 12;
      const ampm = tp.hour >= 12 ? 'PM' : 'AM';
      return `${String(h12).padStart(2, '0')}:${String(tp.minute).padStart(2, '0')} ${ampm}`;
    }

    const d = new Date(timeOrIso);
    if (isNaN(d.getTime())) return String(timeOrIso);

    return new Intl.DateTimeFormat('en-US', {
      timeZone: GST_TIMEZONE,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(d);
  } catch (_) {
    return '—';
  }
}

/**
 * Returns short Recent format in GST: e.g. "31 Oct · 11:42 AM"
 */
export function formatGstRecent(dateOrIso) {
  if (!dateOrIso) return '—';
  try {
    const d = new Date(dateOrIso);
    if (isNaN(d.getTime())) return '—';

    const dayMonth = new Intl.DateTimeFormat('en-GB', {
      timeZone: GST_TIMEZONE,
      day: 'numeric',
      month: 'short',
    }).format(d);

    const timePart = new Intl.DateTimeFormat('en-US', {
      timeZone: GST_TIMEZONE,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(d);

    return `${dayMonth} · ${timePart}`;
  } catch (_) {
    return '—';
  }
}

/**
 * Returns long Full format in GST: e.g. "31 October 2026 · 11:42 AM GST"
 */
export function formatGstFull(dateOrIso) {
  if (!dateOrIso) return '—';
  try {
    const d = new Date(dateOrIso);
    if (isNaN(d.getTime())) return '—';

    const datePart = new Intl.DateTimeFormat('en-GB', {
      timeZone: GST_TIMEZONE,
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(d);

    const timePart = new Intl.DateTimeFormat('en-US', {
      timeZone: GST_TIMEZONE,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(d);

    return `${datePart} · ${timePart} GST`;
  } catch (_) {
    return '—';
  }
}

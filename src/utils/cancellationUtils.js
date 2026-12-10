/**
 * Shared Ticket Notification, Cancellation Policy, Email Masking & Redirect Safety Utilities
 * Works identically on frontend and Node.js backend.
 */

import { parseUaeDateTime } from './dateUtils.js';

/**
 * Masks an email address safely (e.g., rayaanalikhan@gmail.com -> r***n@gmail.com or a***@domain.com).
 */
export function maskEmailAddress(email) {
  const clean = String(email || '').trim();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 0) return 'your registered email';
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  if (local.length <= 2) {
    return `${local.charAt(0)}***@${domain}`;
  }
  return `${local.charAt(0)}***${local.charAt(local.length - 1)}@${domain}`;
}

/**
 * Rejects protocol-relative URLs (//evil.com), external origins, and javascript: schemes.
 * Allows only safe internal app routes starting with a single '/'.
 */
export function isSafeRelativeRedirectPath(candidate) {
  if (!candidate || typeof candidate !== 'string') return false;
  const trimmed = candidate.trim();
  if (!trimmed.startsWith('/')) return false;
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return false;
  if (/[\r\n]/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed, 'https://ticketmahal.com');
    if (parsed.origin !== 'https://ticketmahal.com') return false;
  } catch {
    return false;
  }
  return true;
}

/**
 * Normalizes event posters and links to verified https://ticketmahal.com URLs when relative.
 */
export function resolveProductionAssetUrl(rawUrl, fallback = 'https://ticketmahal.com/1.png') {
  const s = String(rawUrl || '').trim();
  if (!s) return fallback;
  if (s.startsWith('https://')) return s;
  if (s.startsWith('http://ticketmahal.com') || s.startsWith('http://ticketmahal.ae')) {
    return s.replace(/^http:\/\/(www\.)?ticketmahal\.(ae|com)/i, 'https://ticketmahal.com');
  }
  if (s.startsWith('https://ticketmahal.ae') || s.startsWith('https://www.ticketmahal.ae')) {
    return s.replace(/^https:\/\/(www\.)?ticketmahal\.ae/i, 'https://ticketmahal.com');
  }
  if (s.startsWith('/')) return `https://ticketmahal.com${s}`;
  return s;
}

export function isBookingDemoRecord(booking) {
  return Boolean(
    booking?.payment_status === 'demo_paid' ||
    booking?.payment_provider === 'demo' ||
    booking?.payment_mode === 'demo' ||
    String(booking?.booking_number || '').toUpperCase().startsWith('DEMO')
  );
}

/**
 * Deterministically evaluates whether a customer can request cancellation for a booking.
 * Never fabricates refund promises or arbitrary deadlines not configured on the event.
 */
export function evaluateCancellationEligibility(booking, tickets = [], event = null, nowMs = Date.now()) {
  if (!booking) {
    return {
      eligible: false,
      reasonCode: 'BOOKING_NOT_FOUND',
      reason: 'Booking could not be found.',
      requiresAdminApproval: true,
      isDemo: false,
    };
  }

  const isDemo = isBookingDemoRecord(booking);
  const bStatus = String(booking.booking_status || '').toLowerCase();
  const cStatus = String(booking.cancellation_status || 'none').toLowerCase();

  if (bStatus === 'cancelled' || bStatus === 'refunded' || booking.refund_status === 'refunded') {
    return {
      eligible: false,
      reasonCode: 'ALREADY_CANCELLED',
      reason: 'This booking has already been cancelled.',
      requiresAdminApproval: false,
      isDemo,
    };
  }

  if (cStatus === 'requested') {
    return {
      eligible: false,
      reasonCode: 'CANCELLATION_ALREADY_REQUESTED',
      reason: 'A cancellation request for this booking has already been submitted and is pending administrator review.',
      requiresAdminApproval: true,
      isDemo,
    };
  }

  const anyCheckedIn = (tickets || []).some(
    (t) => t.status === 'used' || t.status === 'checked_in' || Boolean(t.checked_in_at || t.used_at)
  );
  if (anyCheckedIn) {
    return {
      eligible: false,
      reasonCode: 'ALREADY_CHECKED_IN',
      reason: 'Tickets from this booking have already been scanned/checked in at the venue and cannot be cancelled.',
      requiresAdminApproval: true,
      isDemo,
    };
  }

  const mergedEvent = event || booking.events || {};
  const rawEventStatus = String(mergedEvent.status || '').toLowerCase();
  if (bStatus === 'completed' || rawEventStatus === 'completed' || rawEventStatus === 'expired') {
    return {
      eligible: false,
      reasonCode: 'EVENT_COMPLETED',
      reason: 'This booking is not eligible for cancellation because the event has already completed.',
      requiresAdminApproval: true,
      isDemo,
    };
  }

  const eventDate = mergedEvent.event_date || mergedEvent.releaseDate;
  const startTime = mergedEvent.start_time || booking.showtime || '23:59';
  const eventStartObj = eventDate ? parseUaeDateTime(eventDate, startTime) : null;
  const isOngoingCinema =
    mergedEvent.schedule_type === 'ongoing_cinema' ||
    String(mergedEvent.id || '').startsWith('movie-');

  if (eventStartObj && !isOngoingCinema && eventStartObj.getTime() <= nowMs) {
    return {
      eligible: false,
      reasonCode: 'EVENT_STARTED_OR_PASSED',
      reason: 'This booking is not eligible for cancellation because the event start time has passed.',
      requiresAdminApproval: true,
      isDemo,
    };
  }

  // Respect explicit event cancellation policy if configured
  const policyText = String(mergedEvent.cancellation_policy || '').trim();
  const refundPolicyText = String(mergedEvent.refund_policy || '').trim();
  if (policyText && /(no\s*cancellation|non[- ]?refundable\s*and\s*non[- ]?cancellable|strictly\s*non[- ]?cancellable)/i.test(policyText) && !isDemo) {
    return {
      eligible: false,
      reasonCode: 'POLICY_NON_CANCELLABLE',
      reason: 'This booking is not eligible for cancellation under the event\'s cancellation policy.',
      requiresAdminApproval: true,
      isDemo,
      policySummary: policyText,
    };
  }

  // Respect explicit configured deadline hours (only when explicitly configured by organizer/admin)
  const deadlineHours = Number(mergedEvent.cancellation_deadline_hours);
  if (Number.isFinite(deadlineHours) && deadlineHours > 0 && eventStartObj && !isOngoingCinema) {
    const cutoffMs = eventStartObj.getTime() - deadlineHours * 60 * 60 * 1000;
    if (nowMs > cutoffMs) {
      return {
        eligible: false,
        reasonCode: 'PAST_CANCELLATION_DEADLINE',
        reason: `This booking is not eligible for cancellation because requests must be submitted at least ${deadlineHours} hour(s) before the event start time.`,
        requiresAdminApproval: true,
        isDemo,
        policySummary: policyText || undefined,
      };
    }
  }

  const refundNote = isDemo
    ? 'Demo Booking: Cancelling this demonstration reservation releases demo seats and records a simulated cancellation notice. No actual payment was collected and no money will be transferred.'
    : (refundPolicyText || policyText || 'Submitted requests are reviewed by the Ticket Mahal team in accordance with the event organizer\'s cancellation and refund policy. Live N-Genius payment processing is currently on hold; no automatic bank refund is initiated until approved.');

  return {
    eligible: true,
    reasonCode: 'ELIGIBLE_FOR_REQUEST',
    reason: null,
    requiresAdminApproval: true,
    isDemo,
    policySummary: policyText || 'Cancellation requests require administrative verification.',
    refundNote,
  };
}

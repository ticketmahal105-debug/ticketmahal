/**
 * Centralized Checkout Terms & Cancellation Policy Helpers (QA #42 & #43)
 * Works identically on frontend and Node.js backend.
 */

export const TERMS_VERSION = '2026-11-v1';
export const REFUND_POLICY_VERSION = '2026-11-v1';

export const TERMS_CHECKBOX_TEXT =
  'I have read and agree to the Ticket Mahal Terms & Conditions and acknowledge the applicable Refund & Cancellation Policy.';
export const TERMS_REQUIRED_ERROR = 'Please accept the Terms & Conditions before continuing.';
export const DEMO_PAYMENT_NOTICE = 'This is a demonstration booking. No actual payment will be collected.';

/**
 * Extracts verified, event-specific cancellation & refund conditions without inventing deadlines.
 */
export function buildEventPolicySummary(event = null) {
  const cancelPolicy = String(event?.cancellation_policy || '').trim();
  const refundPolicy = String(event?.refund_policy || '').trim();
  const eventTerms = String(event?.terms_and_conditions || '').trim();
  const deadlineHoursRaw = Number(event?.cancellation_deadline_hours);
  const hasDeadline = Number.isFinite(deadlineHoursRaw) && deadlineHoursRaw > 0;

  const isExplicitlyNonCancellable = Boolean(
    cancelPolicy && /(no\s*cancellation|non[- ]?refundable\s*and\s*non[- ]?cancellable|strictly\s*non[- ]?cancellable)/i.test(cancelPolicy)
  );

  const cancellationEligibility = cancelPolicy
    ? cancelPolicy
    : 'All ticket bookings are final unless the event is cancelled or rescheduled by the organizer, or an organizer-approved request applies.';

  const refundEligibility = refundPolicy
    ? refundPolicy
    : '100% face-value refund applies if an event is cancelled by the organizer/venue. Postponed events retain validity or offer an organizer-announced refund window.';

  const deadlineSummary = hasDeadline
    ? `Cancellation requests (where permitted) must be submitted at least ${deadlineHoursRaw} hour(s) before event start time.`
    : null;

  return {
    termsVersion: TERMS_VERSION,
    refundPolicyVersion: refundPolicy ? `${REFUND_POLICY_VERSION}-event` : REFUND_POLICY_VERSION,
    hasEventSpecificPolicy: Boolean(cancelPolicy || refundPolicy || eventTerms || hasDeadline),
    isExplicitlyNonCancellable,
    cancellationEligibility,
    refundEligibility,
    deadlineSummary,
    eventTerms: eventTerms || null,
    postponementNote: 'If postponed or rescheduled, existing E-Tickets remain valid unless the organizer announces a refund window.',
    cancellationNote: 'If cancelled by the organizer or venue, patrons are eligible for a full refund in accordance with the Refund & Cancellation Policy.',
  };
}

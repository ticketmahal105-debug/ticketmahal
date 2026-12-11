/**
 * Shared Inactivity Session Timeout Policy & Cross-Tab Sync Constants (QA #64)
 * Works identically on browser client and Node.js server.
 */

export const TM_AUTH_CHANNEL = 'tm_auth_session_sync';
export const TM_LAST_ACTIVITY_KEY = 'tm_session_last_activity';
export const TM_RETURN_PATH_KEY = 'tm_session_return_path';

export const DEFAULT_CUSTOMER_IDLE_MINUTES = 30;
export const DEFAULT_ADMIN_IDLE_MINUTES = 15;
export const DEFAULT_WARNING_LEAD_MINUTES = 2;

function readPositiveNumber(raw, fallback) {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function getConfiguredCustomerIdleTimeoutMs() {
  const envMins =
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_CUSTOMER_IDLE_TIMEOUT_MINUTES) ||
    (typeof process !== 'undefined' && (process.env?.VITE_CUSTOMER_IDLE_TIMEOUT_MINUTES || process.env?.CUSTOMER_IDLE_TIMEOUT_MINUTES));
  return readPositiveNumber(envMins, DEFAULT_CUSTOMER_IDLE_MINUTES) * 60 * 1000;
}

export function getConfiguredAdminIdleTimeoutMs() {
  const envMins =
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_ADMIN_IDLE_TIMEOUT_MINUTES) ||
    (typeof process !== 'undefined' && (process.env?.VITE_ADMIN_IDLE_TIMEOUT_MINUTES || process.env?.ADMIN_IDLE_TIMEOUT_MINUTES));
  return readPositiveNumber(envMins, DEFAULT_ADMIN_IDLE_MINUTES) * 60 * 1000;
}

export function getSessionWarningLeadMs() {
  const envMins =
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_SESSION_WARNING_MINUTES) ||
    (typeof process !== 'undefined' && (process.env?.VITE_SESSION_WARNING_MINUTES || process.env?.SESSION_WARNING_MINUTES));
  return readPositiveNumber(envMins, DEFAULT_WARNING_LEAD_MINUTES) * 60 * 1000;
}

export function getIdleTimeoutMsForRole(isStaff = false) {
  return isStaff ? getConfiguredAdminIdleTimeoutMs() : getConfiguredCustomerIdleTimeoutMs();
}

/**
 * Evaluates session inactivity countdown deterministically without resetting on background polls.
 */
export function evaluateSessionActivityState({
  lastActivityMs,
  nowMs = Date.now(),
  timeoutMs = DEFAULT_CUSTOMER_IDLE_MINUTES * 60 * 1000,
  warningLeadMs = DEFAULT_WARNING_LEAD_MINUTES * 60 * 1000,
}) {
  if (!Number.isFinite(lastActivityMs) || lastActivityMs <= 0) {
    return {
      isExpired: false,
      showWarning: false,
      remainingMs: timeoutMs,
      remainingSeconds: Math.ceil(timeoutMs / 1000),
    };
  }

  const elapsed = Math.max(0, nowMs - lastActivityMs);
  const remainingMs = Math.max(0, timeoutMs - elapsed);
  const remainingSeconds = Math.ceil(remainingMs / 1000);
  const effectiveLead = Math.min(warningLeadMs, Math.floor(timeoutMs * 0.5));
  const isExpired = elapsed >= timeoutMs;
  const showWarning = !isExpired && remainingMs <= effectiveLead;

  return {
    isExpired,
    showWarning,
    remainingMs,
    remainingSeconds,
  };
}

export function formatCountdownMmSs(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

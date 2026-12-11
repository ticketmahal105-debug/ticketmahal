import { supabase } from '../lib/supabase';
import { TM_LAST_ACTIVITY_KEY } from './sessionTimeoutUtils';

function readLastActivityHeader() {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(TM_LAST_ACTIVITY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed?.ts) {
      return { 'X-Session-Last-Active': String(parsed.ts) };
    }
  } catch (_) {}
  return {};
}

/**
 * Retrieves verified Supabase access token headers for authenticated staff/user API requests.
 */
export async function getStaffAuthHeaders(extraHeaders = {}, { isBackgroundPoll = false } = {}) {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const token = session?.access_token;
    return {
      ...readLastActivityHeader(),
      ...(isBackgroundPoll ? { 'X-Background-Poll': '1' } : {}),
      ...extraHeaders,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  } catch (_) {
    return { ...extraHeaders };
  }
}

/**
 * Authenticated fetch wrapper for all Admin & Protected API calls.
 * Detects expired/idle-timed-out sessions cleanly and triggers client re-auth UI without losing valid cart state.
 */
export async function adminFetch(url, options = {}) {
  const { isBackgroundPoll = false, ...fetchOptions } = options;
  const baseHeaders = {
    ...(fetchOptions.body && typeof fetchOptions.body === 'string' ? { 'Content-Type': 'application/json' } : {}),
    ...(fetchOptions.headers || {}),
  };
  const authHeaders = await getStaffAuthHeaders(baseHeaders, { isBackgroundPoll });
  const res = await fetch(url, {
    ...fetchOptions,
    headers: authHeaders,
  });

  if (res.status === 401 && typeof window !== 'undefined' && authHeaders.Authorization) {
    try {
      const cloned = res.clone();
      const json = await cloned.json();
      if (json?.code === 'SESSION_IDLE_EXPIRED' || /expired|invalid/i.test(json?.error || '')) {
        window.dispatchEvent(new CustomEvent('tm-session-expired', {
          detail: { code: json?.code || 'SESSION_IDLE_EXPIRED', error: json?.error }
        }));
      }
    } catch (_) {}
  }

  return res;
}

export async function adminFetchJson(url, options = {}) {
  const res = await adminFetch(url, options);
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    return { ok: false, status: res.status, data: null, error: `HTTP ${res.status}` };
  }
  const json = await res.json();
  return {
    ok: res.ok && json.success !== false,
    status: res.status,
    data: json,
    error: json.error || (!res.ok ? `Request failed (${res.status})` : null),
  };
}

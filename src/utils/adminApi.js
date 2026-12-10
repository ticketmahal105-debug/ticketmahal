import { supabase } from '../lib/supabase';

/**
 * Retrieves verified Supabase access token headers for authenticated staff API requests.
 */
export async function getStaffAuthHeaders(extraHeaders = {}) {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const token = session?.access_token;
    return {
      ...extraHeaders,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  } catch (_) {
    return { ...extraHeaders };
  }
}

/**
 * Authenticated fetch wrapper for all Admin Workspace API calls.
 */
export async function adminFetch(url, options = {}) {
  const baseHeaders = {
    ...(options.body && typeof options.body === 'string' ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers || {}),
  };
  const authHeaders = await getStaffAuthHeaders(baseHeaders);
  return fetch(url, {
    ...options,
    headers: authHeaders,
  });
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

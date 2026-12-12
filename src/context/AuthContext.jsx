import { createContext, useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '../lib/supabase';
import { isStaffRole, normalizeStaffRole, resolveStaffPermissions } from '../utils/rbacUtils';
import {
  TM_AUTH_CHANNEL,
  TM_LAST_ACTIVITY_KEY,
  TM_RETURN_PATH_KEY,
  getIdleTimeoutMsForRole,
  getSessionWarningLeadMs,
  evaluateSessionActivityState,
} from '../utils/sessionTimeoutUtils';
import { isSafeRelativeRedirectPath } from '../utils/cancellationUtils';
import { normalizeEmailAddress } from '../utils/emailUtils';
import { validateAndNormalizeMobileNumber } from '../utils/phoneUtils';

export const AuthContext = createContext({
  user: null,
  session: null,
  loading: true,
  staffProfile: null,
  staffLoading: true,
  sessionWarning: { isOpen: false, remainingSeconds: 0, isValidating: false },
  sessionExpired: { isOpen: false, returnPath: '/' },
  refreshStaffProfile: async () => {},
  staySignedIn: async () => false,
  dismissExpiredModal: () => {},
  triggerSessionExpired: () => {},
  signUp: async () => {},
  signIn: async () => {},
  signInWithGoogle: async () => {},
  signOut: async () => {},
  resetPassword: async () => {},
  updatePassword: async () => {}
});

function clearSensitiveLocalCacheOnly() {
  if (typeof window === 'undefined') return;
  try {
    // Preserve tm_cart_ref & tm_guest_session so active 10-min seat holds survive re-login!
    localStorage.removeItem('tm_local_bookings');
    localStorage.removeItem('tm_local_tickets');
  } catch (_) {}
}

function readStoredActivity(userId = null) {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(TM_LAST_ACTIVITY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (userId && parsed?.userId && parsed.userId !== userId) return null;
    return Number(parsed?.ts) || null;
  } catch (_) {
    return null;
  }
}

function writeStoredActivity(ts, userId) {
  if (typeof window === 'undefined' || !userId) return;
  try {
    localStorage.setItem(TM_LAST_ACTIVITY_KEY, JSON.stringify({ ts, userId }));
  } catch (_) {}
}

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [staffProfile, setStaffProfile] = useState(null);
  const [staffLoading, setStaffLoading] = useState(true);

  const [sessionWarning, setSessionWarning] = useState({
    isOpen: false,
    remainingSeconds: 0,
    isValidating: false,
  });
  const [sessionExpired, setSessionExpired] = useState({
    isOpen: false,
    returnPath: '/',
  });

  const lastActivityRef = useRef(0);
  const lastThrottleWriteRef = useRef(0);
  const expiringLockRef = useRef(false);
  const broadcastRef = useRef(null);

  const broadcastAuthSync = useCallback((type, extra = {}) => {
    if (typeof window === 'undefined') return;
    try {
      broadcastRef.current?.postMessage({ type, ts: Date.now(), ...extra });
    } catch (_) {}
    try {
      localStorage.setItem('tm_auth_sync_ping', JSON.stringify({ type, ts: Date.now(), ...extra }));
    } catch (_) {}
  }, []);

  const syncAuthenticatedProfile = useCallback(async (authUser) => {
    if (!authUser?.id) return;
    const normalizedEmail = normalizeEmailAddress(authUser.email || '');
    if (!normalizedEmail) return;
    const meta = authUser.user_metadata || {};
    const rawFull = String(meta.full_name || meta.name || '').trim();
    const parts = rawFull.split(/\s+/).filter(Boolean);
    const firstName = String(meta.first_name || parts[0] || '').trim();
    const lastName = String(meta.last_name || parts.slice(1).join(' ') || '').trim();
    const phoneCheck = validateAndNormalizeMobileNumber(meta.phone || authUser.phone || '', { required: false });
    const normalizedPhone = phoneCheck.valid && phoneCheck.e164 ? phoneCheck.e164 : null;

    try {
      // Idempotent upsert keyed strictly on authenticated user UUID — never creates duplicate rows or modifies role/status
      const payload = {
        id: authUser.id,
        email: normalizedEmail,
        ...(firstName ? { first_name: firstName } : {}),
        ...(lastName ? { last_name: lastName } : {}),
        ...(normalizedPhone ? { phone: normalizedPhone } : {}),
        updated_at: new Date().toISOString(),
      };
      await supabase.from('profiles').upsert(payload, { onConflict: 'id' });
    } catch (_) {}
  }, []);

  const expireAndSignOut = useCallback(async ({ reason = 'idle', broadcast = true } = {}) => {
    if (expiringLockRef.current) return;
    expiringLockRef.current = true;

    let safeReturn = '/';
    if (typeof window !== 'undefined') {
      const candidate = window.location.pathname + window.location.search;
      if (isSafeRelativeRedirectPath(candidate)) {
        safeReturn = candidate;
        try {
          sessionStorage.setItem(TM_RETURN_PATH_KEY, safeReturn);
        } catch (_) {}
      }
      try {
        localStorage.removeItem(TM_LAST_ACTIVITY_KEY);
      } catch (_) {}
    }

    clearSensitiveLocalCacheOnly();
    setSessionWarning({ isOpen: false, remainingSeconds: 0, isValidating: false });
    setStaffProfile(null);
    setSession(null);
    setUser(null);

    if (broadcast) {
      broadcastAuthSync('SESSION_EXPIRED', { reason });
    }

    try {
      await supabase.auth.signOut({ scope: 'local' });
    } catch (_) {}

    setSessionExpired({ isOpen: true, returnPath: safeReturn });
    setTimeout(() => {
      expiringLockRef.current = false;
    }, 500);
  }, [broadcastAuthSync]);

  const loadAuthoritativeStaffProfile = useCallback(async (activeSession) => {
    const activeUser = activeSession?.user;
    if (!activeUser) {
      setStaffProfile(null);
      setStaffLoading(false);
      return null;
    }

    setStaffLoading(true);
    try {
      if (activeSession?.access_token) {
        try {
          const ts = readStoredActivity(activeUser.id) || lastActivityRef.current;
          const res = await fetch('/api/admin-bookings?action=me', {
            headers: {
              Authorization: `Bearer ${activeSession.access_token}`,
              'X-Background-Poll': '1',
              ...(ts ? { 'X-Session-Last-Active': String(ts) } : {}),
            },
          });
          const cType = res.headers.get('content-type') || '';
          if (res.status === 401) {
            const errJson = cType.includes('application/json') ? await res.json().catch(() => ({})) : {};
            if (errJson?.code === 'SESSION_IDLE_EXPIRED') {
              await expireAndSignOut({ reason: 'server_idle_expired', broadcast: true });
              return null;
            }
          }
          if (res.ok && cType.includes('application/json')) {
            const json = await res.json();
            if (json.success && json.staff) {
              const resolved = {
                ...json.staff,
                permissions: resolveStaffPermissions(json.staff),
              };
              setStaffProfile(resolved);
              setStaffLoading(false);
              return resolved;
            }
          }
        } catch (_) {}
      }

      const { data: prof } = await supabase
        .from('profiles')
        .select('id, email, first_name, last_name, role, status, is_disabled')
        .eq('id', activeUser.id)
        .maybeSingle();

      const fallbackRole = normalizeStaffRole(prof?.role || 'customer');
      const fallbackStaff = isStaffRole(fallbackRole)
        ? {
            id: activeUser.id,
            user_id: activeUser.id,
            email: activeUser.email,
            name: `${prof?.first_name || ''} ${prof?.last_name || ''}`.trim() || activeUser.email,
            role: fallbackRole,
            status: prof?.is_disabled || prof?.status === 'disabled' ? 'disabled' : 'active',
            is_disabled: Boolean(prof?.is_disabled || prof?.status === 'disabled'),
            assigned_events: [],
          }
        : {
            id: activeUser.id,
            user_id: activeUser.id,
            email: activeUser.email,
            role: 'customer',
            status: 'customer',
            is_disabled: false,
            assigned_events: [],
          };

      fallbackStaff.permissions = resolveStaffPermissions(fallbackStaff);
      setStaffProfile(fallbackStaff);
      return fallbackStaff;
    } catch (_) {
      setStaffProfile(null);
      return null;
    } finally {
      setStaffLoading(false);
    }
  }, [expireAndSignOut]);

  // Initialize auth & immediately check if stored session already went stale while closed
  useEffect(() => {
    const initializeAuth = async () => {
      try {
        const { data: { session: curSession }, error } = await supabase.auth.getSession();
        if (error) throw error;

        if (curSession?.user) {
          const resolvedStaff = await loadAuthoritativeStaffProfile(curSession);
          const isStaff = Boolean(resolvedStaff && isStaffRole(resolvedStaff.role));
          const storedTs = readStoredActivity(curSession.user.id);
          const timeoutMs = getIdleTimeoutMsForRole(isStaff);
          const now = Date.now();

          if (storedTs && (now - storedTs) >= timeoutMs) {
            await expireAndSignOut({ reason: 'stale_on_reload', broadcast: true });
            return;
          }

          const initTs = storedTs || now;
          lastActivityRef.current = initTs;
          writeStoredActivity(initTs, curSession.user.id);
          setSession(curSession);
          setUser(curSession.user);
        } else {
          setSession(null);
          setUser(null);
          setStaffLoading(false);
        }
      } catch (error) {
        console.error('Error getting session:', error.message);
        setStaffLoading(false);
      } finally {
        setLoading(false);
      }
    };

    initializeAuth();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, nextSession) => {
        if (event === 'SIGNED_OUT') {
          clearSensitiveLocalCacheOnly();
          setSession(null);
          setUser(null);
          setStaffProfile(null);
          setStaffLoading(false);
          setLoading(false);
          return;
        }

        // CRITICAL: TOKEN_REFRESHED is automatic — do NOT reset inactivity timer!
        if (event === 'SIGNED_IN' && nextSession?.user) {
          const now = Date.now();
          lastActivityRef.current = now;
          writeStoredActivity(now, nextSession.user.id);
          setSessionExpired({ isOpen: false, returnPath: '/' });
          setSessionWarning({ isOpen: false, remainingSeconds: 0, isValidating: false });
          broadcastAuthSync('ACTIVITY', { userId: nextSession.user.id, activityTs: now });
          syncAuthenticatedProfile(nextSession.user);
        }

        setSession(nextSession);
        setUser(nextSession?.user ?? null);
        setLoading(false);
        if (nextSession?.user && event !== 'TOKEN_REFRESHED') {
          loadAuthoritativeStaffProfile(nextSession);
        }
      }
    );

    return () => subscription.unsubscribe();
  }, [loadAuthoritativeStaffProfile, expireAndSignOut, broadcastAuthSync]);

  // Real user activity listeners + 1-second inactivity evaluation + multi-tab synchronization
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    if (typeof BroadcastChannel !== 'undefined') {
      broadcastRef.current = new BroadcastChannel(TM_AUTH_CHANNEL);
      broadcastRef.current.onmessage = (evt) => {
        const msg = evt?.data;
        if (!msg) return;
        if (msg.type === 'LOGOUT') {
          clearSensitiveLocalCacheOnly();
          setSessionWarning({ isOpen: false, remainingSeconds: 0, isValidating: false });
          setSession(null);
          setUser(null);
          setStaffProfile(null);
          supabase.auth.signOut({ scope: 'local' }).catch(() => {});
        } else if (msg.type === 'SESSION_EXPIRED') {
          expireAndSignOut({ reason: 'cross_tab_expired', broadcast: false });
        } else if (msg.type === 'ACTIVITY' && msg.activityTs && user?.id && msg.userId === user.id) {
          lastActivityRef.current = Math.max(lastActivityRef.current, msg.activityTs);
          setSessionWarning((prev) => (prev.isOpen ? { isOpen: false, remainingSeconds: 0, isValidating: false } : prev));
        }
      };
    }

    const onStorage = (e) => {
      if (e.key === TM_LAST_ACTIVITY_KEY && e.newValue && user?.id) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (parsed?.userId === user.id && parsed?.ts) {
            lastActivityRef.current = Math.max(lastActivityRef.current, Number(parsed.ts));
          }
        } catch (_) {}
      } else if (e.key === 'tm_auth_sync_ping' && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (parsed?.type === 'LOGOUT') {
            clearSensitiveLocalCacheOnly();
            setSession(null);
            setUser(null);
            setStaffProfile(null);
          } else if (parsed?.type === 'SESSION_EXPIRED') {
            expireAndSignOut({ reason: 'cross_tab_storage', broadcast: false });
          }
        } catch (_) {}
      }
    };

    const onServerIdleEvent = () => {
      if (user) {
        expireAndSignOut({ reason: 'server_rejected_idle', broadcast: true });
      }
    };

    window.addEventListener('storage', onStorage);
    window.addEventListener('tm-session-expired', onServerIdleEvent);

    return () => {
      broadcastRef.current?.close();
      broadcastRef.current = null;
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('tm-session-expired', onServerIdleEvent);
    };
  }, [user, expireAndSignOut]);

  useEffect(() => {
    if (typeof window === 'undefined' || !user?.id) return undefined;

    const isStaff = Boolean(staffProfile && isStaffRole(staffProfile.role));
    const timeoutMs = getIdleTimeoutMsForRole(isStaff);
    const warningLeadMs = getSessionWarningLeadMs();

    const recordGenuineUserActivity = () => {
      // Do not silently dismiss warning via stray mousemove once warning modal is visible — require explicit "Stay Signed In"!
      if (sessionWarning.isOpen) return;
      const now = Date.now();
      if (now - lastThrottleWriteRef.current < 4000) return;
      lastThrottleWriteRef.current = now;
      lastActivityRef.current = now;
      writeStoredActivity(now, user.id);
      broadcastAuthSync('ACTIVITY', { userId: user.id, activityTs: now });
    };

    const events = ['pointerdown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, recordGenuineUserActivity, { passive: true }));

    const intervalId = setInterval(() => {
      const storedTs = readStoredActivity(user.id);
      const effectiveLast = Math.max(lastActivityRef.current || 0, storedTs || 0);
      if (!effectiveLast) return;

      const state = evaluateSessionActivityState({
        lastActivityMs: effectiveLast,
        nowMs: Date.now(),
        timeoutMs,
        warningLeadMs,
      });

      if (state.isExpired) {
        expireAndSignOut({ reason: 'inactivity_timeout', broadcast: true });
      } else if (state.showWarning) {
        setSessionWarning({
          isOpen: true,
          remainingSeconds: state.remainingSeconds,
          isValidating: false,
        });
      } else {
        setSessionWarning((prev) => (prev.isOpen ? { isOpen: false, remainingSeconds: 0, isValidating: false } : prev));
      }
    }, 1000);

    return () => {
      clearInterval(intervalId);
      events.forEach((ev) => window.removeEventListener(ev, recordGenuineUserActivity));
    };
  }, [user?.id, staffProfile, sessionWarning.isOpen, expireAndSignOut, broadcastAuthSync]);

  const staySignedIn = useCallback(async () => {
    if (!user?.id) return false;
    setSessionWarning((prev) => ({ ...prev, isValidating: true }));
    try {
      const { data: { session: liveSession } } = await supabase.auth.getSession();
      if (!liveSession?.access_token) {
        await expireAndSignOut({ reason: 'revoked_on_stay', broadcast: true });
        return false;
      }

      const now = Date.now();
      const res = await fetch('/api/admin-bookings?action=touch_session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${liveSession.access_token}`,
          'X-Session-Last-Active': String(lastActivityRef.current || now),
        },
        body: JSON.stringify({ action: 'touch_session' }),
      });

      if (!res.ok) {
        await expireAndSignOut({ reason: 'server_rejected_stay', broadcast: true });
        return false;
      }

      lastActivityRef.current = now;
      lastThrottleWriteRef.current = now;
      writeStoredActivity(now, user.id);
      broadcastAuthSync('ACTIVITY', { userId: user.id, activityTs: now });
      setSessionWarning({ isOpen: false, remainingSeconds: 0, isValidating: false });
      return true;
    } catch (_) {
      await expireAndSignOut({ reason: 'stay_validation_failed', broadcast: true });
      return false;
    }
  }, [user?.id, expireAndSignOut, broadcastAuthSync]);

  const signUp = async (email, password, metadata = {}) => {
    const normalizedEmail = normalizeEmailAddress(email);
    const phoneRes = metadata?.phone ? validateAndNormalizeMobileNumber(metadata.phone, { required: false }) : null;
    const cleanMetadata = {
      ...metadata,
      ...(phoneRes?.valid && phoneRes.e164 ? { phone: phoneRes.e164 } : {}),
    };
    const isLocalhost =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' ||
       window.location.hostname === '127.0.0.1' ||
       window.location.hostname.endsWith('.local'));

    const emailRedirectTo = isLocalhost
      ? `${window.location.origin}/auth/callback`
      : 'https://ticketmahal.com/auth/callback';

    return await supabase.auth.signUp({
      email: normalizedEmail,
      password,
      options: {
        data: cleanMetadata,
        emailRedirectTo,
      },
    });
  };

  const signIn = async (email, password) => {
    const normalizedEmail = normalizeEmailAddress(email);
    return await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });
  };

  const signOut = async () => {
    if (session?.access_token) {
      fetch('/api/admin-bookings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ action: 'log_auth_event', eventType: isStaffRole(staffProfile?.role) ? 'admin_logout' : 'login_success' }),
      }).catch(() => {});
    }
    try {
      localStorage.removeItem(TM_LAST_ACTIVITY_KEY);
    } catch (_) {}
    clearSensitiveLocalCacheOnly();
    setSessionWarning({ isOpen: false, remainingSeconds: 0, isValidating: false });
    setStaffProfile(null);
    setSession(null);
    setUser(null);
    broadcastAuthSync('LOGOUT');
    return await supabase.auth.signOut();
  };

  const resetPassword = async (email, redirectTo) => {
    const normalizedEmail = normalizeEmailAddress(email);
    fetch('/api/admin-bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'log_auth_event', eventType: 'password_reset_requested', email: normalizedEmail }),
    }).catch(() => {});
    return await supabase.auth.resetPasswordForEmail(normalizedEmail, {
      redirectTo,
    });
  };

  const updatePassword = async (newPassword) => {
    return await supabase.auth.updateUser({
      password: newPassword,
    });
  };

  const signInWithGoogle = async () => {
    const isLocalhost =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' ||
       window.location.hostname === '127.0.0.1' ||
       window.location.hostname.endsWith('.local'));

    const redirectTo = isLocalhost
      ? `${window.location.origin}/auth/callback`
      : 'https://ticketmahal.com/auth/callback';

    return await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
      },
    });
  };

  const value = {
    user,
    session,
    loading,
    staffProfile,
    staffLoading,
    sessionWarning,
    sessionExpired,
    refreshStaffProfile: () => loadAuthoritativeStaffProfile(session),
    staySignedIn,
    dismissExpiredModal: () => setSessionExpired((prev) => ({ ...prev, isOpen: false })),
    triggerSessionExpired: () => expireAndSignOut({ reason: 'manual_trigger', broadcast: true }),
    signUp,
    signIn,
    signInWithGoogle,
    signOut,
    resetPassword,
    updatePassword,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

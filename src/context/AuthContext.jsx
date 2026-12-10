import { createContext, useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { isStaffRole, normalizeStaffRole, resolveStaffPermissions } from '../utils/rbacUtils';

export const AuthContext = createContext({
  user: null,
  session: null,
  loading: true,
  staffProfile: null,
  staffLoading: true,
  refreshStaffProfile: async () => {},
  signUp: async () => {},
  signIn: async () => {},
  signOut: async () => {},
  resetPassword: async () => {},
  updatePassword: async () => {}
});

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [staffProfile, setStaffProfile] = useState(null);
  const [staffLoading, setStaffLoading] = useState(true);

  const loadAuthoritativeStaffProfile = useCallback(async (activeSession) => {
    const activeUser = activeSession?.user;
    if (!activeUser) {
      setStaffProfile(null);
      setStaffLoading(false);
      return null;
    }

    setStaffLoading(true);
    try {
      // 1. Authoritative server RBAC verification using verified Supabase JWT
      if (activeSession?.access_token) {
        try {
          const res = await fetch('/api/admin-bookings?action=me', {
            headers: { Authorization: `Bearer ${activeSession.access_token}` },
          });
          const cType = res.headers.get('content-type') || '';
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

      // 2. Fallback to RLS-protected profiles table (never trusts user_metadata)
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
  }, []);

  useEffect(() => {
    const initializeAuth = async () => {
      try {
        const { data: { session: curSession }, error } = await supabase.auth.getSession();
        if (error) throw error;
        setSession(curSession);
        setUser(curSession?.user ?? null);
        await loadAuthoritativeStaffProfile(curSession);
      } catch (error) {
        console.error('Error getting session:', error.message);
        setStaffLoading(false);
      } finally {
        setLoading(false);
      }
    };

    initializeAuth();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        setSession(nextSession);
        setUser(nextSession?.user ?? null);
        setLoading(false);
        loadAuthoritativeStaffProfile(nextSession);
      }
    );

    return () => subscription.unsubscribe();
  }, [loadAuthoritativeStaffProfile]);

  const signUp = async (email, password, metadata) => {
    const normalizedEmail = (email || '').trim();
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
      password, // Password remains completely untouched
      options: {
        data: metadata,
        emailRedirectTo,
      },
    });
  };

  const signIn = async (email, password) => {
    const normalizedEmail = (email || '').trim();
    return await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password, // Password remains completely untouched
    });
  };

  const signOut = async () => {
    if (session?.access_token && isStaffRole(staffProfile?.role)) {
      fetch('/api/admin-bookings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ action: 'log_auth_event', eventType: 'admin_logout' }),
      }).catch(() => {});
    }
    setStaffProfile(null);
    return await supabase.auth.signOut();
  };

  const resetPassword = async (email, redirectTo) => {
    const normalizedEmail = (email || '').trim();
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
    refreshStaffProfile: () => loadAuthoritativeStaffProfile(session),
    signUp,
    signIn,
    signInWithGoogle,
    signOut,
    resetPassword,
    updatePassword,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

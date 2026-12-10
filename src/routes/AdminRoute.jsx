import { useEffect, useRef } from 'react';
import { Navigate, useLocation, Link } from 'react-router-dom';
import { ShieldAlert, ArrowLeft } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import {
  isStaffRole,
  canAccessAdminPath,
  getDefaultAdminLandingPath,
  ROLE_LABELS,
} from '../utils/rbacUtils';
import { isSafeRelativeRedirectPath } from '../utils/cancellationUtils';
import { usePageSeo } from '../utils/seoUtils';

const AdminRoute = ({ children }) => {
  usePageSeo({ title: 'Admin Workspace | Ticket Mahal', noindex: true });
  const { user, session, loading: authLoading, staffProfile, staffLoading, refreshStaffProfile } = useAuth();
  const location = useLocation();
  const loggedAttemptRef = useRef('');

  // Revalidate authoritative permissions when route changes within Admin Workspace
  useEffect(() => {
    if (session?.access_token && typeof refreshStaffProfile === 'function') {
      refreshStaffProfile();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, session?.access_token]);

  const isVerifiedEmail = Boolean(user && (user.email_confirmed_at || user.confirmed_at));
  const activeStaff = Boolean(user && staffProfile && isStaffRole(staffProfile.role) && !staffProfile.is_disabled);
  const routeAllowed = Boolean(isVerifiedEmail && activeStaff && canAccessAdminPath(staffProfile, location.pathname));

  useEffect(() => {
    if (!authLoading && !staffLoading && user && session?.access_token && !routeAllowed) {
      const attemptKey = `${user.id}:${location.pathname}`;
      if (loggedAttemptRef.current !== attemptKey) {
        loggedAttemptRef.current = attemptKey;
        fetch('/api/admin-bookings', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({
            action: 'log_auth_event',
            eventType: 'unauthorized_admin_access',
            path: location.pathname,
          }),
        }).catch(() => {});
      }
    }
  }, [authLoading, staffLoading, user, session?.access_token, routeAllowed, location.pathname]);

  if (authLoading || staffLoading) {
    return (
      <div className="min-h-screen bg-premium-noise flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-ticket-gold/30 border-t-ticket-burgundy rounded-full animate-spin" />
      </div>
    );
  }

  if (!user) {
    const safeFrom = isSafeRelativeRedirectPath(location.pathname) ? location : { pathname: '/' };
    return <Navigate to="/" state={{ from: safeFrom, openAuth: true }} replace />;
  }

  if (!routeAllowed) {
    const fallbackTarget = activeStaff ? getDefaultAdminLandingPath(staffProfile) : '/';
    const isOtherAllowedAdminRoute = activeStaff && fallbackTarget !== location.pathname;

    return (
      <div className="min-h-screen bg-ticket-ivory flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-ticket-white border border-ticket-beige rounded-3xl p-8 text-center shadow-lg space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-red-50 border border-red-200 text-ticket-burgundy flex items-center justify-center">
            <ShieldAlert size={28} />
          </div>
          <h1 className="font-playfair text-2xl font-bold text-ticket-charcoal">
            Access Restricted
          </h1>
          <p className="text-sm text-ticket-charcoal/70 leading-relaxed">
            You do not have permission to access this section.
          </p>
          {staffProfile?.is_disabled && (
            <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-2.5">
              This staff account is currently disabled. Contact the Ticket Mahal Owner for assistance.
            </p>
          )}
          {activeStaff && (
            <p className="text-xs font-mono text-ticket-charcoal/50">
              Active Role: {ROLE_LABELS[staffProfile.role] || staffProfile.role}
            </p>
          )}
          <div className="pt-2 flex flex-wrap gap-3 justify-center">
            {isOtherAllowedAdminRoute && (
              <Link
                to={fallbackTarget}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-ticket-burgundy text-white rounded-xl text-xs font-bold uppercase tracking-wider hover:bg-[#601822] transition-colors"
              >
                Go to Permitted Workspace
              </Link>
            )}
            <Link
              to="/"
              className="inline-flex items-center gap-2 px-5 py-2.5 border border-ticket-beige bg-ticket-ivory text-ticket-charcoal rounded-xl text-xs font-bold uppercase tracking-wider hover:border-ticket-burgundy transition-colors"
            >
              <ArrowLeft size={14} /> Return Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return children;
};

export default AdminRoute;

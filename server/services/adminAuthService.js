import { getSupabaseAdmin } from './fulfillmentService.js';
import {
  getStaffMemberByEmailOrId,
  upsertStaffMemberToStore,
  recordActivityToStore
} from './persistenceService.js';
import {
  isStaffRole,
  normalizeStaffRole,
  resolveStaffPermissions,
  hasPermission,
  canAccessEvent
} from '../../src/utils/rbacUtils.js';
import { getIdleTimeoutMsForRole } from '../../src/utils/sessionTimeoutUtils.js';

// In-memory rate limiter for login / resend / sensitive admin attempts
const rateBuckets = new Map();
// Authoritative server-side session idle tracker (userId -> lastActiveMs)
const sessionLastActiveMap = new Map();

export function clearServerSessionActivity(userId) {
  if (userId) sessionLastActiveMap.delete(String(userId));
}

/**
 * Validates that an authenticated user/staff session has not exceeded the inactivity timeout policy.
 * Automatic background polls (x-background-poll: 1) never reset the idle timer.
 */
export function validateAndTouchServerSession({ user, isStaff = false, req = {}, nowMs = Date.now(), forceTouch = false } = {}) {
  if (!user?.id) {
    return { valid: false, code: 'UNAUTHORIZED', error: 'Authentication required.' };
  }
  const timeoutMs = getIdleTimeoutMsForRole(isStaff);
  const rawHeader = req.headers?.['x-session-last-active'] || req.headers?.['X-Session-Last-Active'];
  const clientLastActive = rawHeader ? Number(rawHeader) : null;
  const serverLastActive = sessionLastActiveMap.get(String(user.id)) || null;
  const lastSignInMs = user.last_sign_in_at ? Date.parse(user.last_sign_in_at) : 0;

  let candidateLast = null;
  if (Number.isFinite(clientLastActive) && clientLastActive > 0 && serverLastActive) {
    candidateLast = Math.min(clientLastActive, serverLastActive);
  } else if (serverLastActive) {
    candidateLast = serverLastActive;
  } else if (Number.isFinite(clientLastActive) && clientLastActive > 0) {
    candidateLast = clientLastActive;
  }

  // Fresh login supersedes prior idle record from an older session
  if (candidateLast && Number.isFinite(lastSignInMs) && lastSignInMs > candidateLast) {
    candidateLast = lastSignInMs;
  }

  if (candidateLast && (nowMs - candidateLast) > timeoutMs) {
    sessionLastActiveMap.delete(String(user.id));
    return {
      valid: false,
      code: 'SESSION_IDLE_EXPIRED',
      error: 'Your session has expired due to inactivity. For your security, please sign in again.',
    };
  }

  const isBackgroundPoll = String(req.headers?.['x-background-poll'] || req.headers?.['X-Background-Poll'] || '') === '1';
  if (forceTouch || !isBackgroundPoll) {
    sessionLastActiveMap.set(String(user.id), nowMs);
  }

  return { valid: true, timeoutMs, remainingMs: candidateLast ? Math.max(0, timeoutMs - (nowMs - candidateLast)) : timeoutMs };
}

export function checkRateLimit(bucketKey, maxAttempts = 5, windowMs = 10 * 60 * 1000) {
  const now = Date.now();
  const key = String(bucketKey || 'default').toLowerCase();
  const entry = rateBuckets.get(key);
  if (!entry || entry.resetAt <= now) {
    return { allowed: true, remaining: maxAttempts, retryAfterSeconds: 0 };
  }
  if (entry.count >= maxAttempts) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }
  return {
    allowed: true,
    remaining: Math.max(0, maxAttempts - entry.count),
    retryAfterSeconds: 0,
  };
}

export function incrementRateLimit(bucketKey, windowMs = 10 * 60 * 1000) {
  const now = Date.now();
  const key = String(bucketKey || 'default').toLowerCase();
  const entry = rateBuckets.get(key);
  if (!entry || entry.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return 1;
  }
  entry.count += 1;
  return entry.count;
}

export function setNoStoreSecurityHeaders(res) {
  if (!res || typeof res.setHeader !== 'function') return;
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

export function clearRateLimit(bucketKey) {
  rateBuckets.delete(String(bucketKey || 'default').toLowerCase());
}

/**
 * Extracts and verifies the authenticated Supabase user from Authorization Bearer JWT.
 * Enforces confirmed email verification.
 */
export async function resolveVerifiedAuthUser(req) {
  const authHeader = req.headers?.authorization || req.headers?.Authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    return { user: null, error: 'Missing authentication token.', statusCode: 401 };
  }
  const jwt = authHeader.slice(7).trim();
  if (!jwt) {
    return { user: null, error: 'Empty authentication token.', statusCode: 401 };
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return { user: null, error: 'Authentication service unavailable.', statusCode: 503 };
  }

  try {
    const { data, error } = await supabase.auth.getUser(jwt);
    if (error || !data?.user?.id) {
      return { user: null, error: 'Invalid or expired authentication session.', statusCode: 401 };
    }
    const user = data.user;
    if (!user.email_confirmed_at && !user.confirmed_at) {
      return { user: null, error: 'Email verification is required for administrative access.', statusCode: 403 };
    }
    return { user, supabase, error: null, statusCode: 200 };
  } catch (_) {
    return { user: null, error: 'Unable to validate authentication token.', statusCode: 401 };
  }
}

/**
 * Resolves authoritative server-side staff role & permissions from Supabase profiles/staff_members and server store.
 * NEVER trusts user_metadata or client-supplied roles.
 */
export async function resolveAuthoritativeStaffMember(user, supabase = null) {
  if (!user) return null;

  let profileRecord = null;
  let dbStaffRecord = null;
  const db = supabase || getSupabaseAdmin();

  if (db) {
    try {
      const { data: prof } = await db
        .from('profiles')
        .select('id, email, first_name, last_name, role, status, is_disabled')
        .eq('id', user.id)
        .maybeSingle();
      if (prof) profileRecord = prof;
    } catch (_) {
      try {
        const { data: profBasic } = await db
          .from('profiles')
          .select('id, email, first_name, last_name, role')
          .eq('id', user.id)
          .maybeSingle();
        if (profBasic) profileRecord = profBasic;
      } catch (_) {}
    }

    try {
      const { data: st } = await db
        .from('staff_members')
        .select('*')
        .or(`user_id.eq.${user.id},email.eq.${String(user.email || '').toLowerCase()}`)
        .maybeSingle();
      if (st) dbStaffRecord = st;
    } catch (_) {}
  }

  const storeStaff = getStaffMemberByEmailOrId(user.email, user.id);

  // Merge priority: staff_members DB > server persistence staff > profiles.role (strictly server-side tables)
  const rawRole =
    dbStaffRecord?.role ||
    storeStaff?.role ||
    profileRecord?.role ||
    'customer';

  const normalizedRole = normalizeStaffRole(rawRole);
  const isDisabled = Boolean(
    dbStaffRecord?.is_disabled ||
    dbStaffRecord?.status === 'disabled' ||
    storeStaff?.is_disabled ||
    storeStaff?.status === 'disabled' ||
    profileRecord?.is_disabled ||
    profileRecord?.status === 'disabled'
  );

  const assignedEvents = Array.isArray(dbStaffRecord?.assigned_events)
    ? dbStaffRecord.assigned_events
    : (Array.isArray(storeStaff?.assigned_events) ? storeStaff.assigned_events : []);

  const customPermissions = Array.isArray(dbStaffRecord?.custom_permissions)
    ? dbStaffRecord.custom_permissions
    : (Array.isArray(storeStaff?.custom_permissions) ? storeStaff.custom_permissions : []);

  const revokedPermissions = Array.isArray(dbStaffRecord?.revoked_permissions)
    ? dbStaffRecord.revoked_permissions
    : (Array.isArray(storeStaff?.revoked_permissions) ? storeStaff.revoked_permissions : []);

  const staffProfile = {
    id: dbStaffRecord?.id || storeStaff?.id || user.id,
    user_id: user.id,
    email: user.email || profileRecord?.email || storeStaff?.email,
    name:
      dbStaffRecord?.name ||
      storeStaff?.name ||
      `${profileRecord?.first_name || ''} ${profileRecord?.last_name || ''}`.trim() ||
      user.email?.split('@')[0] ||
      'Staff Member',
    role: normalizedRole,
    status: isDisabled ? 'disabled' : (isStaffRole(normalizedRole) ? 'active' : 'customer'),
    is_disabled: isDisabled,
    assigned_events: assignedEvents,
    custom_permissions: customPermissions,
    revoked_permissions: revokedPermissions,
  };

  staffProfile.permissions = Array.from(resolveStaffPermissions(staffProfile));
  return staffProfile;
}

/**
 * Enforces staff authentication, non-disabled status, required permission, and optional event assignment scope.
 */
export async function requireStaffPermission(req, res, permission = null, { eventId = null, silent = false } = {}) {
  setNoStoreSecurityHeaders(res);
  const auth = await resolveVerifiedAuthUser(req);
  if (!auth.user) {
    if (!silent) {
      res.status(auth.statusCode || 401).json({
        success: false,
        code: auth.statusCode === 403 ? 'EMAIL_UNVERIFIED' : 'UNAUTHORIZED',
        error: auth.error || 'Authentication required.',
      });
    }
    return { authorized: false, statusCode: auth.statusCode || 401, user: null, staff: null };
  }

  const staff = await resolveAuthoritativeStaffMember(auth.user, auth.supabase);
  if (!staff || !isStaffRole(staff.role)) {
    if (!silent) {
      res.status(403).json({
        success: false,
        code: 'FORBIDDEN_CUSTOMER',
        error: 'Access Restricted: You do not have permission to access this resource.',
      });
    }
    return { authorized: false, statusCode: 403, user: auth.user, staff };
  }

  const idleCheck = validateAndTouchServerSession({ user: auth.user, isStaff: true, req });
  if (!idleCheck.valid) {
    if (!silent) {
      res.status(401).json({
        success: false,
        code: idleCheck.code,
        error: idleCheck.error,
      });
    }
    return { authorized: false, statusCode: 401, user: null, staff: null, code: idleCheck.code };
  }

  if (staff.is_disabled || staff.status === 'disabled') {
    if (!silent) {
      res.status(403).json({
        success: false,
        code: 'ACCOUNT_DISABLED',
        error: 'Access Restricted: This staff account has been disabled.',
      });
    }
    return { authorized: false, statusCode: 403, user: auth.user, staff };
  }

  if (permission) {
    const allowed = hasPermission(
      { ...staff, permissions: new Set(staff.permissions || []) },
      permission
    );
    if (!allowed) {
      if (!silent) {
        res.status(403).json({
          success: false,
          code: 'INSUFFICIENT_PERMISSION',
          error: 'Access Restricted: You do not have permission to access this section.',
        });
      }
      return { authorized: false, statusCode: 403, user: auth.user, staff };
    }
  }

  if (eventId && !canAccessEvent(staff, eventId)) {
    if (!silent) {
      res.status(403).json({
        success: false,
        code: 'EVENT_SCOPE_RESTRICTED',
        error: 'Access Restricted: You are not assigned to manage this event.',
      });
    }
    return { authorized: false, statusCode: 403, user: auth.user, staff };
  }

  return { authorized: true, statusCode: 200, user: auth.user, staff, supabase: auth.supabase };
}

/**
 * Safely logs security and administrative audit events (never stores passwords or tokens).
 */
export async function recordSecurityAudit({
  action,
  actor = 'System',
  actorEmail = '',
  targetEmail = '',
  event = 'Admin Security',
  bookingReference = '',
  status = 'success',
  details = '',
  supabase = null,
}) {
  const safeEntry = {
    id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    action: String(action || 'security_event'),
    customer: actor || actorEmail || 'System',
    email: targetEmail || actorEmail || '',
    event,
    bookingReference,
    status,
    details: String(details || '').slice(0, 400),
  };

  recordActivityToStore(safeEntry);

  const db = supabase || getSupabaseAdmin();
  if (db) {
    try {
      await db.from('activity_logs').insert([
        {
          action: safeEntry.action,
          customer: safeEntry.customer,
          email: safeEntry.email,
          event: safeEntry.event,
          booking_reference: safeEntry.bookingReference || null,
          status: safeEntry.status,
          details: safeEntry.details,
        },
      ]);
    } catch (_) {}
  }

  return safeEntry;
}

export function bootstrapStaffInStore(staffPayload) {
  return upsertStaffMemberToStore(staffPayload);
}

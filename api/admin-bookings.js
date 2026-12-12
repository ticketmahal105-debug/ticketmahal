import { 
  getAllBookingsFromStore, 
  getAllTicketsFromStore, 
  getAllActivitiesFromStore,
  getAllStaffMembersFromStore,
  upsertStaffMemberToStore,
  deleteStaffMemberFromStore,
  getAllEmailLogsFromStore,
  getAllEmailOutboxFromStore,
  getAllCheckInsFromStore,
  saveBookingToStore 
} from '../server/services/persistenceService.js';
import { 
  serverBookingRegistry, 
  serverBookingTicketsMap,
  sendConfirmationEmail,
  getAuthoritativeEventRecord,
  getSupabaseAdmin 
} from '../server/services/fulfillmentService.js';
import { processDueEmailOutbox } from '../server/services/emailOutboxService.js';
import { getActivities } from '../server/services/activityService.js';
import { getAdminReservationsSnapshot } from '../server/services/cartService.js';
import {
  resolveVerifiedAuthUser,
  resolveAuthoritativeStaffMember,
  requireStaffPermission,
  recordSecurityAudit,
  setNoStoreSecurityHeaders,
  validateAndTouchServerSession,
  clearServerSessionActivity,
  checkRateLimit,
  incrementRateLimit
} from '../server/services/adminAuthService.js';
import {
  executeAdminCancelBooking,
  executeAdminRefundUpdate,
  executeAdminResendTickets,
  executeCustomerResendTickets,
  executeCustomerCancellationRequest,
  executeAdminRejectCancellationRequest,
  handleResendWebhookEvent,
  executeScheduleChangeNotification
} from '../server/services/adminBookingsOpsService.js';
import {
  ALL_PERMISSIONS,
  STAFF_ROLES,
  hasPermission,
  isStaffRole,
  isSuperAdminRole,
  normalizeStaffRole
} from '../src/utils/rbacUtils.js';
import { dummyMovies } from '../src/data/dummyMovies.js';
import { createClient } from '@supabase/supabase-js';
import { buildAuthoritativeCustomersAndDiagnostics } from '../server/services/customerDirectoryService.js';
import { validateStrongPassword } from '../src/utils/passwordPolicy.js';
import { normalizePhoneForDisplay } from '../src/utils/phoneUtils.js';

function getServiceRoleClient() {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  try {
    return createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  } catch (_) {
    return null;
  }
}

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');
  setNoStoreSecurityHeaders(res);

  // 1. Current Verified Staff Profile Self-Check (?action=me)
  if (req.method === 'GET' && req.query?.action === 'me') {
    const auth = await resolveVerifiedAuthUser(req);
    if (!auth.user) {
      return res.status(auth.statusCode || 401).json({ success: false, error: auth.error || 'Authentication required.' });
    }
    const staff = await resolveAuthoritativeStaffMember(auth.user, auth.supabase);
    const isStaff = Boolean(staff && isStaffRole(staff.role));
    const idleCheck = validateAndTouchServerSession({ user: auth.user, isStaff, req });
    if (!idleCheck.valid) {
      return res.status(401).json({ success: false, code: idleCheck.code, error: idleCheck.error });
    }
    return res.status(200).json({ success: true, staff, sessionPolicy: { timeoutMs: idleCheck.timeoutMs, remainingMs: idleCheck.remainingMs } });
  }

  // 1B. Validate & Refresh Active Session on User "Stay Signed In" (?action=touch_session)
  if (req.method === 'POST' && (req.query?.action === 'touch_session' || req.body?.action === 'touch_session')) {
    const auth = await resolveVerifiedAuthUser(req);
    if (!auth.user) {
      return res.status(auth.statusCode || 401).json({ success: false, code: 'SESSION_REVOKED', error: auth.error || 'Session is no longer valid.' });
    }
    const staff = await resolveAuthoritativeStaffMember(auth.user, auth.supabase);
    if (staff?.is_disabled) {
      return res.status(403).json({ success: false, code: 'STAFF_DISABLED', error: 'This account has been disabled.' });
    }
    const isStaff = Boolean(staff && isStaffRole(staff.role));
    const idleCheck = validateAndTouchServerSession({ user: auth.user, isStaff, req, forceTouch: true });
    if (!idleCheck.valid) {
      return res.status(401).json({ success: false, code: idleCheck.code, error: idleCheck.error });
    }
    return res.status(200).json({ success: true, valid: true, timeoutMs: idleCheck.timeoutMs });
  }

  // 2. Security Auth Event Logging (never stores passwords or tokens)
  if (req.method === 'POST' && req.body?.action === 'log_auth_event') {
    const { eventType, email } = req.body || {};
    const auth = await resolveVerifiedAuthUser(req);
    if (eventType === 'admin_logout' && auth.user?.id) {
      clearServerSessionActivity(auth.user.id);
    }
    const rateKey = `authlog:${String(email || auth.user?.email || 'anon').toLowerCase()}`;
    const rl = checkRateLimit(rateKey, 20, 5 * 60 * 1000);
    if (!rl.allowed) {
      return res.status(429).json({ success: false, error: 'Too many authentication requests.' });
    }
    incrementRateLimit(rateKey, 5 * 60 * 1000);

    const allowedEvents = new Set(['login_success', 'login_failed', 'admin_logout', 'password_reset_requested', 'unauthorized_admin_access']);
    if (!allowedEvents.has(eventType)) {
      return res.status(400).json({ success: false, error: 'Unsupported auth audit event.' });
    }
    if (eventType === 'unauthorized_admin_access' && !auth.user) {
      return res.status(401).json({ success: false, error: 'Authentication required for security audit event.' });
    }

    await recordSecurityAudit({
      action: eventType,
      actor: auth.user?.email || String(email || 'Anonymous'),
      actorEmail: auth.user?.email || String(email || ''),
      targetEmail: String(email || auth.user?.email || ''),
      status: eventType === 'login_failed' || eventType === 'unauthorized_admin_access' ? 'failed' : 'success',
      details: eventType === 'login_failed'
        ? 'Failed authentication attempt recorded'
        : eventType === 'unauthorized_admin_access'
          ? `Unauthorized admin route access attempt: ${String(req.body?.path || '/admin').slice(0, 120)}`
          : `Authentication event: ${eventType.replace(/_/g, ' ')}`,
      supabase: auth.supabase,
    });
    return res.status(200).json({ success: true });
  }

  // 2B. Server-Side Password Policy Check (QA #57 — never stores or logs passwords)
  if (req.method === 'POST' && (req.query?.action === 'validate_password' || req.body?.action === 'validate_password')) {
    const rateKey = `pwdcheck:${req.headers?.['x-forwarded-for'] || 'local'}`;
    const rl = checkRateLimit(rateKey, 40, 5 * 60 * 1000);
    if (!rl.allowed) {
      return res.status(429).json({ success: false, valid: false, error: 'Too many requests.' });
    }
    incrementRateLimit(rateKey, 5 * 60 * 1000);
    const pwdCheck = validateStrongPassword(req.body?.password, {
      email: req.body?.email || '',
      fullName: req.body?.fullName || '',
    });
    return res.status(pwdCheck.valid ? 200 : 400).json({
      success: pwdCheck.valid,
      valid: pwdCheck.valid,
      error: pwdCheck.error || null,
      strength: {
        label: pwdCheck.strength.label,
        score: pwdCheck.strength.score,
        guidance: pwdCheck.strength.guidance,
      },
    });
  }

  // Resend Delivery Status Webhook (Svix HMAC-SHA256 authenticated)
  if (req.method === 'POST' && (req.query?.action === 'resend_webhook' || req.body?.action === 'resend_webhook')) {
    const whRes = await handleResendWebhookEvent({
      payload: req.body,
      rawBody: typeof req.rawBody === 'string' ? req.rawBody : null,
      headers: req.headers,
    });
    return res.status(whRes.statusCode || 200).json(whRes);
  }

  // Verified Customer Self-Service Actions (strict ownership checked server-side)
  if (req.method === 'POST' && (req.body?.action === 'customer_resend_tickets' || req.body?.action === 'customer_cancel_request')) {
    const auth = await resolveVerifiedAuthUser(req);
    if (!auth.user) {
      return res.status(auth.statusCode || 401).json({ success: false, error: auth.error || 'Authentication required.' });
    }
    if (req.body.action === 'customer_resend_tickets') {
      const resPayload = await executeCustomerResendTickets({
        bookingNumber: req.body?.booking_number,
        user: auth.user,
        supabase: auth.supabase,
      });
      return res.status(resPayload.statusCode || 200).json(resPayload);
    }
    const cancelRes = await executeCustomerCancellationRequest({
      bookingNumber: req.body?.booking_number,
      reason: req.body?.reason,
      user: auth.user,
      supabase: auth.supabase,
    });
    return res.status(cancelRes.statusCode || 200).json(cancelRes);
  }

  // 3. Enforce Verified Staff Authentication & Permissions on ALL Admin Operations
  if (req.method === 'POST' || req.method === 'DELETE') {
    const { action, booking, tickets, ticket_number } = req.body || {};

    if (action === 'staff_upsert' || action === 'staff_status' || action === 'staff_delete') {
      const authCheck = await requireStaffPermission(req, res, 'manage_staff');
      if (!authCheck.authorized) return;

      if (action === 'staff_delete') {
        const targetId = req.body?.id || req.body?.email;
        if (targetId && (targetId === authCheck.user.id || String(targetId).toLowerCase() === String(authCheck.user.email).toLowerCase())) {
          return res.status(400).json({ success: false, error: 'You cannot delete your own active Owner account.' });
        }
        const removed = deleteStaffMemberFromStore(targetId);
        if (authCheck.supabase && removed?.id) {
          try { await authCheck.supabase.from('staff_members').delete().eq('id', removed.id); } catch (_) {}
        }
        await recordSecurityAudit({
          action: 'staff_removed',
          actor: authCheck.staff.email,
          targetEmail: removed?.email || String(targetId || ''),
          details: `Staff access removed for ${removed?.email || targetId}`,
          supabase: authCheck.supabase,
        });
        return res.status(200).json({ success: true, removed });
      }

      if (action === 'staff_status') {
        const { id, email: targetEmail, is_disabled } = req.body || {};
        const cleanEmail = String(targetEmail || '').trim().toLowerCase();
        if (cleanEmail && cleanEmail === String(authCheck.user.email || '').toLowerCase() && is_disabled) {
          return res.status(400).json({ success: false, error: 'You cannot disable your own active administrator account.' });
        }
        const saved = upsertStaffMemberToStore({
          id,
          email: cleanEmail,
          is_disabled: Boolean(is_disabled),
          status: is_disabled ? 'disabled' : 'active',
        });
        if (authCheck.supabase && saved) {
          try {
            await authCheck.supabase.from('staff_members').upsert([{
              id: saved.id,
              email: saved.email,
              name: saved.name,
              role: saved.role,
              is_disabled: saved.is_disabled,
              status: saved.status,
              assigned_events: saved.assigned_events || [],
              custom_permissions: saved.custom_permissions || [],
            }]);
            if (saved.user_id) {
              await authCheck.supabase.from('profiles').update({
                is_disabled: saved.is_disabled,
                status: saved.status,
              }).eq('id', saved.user_id);
            }
          } catch (_) {}
        }
        await recordSecurityAudit({
          action: is_disabled ? 'staff_disabled' : 'staff_activated',
          actor: authCheck.staff.email,
          targetEmail: saved?.email || cleanEmail,
          details: `Staff account ${saved?.email || cleanEmail} ${is_disabled ? 'disabled' : 'activated'} by ${authCheck.staff.email}`,
          supabase: authCheck.supabase,
        });
        return res.status(200).json({ success: true, staff: saved });
      }

      // staff_upsert (Create/Invite or Edit Role/Permissions/Event Scope)
      const payload = req.body?.staff || req.body || {};
      const cleanEmail = String(payload.email || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return res.status(400).json({ success: false, error: 'A valid staff email address is required.' });
      }
      if (payload.password !== undefined && payload.password !== '') {
        const pwdRes = validateStrongPassword(payload.password, { email: cleanEmail, fullName: payload.name || '' });
        if (!pwdRes.valid) {
          return res.status(400).json({ success: false, code: 'WEAK_PASSWORD', error: pwdRes.error });
        }
      }
      const nextRole = normalizeStaffRole(payload.role || 'booking_support');
      if (!STAFF_ROLES.includes(nextRole)) {
        return res.status(400).json({ success: false, error: 'Invalid staff role selected.' });
      }

      // Match existing Supabase auth profile if already registered
      let matchedUserId = payload.user_id || null;
      if (!matchedUserId && authCheck.supabase) {
        try {
          const { data: prof } = await authCheck.supabase.from('profiles').select('id').eq('email', cleanEmail).maybeSingle();
          if (prof?.id) matchedUserId = prof.id;
        } catch (_) {}
      }

      const saved = upsertStaffMemberToStore({
        id: payload.id || undefined,
        user_id: matchedUserId,
        email: cleanEmail,
        name: String(payload.name || cleanEmail.split('@')[0]).trim(),
        role: nextRole,
        status: payload.is_disabled ? 'disabled' : 'active',
        is_disabled: Boolean(payload.is_disabled),
        assigned_events: Array.isArray(payload.assigned_events) ? payload.assigned_events.filter(Boolean) : [],
        custom_permissions: Array.isArray(payload.custom_permissions) ? payload.custom_permissions.filter((p) => ALL_PERMISSIONS.includes(p)) : [],
        revoked_permissions: Array.isArray(payload.revoked_permissions) ? payload.revoked_permissions.filter((p) => ALL_PERMISSIONS.includes(p)) : [],
        invited_by: authCheck.staff.email,
      });

      if (authCheck.supabase && saved) {
        try {
          await authCheck.supabase.from('staff_members').upsert([{
            id: saved.id,
            user_id: saved.user_id || null,
            email: saved.email,
            name: saved.name,
            role: saved.role,
            status: saved.status,
            is_disabled: saved.is_disabled,
            assigned_events: saved.assigned_events,
            custom_permissions: saved.custom_permissions,
            revoked_permissions: saved.revoked_permissions,
          }]);
          if (matchedUserId) {
            await authCheck.supabase.from('profiles').update({
              role: saved.role,
              is_disabled: saved.is_disabled,
              status: saved.status,
            }).eq('id', matchedUserId);
          }
        } catch (_) {}
      }

      await recordSecurityAudit({
        action: payload.id ? 'staff_permissions_updated' : 'staff_invited',
        actor: authCheck.staff.email,
        targetEmail: saved.email,
        details: `Staff role "${saved.role}" configured for ${saved.email} by ${authCheck.staff.email}`,
        supabase: authCheck.supabase,
      });

      return res.status(200).json({ success: true, staff: saved });
    }

    if (action === 'cancel_booking') {
      const authCheck = await requireStaffPermission(req, res, 'cancel_bookings');
      if (!authCheck.authorized) return;
      const result = await executeAdminCancelBooking({
        bookingNumber: req.body?.booking_number,
        reason: req.body?.reason,
        releaseInventory: req.body?.releaseInventory !== false,
        simulateDemoRefund: Boolean(req.body?.simulateDemoRefund),
        notifyCustomer: req.body?.notifyCustomer !== false,
        overrideCheckedIn: Boolean(req.body?.overrideCheckedIn),
        staff: authCheck.staff,
        supabase: authCheck.supabase,
      });
      return res.status(result.statusCode || 200).json(result);
    }

    if (action === 'reject_cancellation') {
      const authCheck = await requireStaffPermission(req, res, 'cancel_bookings');
      if (!authCheck.authorized) return;
      const result = await executeAdminRejectCancellationRequest({
        bookingNumber: req.body?.booking_number,
        reason: req.body?.reason,
        staff: authCheck.staff,
        supabase: authCheck.supabase,
      });
      return res.status(result.statusCode || 200).json(result);
    }

    if (action === 'manage_refund') {
      const targetPerm = req.body?.nextStatus === 'requested' ? ['request_refund', 'approve_refund'] : 'approve_refund';
      const authCheck = await requireStaffPermission(req, res, targetPerm);
      if (!authCheck.authorized) return;
      const result = await executeAdminRefundUpdate({
        bookingNumber: req.body?.booking_number,
        nextStatus: req.body?.nextStatus,
        refundAmount: req.body?.refundAmount,
        notes: req.body?.notes,
        staff: authCheck.staff,
        supabase: authCheck.supabase,
      });
      return res.status(result.statusCode || 200).json(result);
    }

    if (action === 'resend_tickets') {
      const authCheck = await requireStaffPermission(req, res, 'resend_tickets');
      if (!authCheck.authorized) return;
      const result = await executeAdminResendTickets({
        bookingNumber: req.body?.booking_number,
        staff: authCheck.staff,
        supabase: authCheck.supabase,
      });
      return res.status(result.statusCode || 200).json(result);
    }

    if (action === 'process_email_outbox') {
      const authCheck = await requireStaffPermission(req, res, ['resend_tickets', 'view_bookings']);
      if (!authCheck.authorized) return;
      const summary = await processDueEmailOutbox({
        sendFn: sendConfirmationEmail,
        getEventFn: getAuthoritativeEventRecord,
        supabase: authCheck.supabase,
      });
      return res.status(200).json({ success: true, ...summary, emailOutbox: getAllEmailOutboxFromStore() });
    }

    if (action === 'notify_schedule_change') {
      const authCheck = await requireStaffPermission(req, res, 'edit_event', { eventId: req.body?.event?.id });
      if (!authCheck.authorized) return;
      const result = await executeScheduleChangeNotification({
        eventRecord: req.body?.event,
        summaryMessage: req.body?.summaryMessage || '',
        staff: authCheck.staff,
      });
      return res.status(result.statusCode || 200).json(result);
    }

    // Allows authorized gate/admin staff to check in, reactivate (reverse check-in), or cancel individual tickets
    if (action === 'check_in' || action === 'reactivate' || action === 'reverse_checkin' || action === 'cancel_ticket') {
      const reqPerm = (action === 'reactivate' || action === 'reverse_checkin')
        ? 'reverse_checkin'
        : (action === 'cancel_ticket' ? 'cancel_bookings' : 'scan_tickets');
      const authCheck = await requireStaffPermission(req, res, reqPerm);
      if (!authCheck.authorized) return;

      const isReversal = action === 'reactivate' || action === 'reverse_checkin';
      if (isReversal && !req.body?.reason) {
        return res.status(400).json({ success: false, error: 'A valid reason is required to reverse a check-in.' });
      }

      const newStatus = action === 'check_in' ? 'used' : (action === 'cancel_ticket' ? 'cancelled' : 'valid');
      const usedAt = action === 'check_in' ? new Date().toISOString() : null;

      // Update in persistence store
      const persistentTickets = getAllTicketsFromStore();
      const target = persistentTickets.find(t => t.ticket_number === ticket_number || t.id === ticket_number);
      if (target) {
        target.status = newStatus;
        target.checked_in_at = usedAt;
        target.used_at = usedAt;
        if (isReversal) {
          target.reversal_reason = req.body.reason;
          target.reversed_by = authCheck.staff.email;
          target.reversed_at = new Date().toISOString();
        }
      }

      // Update in Supabase
      if (authCheck.supabase) {
        try {
          await authCheck.supabase
            .from('tickets')
            .update({ status: newStatus, checked_in_at: usedAt })
            .or(`ticket_number.eq.${ticket_number},id.eq.${ticket_number}`);
        } catch (_) {}
      }

      await recordSecurityAudit({
        action: isReversal ? 'checkin_reversed' : (action === 'cancel_ticket' ? 'ticket_cancelled' : 'ticket_checked_in'),
        actor: authCheck.staff.email,
        bookingReference: target?.booking_reference || '',
        details: `${ticket_number} -> ${newStatus} by ${authCheck.staff.email}${req.body?.reason ? ` (Reason: ${req.body.reason})` : ''}`,
        supabase: authCheck.supabase,
      });

      return res.status(200).json({ 
        success: true, 
        message: `Ticket ${ticket_number} marked as ${newStatus}`,
        status: newStatus 
      });
    }

    // Allows authorized staff to sync a booking record
    if (booking) {
      const authCheck = await requireStaffPermission(req, res, 'view_bookings');
      if (!authCheck.authorized) return;
      saveBookingToStore(booking, tickets || []);
      if (booking.booking_number) {
        serverBookingRegistry.set(booking.booking_number, booking);
      }
      if (Array.isArray(tickets) && booking.booking_number) {
        serverBookingTicketsMap.set(booking.booking_number, tickets);
      }
      return res.status(200).json({ success: true, message: 'Booking synced to admin store.' });
    }

    return res.status(400).json({ success: false, error: 'Unsupported admin action.' });
  }

  // Enforce authenticated staff role on GET /api/admin-bookings
  const getAuth = await requireStaffPermission(req, res, ['view_bookings', 'view_financial_reports', 'scan_tickets', 'view_audit_logs', 'manage_staff']);
  if (!getAuth.authorized) return;

  try {
    const supabase = getAuth.supabase || getSupabaseAdmin();
    await processDueEmailOutbox({
      sendFn: sendConfirmationEmail,
      getEventFn: getAuthoritativeEventRecord,
      supabase,
    }).catch(() => {});

    // 1. Collect bookings from persistence store and in-memory registry
    const persistentBookings = getAllBookingsFromStore();
    const memoryBookings = Array.from(serverBookingRegistry.values()).filter(b => b && b.booking_number);

    let dbBookings = [];
    if (supabase) {
      try {
        const { data } = await supabase
          .from('bookings')
          .select(`
            *,
            events (
              id,
              event_name,
              event_date,
              venue_name,
              city,
              event_image
            )
          `)
          .order('created_at', { ascending: false });
        if (data) dbBookings = data;
      } catch (_) {}
    }

    // Merge and deduplicate bookings
    const bookingsMap = new Map();
    [...persistentBookings, ...memoryBookings, ...dbBookings].forEach(b => {
      const key = b.booking_number || b.id;
      if (!key) return;

      const existing = bookingsMap.get(key) || {};
      const resolvedEvent = b.events || existing.events || (() => {
        const movie = dummyMovies.find(m => m.id === b.event_id || m.slug === b.event_id);
        if (movie) {
          return {
            id: movie.id,
            event_name: movie.title,
            event_image: movie.image,
            venue_name: movie.venue,
            city: movie.city,
            event_date: movie.releaseDate
          };
        }
        return { event_name: 'Ticket Mahal Live Presentation' };
      })();

      const resolvedProfile = b.profiles || existing.profiles || {
        email: b.customer_email || 'guest@ticketmahal.ae',
        first_name: (b.customer_name || 'Valued').split(' ')[0] || 'Valued',
        last_name: (b.customer_name || 'Guest').split(' ').slice(1).join(' ') || 'Guest'
      };

      bookingsMap.set(key, {
        ...existing,
        ...b,
        purchased_at: b.purchased_at || existing.purchased_at || b.confirmed_at || b.created_at,
        events: resolvedEvent,
        profiles: resolvedProfile
      });
    });

    const allBookings = Array.from(bookingsMap.values()).sort(
      (a, b) => new Date(b.purchased_at || b.confirmed_at || b.created_at || 0) - new Date(a.purchased_at || a.confirmed_at || a.created_at || 0)
    );

    // 2. Collect tickets
    const persistentTickets = getAllTicketsFromStore();
    const memoryTickets = Array.from(serverBookingTicketsMap.values()).flat();

    let dbTickets = [];
    if (supabase) {
      try {
        const { data } = await supabase.from('tickets').select('*');
        if (data) dbTickets = data;
      } catch (_) {}
    }

    const ticketsMap = new Map();
    [...persistentTickets, ...memoryTickets, ...dbTickets].forEach(t => {
      const key = t.ticket_number || t.id;
      if (!key) return;
      const parentBooking = bookingsMap.get(t.booking_reference || t.booking_id);
      const purchasedAt = t.purchased_at || parentBooking?.purchased_at || parentBooking?.confirmed_at || parentBooking?.created_at || t.created_at;
      ticketsMap.set(key, { 
        ...ticketsMap.get(key), 
        ...t,
        purchased_at: purchasedAt 
      });
    });

    const allTickets = Array.from(ticketsMap.values()).sort(
      (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
    );

    // 3. Authoritative Customer Directory, Distinct Account Counts & Duplicate Diagnostic Audit (QA #40, #41, #56)
    const serviceClient = getServiceRoleClient();
    const queryClient = serviceClient || supabase;
    let profilesList = [];
    let authUsersList = [];
    let wishlistRecords = [];

    if (queryClient) {
      try {
        const { data: profRows } = await queryClient.from('profiles').select('*').order('created_at', { ascending: false });
        if (Array.isArray(profRows)) profilesList = profRows;
      } catch (_) {}
      try {
        const { data: wlRows } = await queryClient.from('wishlists').select('id, user_id, event_id');
        if (Array.isArray(wlRows)) wishlistRecords = wlRows;
      } catch (_) {}
    }
    if (serviceClient?.auth?.admin?.listUsers) {
      try {
        const { data: auData } = await serviceClient.auth.admin.listUsers({ page: 1, perPage: 1000 });
        if (Array.isArray(auData?.users)) authUsersList = auData.users;
      } catch (_) {}
    }

    const normalizedBookings = allBookings.map((b) => {
      const dispPhone = normalizePhoneForDisplay(b.customer_phone || b.profiles?.phone || '');
      return {
        ...b,
        customer_phone: dispPhone === '—' ? null : dispPhone,
      };
    });

    const directory = buildAuthoritativeCustomersAndDiagnostics({
      profiles: profilesList,
      authUsers: authUsersList,
      bookings: normalizedBookings,
      tickets: allTickets,
      wishlistRecords,
    });
    const userCount = directory.registeredUsersCount;

    // 4. Real Stats Calculation
    const realPaidBookings = allBookings.filter(b => 
      (b.payment_status === 'paid' || b.booking_status === 'completed') &&
      b.payment_provider !== 'demo' &&
      b.payment_mode !== 'demo' &&
      b.payment_status !== 'demo_paid'
    );

    const demoBookings = allBookings.filter(b => 
      b.payment_status === 'demo_paid' ||
      b.payment_provider === 'demo' ||
      b.payment_mode === 'demo'
    );

    const totalRealRevenue = realPaidBookings.reduce((sum, b) => sum + Number(b.total_amount || b.total_price || 0), 0);
    const totalTicketsSold = allBookings.reduce((sum, b) => sum + Number(b.quantity || b.ticket_quantity || 1), 0);

    // 5. Activities (Real Audit Trail)
    const storeActivities = getAllActivitiesFromStore();
    const runtimeActivities = getActivities();
    const activitiesMap = new Map();
    [...storeActivities, ...runtimeActivities].forEach(a => {
      if (a && a.id) activitiesMap.set(a.id, a);
    });

    // Also synthesise real activities from confirmed bookings if activity list is fresh
    allBookings.forEach(b => {
      const actId = `act-bkg-${b.booking_number}`;
      if (!activitiesMap.has(actId)) {
        activitiesMap.set(actId, {
          id: actId,
          timestamp: b.created_at || new Date().toISOString(),
          action: 'booking_confirmed',
          customer: b.customer_name || `${b.profiles?.first_name || ''} ${b.profiles?.last_name || ''}`.trim() || 'Guest',
          email: b.customer_email || b.profiles?.email || '—',
          event: b.events?.event_name || 'Ticket Mahal Event',
          bookingReference: b.booking_number,
          status: 'success',
          details: `${b.quantity || 1} ticket(s) ${b.seats ? `[${b.seats}]` : ''} confirmed via ${b.payment_mode || 'demo'} mode. Total: AED ${b.total_amount || 0}`
        });
      }
    });

    const activities = Array.from(activitiesMap.values())
      .filter(a => a.action !== 'system_initialized') // Exclude mock system initializer
      .sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0));

    const reservations = getAdminReservationsSnapshot();

    const staffPerms = new Set(getAuth.staff?.permissions || []);
    const canSeeStaff = hasPermission({ ...getAuth.staff, permissions: staffPerms }, 'manage_staff');
    let staffList = [];
    if (canSeeStaff) {
      let dbStaff = [];
      if (supabase) {
        try {
          const { data: sData } = await supabase.from('staff_members').select('*').order('created_at', { ascending: false });
          if (Array.isArray(sData)) dbStaff = sData;
        } catch (_) {}
      }
      const sMap = new Map();
      [...getAllStaffMembersFromStore(), ...dbStaff].forEach((s) => {
        if (s?.email) sMap.set(s.email.toLowerCase(), s);
      });
      // Ensure logged-in super admin appears in staff directory
      if (isSuperAdminRole(getAuth.staff?.role) && getAuth.staff?.email && !sMap.has(getAuth.staff.email.toLowerCase())) {
        sMap.set(getAuth.staff.email.toLowerCase(), {
          id: getAuth.staff.id,
          user_id: getAuth.user?.id,
          email: getAuth.staff.email,
          name: getAuth.staff.name,
          role: getAuth.staff.role,
          status: 'active',
          is_disabled: false,
        });
      }
      staffList = Array.from(sMap.values());
    }

    return res.status(200).json({
      success: true,
      bookings: normalizedBookings,
      tickets: allTickets,
      customers: directory.customers,
      duplicateReport: directory.duplicateReport,
      activities: activities,
      emailLogs: getAllEmailLogsFromStore(),
      emailOutbox: getAllEmailOutboxFromStore(),
      checkIns: getAllCheckInsFromStore(),
      ...(canSeeStaff ? { staffMembers: staffList } : {}),
      reservations,
      stats: {
        revenue: totalRealRevenue,
        bookings: normalizedBookings.length,
        demoBookings: demoBookings.length,
        tickets: totalTicketsSold,
        users: userCount,
        guestContacts: directory.guestContactsCount,
        activeReservations: reservations.activeCartsCount,
        expiredReservations: reservations.expiredCartsCount,
        reservedSeatsCount: reservations.reservedSeatsCount
      }
    });

  } catch (error) {
    console.error('[Admin Bookings API Error]:', error);
    return res.status(500).json({
      success: false,
      error: error.message
    });
  }
}

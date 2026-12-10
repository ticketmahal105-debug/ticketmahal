/**
 * Ticket Mahal Role-Based Access Control (RBAC) Matrix & Helpers.
 * Shared across Server APIs and Admin Workspace UI routes/actions.
 */

export const STAFF_ROLES = [
  'super_admin',
  'owner',
  'admin',
  'event_manager',
  'booking_support',
  'finance',
  'checkin_staff',
];

export const ROLE_LABELS = {
  super_admin: 'Owner / Super Admin',
  owner: 'Owner / Super Admin',
  admin: 'System Administrator',
  event_manager: 'Event Manager',
  booking_support: 'Booking Support',
  finance: 'Finance & Accounting',
  checkin_staff: 'Check-in Staff',
  customer: 'Customer',
};

export const ALL_PERMISSIONS = [
  'view_dashboard',
  'create_event',
  'edit_event',
  'publish_event',
  'manage_inventory',
  'view_bookings',
  'cancel_bookings',
  'request_refund',
  'approve_refund',
  'resend_tickets',
  'export_customer_data',
  'view_financial_reports',
  'manage_promos',
  'manage_categories',
  'manage_venues',
  'manage_staff',
  'scan_tickets',
  'reverse_checkin',
  'view_audit_logs',
];

export const ROLE_PERMISSIONS = {
  super_admin: [...ALL_PERMISSIONS],
  owner: [...ALL_PERMISSIONS],
  admin: [...ALL_PERMISSIONS],
  event_manager: [
    'view_dashboard',
    'create_event',
    'edit_event',
    'publish_event',
    'manage_inventory',
    'manage_promos',
    'manage_categories',
    'manage_venues',
    'view_bookings',
    'scan_tickets',
  ],
  booking_support: [
    'view_dashboard',
    'view_bookings',
    'cancel_bookings',
    'request_refund',
    'resend_tickets',
    'scan_tickets',
  ],
  finance: [
    'view_dashboard',
    'view_bookings',
    'view_financial_reports',
    'export_customer_data',
    'approve_refund',
    'view_audit_logs',
  ],
  checkin_staff: [
    'scan_tickets',
  ],
  customer: [],
};

export function normalizeStaffRole(rawRole) {
  const clean = String(rawRole || '').trim().toLowerCase();
  if (!clean || clean === 'user' || clean === 'customer' || clean === 'guest') {
    return 'customer';
  }
  if (clean === 'superadmin' || clean === 'super_admin' || clean === 'owner' || clean === 'admin') {
    return clean === 'admin' ? 'admin' : clean === 'owner' ? 'owner' : 'super_admin';
  }
  if (ROLE_PERMISSIONS[clean]) return clean;
  return 'customer';
}

export function isStaffRole(rawRole) {
  const norm = normalizeStaffRole(rawRole);
  return STAFF_ROLES.includes(norm);
}

export function isSuperAdminRole(rawRole) {
  const norm = normalizeStaffRole(rawRole);
  return norm === 'super_admin' || norm === 'owner' || norm === 'admin';
}

export function resolveStaffPermissions(staffRecord) {
  if (!staffRecord) return new Set();
  if (staffRecord.is_disabled === true || String(staffRecord.status || '').toLowerCase() === 'disabled') {
    return new Set();
  }

  const role = normalizeStaffRole(staffRecord.role);
  if (!isStaffRole(role)) return new Set();

  const base = ROLE_PERMISSIONS[role] || [];
  const merged = new Set(base);

  if (Array.isArray(staffRecord.custom_permissions)) {
    for (const perm of staffRecord.custom_permissions) {
      if (ALL_PERMISSIONS.includes(perm)) merged.add(perm);
    }
  }
  if (Array.isArray(staffRecord.revoked_permissions)) {
    for (const perm of staffRecord.revoked_permissions) {
      merged.delete(perm);
    }
  }

  // Strictly prevent non-super-admins from gaining manage_staff or approve_refund escalation via profile edits unless super_admin
  if (!isSuperAdminRole(role)) {
    merged.delete('manage_staff');
  }

  return merged;
}

export function hasPermission(staffContext, permission) {
  if (!staffContext || staffContext.is_disabled || String(staffContext.status || '').toLowerCase() === 'disabled') {
    return false;
  }
  const perms = staffContext.permissions instanceof Set
    ? staffContext.permissions
    : resolveStaffPermissions(staffContext);

  if (Array.isArray(permission)) {
    return permission.some((p) => perms.has(p));
  }
  return perms.has(permission);
}

export function canAccessEvent(staffContext, eventId) {
  if (!staffContext) return false;
  if (isSuperAdminRole(staffContext.role)) return true;
  const rawAssigned = staffContext.assigned_events ?? staffContext.assigned_event_ids;
  const assigned = Array.isArray(rawAssigned)
    ? rawAssigned.filter(Boolean)
    : [];
  if (assigned.length === 0) return true;
  if (!eventId) return false;
  const cleanId = String(eventId).trim().toLowerCase();
  return assigned.some((id) => String(id).trim().toLowerCase() === cleanId);
}

export function getRequiredPermissionForAdminPath(pathname = '') {
  const clean = String(pathname).toLowerCase().replace(/\/+$/, '') || '/admin';
  if (clean === '/admin') return 'view_dashboard';
  if (clean.startsWith('/admin/events/new')) return 'create_event';
  if (clean.includes('/edit') && clean.startsWith('/admin/events')) return 'edit_event';
  if (clean.startsWith('/admin/events')) return ['create_event', 'edit_event', 'publish_event', 'manage_inventory'];
  if (clean.startsWith('/admin/bookings')) return 'view_bookings';
  if (clean.startsWith('/admin/tickets')) return ['view_bookings', 'scan_tickets'];
  if (clean.startsWith('/admin/checkin')) return 'scan_tickets';
  if (clean.startsWith('/admin/users')) return ['view_bookings', 'manage_staff', 'view_audit_logs'];
  if (clean.startsWith('/admin/promo-codes')) return 'manage_promos';
  if (clean.startsWith('/admin/categories')) return 'manage_categories';
  if (clean.startsWith('/admin/venues')) return 'manage_venues';
  if (clean.startsWith('/admin/reports')) return 'view_financial_reports';
  return 'view_dashboard';
}

export function canAccessAdminPath(staffContext, pathname) {
  const req = getRequiredPermissionForAdminPath(pathname);
  return hasPermission(staffContext, req);
}

export function getDefaultAdminLandingPath(staffContext) {
  if (!staffContext) return '/';
  if (hasPermission(staffContext, 'view_dashboard')) return '/admin';
  if (hasPermission(staffContext, 'scan_tickets')) return '/admin/checkin';
  if (hasPermission(staffContext, 'view_bookings')) return '/admin/bookings';
  if (hasPermission(staffContext, 'view_financial_reports')) return '/admin/reports';
  return '/admin';
}

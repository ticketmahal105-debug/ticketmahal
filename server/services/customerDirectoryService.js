/**
 * Authoritative Customer Directory & Duplicate Account Diagnostic Service (QA #40, #41, #56)
 * Keeps registered accounts cleanly keyed by auth user ID and separates guest checkout contacts
 * so repeat purchases never inflate registered customer counts.
 */

import { normalizeEmailAddress } from '../../src/utils/emailUtils.js';
import { normalizePhoneForDisplay } from '../../src/utils/phoneUtils.js';

function resolveProviderFromUserOrProfile(profile, authUser) {
  const providers = [];
  if (Array.isArray(authUser?.app_metadata?.providers)) {
    providers.push(...authUser.app_metadata.providers);
  }
  if (authUser?.app_metadata?.provider) {
    providers.push(authUser.app_metadata.provider);
  }
  if (Array.isArray(authUser?.identities)) {
    authUser.identities.forEach((ident) => {
      if (ident?.provider) providers.push(ident.provider);
    });
  }
  if (profile?.app_metadata?.provider) providers.push(profile.app_metadata.provider);
  if (profile?.auth_provider) providers.push(profile.auth_provider);

  const unique = Array.from(new Set(providers.map((p) => String(p).toLowerCase()).filter(Boolean)));
  if (unique.includes('google') && unique.includes('email')) return 'Email + Google';
  if (unique.includes('google')) return 'Google';
  if (unique.includes('email')) return 'Email/Password';
  return 'Email/Password';
}

export function buildAuthoritativeCustomersAndDiagnostics({
  profiles = [],
  authUsers = [],
  bookings = [],
  tickets = [],
  wishlistRecords = [],
}) {
  const authById = new Map();
  (authUsers || []).forEach((u) => {
    if (u?.id) authById.set(u.id, u);
  });

  const profileById = new Map();
  (profiles || []).forEach((p) => {
    if (p?.id) profileById.set(p.id, p);
  });

  // Merge all registered IDs from auth.users + public.profiles
  const allRegisteredIds = new Set([...authById.keys(), ...profileById.keys()]);
  const customers = [];
  const registeredEmailsSet = new Set();

  // Group records for duplicate email inspection across profiles + auth.users
  const duplicateAuditGroups = new Map(); // normalizedEmail -> { authUsers: [], profiles: [] }

  for (const uid of allRegisteredIds) {
    const authUser = authById.get(uid) || null;
    const profile = profileById.get(uid) || null;

    const rawEmail = profile?.email || authUser?.email || '';
    const normEmail = normalizeEmailAddress(rawEmail);
    if (!normEmail) continue;

    if (!duplicateAuditGroups.has(normEmail)) {
      duplicateAuditGroups.set(normEmail, { authUsers: [], profiles: [], uids: new Set() });
    }
    const auditGroup = duplicateAuditGroups.get(normEmail);
    auditGroup.uids.add(uid);
    if (authUser) auditGroup.authUsers.push(authUser);
    if (profile) auditGroup.profiles.push(profile);

    registeredEmailsSet.add(normEmail);

    const userBookings = (bookings || []).filter(
      (b) =>
        b.user_id === uid ||
        (b.checkout_type !== 'guest' &&
          ((b.customer_email && normalizeEmailAddress(b.customer_email) === normEmail) ||
            (b.profiles?.email && normalizeEmailAddress(b.profiles.email) === normEmail)))
    );

    const userBookingRefs = new Set(userBookings.map((b) => b.booking_number).filter(Boolean));
    const userTickets = (tickets || []).filter(
      (t) => t.user_id === uid || (t.booking_reference && userBookingRefs.has(t.booking_reference))
    );

    const meta = authUser?.user_metadata || {};
    const firstName = profile?.first_name || meta.first_name || '';
    const lastName = profile?.last_name || meta.last_name || '';
    const displayName =
      `${firstName} ${lastName}`.trim() ||
      meta.full_name ||
      meta.name ||
      normEmail.split('@')[0];

    const phone = normalizePhoneForDisplay(profile?.phone || meta.phone || authUser?.phone || '');
    const providerLabel = resolveProviderFromUserOrProfile(profile, authUser);
    const isAdmin =
      profile?.role === 'admin' ||
      profile?.role === 'super_admin' ||
      ['super_admin', 'event_manager', 'booking_support', 'finance', 'checkin_staff'].includes(profile?.role);
    const isDisabled = Boolean(profile?.is_disabled || profile?.status === 'disabled' || authUser?.banned_until);
    const emailVerified = Boolean(authUser?.email_confirmed_at || profile?.email_verified);

    const totalSpend = userBookings
      .filter((b) => b.booking_status !== 'cancelled' && b.booking_status !== 'refunded')
      .reduce((sum, b) => sum + Number(b.total_amount ?? b.total_price ?? 0), 0);

    const lastBooking = userBookings.length > 0 ? (userBookings[0].purchased_at || userBookings[0].created_at) : null;
    const joinedAt = profile?.created_at || authUser?.created_at || null;

    customers.push({
      id: uid,
      user_id: uid,
      is_registered: true,
      name: displayName,
      first_name: firstName,
      last_name: lastName,
      email: normEmail,
      phone,
      account_type: isAdmin ? 'Admin' : providerLabel.includes('Google') ? 'Google' : 'Registered',
      signup_method: providerLabel,
      auth_providers: providerLabel,
      email_verified: emailVerified,
      account_status: isDisabled ? 'Disabled' : 'Active',
      joined_date: joinedAt,
      created_at: joinedAt,
      bookings_count: userBookings.length,
      tickets_count: userTickets.length,
      total_spend: totalSpend,
      total_paid: totalSpend,
      last_booking: lastBooking,
      bookings: userBookings,
      tickets: userTickets,
    });
  }

  // Group guest contacts separately (never counted as registered user accounts!)
  const guestContactsMap = new Map();
  (bookings || []).forEach((b) => {
    const email = normalizeEmailAddress(b.customer_email || b.profiles?.email || '');
    if (!email) return;
    // Skip if this booking already belongs to a registered customer via user_id
    if (b.user_id && allRegisteredIds.has(b.user_id)) return;
    // If a guest used an email that also matches a registered user, record them clearly ONLY if explicitly guest, or group by normalized guest email
    if (!guestContactsMap.has(email) && !registeredEmailsSet.has(email)) {
      const guestBookings = (bookings || []).filter(
        (item) =>
          !item.user_id &&
          normalizeEmailAddress(item.customer_email || item.profiles?.email || '') === email
      );
      const guestRefs = new Set(guestBookings.map((gb) => gb.booking_number).filter(Boolean));
      const guestTickets = (tickets || []).filter((t) => t.booking_reference && guestRefs.has(t.booking_reference));
      const totalSpend = guestBookings
        .filter((gb) => gb.booking_status !== 'cancelled' && gb.booking_status !== 'refunded')
        .reduce((sum, gb) => sum + Number(gb.total_amount ?? gb.total_price ?? 0), 0);

      const latest = guestBookings[0] || b;
      const phone = normalizePhoneForDisplay(latest.customer_phone || b.customer_phone || '');

      guestContactsMap.set(email, {
        id: `guest-${email}`,
        user_id: null,
        is_registered: false,
        name: latest.customer_name || 'Guest Customer',
        first_name: (latest.customer_name || 'Guest').split(' ')[0],
        last_name: (latest.customer_name || '').split(' ').slice(1).join(' '),
        email,
        phone,
        account_type: 'Quick Order / Guest',
        signup_method: 'Guest Checkout',
        auth_providers: 'Guest',
        email_verified: false,
        account_status: 'Guest Contact',
        joined_date: latest.created_at || null,
        created_at: latest.created_at || null,
        bookings_count: guestBookings.length,
        tickets_count: guestTickets.length,
        total_spend: totalSpend,
        total_paid: totalSpend,
        last_booking: latest.purchased_at || latest.created_at || null,
        bookings: guestBookings,
        tickets: guestTickets,
      });
    }
  });

  // Build Duplicate Account Diagnostic Report (strictly non-destructive inspection)
  const suspectedDuplicates = [];
  for (const [normEmail, group] of duplicateAuditGroups.entries()) {
    const hasMultipleUids = group.uids.size > 1;
    const hasMultipleProfiles = group.profiles.length > 1;
    const hasMultipleAuthUsers = group.authUsers.length > 1;
    if (hasMultipleUids || hasMultipleProfiles || hasMultipleAuthUsers) {
      const records = Array.from(group.uids).map((uid) => {
        const p = profileById.get(uid);
        const au = authById.get(uid);
        const recBookings = (bookings || []).filter((b) => b.user_id === uid);
        const recRefs = new Set(recBookings.map((b) => b.booking_number));
        const recTickets = (tickets || []).filter(
          (t) => t.user_id === uid || (t.booking_reference && recRefs.has(t.booking_reference))
        );
        const recWishlists = (wishlistRecords || []).filter((w) => w.user_id === uid);
        return {
          authUserId: au?.id || null,
          profileId: p?.id || null,
          normalizedEmail: normEmail,
          rawEmail: p?.email || au?.email || normEmail,
          registeredAt: au?.created_at || p?.created_at || null,
          providers: resolveProviderFromUserOrProfile(p, au),
          bookingsCount: recBookings.length,
          bookingNumbers: recBookings.map((b) => b.booking_number).filter(Boolean),
          ticketsCount: recTickets.length,
          wishlistCount: recWishlists.length,
        };
      });

      suspectedDuplicates.push({
        normalizedEmail: normEmail,
        uniqueUserIdCount: group.uids.size,
        profileCount: group.profiles.length,
        authUserCount: group.authUsers.length,
        records,
        recommendation:
          'Owner approval required before any merge: verify identity ownership, preserve all historical bookings/tickets, and retain the earliest verified UID.',
      });
    }
  }

  return {
    customers: [...customers, ...Array.from(guestContactsMap.values())],
    registeredUsersCount: customers.length,
    guestContactsCount: guestContactsMap.size,
    duplicateReport: {
      checkedAt: new Date().toISOString(),
      totalRegisteredUsersInspected: customers.length,
      duplicateGroupCount: suspectedDuplicates.length,
      suspectedDuplicates,
    },
  };
}

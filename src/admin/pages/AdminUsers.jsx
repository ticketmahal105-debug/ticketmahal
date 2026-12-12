import { useState, useEffect } from 'react';
import { 
  Search, Mail, Phone, ShieldCheck, ShieldAlert,
  Receipt, Ticket, X, Eye, UserPlus, Power
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { formatGstDate, formatGstDateTime } from '../../utils/dateUtils';
import { formatAed } from '../../utils/pricingUtils';
import { adminFetch } from '../../utils/adminApi';
import { getAdminEvents } from '../../services/eventsService';
import { useAuth } from '../../hooks/useAuth';
import { hasPermission, ROLE_LABELS } from '../../utils/rbacUtils';
import { normalizePhoneForDisplay } from '../../utils/phoneUtils';
import { normalizeEmailAddress } from '../../utils/emailUtils';

const AdminUsers = () => {
  const { staffProfile } = useAuth();
  const canManageStaff = hasPermission(staffProfile, 'manage_staff');
  const canViewAudit = hasPermission(staffProfile, ['view_audit_logs', 'manage_staff']);

  const [activeTab, setActiveTab] = useState('customers'); // 'customers' | 'staff' | 'audit'
  const [users, setUsers] = useState([]);
  const [duplicateReport, setDuplicateReport] = useState(null);
  const [showDuplicateAudit, setShowDuplicateAudit] = useState(false);
  const [staffMembers, setStaffMembers] = useState([]);
  const [eventsList, setEventsList] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('all'); // 'all' | 'registered' | 'guest' | 'has_bookings'
  const [selectedCustomer, setSelectedCustomer] = useState(null);

  // Staff Invite / Role Modal state
  const [showStaffModal, setShowStaffModal] = useState(false);
  const [editingStaff, setEditingStaff] = useState(null);
  const [staffForm, setStaffForm] = useState({
    name: '',
    email: '',
    role: 'booking_support',
    assigned_events: [],
    is_disabled: false,
  });
  const [staffSaving, setStaffSaving] = useState(false);
  const [staffMessage, setStaffMessage] = useState(null);

  useEffect(() => {
    fetchCustomerData();
    getAdminEvents({ adminScope: true }).then(({ data }) => {
      if (Array.isArray(data)) setEventsList(data);
    }).catch(() => {});
  }, []);

  const fetchCustomerData = async () => {
    setLoading(true);
    try {
      let profiles = [];
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .order('created_at', { ascending: false });
        if (!error && Array.isArray(data)) profiles = data;
      } catch (_) {}

      let allBookings = [];
      let allTickets = [];
      let allActivities = [];
      let staffList = [];
      let serverCustomers = [];
      let diagReport = null;

      try {
        const res = await adminFetch('/api/admin-bookings');
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.includes('application/json')) {
          const json = await res.json();
          allBookings = json.bookings || [];
          allTickets = json.tickets || [];
          allActivities = json.activities || [];
          staffList = json.staffMembers || [];
          serverCustomers = Array.isArray(json.customers) ? json.customers : [];
          diagReport = json.duplicateReport || null;
        }
      } catch (_) {}

      setBookings(allBookings);
      setTickets(allTickets);
      setActivities(allActivities);
      setStaffMembers(staffList);
      setDuplicateReport(diagReport);

      if (serverCustomers.length > 0) {
        setUsers(serverCustomers);
        return;
      }

      // Safe fallback when only local profile/bookings are loaded (never counts repeat bookings as duplicate accounts)
      const customerMap = new Map();

      profiles.forEach(p => {
        const email = normalizeEmailAddress(p.email || '');
        if (!email) return;

        const userBookings = allBookings.filter(b =>
          b.user_id === p.id ||
          (b.checkout_type !== 'guest' &&
            ((b.customer_email && normalizeEmailAddress(b.customer_email) === email) ||
            (b.profiles?.email && normalizeEmailAddress(b.profiles.email) === email)))
        );

        const userTickets = allTickets.filter(t =>
          t.user_id === p.id ||
          userBookings.some(b => b.booking_number === t.booking_reference || b.id === t.booking_id)
        );

        const totalSpend = userBookings
          .filter(b => b.booking_status === 'confirmed' || b.payment_status === 'paid' || b.payment_status === 'demo_paid')
          .reduce((sum, b) => sum + Number(b.total_amount || 0), 0);

        const lastBooking = userBookings.length > 0 ? userBookings[0].created_at : null;

        customerMap.set(`uid:${p.id}`, {
          id: p.id,
          is_registered: true,
          name: `${p.first_name || ''} ${p.last_name || ''}`.trim() || email.split('@')[0],
          first_name: p.first_name || '',
          last_name: p.last_name || '',
          email,
          phone: normalizePhoneForDisplay(p.phone),
          account_type: p.role === 'admin' ? 'Admin' : (p.app_metadata?.provider === 'google' ? 'Google' : 'Registered'),
          signup_method: p.app_metadata?.provider || 'Email/Password',
          email_verified: Boolean(p.email_verified),
          account_status: p.is_disabled || p.status === 'disabled' ? 'Disabled' : 'Active',
          joined_date: p.created_at || null,
          created_at: p.created_at || null,
          bookings_count: userBookings.length,
          tickets_count: userTickets.length,
          total_spend: totalSpend,
          last_booking: lastBooking,
          bookings: userBookings,
          tickets: userTickets
        });
      });

      allBookings.forEach(b => {
        const email = normalizeEmailAddress(b.customer_email || b.profiles?.email || '');
        if (!email) return;
        const guestKey = `guest:${email}`;
        if (!customerMap.has(guestKey) && !Array.from(customerMap.values()).some((c) => c.email === email)) {
          const guestBookings = allBookings.filter(item =>
            !item.user_id &&
            normalizeEmailAddress(item.customer_email || item.profiles?.email || '') === email
          );

          const guestTickets = allTickets.filter(t =>
            guestBookings.some(gb => gb.booking_number === t.booking_reference || gb.id === t.booking_id)
          );

          const totalSpend = guestBookings
            .filter(gb => gb.booking_status === 'confirmed' || gb.payment_status === 'paid' || gb.payment_status === 'demo_paid')
            .reduce((sum, gb) => sum + Number(gb.total_amount || 0), 0);

          customerMap.set(guestKey, {
            id: `guest-${email}`,
            is_registered: false,
            name: b.customer_name || 'Guest Customer',
            first_name: (b.customer_name || 'Guest').split(' ')[0],
            last_name: (b.customer_name || '').split(' ').slice(1).join(' '),
            email,
            phone: normalizePhoneForDisplay(b.customer_phone),
            account_type: 'Quick Order / Guest',
            signup_method: 'Guest Checkout',
            email_verified: false,
            account_status: 'Guest Contact',
            joined_date: b.created_at || null,
            created_at: b.created_at || null,
            bookings_count: guestBookings.length,
            tickets_count: guestTickets.length,
            total_spend: totalSpend,
            last_booking: b.created_at,
            bookings: guestBookings,
            tickets: guestTickets
          });
        }
      });

      setUsers(Array.from(customerMap.values()));
    } catch (err) {
      console.error('Error fetching customers:', err);
    } finally {
      setLoading(false);
    }
  };

  const filteredUsers = users.filter((u) => {
    const query = search.toLowerCase();
    const matchesSearch = 
      (u.name || '').toLowerCase().includes(query) || 
      (u.email || '').toLowerCase().includes(query) ||
      (u.phone || '').toLowerCase().includes(query);

    if (!matchesSearch) return false;

    if (filterType === 'registered') {
      return u.account_type === 'Registered' || u.account_type === 'Google' || u.account_type === 'Admin';
    }
    if (filterType === 'guest') {
      return u.account_type.includes('Guest') || u.account_type.includes('Quick Order');
    }
    if (filterType === 'has_bookings') {
      return u.bookings_count > 0;
    }
    return true;
  });

  const handleSaveStaff = async (e) => {
    e.preventDefault();
    setStaffSaving(true);
    setStaffMessage(null);
    try {
      const res = await adminFetch('/api/admin-bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'staff_upsert',
          staff: {
            ...(editingStaff ? { id: editingStaff.id, user_id: editingStaff.user_id } : {}),
            ...staffForm,
          },
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to save staff permissions.');
      }
      setShowStaffModal(false);
      setStaffMessage({ type: 'success', text: `Staff permissions updated cleanly for ${json.staff?.email}.` });
      await fetchCustomerData();
    } catch (err) {
      setStaffMessage({ type: 'error', text: err.message });
    } finally {
      setStaffSaving(false);
    }
  };

  const handleToggleStaffStatus = async (member) => {
    const nextDisabled = !member.is_disabled;
    const res = await adminFetch('/api/admin-bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'staff_status',
        id: member.id,
        email: member.email,
        is_disabled: nextDisabled,
      }),
    });
    const json = await res.json();
    if (!res.ok || !json.success) {
      setStaffMessage({ type: 'error', text: json.error || 'Failed to update staff status.' });
    } else {
      setStaffMessage({ type: 'success', text: `${member.email} ${nextDisabled ? 'disabled' : 'activated'}.` });
      await fetchCustomerData();
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-playfair text-3xl font-semibold text-ticket-charcoal tracking-wide mb-1">Users, Staff & Audit Trail</h1>
          <p className="text-ticket-charcoal/60 text-sm">Manage registered customers, staff roles & permissions, and end-to-end activity security logs.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('customers')}
            className={`px-4 py-2 rounded-full text-xs font-bold border cursor-pointer ${activeTab === 'customers' ? 'bg-ticket-burgundy text-white border-ticket-burgundy' : 'bg-white border-ticket-beige text-ticket-charcoal/70'}`}
          >
            Customers ({users.length})
          </button>
          {canManageStaff && (
            <button
              type="button"
              onClick={() => setActiveTab('staff')}
              className={`px-4 py-2 rounded-full text-xs font-bold border cursor-pointer ${activeTab === 'staff' ? 'bg-ticket-burgundy text-white border-ticket-burgundy' : 'bg-white border-ticket-beige text-ticket-charcoal/70'}`}
            >
              Staff & Roles ({staffMembers.length})
            </button>
          )}
          {canViewAudit && (
            <button
              type="button"
              onClick={() => setActiveTab('audit')}
              className={`px-4 py-2 rounded-full text-xs font-bold border cursor-pointer ${activeTab === 'audit' ? 'bg-ticket-burgundy text-white border-ticket-burgundy' : 'bg-white border-ticket-beige text-ticket-charcoal/70'}`}
            >
              Security & Activity ({activities.length})
            </button>
          )}
        </div>
      </div>

      {staffMessage && (
        <div className={`p-3.5 rounded-2xl border text-xs font-semibold ${staffMessage.type === 'error' ? 'bg-red-50 border-red-200 text-red-700' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`}>
          {staffMessage.text}
        </div>
      )}

      {activeTab === 'staff' && canManageStaff ? (
        <div className="bg-ticket-white border border-ticket-beige/60 rounded-3xl p-6 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal">Staff Access & RBAC Matrix</h2>
              <p className="text-xs text-ticket-charcoal/60">Server-side JWT & Supabase role-enforced staff accounts. Disabled accounts are blocked from all APIs immediately.</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingStaff(null);
                setStaffForm({ name: '', email: '', role: 'booking_support', assigned_events: [], is_disabled: false });
                setShowStaffModal(true);
              }}
              className="px-4 py-2.5 bg-ticket-burgundy text-white rounded-full text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
            >
              <UserPlus size={15} /> Add / Invite Staff
            </button>
          </div>

          <div className="overflow-x-auto border border-ticket-beige/50 rounded-2xl">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-ticket-ivory/50 text-ticket-charcoal/60 uppercase font-semibold">
                <tr>
                  <th className="px-4 py-3">Staff Member</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Event Scope</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ticket-beige/30">
                {staffMembers.map((member) => (
                  <tr key={member.email}>
                    <td className="px-4 py-3">
                      <div className="font-bold text-ticket-charcoal">{member.name || member.email}</div>
                      <div className="text-ticket-charcoal/60 font-mono">{member.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2.5 py-1 rounded-full bg-ticket-ivory border border-ticket-beige font-semibold text-ticket-burgundy">
                        {ROLE_LABELS[member.role] || member.role}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-ticket-charcoal/70">
                      {Array.isArray(member.assigned_events) && member.assigned_events.length > 0
                        ? `${member.assigned_events.length} assigned event(s)`
                        : 'All Events'}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${member.is_disabled ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-800'}`}>
                        {member.is_disabled ? 'Disabled' : 'Active'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingStaff(member);
                          setStaffForm({
                            name: member.name || '',
                            email: member.email || '',
                            role: member.role || 'booking_support',
                            assigned_events: member.assigned_events || [],
                            is_disabled: Boolean(member.is_disabled),
                          });
                          setShowStaffModal(true);
                        }}
                        className="px-3 py-1 rounded-lg border border-ticket-beige text-xs font-semibold hover:border-ticket-burgundy"
                      >
                        Edit Role
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleStaffStatus(member)}
                        className="px-3 py-1 rounded-lg border border-ticket-beige text-xs font-semibold hover:border-red-500 inline-flex items-center gap-1"
                      >
                        <Power size={12} /> {member.is_disabled ? 'Activate' : 'Disable'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : activeTab === 'audit' && canViewAudit ? (
        <div className="bg-ticket-white border border-ticket-beige/60 rounded-3xl p-6 shadow-sm space-y-4">
          <h2 className="font-playfair text-xl font-bold text-ticket-charcoal flex items-center gap-2">
            <ShieldCheck size={18} className="text-ticket-burgundy" /> Security, Auth & Operational Activity Trail (GST)
          </h2>
          <div className="space-y-2 max-h-[650px] overflow-y-auto">
            {activities.map((a) => (
              <div key={a.id} className="p-3 bg-ticket-ivory/50 border border-ticket-beige/60 rounded-2xl flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-mono font-bold uppercase text-ticket-burgundy">{a.action}</span>
                  <span className="text-ticket-charcoal font-semibold ml-2">{a.customer || a.email || 'System'}</span>
                  {a.bookingReference && <span className="font-mono text-ticket-charcoal/60 ml-2">#{a.bookingReference}</span>}
                  <div className="text-ticket-charcoal/70 mt-0.5">{a.details}</div>
                </div>
                <span className="font-mono text-[11px] text-ticket-charcoal/55">{formatGstDateTime(a.timestamp || a.created_at)}</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>

      {/* Duplicate Email Audit Banner (QA #56) */}
      {duplicateReport && (
        <div className={`p-4 rounded-2xl border text-xs flex flex-col gap-3 ${
          duplicateReport.duplicateGroupCount > 0
            ? 'bg-amber-50 border-amber-300 text-amber-950'
            : 'bg-emerald-50 border-emerald-200 text-emerald-900'
        }`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold">
              {duplicateReport.duplicateGroupCount > 0 ? <ShieldAlert size={16} /> : <ShieldCheck size={16} />}
              <span>
                Duplicate Account Diagnostic Audit ({duplicateReport.totalRegisteredUsersInspected} registered profile(s) inspected · {duplicateReport.duplicateGroupCount} duplicate email group(s) detected)
              </span>
            </div>
            {duplicateReport.duplicateGroupCount > 0 && (
              <button
                type="button"
                onClick={() => setShowDuplicateAudit((s) => !s)}
                className="px-3 py-1 rounded-full bg-white border border-amber-300 font-bold text-amber-900 cursor-pointer"
              >
                {showDuplicateAudit ? 'Hide Details' : 'Inspect Suspected Duplicates'}
              </button>
            )}
          </div>
          {showDuplicateAudit && duplicateReport.suspectedDuplicates?.length > 0 && (
            <div className="space-y-2 border-t border-amber-200 pt-2">
              {duplicateReport.suspectedDuplicates.map((grp) => (
                <div key={grp.normalizedEmail} className="p-3 bg-white rounded-xl border border-amber-200 space-y-1.5">
                  <div className="font-bold">
                    Email: <span className="font-mono">{grp.normalizedEmail}</span> ({grp.uniqueUserIdCount} unique IDs, {grp.profileCount} profiles)
                  </div>
                  <p className="text-[11px] text-amber-900">{grp.recommendation}</p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {grp.records.map((rec, i) => (
                      <div key={rec.authUserId || rec.profileId || i} className="p-2 rounded-lg bg-ticket-ivory text-[11px] font-mono">
                        <div>UID: {rec.authUserId || rec.profileId}</div>
                        <div>Providers: {rec.providers} · Registered: {rec.registeredAt ? formatGstDateTime(rec.registeredAt) : '—'}</div>
                        <div>Bookings: {rec.bookingsCount} · Tickets: {rec.ticketsCount} · Wishlist: {rec.wishlistCount}</div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Filter panel */}
      <div className="flex flex-col md:flex-row gap-4 justify-between items-center bg-ticket-white p-4 border border-ticket-beige/60 rounded-3xl shadow-sm">
        <div className="relative w-full md:max-w-md">
          <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-ticket-charcoal/40" />
          <input
            type="text"
            placeholder="Search by name, email, or mobile..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-11 pr-4 py-2.5 bg-ticket-ivory border border-ticket-beige/60 rounded-full text-sm outline-none focus:border-ticket-gold focus:bg-white transition-all placeholder:text-ticket-charcoal/30 text-ticket-charcoal"
          />
        </div>
        <div className="flex gap-2 w-full md:w-auto overflow-x-auto py-1">
          {[
            { id: 'all', label: 'All Customers' },
            { id: 'registered', label: 'Registered Members' },
            { id: 'guest', label: 'Quick Order / Guest' },
            { id: 'has_bookings', label: 'Has Bookings' }
          ].map(f => (
            <button
              key={f.id}
              onClick={() => setFilterType(f.id)}
              className={`px-4 py-2 rounded-full text-xs font-medium border capitalize whitespace-nowrap transition-all ${
                filterType === f.id
                  ? 'bg-ticket-burgundy/10 text-ticket-burgundy border-ticket-gold/30 font-bold'
                  : 'bg-ticket-white text-ticket-charcoal/60 border-ticket-beige/60 hover:bg-ivory'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      {loading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-2 border-ticket-gold/30 border-t-ticket-burgundy rounded-full animate-spin" />
        </div>
      ) : filteredUsers.length === 0 ? (
        <div className="text-center py-20 bg-ticket-white border border-ticket-beige/60 rounded-3xl shadow-sm">
          <p className="text-ticket-charcoal/60 text-sm">No customers found matching your criteria.</p>
        </div>
      ) : (
        <div className="bg-ticket-white border border-ticket-beige/60 rounded-3xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-[1050px] w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-ticket-beige/40 bg-ticket-ivory/30 text-ticket-charcoal/50 text-xs font-semibold uppercase tracking-wider">
                  <th className="px-6 py-4 whitespace-nowrap">Customer</th>
                  <th className="px-6 py-4 whitespace-nowrap">Contact</th>
                  <th className="px-6 py-4 whitespace-nowrap">Account &amp; Auth Method</th>
                  <th className="px-6 py-4 whitespace-nowrap">Status &amp; Verification</th>
                  <th className="px-6 py-4 whitespace-nowrap">Registered (GST)</th>
                  <th className="px-6 py-4 whitespace-nowrap text-center">Bookings</th>
                  <th className="px-6 py-4 whitespace-nowrap text-center">Tickets</th>
                  <th className="px-6 py-4 whitespace-nowrap text-right">Total Spend</th>
                  <th className="px-6 py-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-beige/25">
                {filteredUsers.map((u) => (
                  <tr key={u.id || u.email} className="hover:bg-ivory/10 transition-colors">
                    <td className="px-6 py-4 font-semibold text-ticket-charcoal text-sm whitespace-nowrap align-middle">
                      <div className="font-semibold text-ticket-charcoal font-playfair text-base">
                        {u.name}
                      </div>
                      <div className="text-xs text-ticket-charcoal/40 font-mono select-all">
                        {u.id}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap align-middle">
                      <div className="flex items-center gap-2 text-sm text-ticket-charcoal/80">
                        <Mail size={13} className="text-ticket-burgundy shrink-0" />
                        <span>{u.email}</span>
                      </div>
                      {normalizePhoneForDisplay(u.phone) !== '—' && (
                        <div className="flex items-center gap-2 text-xs text-ticket-charcoal/60 mt-1 font-mono">
                          <Phone size={11} className="text-ticket-burgundy shrink-0" />
                          <span>{normalizePhoneForDisplay(u.phone)}</span>
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap align-middle">
                      <span className={`inline-flex items-center justify-center px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap border shadow-2xs ${
                        u.account_type === 'Admin' 
                          ? 'bg-ticket-burgundy/10 text-ticket-burgundy border-ticket-gold/30 font-bold'
                          : u.account_type === 'Google'
                            ? 'bg-blue-50 text-blue-700 border-blue-200'
                            : u.account_type.includes('Guest') || u.account_type.includes('Quick')
                              ? 'bg-amber-50 text-amber-800 border-amber-300 font-medium'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      }`}>
                        {u.account_type}
                      </span>
                      <div className="text-[11px] text-ticket-charcoal/55 mt-1">
                        {u.signup_method || u.auth_providers || '—'}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap align-middle text-xs">
                      <div className={`font-semibold ${u.account_status === 'Disabled' ? 'text-red-600' : 'text-ticket-charcoal'}`}>
                        {u.account_status || (u.is_registered ? 'Active' : 'Guest Contact')}
                      </div>
                      <div className="text-[11px] text-ticket-charcoal/55">
                        {u.is_registered
                          ? (u.email_verified ? 'Email Verified' : 'Pending Verification')
                          : 'Guest Purchase'}
                      </div>
                    </td>
                    <td className="px-6 py-4 text-xs font-mono text-ticket-charcoal/60 whitespace-nowrap align-middle">
                      {(u.created_at || u.joined_date) && u.joined_date !== '—'
                        ? formatGstDateTime(u.created_at || u.joined_date)
                        : '—'}
                    </td>
                    <td className="px-6 py-4 text-sm font-semibold font-mono text-ticket-charcoal text-center whitespace-nowrap align-middle">
                      {u.bookings_count}
                    </td>
                    <td className="px-6 py-4 text-sm font-semibold font-mono text-ticket-burgundy text-center whitespace-nowrap align-middle">
                      {u.tickets_count}
                    </td>
                    <td className="px-6 py-4 text-sm font-bold text-ticket-charcoal font-mono text-right whitespace-nowrap align-middle">
                      AED {u.total_spend.toLocaleString()}
                    </td>
                    <td className="px-6 py-4 text-right whitespace-nowrap align-middle">
                      <button
                        onClick={() => setSelectedCustomer(u)}
                        className="px-3 py-1.5 text-xs font-semibold text-ticket-burgundy border border-ticket-beige hover:border-ticket-burgundy hover:bg-ticket-burgundy/5 rounded-xl transition-all inline-flex items-center gap-1 cursor-pointer"
                      >
                        View History
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CUSTOMER DETAIL DRAWER (Section F Requirement) */}
      {selectedCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
          <div className="relative w-full max-w-3xl bg-ticket-white rounded-3xl border border-ticket-beige/80 shadow-2xl p-6 sm:p-8 my-auto max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-ticket-beige/60 pb-4 mb-6">
              <div>
                <span className="text-xs uppercase tracking-wider text-ticket-burgundy font-bold">Customer Profile & History</span>
                <h3 className="font-playfair text-2xl font-bold text-ticket-charcoal">{selectedCustomer.name}</h3>
                <p className="text-xs text-ticket-charcoal/60 mt-0.5">{selectedCustomer.email} • {selectedCustomer.phone}</p>
              </div>
              <button
                onClick={() => setSelectedCustomer(null)}
                className="p-2 rounded-full hover:bg-ticket-ivory text-ticket-charcoal/60"
              >
                <X size={20} />
              </button>
            </div>

            <div className="space-y-6">
              {/* Profile KPI Row */}
              <div className="grid grid-cols-3 gap-3 p-4 bg-ticket-ivory rounded-2xl border border-ticket-beige/60 text-center">
                <div>
                  <span className="text-[10px] text-ticket-charcoal/50 uppercase font-semibold block">Account Tier</span>
                  <span className="font-bold text-ticket-charcoal text-sm">{selectedCustomer.account_type}</span>
                </div>
                <div>
                  <span className="text-[10px] text-ticket-charcoal/50 uppercase font-semibold block">Total Admissions</span>
                  <span className="font-bold text-ticket-burgundy text-sm">{selectedCustomer.tickets_count} Tickets</span>
                </div>
                <div>
                  <span className="text-[10px] text-ticket-charcoal/50 uppercase font-semibold block">Lifetime Spend</span>
                  <span className="font-bold text-ticket-charcoal text-sm font-mono">AED {selectedCustomer.total_spend.toLocaleString()}</span>
                </div>
              </div>

              {/* Booking History */}
              <div>
                <h4 className="font-playfair text-lg font-bold text-ticket-charcoal mb-3 flex items-center gap-2">
                  <Receipt size={18} className="text-ticket-burgundy" /> Booking Transactions ({selectedCustomer.bookings?.length || 0})
                </h4>
                {selectedCustomer.bookings?.length === 0 ? (
                  <p className="text-xs text-ticket-charcoal/50 italic p-3 bg-ticket-ivory rounded-xl">No bookings on file.</p>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {selectedCustomer.bookings.map(b => (
                      <div key={b.booking_number} className="p-3 bg-white border border-ticket-beige/60 rounded-xl flex items-center justify-between text-xs gap-3">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-ticket-burgundy">{b.booking_number}</span>
                            <span className="text-ticket-charcoal/80 font-semibold">{b.events?.event_name || 'Event'}</span>
                          </div>
                          <div className="text-[11px] text-ticket-charcoal/60">
                            {b.quantity || b.ticket_quantity || 1} Ticket(s) {b.seats ? `· Seat(s): ${b.seats}` : ''}
                          </div>
                          <div className="text-[11px] text-ticket-charcoal/50 font-mono">
                            Purchased: <strong>{formatGstDateTime(b.purchased_at || b.confirmed_at || b.created_at)}</strong>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="font-bold font-mono text-ticket-charcoal block">AED {b.total_amount || b.total_price || 0}</span>
                          <span className="inline-flex items-center justify-center mt-1 text-[10px] font-bold text-emerald-700 uppercase bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200 whitespace-nowrap">
                            {b.booking_status || b.payment_status || 'confirmed'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Ticket History */}
              <div>
                <h4 className="font-playfair text-lg font-bold text-ticket-charcoal mb-3 flex items-center gap-2">
                  <Ticket size={18} className="text-ticket-burgundy" /> Issued Tickets ({selectedCustomer.tickets?.length || 0})
                </h4>
                {selectedCustomer.tickets?.length === 0 ? (
                  <p className="text-xs text-ticket-charcoal/50 italic p-3 bg-ticket-ivory rounded-xl">No individual tickets issued.</p>
                ) : (
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {selectedCustomer.tickets.map(t => (
                      <div key={t.ticket_number} className="p-3 bg-white border border-ticket-beige/60 rounded-xl flex items-center justify-between text-xs">
                        <div>
                          <span className="font-mono font-bold text-ticket-charcoal">{t.ticket_number}</span>
                          <span className="text-ticket-charcoal/60 ml-2">Seat: {t.seat || 'General'}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={`inline-flex items-center justify-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase whitespace-nowrap border ${
                            t.status === 'valid' ? 'bg-green-50 text-green-700 border-green-200' : 'bg-gray-100 text-gray-700 border-gray-300'
                          }`}>
                            {t.status}
                          </span>
                          <a
                            href={`/view-ticket/${t.ticket_number}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-ticket-burgundy font-semibold hover:underline"
                          >
                            Pass
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
        </>
      )}

      {showStaffModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleSaveStaff} className="bg-ticket-white border border-ticket-beige rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-ticket-beige/50 pb-3">
              <h3 className="font-playfair text-xl font-bold text-ticket-charcoal">
                {editingStaff ? 'Update Staff Permissions' : 'Assign Staff Account'}
              </h3>
              <button type="button" onClick={() => setShowStaffModal(false)}><X size={18} /></button>
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase text-ticket-charcoal/60 mb-1">Staff Full Name</label>
              <input
                type="text"
                required
                value={staffForm.name}
                onChange={(e) => setStaffForm((p) => ({ ...p, name: e.target.value }))}
                className="w-full px-3 py-2 bg-ticket-ivory border border-ticket-beige rounded-xl text-sm"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase text-ticket-charcoal/60 mb-1">Registered Account Email *</label>
              <input
                type="email"
                required
                disabled={Boolean(editingStaff)}
                value={staffForm.email}
                onChange={(e) => setStaffForm((p) => ({ ...p, email: e.target.value }))}
                className="w-full px-3 py-2 bg-ticket-ivory border border-ticket-beige rounded-xl text-sm disabled:opacity-60"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase text-ticket-charcoal/60 mb-1">Assigned Role</label>
              <select
                value={staffForm.role}
                onChange={(e) => setStaffForm((p) => ({ ...p, role: e.target.value }))}
                className="w-full px-3 py-2 bg-ticket-ivory border border-ticket-beige rounded-xl text-sm font-semibold"
              >
                <option value="super_admin">Owner / Super Admin (Full Access)</option>
                <option value="event_manager">Event Manager (Events & Inventory)</option>
                <option value="booking_support">Booking Support (Orders, Cancel, Resend)</option>
                <option value="finance">Finance (Reports, Exports, Refunds)</option>
                <option value="checkin_staff">Check-in Staff (QR Scanner Only)</option>
              </select>
            </div>
            {(staffForm.role === 'event_manager' || staffForm.role === 'checkin_staff') && eventsList.length > 0 && (
              <div>
                <label className="block text-[11px] font-bold uppercase text-ticket-charcoal/60 mb-1">
                  Assigned Events (Optional — leave unchecked for all events)
                </label>
                <div className="max-h-28 overflow-y-auto border border-ticket-beige rounded-xl p-2 space-y-1 bg-ticket-ivory/50 text-xs">
                  {eventsList.map((ev) => (
                    <label key={ev.id} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={staffForm.assigned_events.includes(ev.id)}
                        onChange={(e) => {
                          setStaffForm((p) => ({
                            ...p,
                            assigned_events: e.target.checked
                              ? [...p.assigned_events, ev.id]
                              : p.assigned_events.filter((id) => id !== ev.id),
                          }));
                        }}
                      />
                      <span>{ev.event_name}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowStaffModal(false)} className="px-4 py-2 border border-ticket-beige rounded-xl text-xs font-bold">
                Cancel
              </button>
              <button type="submit" disabled={staffSaving} className="px-5 py-2 bg-ticket-burgundy text-white rounded-xl text-xs font-bold">
                {staffSaving ? 'Saving...' : 'Save Staff Access'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default AdminUsers;

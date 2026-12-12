import { useState, useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Search, Eye, FileSpreadsheet, Download, Clock, ShoppingBag, ChevronLeft, ChevronRight
} from 'lucide-react';
import { getAllBookingsAdmin } from '../../services/bookingsService';
import { getAdminEvents } from '../../services/eventsService';
import { exportTicketMahalFullReport, exportBookingsToCsv } from '../../utils/excelReportGenerator';
import { formatGstDateTime, formatGstDate } from '../../utils/dateUtils';
import { formatAed } from '../../utils/pricingUtils';
import { adminFetch } from '../../utils/adminApi';
import { useAuth } from '../../hooks/useAuth';
import { hasPermission } from '../../utils/rbacUtils';
import { normalizePhoneForDisplay } from '../../utils/phoneUtils';

const PAGE_SIZE = 20;

const AdminBookings = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { staffProfile } = useAuth();
  const canExport = hasPermission(staffProfile, 'export_customer_data');

  const [bookings, setBookings] = useState([]);
  const [allTickets, setAllTickets] = useState([]);
  const [allCustomers, setAllCustomers] = useState([]);
  const [allActivities, setAllActivities] = useState([]);
  const [checkIns, setCheckIns] = useState([]);
  const [eventsList, setEventsList] = useState([]);
  const [reservations, setReservations] = useState({
    activeCartsCount: 0,
    expiredCartsCount: 0,
    reservedSeatsCount: 0,
    carts: [],
  });
  const [viewMode, setViewMode] = useState('bookings'); // 'bookings' | 'reservations'
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState(searchParams.get('q') || '');
  const [statusFilter, setStatusFilter] = useState('all');
  const [eventFilter, setEventFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [datePreset, setDatePreset] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState('newest');
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    const q = searchParams.get('q');
    if (q !== null) setSearch(q);
  }, [searchParams]);

  useEffect(() => {
    fetchBookings();
  }, []);

  const fetchBookings = async () => {
    setLoading(true);
    const [{ data, meta, error }, { data: evData }] = await Promise.all([
      getAllBookingsAdmin(),
      getAdminEvents({ adminScope: true }),
    ]);
    if (!error) {
      setBookings(data || []);
      setAllTickets(meta?.tickets || []);
      setAllCustomers(meta?.customers || []);
      setAllActivities(meta?.activities || []);
      setCheckIns(meta?.checkIns || []);
    }
    if (Array.isArray(evData)) setEventsList(evData);

    try {
      const res = await adminFetch('/api/cart?admin=1');
      if (res.ok) {
        const json = await res.json();
        if (json.success) {
          setReservations({
            activeCartsCount: json.activeCartsCount || 0,
            expiredCartsCount: json.expiredCartsCount || 0,
            reservedSeatsCount: json.reservedSeatsCount || 0,
            carts: json.carts || [],
          });
        }
      }
    } catch (_) { }
    setLoading(false);
  };

  const isDemoBooking = (b) =>
    b.payment_status === 'demo_paid' || b.payment_provider === 'demo' || b.payment_mode === 'demo';

  // Map booking_number -> ticket numbers for ticket ID search
  const ticketNumbersByBooking = useMemo(() => {
    const map = new Map();
    allTickets.forEach((t) => {
      const ref = t.booking_reference || t.booking_id;
      if (!ref) return;
      const arr = map.get(ref) || [];
      if (t.ticket_number) arr.push(t.ticket_number.toLowerCase());
      map.set(ref, arr);
    });
    return map;
  }, [allTickets]);

  const availableCategories = useMemo(() => {
    const set = new Set();
    bookings.forEach((b) => {
      const cat = b.ticket_category || b.ticket_type || b.events?.category;
      if (cat) set.add(cat);
    });
    return Array.from(set);
  }, [bookings]);

  const filteredBookings = useMemo(() => {
    const query = search.trim().toLowerCase();
    const now = new Date();

    const matched = bookings.filter((b) => {
      const custName = (b.customer_name || `${b.profiles?.first_name || ''} ${b.profiles?.last_name || ''}`).toLowerCase();
      const custEmail = (b.customer_email || b.profiles?.email || '').toLowerCase();
      const custPhone = (b.customer_phone || b.profiles?.phone || '').toLowerCase();
      const eventName = (b.events?.event_name || '').toLowerCase();
      const bookingNum = (b.booking_number || '').toLowerCase();
      const payRef = (b.payment_ref || b.order_ref || '').toLowerCase();
      const ticketIds = ticketNumbersByBooking.get(b.booking_number) || [];

      const matchesSearch =
        !query ||
        bookingNum.includes(query) ||
        custName.includes(query) ||
        custEmail.includes(query) ||
        custPhone.includes(query) ||
        eventName.includes(query) ||
        payRef.includes(query) ||
        ticketIds.some((tid) => tid.includes(query));

      if (!matchesSearch) return false;

      const matchesStatus =
        statusFilter === 'all'
          ? true
          : statusFilter === 'demo'
            ? isDemoBooking(b)
            : statusFilter === 'real_paid'
              ? !isDemoBooking(b) && b.payment_status === 'paid'
              : statusFilter === 'cancel_requests'
                ? b.cancellation_status === 'requested' && b.booking_status !== 'cancelled'
                : b.booking_status?.toLowerCase() === statusFilter.toLowerCase() ||
                b.payment_status?.toLowerCase() === statusFilter.toLowerCase();
      if (!matchesStatus) return false;

      if (eventFilter !== 'all' && b.event_id !== eventFilter && b.events?.id !== eventFilter) {
        return false;
      }

      if (categoryFilter !== 'all') {
        const bCat = b.ticket_category || b.ticket_type || b.events?.category || '';
        if (bCat !== categoryFilter) return false;
      }

      const ts = new Date(b.purchased_at || b.confirmed_at || b.created_at || 0);
      if (datePreset === 'today' && ts.toDateString() !== now.toDateString()) return false;
      if (datePreset === '7days') {
        const cutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
        if (ts < cutoff) return false;
      }
      if (datePreset === '30days') {
        const cutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
        if (ts < cutoff) return false;
      }
      if (datePreset === 'custom') {
        if (dateFrom && ts < new Date(dateFrom)) return false;
        if (dateTo && ts > new Date(`${dateTo}T23:59:59`)) return false;
      }

      return true;
    });

    return matched.sort((a, b) => {
      if (sortBy === 'oldest') {
        return new Date(a.purchased_at || a.created_at || 0) - new Date(b.purchased_at || b.created_at || 0);
      }
      if (sortBy === 'highest_total') {
        return Number(b.total_amount || 0) - Number(a.total_amount || 0);
      }
      if (sortBy === 'lowest_total') {
        return Number(a.total_amount || 0) - Number(b.total_amount || 0);
      }
      if (sortBy === 'event_date') {
        return String(a.events?.event_date || '').localeCompare(String(b.events?.event_date || ''));
      }
      return new Date(b.purchased_at || b.confirmed_at || b.created_at || 0) - new Date(a.purchased_at || a.confirmed_at || a.created_at || 0);
    });
  }, [bookings, search, statusFilter, eventFilter, categoryFilter, datePreset, dateFrom, dateTo, sortBy, ticketNumbersByBooking]);

  const totalPages = Math.max(1, Math.ceil(filteredBookings.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedBookings = filteredBookings.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, statusFilter, eventFilter, categoryFilter, datePreset, dateFrom, dateTo, sortBy]);

  const getStatusBadge = (status, b) => {
    if (status?.toLowerCase() === 'cancelled') return 'bg-red-50 text-red-700 border-red-200';
    if (status?.toLowerCase() === 'refunded' || b.refund_status === 'demo_refunded') return 'bg-neutral-100 text-neutral-700 border-neutral-300';
    if (isDemoBooking(b)) return 'bg-amber-50 text-amber-800 border-amber-300';
    if (status?.toLowerCase() === 'confirmed' || status?.toLowerCase() === 'completed') return 'bg-green-50 text-green-700 border-green-200';
    if (status?.toLowerCase() === 'pending') return 'bg-amber-50 text-amber-700 border-amber-200';
    return 'bg-beige/20 text-ticket-charcoal/60 border-ticket-beige/40';
  };

  const handleExportExcel = () => {
    if (!canExport) return;
    const filteredBookingRefs = new Set(filteredBookings.map((b) => b.booking_number));
    const filteredTickets = allTickets.filter((t) => filteredBookingRefs.has(t.booking_reference || t.booking_id));
    exportTicketMahalFullReport({
      bookings: filteredBookings,
      tickets: filteredTickets,
      customers: allCustomers,
      events: eventsList,
      activities: allActivities,
      checkIns,
    });
  };

  const handleExportCsv = () => {
    if (!canExport) return;
    exportBookingsToCsv(filteredBookings);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-playfair text-3xl font-semibold text-ticket-charcoal tracking-wide mb-1">Orders & Bookings Management</h1>
          <p className="text-ticket-charcoal/60 text-sm">
            Central ledger in Asia/Dubai (GST) timezone. Showing {filteredBookings.length} matching order(s).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setViewMode(viewMode === 'bookings' ? 'reservations' : 'bookings')}
            className={`px-4 py-2.5 border font-bold rounded-2xl text-xs uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer ${viewMode === 'reservations'
                ? 'bg-ticket-burgundy text-white border-ticket-burgundy'
                : 'bg-white text-ticket-charcoal border-ticket-beige hover:border-ticket-burgundy'
              }`}
          >
            <Clock size={15} />
            <span>
              {viewMode === 'reservations'
                ? 'Back to Orders'
                : `Active Cart Holds (${reservations.activeCartsCount})`}
            </span>
          </button>

          {canExport && (
            <>
              <button
                type="button"
                onClick={handleExportCsv}
                className="px-4 py-2.5 bg-white border border-ticket-beige hover:border-ticket-burgundy text-ticket-charcoal font-bold rounded-2xl text-xs uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer"
              >
                <Download size={15} />
                Export CSV
              </button>
              <button
                type="button"
                onClick={handleExportExcel}
                className="px-5 py-2.5 bg-ticket-burgundy text-white hover:bg-[#601822] font-bold rounded-2xl shadow-sm text-xs uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer"
              >
                <FileSpreadsheet size={16} />
                Export Excel (.xlsx)
              </button>
            </>
          )}
        </div>
      </div>

      {/* Live Cart & Reservation Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-ticket-white border border-ticket-beige/70 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <span className="text-[11px] uppercase tracking-wider font-bold text-ticket-charcoal/50 block">Active Carts (Unpaid Holds)</span>
            <span className="font-playfair text-2xl font-bold text-ticket-charcoal">{reservations.activeCartsCount}</span>
          </div>
          <ShoppingBag size={22} className="text-ticket-burgundy/60" />
        </div>
        <div className="bg-ticket-white border border-ticket-beige/70 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <span className="text-[11px] uppercase tracking-wider font-bold text-ticket-charcoal/50 block">Temporarily Reserved Seats</span>
            <span className="font-playfair text-2xl font-bold text-amber-700">{reservations.reservedSeatsCount}</span>
          </div>
          <Clock size={22} className="text-amber-600/70" />
        </div>
        <div className="bg-ticket-white border border-ticket-beige/70 rounded-2xl p-4 flex items-center justify-between">
          <div>
            <span className="text-[11px] uppercase tracking-wider font-bold text-ticket-charcoal/50 block">Expired / Released Carts</span>
            <span className="font-playfair text-2xl font-bold text-neutral-500">{reservations.expiredCartsCount}</span>
          </div>
          <Clock size={22} className="text-neutral-400" />
        </div>
      </div>

      {viewMode === 'reservations' ? (
        <div className="bg-ticket-white border border-ticket-beige/60 rounded-3xl shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-ticket-beige/40 flex items-center justify-between">
            <h3 className="font-playfair text-lg font-bold text-ticket-charcoal">
              Cart & Seat Hold Monitor (Excluded From Revenue/Sales Reports)
            </h3>
            <span className="text-xs font-mono text-ticket-charcoal/50">Timezone: Asia/Dubai (GST)</span>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-[900px] w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-ticket-beige/40 bg-ticket-ivory/30 text-ticket-charcoal/50 text-xs font-semibold uppercase tracking-wider">
                  <th className="px-6 py-3">Cart ID</th>
                  <th className="px-6 py-3">Customer</th>
                  <th className="px-6 py-3">Event / Showtime</th>
                  <th className="px-6 py-3">Seats / Qty</th>
                  <th className="px-6 py-3">Status</th>
                  <th className="px-6 py-3">Created (GST)</th>
                  <th className="px-6 py-3">Expires (GST)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-beige/25 text-xs">
                {reservations.carts.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-12 text-center text-ticket-charcoal/50">
                      No active or recent cart reservations recorded yet.
                    </td>
                  </tr>
                ) : (
                  reservations.carts.map((c) => (
                    <tr key={c.id} className="hover:bg-ivory/20">
                      <td className="px-6 py-3.5 font-mono font-semibold text-ticket-burgundy">{c.id}</td>
                      <td className="px-6 py-3.5">
                        <div className="font-semibold text-ticket-charcoal">{c.customer_name}</div>
                        <div className="text-ticket-charcoal/50">{c.customer_email}</div>
                      </td>
                      <td className="px-6 py-3.5">
                        <div className="font-semibold">{c.event_id}</div>
                        <div className="text-ticket-charcoal/50">{c.showtime}</div>
                      </td>
                      <td className="px-6 py-3.5 font-mono">
                        {c.seats?.length > 0 ? c.seats.join(', ') : `${c.quantity} ticket(s)`}
                      </td>
                      <td className="px-6 py-3.5 uppercase font-bold">
                        <span className={`px-2.5 py-1 rounded-full border ${c.status === 'active'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : c.status === 'completed'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-neutral-100 text-neutral-600 border-neutral-200'
                          }`}>
                          {c.status}{c.status === 'active' ? ` (${Math.ceil(c.remaining_seconds / 60)}m)` : ''}
                        </span>
                      </td>
                      <td className="px-6 py-3.5 font-mono">{formatGstDateTime(c.created_at)}</td>
                      <td className="px-6 py-3.5 font-mono">{formatGstDateTime(c.expires_at)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <>
          {/* Multi-Dimensional Filter Panel */}
          <div className="flex flex-col gap-3 bg-ticket-white p-4 border border-ticket-beige/60 rounded-3xl shadow-sm">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div className="relative md:col-span-2">
                <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-ticket-charcoal/40" />
                <input
                  type="text"
                  placeholder="Search booking #, ticket ID, name, email, mobile, gateway ref..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full pl-11 pr-4 py-2.5 bg-ticket-ivory border border-ticket-beige/60 rounded-full text-sm outline-none focus:border-ticket-gold focus:bg-white transition-all text-ticket-charcoal"
                />
              </div>

              <select
                value={eventFilter}
                onChange={(e) => setEventFilter(e.target.value)}
                className="px-4 py-2.5 bg-ticket-ivory border border-ticket-beige/60 rounded-full text-xs font-semibold outline-none"
              >
                <option value="all">All Events</option>
                {eventsList.map((ev) => (
                  <option key={ev.id} value={ev.id}>{ev.event_name}</option>
                ))}
              </select>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="px-4 py-2.5 bg-ticket-ivory border border-ticket-beige/60 rounded-full text-xs font-semibold outline-none"
              >
                <option value="newest">Sort: Purchase Date (Newest)</option>
                <option value="oldest">Sort: Purchase Date (Oldest)</option>
                <option value="highest_total">Sort: Highest Total</option>
                <option value="lowest_total">Sort: Lowest Total</option>
                <option value="event_date">Sort: Event Date</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex gap-1.5 overflow-x-auto py-1">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'real_paid', label: 'Real Paid' },
                  { id: 'demo', label: 'DEMO' },
                  { id: 'cancel_requests', label: 'Cancel Requests' },
                  { id: 'confirmed', label: 'Confirmed' },
                  { id: 'pending', label: 'Pending' },
                  { id: 'cancelled', label: 'Cancelled' },
                  { id: 'refunded', label: 'Refunded' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold uppercase tracking-wider border whitespace-nowrap transition-all ${statusFilter === tab.id
                        ? 'bg-ticket-burgundy text-white border-ticket-burgundy shadow-sm'
                        : 'bg-ticket-white text-ticket-charcoal/60 border-ticket-beige/60 hover:bg-ticket-ivory'
                      }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {availableCategories.length > 0 && (
                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="px-3 py-1.5 bg-ticket-ivory border border-ticket-beige/60 rounded-xl text-xs font-semibold outline-none"
                  >
                    <option value="all">All Categories</option>
                    {availableCategories.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                )}

                <select
                  value={datePreset}
                  onChange={(e) => setDatePreset(e.target.value)}
                  className="px-3 py-1.5 bg-ticket-ivory border border-ticket-beige/60 rounded-xl text-xs font-semibold outline-none"
                >
                  <option value="all">All Purchase Dates</option>
                  <option value="today">Today</option>
                  <option value="7days">Last 7 Days</option>
                  <option value="30days">Last 30 Days</option>
                  <option value="custom">Custom Range</option>
                </select>

                {datePreset === 'custom' && (
                  <>
                    <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="px-2 py-1 border border-ticket-beige rounded-lg text-xs" />
                    <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="px-2 py-1 border border-ticket-beige rounded-lg text-xs" />
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Orders Data Table */}
          {loading ? (
            <div className="flex justify-center py-20">
              <div className="w-8 h-8 border-2 border-ticket-gold/30 border-t-ticket-burgundy rounded-full animate-spin" />
            </div>
          ) : paginatedBookings.length === 0 ? (
            <div className="text-center py-20 bg-ticket-white border border-ticket-beige/60 rounded-3xl shadow-sm">
              <p className="text-ticket-charcoal/60 text-sm">No bookings found matching the selected criteria.</p>
            </div>
          ) : (
            <div className="bg-ticket-white border border-ticket-beige/60 rounded-3xl shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="min-w-[1250px] w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-ticket-beige/40 bg-ticket-ivory/30 text-ticket-charcoal/50 text-[11px] font-semibold uppercase tracking-wider">
                      <th className="px-5 py-4 whitespace-nowrap">Booking Ref</th>
                      <th className="px-5 py-4 whitespace-nowrap">Customer & Mobile</th>
                      <th className="px-5 py-4 whitespace-nowrap">Event & Event Date</th>
                      <th className="px-5 py-4 whitespace-nowrap">Seats / Qty</th>
                      <th className="px-5 py-4 whitespace-nowrap text-right">Pricing Breakdown</th>
                      <th className="px-5 py-4 whitespace-nowrap text-right">Total</th>
                      <th className="px-5 py-4 whitespace-nowrap text-center">Status</th>
                      <th className="px-5 py-4 whitespace-nowrap">Purchased (GST)</th>
                      <th className="px-5 py-4 text-right whitespace-nowrap">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-beige/25 text-xs">
                    {paginatedBookings.map((b) => (
                      <tr key={b.id || b.booking_number} className="hover:bg-ivory/15 transition-colors">
                        <td className="px-5 py-4 font-semibold text-ticket-charcoal whitespace-nowrap align-middle">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm">{b.booking_number}</span>
                            {isDemoBooking(b) ? (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-amber-100 text-amber-800 border border-amber-300">
                                DEMO
                              </span>
                            ) : b.payment_status === 'paid' ? (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-100 text-emerald-800 border border-emerald-300">
                                LIVE
                              </span>
                            ) : null}
                          </div>
                          {b.payment_ref && (
                            <div className="text-[10px] font-mono text-ticket-charcoal/45">{b.payment_ref}</div>
                          )}
                        </td>
                        <td className="px-5 py-4 whitespace-nowrap align-middle">
                          <div className="font-medium text-ticket-charcoal text-sm">
                            {b.customer_name || `${b.profiles?.first_name || ''} ${b.profiles?.last_name || ''}`.trim() || 'Valued Guest'}
                          </div>
                          <div className="text-ticket-charcoal/55">{b.customer_email || b.profiles?.email || '—'}</div>
                          {normalizePhoneForDisplay(b.customer_phone || b.profiles?.phone) !== '—' && (
                            <div className="text-[11px] font-mono text-ticket-charcoal/55">{normalizePhoneForDisplay(b.customer_phone || b.profiles?.phone)}</div>
                          )}
                          <div className="flex flex-wrap gap-1 mt-1">
                            <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border ${b.checkout_type === 'guest' || !b.user_id
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              }`}>
                              {b.checkout_type === 'guest' || !b.user_id
                                ? 'Guest Checkout'
                                : `Registered (${b.auth_provider || 'Email'})`}
                            </span>
                            {b.terms_accepted === true && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-semibold bg-ticket-ivory text-ticket-charcoal/70 border border-ticket-beige">
                                Terms v{b.terms_version || '2026-11-v1'}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-5 py-4 whitespace-nowrap align-middle">
                          <div className="font-medium text-ticket-charcoal">{b.events?.event_name || 'Ticket Mahal Event'}</div>
                          <div className="text-[11px] text-ticket-charcoal/50">
                            Event: {formatGstDate(b.events?.event_date || b.event_date)} · {b.showtime || '07:30 PM'}
                          </div>
                        </td>
                        <td className="px-5 py-4 whitespace-nowrap align-middle font-mono">
                          <div className="font-bold text-ticket-charcoal">{b.ticket_quantity || b.quantity || 1} Ticket(s)</div>
                          <div className="text-[11px] text-ticket-charcoal/55 truncate max-w-[140px]">
                            {Array.isArray(b.seats) ? b.seats.join(', ') : (b.seats || 'General Admission')}
                          </div>
                        </td>
                        <td className="px-5 py-4 text-right whitespace-nowrap align-middle font-mono text-[11px] text-ticket-charcoal/65">
                          <div>Sub: {formatAed(b.subtotal ?? b.total_amount)}</div>
                          <div>
                            Disc: {Number(b.discount_amount || 0) > 0 ? `-${formatAed(b.discount_amount)}` : formatAed(0)}
                            {Number(b.service_fee || 0) > 0 ? ` · Fee: ${formatAed(b.service_fee)}` : ''}
                          </div>
                          <div>VAT: {b.vat !== undefined && b.vat !== null ? formatAed(b.vat) : 'Historical'}</div>
                        </td>
                        <td className="px-5 py-4 text-sm font-bold text-ticket-burgundy font-mono text-right whitespace-nowrap align-middle">
                          {formatAed(b.total_amount ?? b.total_price ?? 0)}
                          <div className="text-[10px] font-normal text-ticket-charcoal/45 uppercase">
                            {b.payment_status || 'demo_paid'}
                          </div>
                        </td>
                        <td className="px-5 py-4 text-center whitespace-nowrap align-middle">
                          <span className={`inline-flex items-center px-3 py-1 rounded-full border text-[11px] font-semibold capitalize ${getStatusBadge(b.booking_status, b)}`}>
                            {b.booking_status || 'confirmed'}
                          </span>
                          {(b.confirmation_email_status || b.last_email_status) && (
                            <div className="text-[10px] font-mono text-ticket-charcoal/60 mt-1">
                              Email: {b.confirmation_email_delivery_status || b.last_email_delivery_status || b.confirmation_email_status || b.last_email_status}
                            </div>
                          )}
                          {b.refund_status && b.refund_status !== 'not_requested' && (
                            <div className="text-[10px] font-mono text-ticket-charcoal/60 mt-0.5">
                              Refund: {b.refund_status}
                            </div>
                          )}
                        </td>
                        <td className="px-5 py-4 text-ticket-charcoal/70 whitespace-nowrap align-middle font-mono text-[11px]">
                          {formatGstDateTime(b.purchased_at || b.confirmed_at || b.created_at)}
                        </td>
                        <td className="px-5 py-4 text-right whitespace-nowrap align-middle">
                          <button
                            onClick={() => navigate(`/admin/bookings/${b.booking_number}`)}
                            className="p-2 border border-ticket-beige hover:border-ticket-burgundy hover:text-ticket-burgundy text-ticket-charcoal/60 rounded-xl transition-all cursor-pointer inline-flex items-center justify-center"
                            title="Open Order Details"
                          >
                            <Eye size={16} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Pagination Footer */}
              {totalPages > 1 && (
                <div className="px-6 py-4 border-t border-ticket-beige/40 flex items-center justify-between text-xs text-ticket-charcoal/70">
                  <span>
                    Page <strong>{safePage}</strong> of <strong>{totalPages}</strong> ({filteredBookings.length} total)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      className="px-3 py-1.5 rounded-xl border border-ticket-beige disabled:opacity-40 flex items-center gap-1"
                    >
                      <ChevronLeft size={14} /> Prev
                    </button>
                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      className="px-3 py-1.5 rounded-xl border border-ticket-beige disabled:opacity-40 flex items-center gap-1"
                    >
                      Next <ChevronRight size={14} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default AdminBookings;

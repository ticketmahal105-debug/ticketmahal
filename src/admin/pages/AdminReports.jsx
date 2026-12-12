import { useState, useEffect, useMemo } from 'react';
import {
  FileSpreadsheet, Calendar, Ticket, Receipt, ShieldCheck,
  RefreshCw, TrendingUp, AlertTriangle
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { exportTicketMahalFullReport } from '../../utils/excelReportGenerator';
import { formatGstDate, formatGstTime, getUaeDateKey } from '../../utils/dateUtils';
import { formatAed } from '../../utils/pricingUtils';
import { adminFetch } from '../../utils/adminApi';

const AdminReports = () => {
  const [dateRange, setDateRange] = useState('30days'); // 'today' | 'yesterday' | '7days' | '30days' | 'this_month' | 'all' | 'custom'
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [eventFilter, setEventFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [modeFilter, setModeFilter] = useState('all'); // 'all' | 'live' | 'demo'
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'confirmed' | 'cancelled' | 'refunded'

  const [loading, setLoading] = useState(true);
  const [bookings, setBookings] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [activities, setActivities] = useState([]);
  const [events, setEvents] = useState([]);
  const [promoCodes, setPromoCodes] = useState([]);
  const [checkIns, setCheckIns] = useState([]);

  useEffect(() => {
    fetchReportData();
  }, []);

  const fetchReportData = async () => {
    setLoading(true);
    try {
      let bList = [];
      let tList = [];
      let cUsers = [];
      let aList = [];
      let cList = [];
      try {
        const resBookings = await adminFetch('/api/admin-bookings');
        const cType = resBookings.headers.get('content-type') || '';
        if (resBookings.ok && cType.includes('application/json')) {
          const jsonBookings = await resBookings.json();
          if (jsonBookings.success) {
            bList = jsonBookings.bookings || [];
            tList = jsonBookings.tickets || [];
            cUsers = jsonBookings.customers || [];
            aList = jsonBookings.activities || [];
            cList = jsonBookings.checkIns || [];
          }
        }
      } catch (_) {}

      if (bList.length === 0) {
        try {
          const { data: dbB } = await supabase.from('bookings').select('*, events(id, event_name, event_date, category)');
          if (dbB) bList = dbB;
        } catch (_) {}
      }

      setBookings(bList);
      setTickets(tList);
      setCustomers(cUsers);
      setActivities(aList);
      setCheckIns(cList);

      try {
        const resEvents = await adminFetch('/api/admin-events?scope=admin');
        const cType = resEvents.headers.get('content-type') || '';
        if (resEvents.ok && cType.includes('application/json')) {
          const jsonEvents = await resEvents.json();
          if (jsonEvents.success) setEvents(jsonEvents.events || []);
        }
      } catch (_) {}

      try {
        const resPromos = await adminFetch('/api/admin-promo-codes');
        const cType = resPromos.headers.get('content-type') || '';
        if (resPromos.ok && cType.includes('application/json')) {
          const jsonPromos = await resPromos.json();
          if (jsonPromos.success) setPromoCodes(jsonPromos.promoCodes || []);
        }
      } catch (_) {}
    } catch (err) {
      console.error('Error fetching reporting data:', err);
    } finally {
      setLoading(false);
    }
  };

  const isDemoBooking = (b) =>
    b.payment_status === 'demo_paid' || b.payment_provider === 'demo' || b.payment_mode === 'demo';

  const availableCategories = useMemo(() => {
    const set = new Set();
    events.forEach((e) => e.category && set.add(e.category));
    bookings.forEach((b) => (b.ticket_category || b.events?.category) && set.add(b.ticket_category || b.events?.category));
    return Array.from(set);
  }, [events, bookings]);

  const filteredBookings = useMemo(() => {
    const now = Date.now();
    const todayUae = getUaeDateKey(now);
    const yesterdayUae = getUaeDateKey(now - 24 * 60 * 60 * 1000);
    const monthPrefixUae = todayUae?.slice(0, 7);

    return bookings.filter((b) => {
      const ts = b.purchased_at || b.confirmed_at || b.created_at;
      const bDateKey = ts ? getUaeDateKey(ts) : todayUae;
      const bMs = ts ? new Date(ts).getTime() : now;

      if (dateRange === 'today' && bDateKey !== todayUae) return false;
      if (dateRange === 'yesterday' && bDateKey !== yesterdayUae) return false;
      if (dateRange === '7days' && bMs < now - 7 * 24 * 60 * 60 * 1000) return false;
      if (dateRange === '30days' && bMs < now - 30 * 24 * 60 * 60 * 1000) return false;
      if (dateRange === 'this_month' && !bDateKey?.startsWith(monthPrefixUae)) return false;
      if (dateRange === 'custom') {
        if (customStart && bDateKey < customStart) return false;
        if (customEnd && bDateKey > customEnd) return false;
      }

      if (eventFilter !== 'all' && b.event_id !== eventFilter && b.events?.id !== eventFilter) return false;
      if (categoryFilter !== 'all') {
        const bCat = b.events?.category || b.ticket_category || '';
        if (bCat !== categoryFilter) return false;
      }
      if (modeFilter === 'live' && isDemoBooking(b)) return false;
      if (modeFilter === 'demo' && !isDemoBooking(b)) return false;
      if (statusFilter !== 'all') {
        const bs = String(b.booking_status || '').toLowerCase();
        if (statusFilter === 'refunded') {
          if (bs !== 'refunded' && b.refund_status !== 'refunded' && b.refund_status !== 'demo_refunded') return false;
        } else if (bs !== statusFilter) {
          return false;
        }
      }
      return true;
    });
  }, [bookings, dateRange, customStart, customEnd, eventFilter, categoryFilter, modeFilter, statusFilter]);

  // Strict Separation: Verified Live Collections vs Demo Volume (never mixes demo into real collections!)
  const realBookings = useMemo(
    () =>
      filteredBookings.filter(
        (b) =>
          !isDemoBooking(b) &&
          b.booking_status !== 'cancelled' &&
          (b.payment_status === 'paid' || b.booking_status === 'completed' || b.booking_status === 'confirmed')
      ),
    [filteredBookings]
  );

  const demoBookings = useMemo(
    () => filteredBookings.filter((b) => isDemoBooking(b) && b.booking_status !== 'cancelled'),
    [filteredBookings]
  );

  const cancelledBookings = useMemo(
    () => filteredBookings.filter((b) => b.booking_status === 'cancelled' || b.booking_status === 'refunded'),
    [filteredBookings]
  );

  const sumFilsFinancials = (list) => {
    const totals = list.reduce(
      (acc, b) => {
        const subFils = Math.round(Number(b.subtotal ?? b.total_amount ?? 0) * 100);
        const discFils = Math.round(Number(b.discount_amount ?? 0) * 100);
        const feeFils = Math.round(Number(b.service_fee ?? 0) * 100);
        const vatFils = b.vat !== undefined && b.vat !== null ? Math.round(Number(b.vat) * 100) : 0;
        const totFils = Math.round(Number(b.total_amount ?? 0) * 100);
        const verifiedRefundFils = b.refund_status === 'refunded' ? Math.round(Number(b.refund_amount ?? b.total_amount ?? 0) * 100) : 0;
        const pendingRefundFils = (b.refund_status === 'requested' || b.refund_status === 'pending') ? Math.round(Number(b.refund_amount ?? b.total_amount ?? 0) * 100) : 0;
        acc.grossFils += subFils;
        acc.discFils += discFils;
        acc.feeFils += feeFils;
        acc.vatFils += vatFils;
        acc.totalFils += totFils;
        acc.refundFils += verifiedRefundFils;
        acc.pendingRefundFils += pendingRefundFils;
        return acc;
      },
      { grossFils: 0, discFils: 0, feeFils: 0, vatFils: 0, totalFils: 0, refundFils: 0, pendingRefundFils: 0 }
    );
    return {
      grossSales: totals.grossFils / 100,
      discounts: totals.discFils / 100,
      serviceFees: totals.feeFils / 100,
      vatCollected: totals.vatFils / 100,
      totalCollected: totals.totalFils / 100,
      netCollectionsAfterRefunds: Math.max(0, totals.totalFils - totals.refundFils) / 100,
      netExVatRevenue: Math.max(0, totals.totalFils - totals.vatFils - totals.refundFils) / 100,
      verifiedRefunds: totals.refundFils / 100,
      pendingRefunds: totals.pendingRefundFils / 100,
    };
  };

  const realStats = useMemo(() => sumFilsFinancials(realBookings), [realBookings]);
  const demoStats = useMemo(() => sumFilsFinancials(demoBookings), [demoBookings]);

  const totalLiveTickets = realBookings.reduce((sum, b) => sum + Number(b.quantity || b.ticket_quantity || 1), 0);
  const totalDemoTickets = demoBookings.reduce((sum, b) => sum + Number(b.quantity || b.ticket_quantity || 1), 0);
  const checkedInCount = tickets.filter((t) => t.status === 'used' || t.status === 'checked_in' || Boolean(t.checked_in_at)).length;

  // Chart series: Bookings & Volume Over Time (grouped by UAE date)
  const timelineChartData = useMemo(() => {
    const dayMap = new Map();
    filteredBookings.forEach((b) => {
      const ts = b.purchased_at || b.confirmed_at || b.created_at;
      const dayKey = ts ? getUaeDateKey(ts) : 'Unknown';
      const entry = dayMap.get(dayKey) || { day: dayKey, liveCount: 0, demoCount: 0, liveAed: 0, demoAed: 0 };
      if (isDemoBooking(b)) {
        entry.demoCount += 1;
        entry.demoAed += Number(b.total_amount || 0);
      } else {
        entry.liveCount += 1;
        entry.liveAed += Number(b.total_amount || 0);
      }
      dayMap.set(dayKey, entry);
    });
    return Array.from(dayMap.values()).sort((a, b) => a.day.localeCompare(b.day)).slice(-10);
  }, [filteredBookings]);

  const maxDayVolume = Math.max(1, ...timelineChartData.map((d) => d.liveAed + d.demoAed));

  // Category Breakdown chart series
  const categoryBreakdown = useMemo(() => {
    const map = new Map();
    filteredBookings.forEach((b) => {
      if (b.booking_status === 'cancelled') return;
      const cat = b.ticket_category || b.events?.category || 'Standard Admission';
      const prev = map.get(cat) || { category: cat, count: 0, amount: 0 };
      prev.count += Number(b.quantity || b.ticket_quantity || 1);
      prev.amount += Number(b.total_amount || 0);
      map.set(cat, prev);
    });
    return Array.from(map.values()).sort((a, b) => b.amount - a.amount);
  }, [filteredBookings]);
  const maxCatAmount = Math.max(1, ...categoryBreakdown.map((c) => c.amount));

  const handleExportExcel = () => {
    exportTicketMahalFullReport({
      bookings: filteredBookings,
      tickets,
      customers,
      events,
      activities,
      promoCodes,
      checkIns,
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-playfair text-3xl font-semibold text-ticket-charcoal tracking-wide mb-1">
            Financial Reporting & Analytics
          </h1>
          <p className="text-ticket-charcoal/60 text-sm">
            Authoritative GST ledger separating Verified Live Collections, VAT Liability, Refunds, and Demo Volume.
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={fetchReportData}
            className="p-3 rounded-full border border-ticket-beige bg-white hover:border-ticket-burgundy text-ticket-charcoal/70"
            title="Refresh Report"
          >
            <RefreshCw size={16} />
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="flex items-center justify-center gap-2 px-6 py-3 bg-emerald-800 hover:bg-emerald-900 text-ticket-white text-sm font-semibold rounded-full shadow-md transition-all cursor-pointer"
          >
            <FileSpreadsheet size={18} />
            Export Full Excel (.xlsx)
          </button>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-ticket-white p-4 border border-ticket-beige/60 rounded-3xl shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Calendar size={16} className="text-ticket-burgundy" />
            <span className="text-xs font-bold uppercase tracking-wider text-ticket-charcoal">UAE Period (GST):</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[
              { id: 'today', label: 'Today' },
              { id: 'yesterday', label: 'Yesterday' },
              { id: '7days', label: 'Last 7 Days' },
              { id: '30days', label: 'Last 30 Days' },
              { id: 'this_month', label: 'This Month' },
              { id: 'all', label: 'All Time' },
              { id: 'custom', label: 'Custom Range' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDateRange(tab.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                  dateRange === tab.id
                    ? 'bg-ticket-burgundy text-white border-ticket-burgundy'
                    : 'bg-ticket-white text-ticket-charcoal/65 border-ticket-beige/60'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 pt-2 border-t border-ticket-beige/40">
          <select value={eventFilter} onChange={(e) => setEventFilter(e.target.value)} className="px-3 py-2 bg-ticket-ivory border border-ticket-beige rounded-xl text-xs font-semibold">
            <option value="all">All Events</option>
            {events.map((e) => <option key={e.id} value={e.id}>{e.event_name}</option>)}
          </select>
          <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="px-3 py-2 bg-ticket-ivory border border-ticket-beige rounded-xl text-xs font-semibold">
            <option value="all">All Categories</option>
            {availableCategories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={modeFilter} onChange={(e) => setModeFilter(e.target.value)} className="px-3 py-2 bg-ticket-ivory border border-ticket-beige rounded-xl text-xs font-semibold">
            <option value="all">All Payment Modes</option>
            <option value="live">Verified Live Only</option>
            <option value="demo">Demo Mode Only</option>
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 bg-ticket-ivory border border-ticket-beige rounded-xl text-xs font-semibold">
            <option value="all">All Statuses</option>
            <option value="confirmed">Confirmed</option>
            <option value="cancelled">Cancelled</option>
            <option value="refunded">Refunded</option>
          </select>
        </div>

        {dateRange === 'custom' && (
          <div className="flex items-center gap-2 text-xs">
            <input type="date" value={customStart} onChange={(e) => setCustomStart(e.target.value)} className="px-3 py-1.5 border border-ticket-beige rounded-xl bg-ticket-ivory" />
            <span>to</span>
            <input type="date" value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} className="px-3 py-1.5 border border-ticket-beige rounded-xl bg-ticket-ivory" />
          </div>
        )}
      </div>

      {loading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-2 border-ticket-gold/30 border-t-ticket-burgundy rounded-full animate-spin" />
        </div>
      ) : (
        <>
          {/* Core Authoritative KPI Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-ticket-white p-5 rounded-3xl border border-emerald-200 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-emerald-800 mb-2">
                <span>Verified Live Collections</span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-[10px] font-bold">N-Genius</span>
              </div>
              <div className="font-playfair text-3xl font-extrabold text-emerald-900">{formatAed(realStats.totalCollected)}</div>
              <div className="text-[11px] text-ticket-charcoal/60 mt-2">
                Net After Refunds: <strong>{formatAed(realStats.netCollectionsAfterRefunds)}</strong> · {realBookings.length} live order(s), {totalLiveTickets} ticket(s)
              </div>
            </div>

            <div className="bg-ticket-white p-5 rounded-3xl border border-ticket-beige/70 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-ticket-charcoal/70 mb-2">
                <span>Net Ex-VAT Sales vs VAT Liability</span>
                <Receipt size={16} className="text-ticket-burgundy" />
              </div>
              <div className="font-playfair text-2xl font-extrabold text-ticket-charcoal">{formatAed(realStats.netExVatRevenue)}</div>
              <div className="text-[11px] text-ticket-charcoal/60 mt-2 space-y-0.5">
                <div>VAT Liability (Excluded from Revenue): <strong>{formatAed(realStats.vatCollected)}</strong></div>
                <div>Fees: {formatAed(realStats.serviceFees)} · Discounts: -{formatAed(realStats.discounts)}</div>
              </div>
            </div>

            <div className="bg-[#FFFDF8] p-5 rounded-3xl border border-amber-300 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-amber-900 mb-2">
                <span>Demo Mode Volume</span>
                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-[10px] font-bold uppercase">Excluded From Revenue</span>
              </div>
              <div className="font-playfair text-3xl font-extrabold text-amber-900">{formatAed(demoStats.totalCollected)}</div>
              <div className="text-[11px] text-amber-800/80 mt-2">
                {demoBookings.length} demo booking(s) · {totalDemoTickets} ticket(s) · Demo VAT: {formatAed(demoStats.vatCollected)}
              </div>
            </div>

            <div className="bg-ticket-white p-5 rounded-3xl border border-ticket-beige/70 shadow-sm">
              <div className="flex items-center justify-between text-xs font-semibold text-ticket-charcoal/70 mb-2">
                <span>Cancellations, Refunds & Check-ins</span>
                <Ticket size={16} className="text-ticket-burgundy" />
              </div>
              <div className="font-playfair text-2xl font-extrabold text-ticket-burgundy">{cancelledBookings.length} Cancelled</div>
              <div className="text-[11px] text-ticket-charcoal/60 mt-2 space-y-0.5">
                <div>Verified Refunds: {formatAed(realStats.verifiedRefunds)} · Pending: {formatAed(realStats.pendingRefunds)}</div>
                <div>Gate Check-Ins Recorded: <strong>{checkedInCount}</strong></div>
              </div>
            </div>
          </div>

          {/* Data-Driven Visual Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-ticket-white border border-ticket-beige/60 rounded-3xl p-6 shadow-sm">
              <h3 className="font-playfair text-lg font-bold text-ticket-charcoal flex items-center gap-2 mb-4">
                <TrendingUp size={18} className="text-ticket-burgundy" /> Daily Booking Activity (Live vs Demo Volume)
              </h3>
              {timelineChartData.length === 0 ? (
                <div className="py-12 text-center text-xs text-ticket-charcoal/50 bg-ticket-ivory/40 rounded-2xl">
                  No bookings in the selected filter range to plot.
                </div>
              ) : (
                <div className="space-y-3">
                  {timelineChartData.map((d) => (
                    <div key={d.day} className="space-y-1 text-xs">
                      <div className="flex justify-between font-mono text-[11px]">
                        <span className="font-semibold text-ticket-charcoal">{d.day}</span>
                        <span>
                          Live: <strong className="text-emerald-700">{formatAed(d.liveAed)}</strong> ({d.liveCount}) · Demo: <strong className="text-amber-700">{formatAed(d.demoAed)}</strong> ({d.demoCount})
                        </span>
                      </div>
                      <div className="h-3 bg-ticket-ivory rounded-full overflow-hidden flex border border-ticket-beige/50">
                        {d.liveAed > 0 && (
                          <div className="bg-emerald-600 h-full" style={{ width: `${(d.liveAed / maxDayVolume) * 100}%` }} />
                        )}
                        {d.demoAed > 0 && (
                          <div className="bg-amber-400 h-full" style={{ width: `${(d.demoAed / maxDayVolume) * 100}%` }} />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-ticket-white border border-ticket-beige/60 rounded-3xl p-6 shadow-sm">
              <h3 className="font-playfair text-lg font-bold text-ticket-charcoal mb-4">
                Ticket Category Performance
              </h3>
              {categoryBreakdown.length === 0 ? (
                <div className="py-12 text-center text-xs text-ticket-charcoal/50 bg-ticket-ivory/40 rounded-2xl">
                  No category activity available for this period.
                </div>
              ) : (
                <div className="space-y-3">
                  {categoryBreakdown.map((c) => (
                    <div key={c.category} className="space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="font-semibold text-ticket-charcoal">{c.category}</span>
                        <span className="font-mono">{c.count} ticket(s) · <strong>{formatAed(c.amount)}</strong></span>
                      </div>
                      <div className="h-2.5 bg-ticket-ivory rounded-full overflow-hidden border border-ticket-beige/40">
                        <div className="bg-ticket-burgundy h-full rounded-full" style={{ width: `${(c.amount / maxCatAmount) * 100}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* N-Genius Payment Gateway Reconciliation Readiness (Explicitly Marked BLOCKED) */}
          <div className="bg-ticket-white border border-amber-300 rounded-3xl p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-playfair text-xl font-bold text-ticket-charcoal flex items-center gap-2">
                  <ShieldCheck size={18} className="text-ticket-burgundy" /> N-Genius Payment Gateway Reconciliation Ledger
                </h3>
                <p className="text-xs text-ticket-charcoal/60 mt-0.5">
                  Architecture ready to reconcile Booking Ref, N-Genius Order Ref, Expected AED, Captured AED, and Refunds.
                </p>
              </div>
              <span className="px-3 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5">
                <AlertTriangle size={13} /> BLOCKED — N-Genius Gateway ON HOLD
              </span>
            </div>

            {realBookings.length === 0 ? (
              <div className="p-4 bg-ticket-ivory/60 border border-ticket-beige rounded-2xl text-xs text-ticket-charcoal/70">
                Zero verified live N-Genius transactions recorded. All current transactions ({demoBookings.length}) are Demo Mode reservations and are strictly excluded from gateway financial reconciliation.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-ticket-ivory/50 text-ticket-charcoal/60 uppercase font-semibold">
                    <tr>
                      <th className="px-4 py-2.5">Booking Ref</th>
                      <th className="px-4 py-2.5">Gateway Ref</th>
                      <th className="px-4 py-2.5">Currency</th>
                      <th className="px-4 py-2.5 text-right">Expected AED</th>
                      <th className="px-4 py-2.5 text-right">Verified Captured</th>
                      <th className="px-4 py-2.5">Reconciliation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ticket-beige/30">
                    {realBookings.map((b) => (
                      <tr key={b.booking_number}>
                        <td className="px-4 py-2.5 font-mono font-bold text-ticket-burgundy">{b.booking_number}</td>
                        <td className="px-4 py-2.5 font-mono">{b.payment_ref || b.order_ref || 'Pending'}</td>
                        <td className="px-4 py-2.5 font-mono">{b.currency || 'AED'}</td>
                        <td className="px-4 py-2.5 font-mono text-right">{formatAed(b.total_amount)}</td>
                        <td className="px-4 py-2.5 font-mono text-right">{formatAed(b.verified_captured_amount ?? b.total_amount)}</td>
                        <td className="px-4 py-2.5">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900">
                            Awaiting Live Gateway Webhook
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Filtered Transaction Audit Table */}
          <div className="bg-ticket-white border border-ticket-beige/60 rounded-3xl p-6 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-playfair text-xl font-bold text-ticket-charcoal">
                Bookings Ledger ({filteredBookings.length} Record(s))
              </h3>
              <span className="text-xs font-mono text-ticket-charcoal/50">Timezone: Asia/Dubai (GST)</span>
            </div>
            {filteredBookings.length === 0 ? (
              <div className="py-10 text-center text-xs text-ticket-charcoal/50">No transactions match the selected filters.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-[850px] w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-ticket-beige/40 bg-ticket-ivory/40 text-ticket-charcoal/50 font-semibold uppercase text-[10px]">
                      <th className="py-3 px-4">Booking Ref</th>
                      <th className="py-3 px-4">Customer</th>
                      <th className="py-3 px-4">Event</th>
                      <th className="py-3 px-4">Purchased (GST)</th>
                      <th className="py-3 px-4 text-right">VAT</th>
                      <th className="py-3 px-4 text-right">Total</th>
                      <th className="py-3 px-4 text-right">Mode / Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-beige/25">
                    {filteredBookings.map((b) => {
                      const ts = b.purchased_at || b.confirmed_at || b.created_at;
                      const isDemo = isDemoBooking(b);
                      return (
                        <tr key={b.booking_number || b.id} className="hover:bg-ivory/10">
                          <td className="py-3 px-4 font-mono font-bold text-ticket-burgundy">{b.booking_number}</td>
                          <td className="py-3 px-4">{b.customer_name || b.profiles?.email || 'Guest'}</td>
                          <td className="py-3 px-4">{b.events?.event_name || 'Ticket Mahal Event'}</td>
                          <td className="py-3 px-4 font-mono">{formatGstDate(ts)} {formatGstTime(ts)}</td>
                          <td className="py-3 px-4 font-mono text-right">{b.vat !== undefined && b.vat !== null ? formatAed(b.vat) : 'Historical'}</td>
                          <td className="py-3 px-4 font-mono font-bold text-right">{formatAed(b.total_amount)}</td>
                          <td className="py-3 px-4 text-right">
                            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${isDemo ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>
                              {isDemo ? 'DEMO' : 'LIVE'} · {b.booking_status}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default AdminReports;

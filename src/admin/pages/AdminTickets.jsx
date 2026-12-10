import { useState, useEffect } from 'react';
import { Search, CheckCircle2, XCircle } from 'lucide-react';
import { getAllTicketsAdmin } from '../../services/ticketsService';
import { formatGstDateTime } from '../../utils/dateUtils';
import { adminFetch } from '../../utils/adminApi';
import { useAuth } from '../../hooks/useAuth';
import { hasPermission } from '../../utils/rbacUtils';

const AdminTickets = () => {
  const { staffProfile } = useAuth();
  const canScan = hasPermission(staffProfile, 'scan_tickets');
  const canReverse = hasPermission(staffProfile, 'reverse_checkin');
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  useEffect(() => {
    fetchTickets();
  }, []);

  const fetchTickets = async () => {
    setLoading(true);
    const { data, error } = await getAllTicketsAdmin();
    if (!error) {
      setTickets(data || []);
    }
    setLoading(false);
  };

  const handleToggleUsed = async (ticket) => {
    const isCurrentlyUsed = ticket.status === 'used' || ticket.status === 'checked_in';
    if (isCurrentlyUsed && !canReverse) {
      alert('Only authorized Owner / Super Admin staff can reverse a check-in.');
      return;
    }
    if (!isCurrentlyUsed && !canScan) {
      alert('You do not have permission to check in tickets.');
      return;
    }

    let reason = '';
    if (isCurrentlyUsed) {
      const promptRes = window.prompt(`Reverse check-in for ${ticket.ticket_number || ticket.id}? Enter mandatory audit reason:`);
      if (!promptRes || !promptRes.trim()) return;
      reason = promptRes.trim();
    } else if (!window.confirm(`Check in ticket ${ticket.ticket_number || ticket.id}?`)) {
      return;
    }

    const action = isCurrentlyUsed ? 'reverse_checkin' : 'check_in';
    const newStatus = isCurrentlyUsed ? 'valid' : 'used';
    const usedAt = isCurrentlyUsed ? null : new Date().toISOString();

    try {
      const res = await adminFetch('/api/admin-bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticket_number: ticket.ticket_number || ticket.id,
          action,
          ...(reason ? { reason } : {}),
        })
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to update ticket status.');
      }

      setTickets(prev => prev.map(t => 
        (t.ticket_number === ticket.ticket_number || t.id === ticket.id) 
          ? { ...t, status: newStatus, used_at: usedAt, checked_in_at: usedAt } 
          : t
      ));
    } catch (err) {
      alert(err.message || 'Error updating ticket check-in.');
    }
  };

  const filteredTickets = tickets.filter((t) => {
    const ticketNum = (t.ticket_number || '').toLowerCase();
    const bookingNum = (t.booking_id || '').toLowerCase(); // Note: booking_id might be a UUID, but booking_number can also be joined if available.
    const custName = `${t.profiles?.first_name || ''} ${t.profiles?.last_name || ''}`.toLowerCase();
    const eventName = (t.events?.event_name || '').toLowerCase();

    const query = search.toLowerCase();
    const matchesSearch = ticketNum.includes(query) || 
                          bookingNum.includes(query) || 
                          custName.includes(query) || 
                          eventName.includes(query);

    const matchesStatus = statusFilter === 'all' ? true : t.status?.toLowerCase() === statusFilter.toLowerCase();

    return matchesSearch && matchesStatus;
  });

  const getStatusBadge = (status) => {
    switch (status?.toLowerCase()) {
      case 'active':
        return 'bg-green-50 text-green-700 border-green-200';
      case 'used':
        return 'bg-ticket-cream text-gray-700 border-gray-300';
      case 'cancelled':
        return 'bg-red-50 text-red-700 border-red-200';
      case 'expired':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      default:
        return 'bg-beige/20 text-ticket-charcoal/60 border-ticket-beige/40';
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-playfair text-3xl font-semibold text-ticket-charcoal tracking-wide mb-1">Tickets Inventory</h1>
        <p className="text-ticket-charcoal/60 text-sm">Monitor all individual issued tickets, check-in states, and validation logs.</p>
      </div>

      {/* Filter panel */}
      <div className="flex flex-col md:flex-row gap-4 justify-between items-center bg-ticket-white p-4 border border-ticket-beige/60 rounded-3xl shadow-sm">
        <div className="relative w-full md:max-w-md">
          <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-ticket-charcoal/40" />
          <input
            type="text"
            placeholder="Search ticket #, customer, event..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-11 pr-4 py-2.5 bg-ticket-ivory border border-ticket-beige/60 rounded-full text-sm outline-none focus:border-ticket-gold focus:bg-white transition-all placeholder:text-ticket-charcoal/30 text-ticket-charcoal"
          />
        </div>
        <div className="flex gap-2 w-full md:w-auto overflow-x-auto py-1">
          {['all', 'active', 'used', 'cancelled', 'expired'].map((status) => (
            <button
              key={status}
              onClick={() => setStatusFilter(status)}
              className={`px-4 py-2 rounded-full text-xs font-medium border capitalize whitespace-nowrap transition-all ${
                statusFilter === status
                  ? 'bg-ticket-burgundy/10 text-ticket-burgundy border-ticket-gold/30'
                  : 'bg-ticket-white text-ticket-charcoal/60 border-ticket-beige/60 hover:bg-ivory'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {/* Data Table */}
      {loading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-2 border-ticket-gold/30 border-t-ticket-burgundy rounded-full animate-spin" />
        </div>
      ) : filteredTickets.length === 0 ? (
        <div className="text-center py-20 bg-ticket-white border border-ticket-beige/60 rounded-3xl shadow-sm">
          <p className="text-ticket-charcoal/60 text-sm">No tickets found.</p>
        </div>
      ) : (
        <div className="bg-ticket-white border border-ticket-beige/60 rounded-3xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-[1100px] w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-ticket-beige/40 bg-ticket-ivory/30 text-ticket-charcoal/50 text-xs font-semibold uppercase tracking-wider">
                  <th className="px-4 py-4 whitespace-nowrap">Ticket ID</th>
                  <th className="px-4 py-4 whitespace-nowrap">Booking Ref</th>
                  <th className="px-4 py-4 whitespace-nowrap">Event</th>
                  <th className="px-4 py-4 whitespace-nowrap">Customer</th>
                  <th className="px-4 py-4 whitespace-nowrap">Seat / Tier</th>
                  <th className="px-4 py-4 whitespace-nowrap text-center">Status</th>
                  <th className="px-4 py-4 whitespace-nowrap">Issued At</th>
                  <th className="px-4 py-4 whitespace-nowrap">Purchased At</th>
                  <th className="px-4 py-4 whitespace-nowrap">Check-In</th>
                  <th className="px-4 py-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-beige/25">
                {filteredTickets.map((t) => (
                  <tr key={t.id} className="hover:bg-ivory/10 transition-colors">
                    <td className="px-4 py-4 font-semibold text-ticket-charcoal text-xs font-mono whitespace-nowrap align-middle">
                      {t.ticket_number}
                    </td>
                    <td className="px-4 py-4 text-xs font-mono text-ticket-burgundy font-semibold whitespace-nowrap align-middle">
                      {t.booking_reference || t.bookings?.booking_number || '—'}
                    </td>
                    <td className="px-4 py-4 text-xs text-ticket-charcoal/80 font-playfair font-semibold whitespace-nowrap align-middle">
                      {t.events?.event_name}
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap align-middle">
                      <div className="text-xs font-medium text-ticket-charcoal">
                        {t.bookings?.customer_name || `${t.profiles?.first_name || ''} ${t.profiles?.last_name || ''}`.trim() || 'Valued Guest'}
                      </div>
                      <div className="text-[11px] text-ticket-charcoal/50">{t.bookings?.customer_email || t.profiles?.email}</div>
                    </td>
                    <td className="px-4 py-4 text-xs whitespace-nowrap align-middle">
                      <span className="font-semibold text-ticket-burgundy block">
                        {t.ticket_type || 'General'}
                      </span>
                      <span className="text-ticket-charcoal/60 text-[11px]">
                        Seat: {t.seat || 'General Admission'}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-xs font-semibold text-center whitespace-nowrap align-middle">
                      <span className={`inline-flex items-center justify-center px-2.5 py-0.5 rounded-full border text-[11px] font-semibold whitespace-nowrap shadow-2xs ${getStatusBadge(t.status)}`}>
                        {t.status}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-xs text-ticket-charcoal/70 font-mono whitespace-nowrap align-middle">
                      {formatGstDateTime(t.created_at)}
                    </td>
                    <td className="px-4 py-4 text-xs text-ticket-charcoal/70 font-mono whitespace-nowrap align-middle">
                      {formatGstDateTime(t.purchased_at || t.bookings?.purchased_at || t.bookings?.confirmed_at || t.bookings?.created_at || t.created_at)}
                    </td>
                    <td className="px-4 py-4 text-xs font-mono text-ticket-charcoal/50 whitespace-nowrap align-middle">
                      {t.checked_in_at || t.used_at ? formatGstDateTime(t.checked_in_at || t.used_at) : '—'}
                    </td>
                    <td className="px-4 py-4 text-right whitespace-nowrap align-middle">
                      <div className="flex items-center justify-end gap-2">
                        <a
                          href={`/view-ticket/${t.ticket_number}`}
                          target="_blank"
                          rel="noreferrer"
                          className="px-2.5 py-1 text-[11px] font-semibold text-[#7A1F2B] border border-[#7A1F2B]/30 hover:bg-[#7A1F2B]/10 rounded-lg transition-colors inline-flex items-center"
                        >
                          View Pass
                        </a>
                        {t.status !== 'cancelled' && (
                          <button
                            onClick={() => handleToggleUsed(t)}
                            className={`p-1.5 border border-ticket-beige rounded-lg transition-all inline-flex items-center justify-center cursor-pointer ${
                              t.status === 'used'
                                ? 'hover:border-green-500 hover:text-green-500 text-green-600'
                                : 'hover:border-ticket-burgundy hover:text-ticket-burgundy text-ticket-charcoal/60'
                            }`}
                            title={t.status === 'used' ? 'Mark Active' : 'Mark Used / Check-in'}
                          >
                            {t.status === 'used' ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminTickets;

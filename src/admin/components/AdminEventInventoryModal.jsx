import { useState, useEffect, useCallback } from 'react';
import { X, Lock, Unlock, ShieldCheck, AlertCircle, RefreshCw } from 'lucide-react';
import { buildSeatRowsForEvent, formatAed } from '../../utils/pricingUtils';
import { adminFetch } from '../../utils/adminApi';
import { useAuth } from '../../hooks/useAuth';
import { hasPermission } from '../../utils/rbacUtils';

export default function AdminEventInventoryModal({ event, onClose, onUpdated }) {
  const { staffProfile } = useAuth();
  const canManageInv = hasPermission(staffProfile, 'manage_inventory');

  const [showtime, setShowtime] = useState(event?.start_time || '07:30 PM');
  const [loading, setLoading] = useState(true);
  const [mutatingSeat, setMutatingSeat] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [statusData, setStatusData] = useState({
    soldSeats: [],
    heldSeats: [],
    blockedSeats: [],
    availability: null,
    adminDetails: null,
  });

  const loadSeatInventory = useCallback(async () => {
    if (!event?.id) return;
    setLoading(true);
    setError(null);
    try {
      const res = await adminFetch('/api/seat-hold', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'get_seat_status',
          eventId: event.id,
          showtime,
          date: event.event_date || event.releaseDate,
          adminInspector: true,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to load seat inventory');
      }
      setStatusData({
        soldSeats: json.soldSeats || [],
        heldSeats: json.heldSeats || [],
        blockedSeats: json.adminDetails?.blockedSeats || json.blockedSeats || [],
        availability: json.availability || null,
        adminDetails: json.adminDetails || null,
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [event?.id, event?.event_date, event?.releaseDate, showtime]);

  useEffect(() => {
    loadSeatInventory();
  }, [loadSeatInventory]);

  const handleToggleBlockSeat = async (seatId, currentlyBlocked) => {
    if (!canManageInv) return;
    setMutatingSeat(seatId);
    setError(null);
    setNotice(null);
    try {
      const res = await adminFetch('/api/seat-hold', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'admin_block_seats',
          eventId: event.id,
          showtime,
          date: event.event_date || event.releaseDate,
          seats: [seatId],
          mode: currentlyBlocked ? 'unblock' : 'block',
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Unable to update seat block state');
      }
      setNotice(`Seat ${seatId} ${currentlyBlocked ? 'unblocked and released to availability' : 'blocked from public sales'}.`);
      await loadSeatInventory();
      onUpdated?.();
    } catch (err) {
      setError(err.message);
    } finally {
      setMutatingSeat(null);
    }
  };

  if (!event) return null;

  const inv = event.inventory_summary || {};
  const categories = statusData.availability?.categories || event.ticket_types || [];
  const isGa = (event.seating_mode || 'assigned') === 'general_admission';
  const rows = !isGa ? buildSeatRowsForEvent(event) : [];

  const blockedSet = new Set(statusData.blockedSeats || []);
  const heldSet = new Set(statusData.heldSeats || []);
  const checkedInSet = new Set(statusData.adminDetails?.checkedInSeats || []);
  const liveSoldSet = new Set(statusData.adminDetails?.soldLiveSeats || []);
  const demoSoldSet = new Set(statusData.adminDetails?.soldDemoSeats || []);
  const soldOnlySet = new Set(
    (statusData.soldSeats || []).filter((s) => !blockedSet.has(s))
  );

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-ticket-white border border-ticket-beige rounded-3xl max-w-4xl w-full shadow-2xl overflow-hidden my-auto">
        <div className="p-6 border-b border-ticket-beige/60 bg-ticket-ivory/50 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-playfair text-2xl font-bold text-ticket-charcoal">
              Inventory Reconciliation & Seat Inspector
            </h2>
            <p className="text-xs text-ticket-charcoal/60 mt-0.5">
              {event.event_name} &bull; Session: {showtime} &bull; Mode: {isGa ? 'General Admission' : 'Assigned Seating'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadSeatInventory}
              className="p-2 rounded-xl border border-ticket-beige hover:border-ticket-burgundy text-ticket-charcoal/70"
              title="Refresh Inventory"
            >
              <RefreshCw size={16} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl border border-ticket-beige hover:bg-red-50 text-ticket-charcoal/70"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-6 max-h-[80vh] overflow-y-auto">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs flex items-center gap-2">
              <AlertCircle size={16} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}
          {notice && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs flex items-center gap-2">
              <ShieldCheck size={16} className="shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {/* Authoritative Pool Formula Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 text-center">
            {[
              { label: 'Capacity', val: inv.totalCapacity ?? 0, tone: 'text-ticket-charcoal' },
              { label: 'Admin Blocked', val: blockedSet.size || inv.totalAdminBlocked || 0, tone: 'text-neutral-700' },
              { label: 'Live Sold', val: inv.totalConfirmedLive ?? 0, tone: 'text-emerald-700' },
              { label: 'Demo Sold', val: inv.totalConfirmedDemo ?? 0, tone: 'text-amber-700' },
              { label: 'Active Holds', val: inv.totalActiveHeld ?? 0, tone: 'text-amber-600' },
              { label: 'Available', val: statusData.availability?.totalRemaining ?? inv.totalRemaining ?? 0, tone: 'text-ticket-burgundy' },
              { label: 'Checked-In', val: inv.totalCheckedIn ?? 0, tone: 'text-sky-700' },
              { label: 'Cancelled', val: inv.totalCancelledTickets ?? 0, tone: 'text-red-600' },
            ].map((item) => (
              <div key={item.label} className="p-3 rounded-2xl bg-ticket-ivory/70 border border-ticket-beige/60">
                <span className="block text-[10px] uppercase tracking-wider font-bold text-ticket-charcoal/55">{item.label}</span>
                <span className={`font-mono text-lg font-extrabold ${item.tone}`}>{item.val}</span>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-ticket-charcoal/60 font-mono">
            Formula: Available = Configured Capacity - Admin Blocked - Confirmed Active Allocations (Live + Demo) - Active Reservations. Checked-in tickets remain inside Confirmed Active without double-subtraction.
          </p>

          {/* Per-Category Breakdown */}
          <div>
            <h3 className="font-playfair text-base font-bold text-ticket-charcoal mb-2">
              Ticket Category Inventory
            </h3>
            <div className="overflow-x-auto border border-ticket-beige/60 rounded-2xl">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-ticket-ivory/60 text-ticket-charcoal/60 uppercase font-semibold">
                  <tr>
                    <th className="px-4 py-2.5">Category</th>
                    <th className="px-4 py-2.5">Price</th>
                    <th className="px-4 py-2.5">Capacity</th>
                    <th className="px-4 py-2.5">Confirmed</th>
                    <th className="px-4 py-2.5">Blocked</th>
                    <th className="px-4 py-2.5">Active Holds</th>
                    <th className="px-4 py-2.5">Remaining</th>
                    <th className="px-4 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ticket-beige/30">
                  {categories.map((cat) => (
                    <tr key={cat.id || cat.name}>
                      <td className="px-4 py-2.5 font-semibold text-ticket-charcoal">{cat.name}</td>
                      <td className="px-4 py-2.5 font-mono">{formatAed(cat.price)}</td>
                      <td className="px-4 py-2.5 font-mono">{cat.capacity ?? 0}</td>
                      <td className="px-4 py-2.5 font-mono">{cat.confirmedSold ?? cat.sold_quantity ?? 0}</td>
                      <td className="px-4 py-2.5 font-mono">{cat.adminBlocked ?? cat.admin_blocked ?? 0}</td>
                      <td className="px-4 py-2.5 font-mono">{cat.activeHeld ?? 0}</td>
                      <td className="px-4 py-2.5 font-mono font-bold text-ticket-burgundy">{cat.remainingAvailable ?? cat.capacity}</td>
                      <td className="px-4 py-2.5">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          cat.permanentlySoldOut
                            ? 'bg-red-100 text-red-700'
                            : 'bg-emerald-100 text-emerald-700'
                        }`}>
                          {cat.permanentlySoldOut ? 'Sold Out' : 'Available'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Assigned Seating Map Inspector + Blocking Controls */}
          {!isGa && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-playfair text-base font-bold text-ticket-charcoal">
                  Assigned Seat Map & Admin Blocking
                </h3>
                <div className="flex items-center gap-2 text-xs">
                  <label className="font-semibold text-ticket-charcoal/60">Session:</label>
                  <input
                    type="text"
                    value={showtime}
                    onChange={(e) => setShowtime(e.target.value)}
                    className="px-2.5 py-1 border border-ticket-beige rounded-lg bg-ticket-ivory font-mono text-xs w-28"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-3 text-[11px]">
                <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-white border border-ticket-beige" /> Available (Click to Block)</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-amber-300 border border-amber-500" /> Active Hold</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-ticket-burgundy" /> Confirmed Customer Seat</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-sky-600" /> Checked-In</span>
                <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-neutral-700" /> Admin Blocked (Click to Unblock)</span>
              </div>

              {loading ? (
                <div className="py-10 flex justify-center">
                  <div className="w-6 h-6 border-2 border-ticket-gold/40 border-t-ticket-burgundy rounded-full animate-spin" />
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-ticket-ivory/50 border border-ticket-beige/60 overflow-x-auto space-y-2">
                  {rows.map((rowObj) => (
                    <div key={rowObj.row} className="flex items-center gap-2 min-w-max">
                      <span className="w-6 font-mono font-bold text-xs text-ticket-charcoal/60">{rowObj.row}</span>
                      <div className="flex gap-1.5">
                        {Array.from({ length: rowObj.count }, (_, idx) => {
                          const seatId = `${rowObj.row}${idx + 1}`;
                          const isBlocked = blockedSet.has(seatId);
                          const isCheckedIn = checkedInSet.has(seatId);
                          const isSold = soldOnlySet.has(seatId) || liveSoldSet.has(seatId) || demoSoldSet.has(seatId);
                          const isHeld = heldSet.has(seatId);
                          const canToggle = canManageInv && !isSold && !isCheckedIn && !isHeld;

                          let btnClass = 'bg-white border-ticket-beige text-ticket-charcoal hover:border-ticket-burgundy cursor-pointer';
                          if (isCheckedIn) {
                            btnClass = 'bg-sky-600 border-sky-700 text-white cursor-not-allowed';
                          } else if (isSold) {
                            btnClass = 'bg-ticket-burgundy border-[#601822] text-white cursor-not-allowed';
                          } else if (isBlocked) {
                            btnClass = 'bg-neutral-800 border-neutral-900 text-white hover:bg-neutral-700 cursor-pointer';
                          } else if (isHeld) {
                            btnClass = 'bg-amber-200 border-amber-400 text-amber-900 cursor-not-allowed';
                          }

                          return (
                            <button
                              key={seatId}
                              type="button"
                              disabled={!canToggle || mutatingSeat === seatId}
                              onClick={() => canToggle && handleToggleBlockSeat(seatId, isBlocked)}
                              title={
                                isCheckedIn
                                  ? `${seatId}: Checked-in (cannot release)`
                                  : isSold
                                    ? `${seatId}: Confirmed booking (use cancellation workflow to release)`
                                    : isHeld
                                      ? `${seatId}: Active customer cart hold`
                                      : isBlocked
                                        ? `${seatId}: Admin blocked (click to unblock)`
                                        : `${seatId}: Available (click to block)`
                              }
                              className={`w-8 h-8 rounded-lg border text-[10px] font-mono font-bold flex items-center justify-center transition-all ${btnClass}`}
                            >
                              {isBlocked ? <Lock size={11} /> : seatId}
                            </button>
                          );
                        })}
                      </div>
                      <span className="text-[10px] text-ticket-charcoal/50 ml-2">{rowObj.tier}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

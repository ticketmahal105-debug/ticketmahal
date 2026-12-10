import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Edit, Eye, EyeOff, Archive, Search, Calendar, MapPin, Copy, ExternalLink, AlertTriangle, Grid } from 'lucide-react';
import { getAdminEvents, setEventStatus, duplicateEvent, deleteEvent } from '../../services/eventsService';
import { formatGstDate, formatGstTime } from '../../utils/dateUtils';
import { useAuth } from '../../hooks/useAuth';
import { hasPermission } from '../../utils/rbacUtils';
import AdminEventInventoryModal from '../components/AdminEventInventoryModal';

const AdminEvents = () => {
  const navigate = useNavigate();
  const { staffProfile } = useAuth();
  const canCreate = hasPermission(staffProfile, 'create_event');
  const canEdit = hasPermission(staffProfile, 'edit_event');
  const canPublish = hasPermission(staffProfile, 'publish_event');
  const canManageInv = hasPermission(staffProfile, 'manage_inventory');

  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [inventoryModalEvent, setInventoryModalEvent] = useState(null);

  useEffect(() => {
    fetchEvents();
  }, []);

  const fetchEvents = async () => {
    setLoading(true);
    const { data, error } = await getAdminEvents({ adminScope: true });
    if (!error) {
      setEvents(data || []);
    }
    setLoading(false);
  };

  const handleToggleStatus = async (event) => {
    const newStatus = event.status === 'published' ? 'unpublished' : 'published';
    const res = await setEventStatus(event.id, newStatus);
    if (res.success) {
      setEvents(prev => prev.map(e => e.id === event.id ? { ...e, status: newStatus } : e));
    } else if (res.error) {
      alert(res.error);
    }
  };

  const handleDuplicate = async (event) => {
    try {
      const res = await duplicateEvent(event.id);
      if (res.success) {
        alert(`Event "${event.event_name}" duplicated successfully.`);
        fetchEvents();
      }
    } catch (err) {
      console.error('Error duplicating event:', err);
    }
  };

  const handleArchive = async (event) => {
    const confirmed = window.confirm(`Are you sure you want to archive "${event.event_name}"?`);
    if (!confirmed) return;

    const res = await deleteEvent(event.id);
    if (res.success) {
      if (res.message) alert(res.message);
      fetchEvents();
    }
  };

  const filteredEvents = events.filter(event => {
    const matchesSearch = event.event_name.toLowerCase().includes(search.toLowerCase()) || 
                          (event.city && event.city.toLowerCase().includes(search.toLowerCase()));
    const computedNorm = (event.computed_status || event.status || '').toLowerCase().replace(/\s+/g, '_');
    const matchesStatus = filterStatus === 'all'
      ? true
      : event.status === filterStatus || computedNorm === filterStatus;
    return matchesSearch && matchesStatus;
  });

  const getStatusStyle = (status) => {
    const norm = String(status || '').toLowerCase().replace(/\s+/g, '_');
    switch (norm) {
      case 'published':
      case 'sales_open':
        return 'bg-green-50 text-green-700 border-green-200';
      case 'upcoming':
      case 'draft':
        return 'bg-amber-50 text-amber-700 border-amber-200';
      case 'sold_out':
      case 'sales_closed':
      case 'cancelled':
        return 'bg-red-50 text-red-700 border-red-200';
      case 'completed':
        return 'bg-ticket-cream text-gray-700 border-ticket-beige';
      case 'archived':
        return 'bg-ticket-cream text-ticket-muted border-gray-300';
      default:
        return 'bg-beige/20 text-ticket-charcoal/60 border-ticket-beige/40';
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-playfair text-3xl font-semibold text-ticket-charcoal tracking-wide mb-1">Events Management</h1>
          <p className="text-ticket-charcoal/60 text-sm">Create, publish, edit, and monitor your event listings.</p>
        </div>
        {canCreate && (
          <button
            onClick={() => navigate('/admin/events/new')}
            className="flex items-center justify-center gap-2 px-5 py-3 bg-ticket-charcoal text-ticket-white hover:bg-ticket-charcoal/90 text-sm font-medium rounded-full shadow-md hover:shadow-lg transition-all duration-300 self-start sm:self-auto"
          >
            <Plus size={16} />
            Create Event
          </button>
        )}
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col md:flex-row gap-4 justify-between items-center bg-ticket-white p-4 border border-ticket-beige/60 rounded-3xl shadow-sm">
        <div className="relative w-full md:max-w-md">
          <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-ticket-charcoal/40" />
          <input
            type="text"
            placeholder="Search events by name, city..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-11 pr-4 py-2.5 bg-ticket-ivory border border-ticket-beige/60 rounded-full text-sm outline-none focus:border-ticket-gold focus:bg-white transition-all placeholder:text-ticket-charcoal/30 text-ticket-charcoal"
          />
        </div>
        <div className="flex gap-2 w-full md:w-auto overflow-x-auto py-1">
          {['all', 'published', 'unpublished', 'upcoming', 'sales_open', 'sales_closed', 'sold_out', 'completed', 'cancelled', 'draft'].map((status) => (
            <button
              key={status}
              onClick={() => setFilterStatus(status)}
              className={`px-4 py-2 rounded-full text-xs font-medium border capitalize whitespace-nowrap transition-all ${
                filterStatus === status
                  ? 'bg-ticket-burgundy/10 text-ticket-burgundy border-ticket-gold/30'
                  : 'bg-ticket-white text-ticket-charcoal/60 border-ticket-beige/60 hover:bg-ivory'
              }`}
            >
              {status.replace(/_/g, ' ')}
            </button>
          ))}
        </div>
      </div>

      {/* Events Table / Grid */}
      {loading ? (
        <div className="flex justify-center py-20">
          <div className="w-8 h-8 border-2 border-ticket-gold/30 border-t-ticket-burgundy rounded-full animate-spin" />
        </div>
      ) : filteredEvents.length === 0 ? (
        <div className="text-center py-20 bg-ticket-white border border-ticket-beige/60 rounded-3xl shadow-sm">
          <p className="text-ticket-charcoal/60 text-sm">No events found matching your criteria.</p>
        </div>
      ) : (
        <div className="bg-ticket-white border border-ticket-beige/60 rounded-3xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-[950px] w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-ticket-beige/40 bg-ticket-ivory/30 text-ticket-charcoal/50 text-xs font-semibold uppercase tracking-wider">
                  <th className="px-6 py-4 whitespace-nowrap min-w-[220px]">Event Info</th>
                  <th className="px-6 py-4 whitespace-nowrap">Date & Time</th>
                  <th className="px-6 py-4 whitespace-nowrap">Location</th>
                  <th className="px-6 py-4 whitespace-nowrap">Capacity / Sales</th>
                  <th className="px-6 py-4 whitespace-nowrap text-center">Status</th>
                  <th className="px-6 py-4 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-beige/25">
                {filteredEvents.map((event) => {
                  const inv = event.inventory_summary || {};
                  const totalCapacity = inv.totalCapacity ?? (event.ticket_types?.reduce((acc, t) => acc + (t.capacity || 0), 0) || 0);
                  const totalSold = inv.totalConfirmedSold ?? (event.ticket_types?.reduce((acc, t) => acc + (t.confirmedSold ?? t.sold_quantity ?? 0), 0) || 0);
                  const totalBlocked = inv.totalAdminBlocked ?? (event.ticket_types?.reduce((acc, t) => acc + (t.adminBlocked ?? t.admin_blocked ?? 0), 0) || 0);
                  const totalHeld = inv.totalActiveHeld ?? 0;
                  const totalRemaining = inv.totalRemaining ?? Math.max(0, totalCapacity - totalSold - totalBlocked - totalHeld);
                  const soldOutCats = inv.soldOutCategories || [];
                  
                  return (
                    <tr key={event.id} className="hover:bg-ivory/10 transition-colors">
                      <td className="px-6 py-4 whitespace-nowrap align-middle">
                        <div className="flex items-center gap-3">
                          <div className="w-12 h-12 bg-beige/20 rounded-xl overflow-hidden shrink-0 border border-ticket-beige/40">
                            {event.event_image ? (
                              <img src={event.event_image} alt={event.event_name} className="w-full h-full object-cover" />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center font-playfair font-bold text-ticket-burgundy/60 text-lg">
                                {event.event_name.charAt(0)}
                              </div>
                            )}
                          </div>
                          <div>
                            <h4 className="font-semibold text-ticket-charcoal font-playfair text-base line-clamp-1">{event.event_name}</h4>
                            <span className="text-xs text-ticket-burgundy font-medium uppercase tracking-wider">{event.category}</span>
                            {(event.missing_venue_location || event.requires_schedule_confirmation) && (
                              <div className="flex flex-wrap gap-1 mt-1">
                                {event.missing_venue_location && (
                                  <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-red-50 text-red-700 border border-red-200">
                                    <AlertTriangle size={10} /> Missing Venue Map
                                  </span>
                                )}
                                {event.requires_schedule_confirmation && (
                                  <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                                    <AlertTriangle size={10} /> Needs Schedule Verification
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-sm text-ticket-charcoal/80 whitespace-nowrap align-middle">
                        <div className="flex items-center gap-2">
                          <Calendar size={14} className="text-ticket-burgundy shrink-0" />
                          <span>{formatGstDate(event.event_date)}</span>
                        </div>
                        {event.start_time && (
                          <span className="text-xs text-ticket-charcoal/50 block ml-6 mt-0.5">
                            {formatGstTime(event.start_time)}{event.end_time ? ` - ${formatGstTime(event.end_time)}` : ''} GST
                          </span>
                        )}
                      </td>
                      <td className="px-6 py-4 text-sm text-ticket-charcoal/80 whitespace-nowrap align-middle">
                        <div className="flex items-center gap-2">
                          <MapPin size={14} className="text-ticket-burgundy shrink-0" />
                          <span className="truncate max-w-[150px]">{event.venue_name || 'TBD'}</span>
                        </div>
                        {event.city && (
                          <span className="text-xs text-ticket-charcoal/50 block ml-6 mt-0.5">{event.city}</span>
                        )}
                      </td>
                      <td className="px-6 py-4 text-xs text-ticket-charcoal/80 whitespace-nowrap align-middle">
                        <div className="font-semibold text-ticket-charcoal">
                          <span className="font-mono">{totalSold}</span> / <span className="font-mono">{totalCapacity}</span> Sold
                          <span className="text-emerald-700 font-mono ml-2">({totalRemaining} left)</span>
                        </div>
                        <div className="text-[11px] text-ticket-charcoal/55 mt-0.5 font-mono">
                          Live: {inv.totalConfirmedLive ?? 0} · Demo: {inv.totalConfirmedDemo ?? 0} · Holds: {totalHeld} · Blocked: {totalBlocked}
                        </div>
                        <div className="text-[10px] text-ticket-charcoal/45 font-mono">
                          Checked-In: {inv.totalCheckedIn ?? 0} · Cancelled: {inv.totalCancelledTickets ?? 0} · Max/Order: {event.max_tickets_per_booking || 8}
                        </div>
                        {soldOutCats.length > 0 && (
                          <div className="text-[10px] text-red-700 font-semibold mt-0.5">
                            Sold out: {soldOutCats.join(', ')}
                          </div>
                        )}
                        <div className="w-28 bg-beige/35 h-1.5 rounded-full mt-1.5 overflow-hidden">
                          <div 
                            className="bg-ticket-burgundy h-full rounded-full" 
                            style={{ width: `${totalCapacity > 0 ? Math.min(100, (totalSold / totalCapacity) * 100) : 0}%` }}
                          />
                        </div>
                      </td>
                      <td className="px-6 py-4 text-xs font-semibold text-center whitespace-nowrap align-middle">
                        <span className={`inline-flex items-center justify-center px-3 py-1 rounded-full border whitespace-nowrap shadow-2xs ${getStatusStyle(event.computed_status || event.status)}`}>
                          {event.computed_status || event.status}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right whitespace-nowrap align-middle">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setInventoryModalEvent(event)}
                            title="Inspect Inventory & Block Seats"
                            className="p-2 border border-ticket-beige hover:border-ticket-burgundy hover:text-ticket-burgundy text-ticket-charcoal/60 rounded-xl transition-all inline-flex items-center justify-center cursor-pointer"
                          >
                            <Grid size={15} />
                          </button>
                          <a
                            href={`/events/${event.slug || event.id}`}
                            target="_blank"
                            rel="noreferrer"
                            title="View on Customer Site"
                            className="p-2 border border-ticket-beige hover:border-ticket-burgundy hover:text-ticket-burgundy text-ticket-charcoal/60 rounded-xl transition-all inline-flex items-center justify-center"
                          >
                            <ExternalLink size={15} />
                          </a>
                          {canPublish && (
                            <button
                              onClick={() => handleToggleStatus(event)}
                              title={event.status === 'published' ? 'Unpublish' : 'Publish'}
                              className="p-2 border border-ticket-beige hover:border-ticket-burgundy hover:text-ticket-burgundy text-ticket-charcoal/60 rounded-xl transition-all inline-flex items-center justify-center cursor-pointer"
                            >
                              {event.status === 'published' ? <EyeOff size={15} /> : <Eye size={15} />}
                            </button>
                          )}
                          {canEdit && (
                            <button
                              onClick={() => navigate(`/admin/events/${event.id}/edit`)}
                              title="Edit Event Details"
                              className="p-2 border border-ticket-beige hover:border-ticket-burgundy hover:text-ticket-burgundy text-ticket-charcoal/60 rounded-xl transition-all"
                            >
                              <Edit size={15} />
                            </button>
                          )}
                          {canCreate && (
                            <button
                              onClick={() => handleDuplicate(event)}
                              title="Duplicate Event"
                              className="p-2 border border-ticket-beige hover:border-ticket-gold hover:text-ticket-charcoal text-ticket-charcoal/60 rounded-xl transition-all"
                            >
                              <Copy size={15} />
                            </button>
                          )}
                          {canEdit && event.status !== 'archived' && (
                            <button
                              onClick={() => handleArchive(event)}
                              title="Archive / Delete Event"
                              className="p-2 border border-ticket-beige hover:border-red-500 hover:text-red-500 text-ticket-charcoal/60 rounded-xl transition-all"
                            >
                              <Archive size={15} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {inventoryModalEvent && (
        <AdminEventInventoryModal
          event={inventoryModalEvent}
          onClose={() => setInventoryModalEvent(null)}
          onUpdated={fetchEvents}
        />
      )}
    </div>
  );
};

export default AdminEvents;

import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Save, ArrowLeft, Plus, Trash2, Upload, AlertCircle, CheckCircle2, Eye, Send } from 'lucide-react';
import {
  createEvent,
  updateEvent,
  getAdminEventById,
  deleteTicketType,
  getVenues,
  getCategories
} from '../../services/eventsService';
import { supabase } from '../../lib/supabase';
import { adminFetch } from '../../utils/adminApi';
import { PRODUCTION_ORIGIN } from '../../utils/shareUtils';

const AdminEventForm = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const isEdit = !!id;

  const [loading, setLoading] = useState(false);
  const [fetching, setFetching] = useState(isEdit);
  const [error, setError] = useState(null);
  const [venues, setVenues] = useState([]);
  const [categories, setCategories] = useState(['Movies', 'Live In Rhythm', 'The Laugh Lounge', 'Theatre & Plays', 'Experiences & Attractions', 'Beyond The Walls']);

  const [eventData, setEventData] = useState({
    event_name: '',
    slug: '',
    category: 'Movies',
    description: '',
    short_description: '',
    venue_name: '',
    city: 'Dubai',
    event_date: '',
    start_time: '07:30 PM',
    end_time: '10:00 PM',
    sales_start_at: '',
    sales_end_at: '',
    schedule_type: 'fixed_date',
    doors_open: '07:00 PM',
    duration: '',
    language: 'English',
    age_restriction: '',
    entry_instructions: '',
    terms_and_conditions: '',
    cancellation_policy: '',
    refund_policy: '',
    organizer: '',
    seo_title: '',
    seo_description: '',
    backdrop_image: '',
    vat_inclusive: false,
    service_fee: 0,
    service_fee_type: 'fixed_per_booking',
    seating_mode: 'assigned',
    max_tickets_per_booking: 8,
    max_tickets_per_customer: '',
    event_image: '',
    status: 'draft',
    featured: false,
  });

  const [ticketTypes, setTicketTypes] = useState([
    { name: 'Standard Admission', price: 150, capacity: 100, sold_quantity: 0, admin_blocked: 0, section: 'Main Hall', status: 'active' }
  ]);

  const [deletedTicketIds, setDeletedTicketIds] = useState([]);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [successMsg, setSuccessMsg] = useState(null);
  const [scheduleAlert, setScheduleAlert] = useState(null);
  const [sendingScheduleEmails, setSendingScheduleEmails] = useState(false);

  useEffect(() => {
    Promise.all([getVenues(), getCategories()]).then(([{ data: vData }, { data: cData }]) => {
      if (Array.isArray(vData) && vData.length > 0) setVenues(vData);
      if (Array.isArray(cData) && cData.length > 0) setCategories(cData);
    });
    if (isEdit) {
      fetchEventData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Warn before accidental navigation/reload while editing unsaved event changes
  useEffect(() => {
    if (loading || fetching || !eventData?.event_name) return undefined;
    const onBeforeUnload = (e) => {
      if (!successMsg) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [loading, fetching, eventData?.event_name, successMsg]);

  const fetchEventData = async () => {
    setFetching(true);
    const { data, error } = await getAdminEventById(id, { adminScope: true });
    if (error) {
      setError("Failed to load event data.");
    } else if (data) {
      setEventData({
        event_name: data.event_name || '',
        slug: data.slug || '',
        category: data.category || 'Movies',
        description: data.description || '',
        short_description: data.short_description || '',
        venue_name: data.venue_name || '',
        city: data.city || '',
        event_date: data.event_date || '',
        start_time: data.start_time || '',
        end_time: data.end_time || '',
        sales_start_at: data.sales_start_at || '',
        sales_end_at: data.sales_end_at || '',
        schedule_type: data.schedule_type || 'fixed_date',
        doors_open: data.doors_open || '',
        duration: data.duration || '',
        language: data.language || 'English',
        age_restriction: data.age_restriction || '',
        entry_instructions: data.entry_instructions || '',
        terms_and_conditions: data.terms_and_conditions || '',
        cancellation_policy: data.cancellation_policy || '',
        refund_policy: data.refund_policy || '',
        organizer: data.organizer || '',
        seo_title: data.seo_title || '',
        seo_description: data.seo_description || '',
        backdrop_image: data.backdrop_image || '',
        vat_inclusive: Boolean(data.vat_inclusive),
        service_fee: Number(data.service_fee || 0),
        service_fee_type: data.service_fee_type || 'fixed_per_booking',
        seating_mode: data.seating_mode || 'assigned',
        max_tickets_per_booking: Number(data.max_tickets_per_booking || 8),
        max_tickets_per_customer: data.max_tickets_per_customer || '',
        event_image: data.event_image || '',
        status: data.status || 'draft',
        featured: data.featured || false,
      });
      if (data.ticket_types && data.ticket_types.length > 0) {
        setTicketTypes(data.ticket_types.map((t) => ({
          ...t,
          admin_blocked: Number(t.admin_blocked || 0),
          section: t.section || 'Main Hall',
          status: t.status || 'active'
        })));
      }
    }
    setFetching(false);
  };

  const handleInputChange = (e) => {
    const { name, value, type, checked } = e.target;
    setEventData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }));
  };

  const handleVenueSelect = (e) => {
    const vName = e.target.value;
    const matched = venues.find((v) => v.name === vName);
    setEventData((prev) => ({
      ...prev,
      venue_name: vName,
      city: matched?.city || prev.city,
      doors_open: prev.doors_open || matched?.doors_open || ''
    }));
  };

  // Auto-generate slug from name
  useEffect(() => {
    if (!isEdit && eventData.event_name) {
      const generatedSlug = eventData.event_name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)+/g, '');
      setEventData((prev) => ({ ...prev, slug: generatedSlug }));
    }
  }, [eventData.event_name, isEdit]);

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
    if (!allowedTypes.has(file.type)) {
      setError('Invalid image format. Please upload a JPG, PNG, WebP, or GIF image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Poster image exceeds 5 MB limit. Please upload a compressed image.');
      return;
    }

    setUploadingImage(true);
    setError(null);
    try {
      const fileExt = file.name.split('.').pop();
      const fileName = `${Math.random().toString(36).substring(2)}.${fileExt}`;
      const filePath = `event-images/${fileName}`;

      const { error: uploadError } = await supabase.storage.from('events').upload(filePath, file);
      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage.from('events').getPublicUrl(filePath);
      setEventData((prev) => ({ ...prev, event_image: publicUrl }));
    } catch (err) {
      console.error('Error uploading image:', err.message);
      setError("Image upload failed. Ensure bucket 'events' exists and you have authorized upload access.");
    } finally {
      setUploadingImage(false);
    }
  };

  const handleAddTicket = () => {
    setTicketTypes((prev) => [
      ...prev,
      { name: '', price: 100, capacity: 50, sold_quantity: 0, admin_blocked: 0, section: 'Main Hall', status: 'active' }
    ]);
  };

  const handleRemoveTicket = (index, ticketId) => {
    if (ticketId) {
      setDeletedTicketIds((prev) => [...prev, ticketId]);
    }
    setTicketTypes((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleTicketChange = (index, field, value) => {
    setTicketTypes((prev) => prev.map((t, idx) => (idx === index ? { ...t, [field]: value } : t)));
  };

  const saveWithStatus = async (overrideStatus = null) => {
    setLoading(true);
    setError(null);
    setSuccessMsg(null);
    setScheduleAlert(null);

    try {
      const effectiveStatus = overrideStatus || eventData.status || 'draft';

      if (!String(eventData.event_name || '').trim()) {
        throw new Error('Event title is required.');
      }
      for (const tc of ticketTypes) {
        if (!String(tc.name || '').trim()) {
          throw new Error('Every ticket category must have a category name.');
        }
        if (Number(tc.price) < 0 || Number.isNaN(Number(tc.price))) {
          throw new Error(`Invalid price for "${tc.name}". Ticket prices cannot be negative.`);
        }
        if (Number(tc.capacity) < 0 || Number.isNaN(Number(tc.capacity))) {
          throw new Error(`Invalid capacity for "${tc.name}".`);
        }
      }
      if (eventData.sales_start_at && eventData.sales_end_at) {
        if (new Date(eventData.sales_end_at) <= new Date(eventData.sales_start_at)) {
          throw new Error('Ticket sales closing time must be after sales opening time.');
        }
      }
      if (effectiveStatus === 'published') {
        if (!String(eventData.venue_name || '').trim()) {
          throw new Error('Please select or enter a verified venue before publishing.');
        }
        if (!String(eventData.event_date || '').trim() && eventData.schedule_type !== 'ongoing_cinema') {
          throw new Error('Please specify a valid event date before publishing.');
        }
        if (!String(eventData.event_image || '').trim()) {
          throw new Error('Please upload or provide an event poster image before publishing.');
        }
      }

      if (isEdit && deletedTicketIds.length > 0) {
        await Promise.all(deletedTicketIds.map((tId) => deleteTicketType(tId)));
      }

      const activePrices = ticketTypes
        .filter((t) => (t.status || 'active') === 'active')
        .map((t) => Number(t.price) || 0);
      const minStartingPrice = activePrices.length > 0 ? Math.min(...activePrices) : 120;

      const payload = {
        ...eventData,
        status: effectiveStatus,
        starting_price: minStartingPrice,
        service_fee: Number(eventData.service_fee) || 0,
        seo_title: eventData.seo_title || `${eventData.event_name} – Tickets & Details | Ticket Mahal`,
        seo_description: eventData.seo_description || eventData.short_description || eventData.description?.slice(0, 160) || '',
      };

      const result = isEdit
        ? await updateEvent(id, payload, ticketTypes)
        : await createEvent(payload, ticketTypes);

      if (result.error) throw result.error;
      setEventData((prev) => ({ ...prev, status: effectiveStatus }));
      setSuccessMsg(`Event "${result.data?.event_name || eventData.event_name}" saved (${effectiveStatus}) cleanly.`);

      if (result.meta?.scheduleChanged && result.meta?.affectedBookingsCount > 0) {
        setScheduleAlert({
          count: result.meta.affectedBookingsCount,
          event: result.data,
          sampleBookings: result.meta.affectedBookings || [],
        });
      } else {
        setTimeout(() => navigate('/admin/events'), 650);
      }
    } catch (err) {
      console.error('Error saving event:', err);
      setError(err.message || 'An error occurred while saving the event.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    await saveWithStatus(null);
  };

  const handleNotifyScheduleChange = async () => {
    if (!scheduleAlert?.event) return;
    setSendingScheduleEmails(true);
    try {
      const res = await adminFetch('/api/admin-bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'notify_schedule_change',
          event: scheduleAlert.event,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to dispatch notifications.');
      }
      setSuccessMsg(`Schedule change emails dispatched to ${json.sentCount}/${json.totalAffected} affected booking(s).`);
      setScheduleAlert(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setSendingScheduleEmails(false);
    }
  };

  if (fetching) {
    return (
      <div className="flex justify-center py-20">
        <div className="w-8 h-8 border-2 border-ticket-gold/30 border-t-ticket-burgundy rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-3">
        <button
          onClick={() => navigate('/admin/events')}
          className="p-2 border border-ticket-beige hover:border-ticket-burgundy hover:text-ticket-burgundy text-ticket-charcoal/60 rounded-xl transition-all"
        >
          <ArrowLeft size={16} />
        </button>
        <div>
          <h1 className="font-playfair text-3xl font-semibold text-ticket-charcoal tracking-wide mb-1">
            {isEdit ? 'Edit Event' : 'Create Event'}
          </h1>
          <p className="text-ticket-charcoal/60 text-sm">Configure schedule in UAE time (GST), venue, categories, pricing, and policies.</p>
        </div>
      </div>

      {error && (
        <div className="flex gap-3 bg-red-50 border border-red-200 text-red-700 p-4 rounded-2xl text-sm items-start">
          <AlertCircle size={18} className="shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="flex gap-3 bg-emerald-50 border border-emerald-200 text-emerald-800 p-4 rounded-2xl text-sm items-start">
          <CheckCircle2 size={18} className="shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      {scheduleAlert && (
        <div className="bg-amber-50 border border-amber-300 text-amber-900 p-5 rounded-2xl text-sm space-y-3">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <h4 className="font-bold">Schedule / Venue Change Affects {scheduleAlert.count} Active Booking(s)</h4>
              <p className="text-xs text-amber-800 mt-1">
                Historical ticket prices and payment records remain intact. Notify affected customers cleanly before leaving this page.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={sendingScheduleEmails}
                onClick={handleNotifyScheduleChange}
                className="px-4 py-2 bg-ticket-burgundy text-white text-xs font-bold rounded-xl flex items-center gap-1.5 hover:bg-[#601822]"
              >
                <Send size={14} /> {sendingScheduleEmails ? 'Sending...' : 'Notify Affected Customers'}
              </button>
              <button
                type="button"
                onClick={() => navigate('/admin/events')}
                className="px-4 py-2 border border-amber-400 text-xs font-bold rounded-xl"
              >
                Return to Events
              </button>
            </div>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left 2 Cols */}
        <div className="lg:col-span-2 flex flex-col gap-6">
          {/* Basic Info */}
          <div className="bg-ticket-white border border-ticket-beige/60 rounded-3xl p-6 shadow-sm flex flex-col gap-4">
            <h3 className="font-playfair text-lg font-semibold text-ticket-charcoal mb-2 border-b border-ticket-beige/40 pb-2">Basic Information</h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5 col-span-1 md:col-span-2">
                <label className="text-xs font-semibold text-ticket-charcoal/60 uppercase">Event Name</label>
                <input
                  type="text"
                  name="event_name"
                  value={eventData.event_name}
                  onChange={handleInputChange}
                  required
                  placeholder="e.g. Coldplay Live in Concert"
                  className="px-4 py-3 bg-ticket-ivory border border-ticket-beige/60 rounded-2xl text-sm outline-none focus:border-ticket-gold focus:bg-white transition-all text-ticket-charcoal"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-ticket-charcoal/60 uppercase">Slug</label>
                <input
                  type="text"
                  name="slug"
                  value={eventData.slug}
                  onChange={handleInputChange}
                  required
                  className="px-4 py-3 bg-ticket-ivory border border-ticket-beige/60 rounded-2xl text-sm outline-none focus:border-ticket-gold focus:bg-white transition-all text-ticket-charcoal"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-ticket-charcoal/60 uppercase">Category</label>
                <select
                  name="category"
                  value={eventData.category}
                  onChange={handleInputChange}
                  className="px-4 py-3 bg-ticket-ivory border border-ticket-beige/60 rounded-2xl text-sm outline-none focus:border-ticket-gold focus:bg-white transition-all text-ticket-charcoal"
                >
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5 col-span-1 md:col-span-2">
                <label className="text-xs font-semibold text-ticket-charcoal/60 uppercase">Short Description</label>
                <input
                  type="text"
                  name="short_description"
                  value={eventData.short_description}
                  onChange={handleInputChange}
                  className="px-4 py-3 bg-ticket-ivory border border-ticket-beige/60 rounded-2xl text-sm outline-none focus:border-ticket-gold focus:bg-white transition-all text-ticket-charcoal"
                />
              </div>

              <div className="flex flex-col gap-1.5 col-span-1 md:col-span-2">
                <label className="text-xs font-semibold text-ticket-charcoal/60 uppercase">Full Description</label>
                <textarea
                  name="description"
                  value={eventData.description}
                  onChange={handleInputChange}
                  rows={4}
                  className="px-4 py-3 bg-ticket-ivory border border-ticket-beige/60 rounded-2xl text-sm outline-none focus:border-ticket-gold focus:bg-white transition-all text-ticket-charcoal resize-none"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-ticket-charcoal/60 uppercase">Language</label>
                <input
                  type="text"
                  name="language"
                  value={eventData.language}
                  onChange={handleInputChange}
                  placeholder="English, Arabic"
                  className="px-4 py-3 bg-ticket-ivory border border-ticket-beige/60 rounded-2xl text-sm outline-none focus:border-ticket-gold focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-ticket-charcoal/60 uppercase">Duration</label>
                  <input
                    type="text"
                    name="duration"
                    value={eventData.duration}
                    onChange={handleInputChange}
                    placeholder="2h 15min"
                    className="px-4 py-3 bg-ticket-ivory border border-ticket-beige/60 rounded-2xl text-sm outline-none focus:border-ticket-gold focus:bg-white"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-ticket-charcoal/60 uppercase">Age Rating</label>
                  <input
                    type="text"
                    name="age_restriction"
                    value={eventData.age_restriction}
                    onChange={handleInputChange}
                    placeholder="PG-13 / 18+"
                    className="px-4 py-3 bg-ticket-ivory border border-ticket-beige/60 rounded-2xl text-sm outline-none focus:border-ticket-gold focus:bg-white"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Venue & UAE Schedule */}
          <div className="bg-ticket-white border border-ticket-beige/60 rounded-3xl p-6 shadow-sm flex flex-col gap-4">
            <h3 className="font-playfair text-lg font-semibold text-ticket-charcoal mb-2 border-b border-ticket-beige/40 pb-2">
              Location & Schedule (Asia/Dubai · UTC+04:00)
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-ticket-charcoal/60 uppercase">Venue</label>
                {venues.length > 0 ? (
                  <select
                    name="venue_name"
                    value={eventData.venue_name}
                    onChange={handleVenueSelect}
                    className="px-4 py-3 bg-ticket-ivory border border-ticket-beige/60 rounded-2xl text-sm outline-none focus:border-ticket-gold focus:bg-white"
                  >
                    <option value="">Select Verified Venue</option>
                    {venues.map((v) => (
                      <option key={v.id} value={v.name}>{v.name} ({v.city})</option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    name="venue_name"
                    value={eventData.venue_name}
                    onChange={handleInputChange}
                    className="px-4 py-3 bg-ticket-ivory border border-ticket-beige/60 rounded-2xl text-sm outline-none focus:border-ticket-gold focus:bg-white"
                  />
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-ticket-charcoal/60 uppercase">City</label>
                <input
                  type="text"
                  name="city"
                  value={eventData.city}
                  onChange={handleInputChange}
                  className="px-4 py-3 bg-ticket-ivory border border-ticket-beige/60 rounded-2xl text-sm outline-none focus:border-ticket-gold focus:bg-white"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-ticket-charcoal/60 uppercase">Schedule Type</label>
                <select
                  name="schedule_type"
                  value={eventData.schedule_type}
                  onChange={handleInputChange}
                  className="px-4 py-3 bg-ticket-ivory border border-ticket-beige/60 rounded-2xl text-sm outline-none focus:border-ticket-gold focus:bg-white"
                >
                  <option value="fixed_date">Fixed Event Date & Cutoff</option>
                  <option value="ongoing_cinema">Ongoing Cinema / Daily Run</option>
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-ticket-charcoal/60 uppercase">Event Date (UAE)</label>
                <input
                  type="text"
                  name="event_date"
                  value={eventData.event_date}
                  onChange={handleInputChange}
                  required
                  placeholder="YYYY-MM-DD (e.g. 2026-12-20)"
                  className="px-4 py-3 bg-ticket-ivory border border-ticket-beige/60 rounded-2xl text-sm outline-none focus:border-ticket-gold focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-3 gap-2 md:col-span-2">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-ticket-charcoal/60 uppercase">Doors Open</label>
                  <input
                    type="text"
                    name="doors_open"
                    value={eventData.doors_open}
                    onChange={handleInputChange}
                    placeholder="07:00 PM"
                    className="px-3 py-2.5 bg-ticket-ivory border border-ticket-beige/60 rounded-2xl text-sm outline-none"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-ticket-charcoal/60 uppercase">Start Time (GST)</label>
                  <input
                    type="text"
                    name="start_time"
                    value={eventData.start_time}
                    onChange={handleInputChange}
                    placeholder="07:30 PM"
                    className="px-3 py-2.5 bg-ticket-ivory border border-ticket-beige/60 rounded-2xl text-sm outline-none"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-ticket-charcoal/60 uppercase">End Time (GST)</label>
                  <input
                    type="text"
                    name="end_time"
                    value={eventData.end_time}
                    onChange={handleInputChange}
                    placeholder="10:00 PM"
                    className="px-3 py-2.5 bg-ticket-ivory border border-ticket-beige/60 rounded-2xl text-sm outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-ticket-charcoal/60 uppercase">Sales Start (Optional ISO/UAE)</label>
                <input
                  type="text"
                  name="sales_start_at"
                  value={eventData.sales_start_at}
                  onChange={handleInputChange}
                  placeholder="2026-12-01T09:00:00+04:00"
                  className="px-4 py-2.5 bg-ticket-ivory border border-ticket-beige/60 rounded-2xl text-xs font-mono outline-none"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-ticket-charcoal/60 uppercase">Sales Close Cutoff (Optional ISO/UAE)</label>
                <input
                  type="text"
                  name="sales_end_at"
                  value={eventData.sales_end_at}
                  onChange={handleInputChange}
                  placeholder="2026-12-20T19:00:00+04:00"
                  className="px-4 py-2.5 bg-ticket-ivory border border-ticket-beige/60 rounded-2xl text-xs font-mono outline-none"
                />
              </div>
            </div>
          </div>

          {/* Ticket Categories */}
          <div className="bg-ticket-white border border-ticket-beige/60 rounded-3xl p-6 shadow-sm flex flex-col gap-4">
            <div className="flex items-center justify-between border-b border-ticket-beige/40 pb-2 mb-2">
              <h3 className="font-playfair text-lg font-semibold text-ticket-charcoal">Ticket Categories & Inventory</h3>
              <button
                type="button"
                onClick={handleAddTicket}
                className="flex items-center gap-1.5 text-xs font-semibold text-ticket-burgundy hover:text-ticket-charcoal transition-colors uppercase tracking-wider"
              >
                <Plus size={14} /> Add Ticket Type
              </button>
            </div>

            <div className="flex flex-col gap-4">
              {ticketTypes.map((ticket, idx) => (
                <div key={idx} className="grid grid-cols-1 sm:grid-cols-6 gap-3 p-4 bg-ivory/40 border border-ticket-beige/40 rounded-2xl items-end">
                  <div className="flex flex-col gap-1 sm:col-span-2">
                    <label className="text-[10px] font-semibold text-ticket-charcoal/60 uppercase">Category Name</label>
                    <input
                      type="text"
                      value={ticket.name}
                      onChange={(e) => handleTicketChange(idx, 'name', e.target.value)}
                      required
                      placeholder="e.g. Early Bird, Golden Circle"
                      className="px-3 py-2 bg-ticket-white border border-ticket-beige/60 rounded-xl text-sm outline-none focus:border-ticket-gold"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-[10px] font-semibold text-ticket-charcoal/60 uppercase">Price (AED)</label>
                    <input
                      type="number"
                      value={ticket.price}
                      onChange={(e) => handleTicketChange(idx, 'price', Number(e.target.value))}
                      required
                      min={0}
                      className="px-3 py-2 bg-ticket-white border border-ticket-beige/60 rounded-xl text-sm outline-none focus:border-ticket-gold"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-[10px] font-semibold text-ticket-charcoal/60 uppercase">Capacity</label>
                    <input
                      type="number"
                      value={ticket.capacity}
                      onChange={(e) => handleTicketChange(idx, 'capacity', Number(e.target.value))}
                      required
                      min={1}
                      className="px-3 py-2 bg-ticket-white border border-ticket-beige/60 rounded-xl text-sm outline-none focus:border-ticket-gold"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-[10px] font-semibold text-ticket-charcoal/60 uppercase">Blocked</label>
                    <input
                      type="number"
                      value={ticket.admin_blocked || 0}
                      onChange={(e) => handleTicketChange(idx, 'admin_blocked', Number(e.target.value))}
                      min={0}
                      className="px-3 py-2 bg-ticket-white border border-ticket-beige/60 rounded-xl text-sm outline-none focus:border-ticket-gold"
                    />
                  </div>

                  <div className="flex items-center gap-1.5">
                    <select
                      value={ticket.status || 'active'}
                      onChange={(e) => handleTicketChange(idx, 'status', e.target.value)}
                      className="flex-1 px-2.5 py-2 bg-ticket-white border border-ticket-beige/60 rounded-xl text-xs font-semibold outline-none"
                    >
                      <option value="active">Active</option>
                      <option value="sold_out">Sold Out</option>
                      <option value="inactive">Hidden</option>
                    </select>
                    {ticketTypes.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveTicket(idx, ticket.id)}
                        className="p-2 border border-ticket-beige hover:border-red-500 hover:text-red-500 text-ticket-charcoal/60 rounded-xl transition-all"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Policies & Entry Requirements */}
          <div className="bg-ticket-white border border-ticket-beige/60 rounded-3xl p-6 shadow-sm flex flex-col gap-4">
            <h3 className="font-playfair text-lg font-semibold text-ticket-charcoal border-b border-ticket-beige/40 pb-2">
              Entry Instructions, Tax & Terms
            </h3>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-ticket-charcoal/60 uppercase">Entry Instructions</label>
              <textarea
                name="entry_instructions"
                rows={2}
                value={eventData.entry_instructions}
                onChange={handleInputChange}
                className="px-4 py-2.5 bg-ticket-ivory border border-ticket-beige/60 rounded-2xl text-sm outline-none"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-ticket-charcoal/60 uppercase">Event-Specific Terms & Conditions</label>
              <textarea
                name="terms_and_conditions"
                rows={2}
                value={eventData.terms_and_conditions}
                onChange={handleInputChange}
                className="px-4 py-2.5 bg-ticket-ivory border border-ticket-beige/60 rounded-2xl text-sm outline-none"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start pt-1">
              <label className="flex items-center gap-2.5 text-sm font-medium text-ticket-charcoal cursor-pointer pt-2">
                <input
                  type="checkbox"
                  name="vat_inclusive"
                  checked={eventData.vat_inclusive}
                  onChange={handleInputChange}
                  className="w-4 h-4 text-ticket-burgundy rounded"
                />
                <span>Prices already include 5% UAE VAT</span>
              </label>

              <div className="grid grid-cols-2 gap-2">
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] font-semibold text-ticket-charcoal/60 uppercase">Service Fee Type</label>
                  <select
                    name="service_fee_type"
                    value={eventData.service_fee_type}
                    onChange={handleInputChange}
                    className="px-3 py-2 bg-ticket-ivory border border-ticket-beige/60 rounded-xl text-xs font-semibold outline-none"
                  >
                    <option value="fixed_per_booking">Fixed / Booking</option>
                    <option value="fixed_per_ticket">Fixed / Ticket</option>
                    <option value="percentage">Percentage (%)</option>
                    <option value="none">No Service Fee</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label className="text-[10px] font-semibold text-ticket-charcoal/60 uppercase">
                    {eventData.service_fee_type === 'percentage' ? 'Fee Rate (%)' : 'Service Fee (AED)'}
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    name="service_fee"
                    disabled={eventData.service_fee_type === 'none'}
                    value={eventData.service_fee}
                    onChange={handleInputChange}
                    className="px-3 py-2 bg-ticket-ivory border border-ticket-beige/60 rounded-xl text-sm outline-none disabled:opacity-50"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-ticket-beige/40">
              <div className="flex flex-col gap-1">
                <label className="text-[10px] font-semibold text-ticket-charcoal/60 uppercase">Seating Mode</label>
                <select
                  name="seating_mode"
                  value={eventData.seating_mode}
                  onChange={handleInputChange}
                  className="px-3 py-2 bg-ticket-ivory border border-ticket-beige/60 rounded-xl text-xs font-semibold outline-none"
                >
                  <option value="assigned">Assigned Seat Map</option>
                  <option value="general_admission">General Admission</option>
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[10px] font-semibold text-ticket-charcoal/60 uppercase">Max Tickets / Booking</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  name="max_tickets_per_booking"
                  value={eventData.max_tickets_per_booking}
                  onChange={handleInputChange}
                  className="px-3 py-2 bg-ticket-ivory border border-ticket-beige/60 rounded-xl text-sm outline-none"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[10px] font-semibold text-ticket-charcoal/60 uppercase">Max Tickets / Customer</label>
                <input
                  type="number"
                  min={1}
                  placeholder="Unlimited"
                  name="max_tickets_per_customer"
                  value={eventData.max_tickets_per_customer}
                  onChange={handleInputChange}
                  className="px-3 py-2 bg-ticket-ivory border border-ticket-beige/60 rounded-xl text-sm outline-none"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Right 1 Col: Publishing & Image */}
        <div className="flex flex-col gap-6">
          <div className="bg-ticket-white border border-ticket-beige/60 rounded-3xl p-6 shadow-sm flex flex-col gap-4">
            <h3 className="font-playfair text-lg font-semibold text-ticket-charcoal mb-2 border-b border-ticket-beige/40 pb-2">Publishing</h3>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-ticket-charcoal/60 uppercase">Status</label>
              <select
                name="status"
                value={eventData.status}
                onChange={handleInputChange}
                className="px-4 py-3 bg-ticket-ivory border border-ticket-beige/60 rounded-2xl text-sm outline-none focus:border-ticket-gold focus:bg-white transition-all text-ticket-charcoal"
              >
                <option value="draft">Draft (Hidden from Public)</option>
                <option value="published">Published (Sales Open)</option>
                <option value="unpublished">Unpublished (Hidden)</option>
                <option value="sales_closed">Sales Closed</option>
                <option value="sold_out">Sold Out</option>
                <option value="cancelled">Cancelled</option>
                <option value="completed">Completed</option>
                <option value="archived">Archived</option>
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[11px] font-semibold text-ticket-charcoal/60 uppercase">Organizer Name</label>
              <input
                type="text"
                name="organizer"
                value={eventData.organizer}
                onChange={handleInputChange}
                placeholder="e.g. Live Nation Middle East"
                className="px-4 py-2.5 bg-ticket-ivory border border-ticket-beige/60 rounded-xl text-sm outline-none"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[11px] font-semibold text-ticket-charcoal/60 uppercase">SEO Title</label>
              <input
                type="text"
                name="seo_title"
                value={eventData.seo_title}
                onChange={handleInputChange}
                placeholder={`${eventData.event_name || 'Event'} – Tickets | Ticket Mahal`}
                className="px-4 py-2 bg-ticket-ivory border border-ticket-beige/60 rounded-xl text-xs outline-none"
              />
              <span className="text-[10px] font-mono text-ticket-charcoal/50 truncate">
                Canonical: {PRODUCTION_ORIGIN}/events/{eventData.slug || 'event-slug'}
              </span>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[11px] font-semibold text-ticket-charcoal/60 uppercase">Meta Description</label>
              <textarea
                name="seo_description"
                rows={2}
                value={eventData.seo_description}
                onChange={handleInputChange}
                placeholder="Concise search engine preview text..."
                className="px-4 py-2 bg-ticket-ivory border border-ticket-beige/60 rounded-xl text-xs outline-none"
              />
            </div>

            <div className="flex items-center gap-3 py-2">
              <input
                type="checkbox"
                id="featured"
                name="featured"
                checked={eventData.featured}
                onChange={handleInputChange}
                className="w-4 h-4 text-ticket-burgundy border-ticket-beige focus:ring-ticket-gold rounded"
              />
              <label htmlFor="featured" className="text-sm font-medium text-ticket-charcoal cursor-pointer">
                Feature Event on Homepage
              </label>
            </div>
          </div>

          <div className="bg-ticket-white border border-ticket-beige/60 rounded-3xl p-6 shadow-sm flex flex-col gap-4">
            <h3 className="font-playfair text-lg font-semibold text-ticket-charcoal mb-2 border-b border-ticket-beige/40 pb-2">Event Poster</h3>

            <div className="flex flex-col gap-3">
              <div className="w-full h-44 bg-ivory/50 rounded-2xl overflow-hidden border border-ticket-beige border-dashed flex flex-col items-center justify-center relative group">
                {eventData.event_image ? (
                  <>
                    <img src={eventData.event_image} alt="Preview" className="w-full h-full object-contain" />
                    <div className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-all">
                      <label className="px-4 py-2 bg-ticket-white text-ticket-charcoal rounded-full text-xs font-semibold cursor-pointer shadow-md">
                        Change Image
                        <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                      </label>
                    </div>
                  </>
                ) : (
                  <label className="flex flex-col items-center gap-2 cursor-pointer p-4 text-center">
                    <Upload size={24} className="text-ticket-burgundy" />
                    <span className="text-xs font-semibold text-ticket-charcoal/60 uppercase">Upload Banner Image</span>
                    <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                  </label>
                )}
                {uploadingImage && (
                  <div className="absolute inset-0 bg-white/80 backdrop-blur-sm flex items-center justify-center">
                    <div className="w-6 h-6 border-2 border-ticket-gold/30 border-t-ticket-burgundy rounded-full animate-spin" />
                  </div>
                )}
              </div>
              <div className="flex flex-col gap-1.5 mt-2">
                <label className="text-[10px] font-semibold text-ticket-charcoal/60 uppercase">Image URL</label>
                <input
                  type="text"
                  name="event_image"
                  value={eventData.event_image}
                  onChange={handleInputChange}
                  placeholder="https://example.com/image.jpg"
                  className="px-4 py-2 bg-ticket-ivory border border-ticket-beige/60 rounded-xl text-xs outline-none focus:border-ticket-gold focus:bg-white transition-all text-ticket-charcoal"
                />
              </div>
              <div className="flex flex-col gap-1.5 mt-2">
                <label className="text-[10px] font-semibold text-ticket-charcoal/60 uppercase">Landscape Banner Image URL (Optional)</label>
                <input
                  type="text"
                  name="backdrop_image"
                  value={eventData.backdrop_image}
                  onChange={handleInputChange}
                  placeholder="https://example.com/banner.jpg"
                  className="px-4 py-2 bg-ticket-ivory border border-ticket-beige/60 rounded-xl text-xs outline-none focus:border-ticket-gold focus:bg-white transition-all text-ticket-charcoal"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              disabled={loading || uploadingImage}
              onClick={() => saveWithStatus('published')}
              className="w-full py-4 bg-ticket-burgundy text-ticket-white rounded-full font-semibold hover:bg-[#601822] shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading ? (
                <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  <Save size={18} />
                  {isEdit ? 'Save & Publish Changes' : 'Publish Event'}
                </>
              )}
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={loading || uploadingImage}
                onClick={() => saveWithStatus('draft')}
                className="py-3 bg-ticket-ivory border border-ticket-beige text-ticket-charcoal rounded-full text-xs font-bold hover:border-ticket-burgundy transition-all cursor-pointer"
              >
                Save as Draft
              </button>
              <a
                href={eventData.slug ? `/events/${eventData.slug}` : '/events'}
                target="_blank"
                rel="noreferrer"
                className="py-3 bg-white border border-ticket-beige text-ticket-charcoal rounded-full text-xs font-bold hover:border-ticket-burgundy transition-all flex items-center justify-center gap-1.5"
              >
                <Eye size={14} /> Preview
              </a>
            </div>
            <button
              type="submit"
              disabled={loading || uploadingImage}
              className="w-full py-2.5 text-xs font-semibold text-ticket-charcoal/70 hover:text-ticket-burgundy underline"
            >
              Save Keeping Current Status ({eventData.status})
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};

export default AdminEventForm;

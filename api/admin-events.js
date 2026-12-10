import {
  getAllEventsFromStore,
  getEventFromStore,
  saveEventToStore,
  deleteEventFromStore,
  getAllBookingsFromStore,
  getAllTicketsFromStore,
  getBlockedSeatsForSession,
  recordActivityToStore
} from '../server/services/persistenceService.js';
import { getSupabaseAdmin } from '../server/services/fulfillmentService.js';
import { invalidateSitemapCache } from '../server/services/sitemapService.js';
import { requireStaffPermission } from '../server/services/adminAuthService.js';
import { canAccessEvent } from '../src/utils/rbacUtils.js';
import { evaluateEventAvailability } from '../src/utils/availabilityUtils.js';
import { resolveVenueDetails } from '../src/data/verifiedVenues.js';
import { normalizeEventId } from './seat-hold.js';

const NON_PUBLIC_STATUSES = new Set(['draft', 'unpublished', 'private', 'deleted', 'hidden']);

function isPublicEventRecord(ev) {
  if (!ev || ev.is_private) return false;
  const st = String(ev.status || 'published').trim().toLowerCase();
  return !NON_PUBLIC_STATUSES.has(st);
}

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');

  try {
    const supabase = getSupabaseAdmin();

    // Category & Venue dispatch when consolidated (must run before generic Event GET/POST/DELETE handlers)
    const entity = req.query?.entity || req.body?.entity;

    if (entity === 'categories' || req.query?.category_id || req.body?.category) {
      const { getAllCategoriesFromStore, saveCategoryToStore, deleteCategoryFromStore } = await import('../server/services/persistenceService.js');
      if (req.method === 'GET') {
        const categories = getAllCategoriesFromStore();
        const events = getAllEventsFromStore();
        const enriched = categories.map(cat => ({
          ...cat,
          events_count: events.filter(e => e.category && (e.category.toLowerCase() === cat.name.toLowerCase() || e.category.toLowerCase() === cat.slug.toLowerCase())).length
        }));
        return res.status(200).json({ success: true, categories: enriched });
      }
      if (req.method === 'POST') {
        const authCheck = await requireStaffPermission(req, res, 'manage_categories');
        if (!authCheck.authorized) return;
        const { action, categories, category } = req.body || {};
        if (action === 'reorder' && Array.isArray(categories)) {
          categories.forEach((item, index) => saveCategoryToStore({ ...item, display_order: index + 1 }));
          return res.status(200).json({ success: true, categories: getAllCategoriesFromStore() });
        }
        const saved = saveCategoryToStore(category || req.body);
        return res.status(200).json({ success: true, category: saved });
      }
      if (req.method === 'DELETE') {
        const authCheck = await requireStaffPermission(req, res, 'manage_categories');
        if (!authCheck.authorized) return;
        const { id } = req.body || req.query || {};
        const events = getAllEventsFromStore();
        const target = getAllCategoriesFromStore().find(c => c.id === id || c.slug === id);
        if (target && events.some(e => e.category && (e.category.toLowerCase() === target.name.toLowerCase() || e.category.toLowerCase() === target.slug.toLowerCase()))) {
          return res.status(400).json({ success: false, error: 'Cannot delete category: existing events belong to it.' });
        }
        const deleted = deleteCategoryFromStore(id);
        return res.status(200).json({ success: true, category: deleted });
      }
    }

    if (entity === 'venues' || req.query?.venue_id || req.body?.venue) {
      const { getAllVenuesFromStore, saveVenueToStore, deleteVenueFromStore } = await import('../server/services/persistenceService.js');
      if (req.method === 'GET') {
        const venues = getAllVenuesFromStore();
        const events = getAllEventsFromStore();
        const enriched = venues.map(v => ({
          ...v,
          events_count: events.filter(e => (e.venue_name && e.venue_name.toLowerCase() === v.name.toLowerCase()) || e.venue_id === v.id).length
        }));
        return res.status(200).json({ success: true, venues: enriched });
      }
      if (req.method === 'POST') {
        const authCheck = await requireStaffPermission(req, res, 'manage_venues');
        if (!authCheck.authorized) return;
        const venuePayload = req.body?.venue || req.body;
        const saved = saveVenueToStore(venuePayload);
        if (supabase && saved?.id) {
          try {
            await supabase.from('venues').upsert({
              id: saved.id,
              name: saved.name,
              address: saved.address,
              area: saved.area,
              city: saved.city,
              emirate: saved.emirate,
              country: saved.country,
              description: saved.description,
              entry_instructions: saved.entry_instructions,
              map_url: saved.map_url,
              place_id: saved.place_id || null,
              latitude: saved.latitude ?? null,
              longitude: saved.longitude ?? null,
              capacity: saved.capacity ?? 500,
              doors_open: saved.doors_open,
              status: saved.status || 'active',
            });
          } catch (_) { }
        }
        return res.status(200).json({ success: true, venue: saved });
      }
      if (req.method === 'DELETE') {
        const authCheck = await requireStaffPermission(req, res, 'manage_venues');
        if (!authCheck.authorized) return;
        const { id } = req.body || req.query || {};
        const deleted = deleteVenueFromStore(id);
        return res.status(200).json({ success: true, venue: deleted });
      }
    }

    // GET: Fetch events (admin scope requires verified staff; public scope filters out drafts/private records)
    if (req.method === 'GET') {
      const isAdminScope = req.query?.scope === 'admin';
      const staffAuth = await requireStaffPermission(
        req,
        res,
        ['create_event', 'edit_event', 'publish_event', 'manage_inventory', 'scan_tickets', 'view_dashboard', 'view_bookings', 'view_financial_reports'],
        { silent: !isAdminScope }
      );
      if (isAdminScope && !staffAuth.authorized) return;

      const id = req.query?.id || (req.url ? new URL(req.url, 'http://localhost').searchParams.get('id') : null);
      if (id) {
        const event = getEventFromStore(id);
        if (!event || (!staffAuth.authorized && !isPublicEventRecord(event))) {
          return res.status(404).json({ success: false, error: 'Event not found' });
        }
        return res.status(200).json({ success: true, event });
      }

      const storeEvents = getAllEventsFromStore();
      let dbEvents = [];
      if (supabase) {
        try {
          const { data } = await supabase.from('events').select('*, ticket_types(*)');
          if (Array.isArray(data)) dbEvents = data;
        } catch (_) { }
      }

      // Merge store events with Supabase events
      const eventsMap = new Map();
      storeEvents.forEach(e => {
        if (e && e.id) eventsMap.set(e.id, e);
      });
      dbEvents.forEach(e => {
        if (e && e.id) {
          const existing = eventsMap.get(e.id) || {};
          eventsMap.set(e.id, { ...existing, ...e });
        }
      });

      const bookings = getAllBookingsFromStore();
      const tickets = getAllTicketsFromStore();
      const { getAllVenuesFromStore, getActiveSeatHoldsFromStore } = await import('../server/services/persistenceService.js');
      const liveVenues = getAllVenuesFromStore();
      const activeHolds = getActiveSeatHoldsFromStore();

      const merged = Array.from(eventsMap.values())
        .filter((ev) => {
          if (!staffAuth.authorized) return isPublicEventRecord(ev);
          return canAccessEvent(staffAuth.staff, ev.id) || canAccessEvent(staffAuth.staff, ev.slug);
        })
        .map((ev) => {
          const eventKey = normalizeEventId(ev.id || ev.slug);
          const matchingHolds = activeHolds.filter((h) => h.eventKey === eventKey);
          const heldSeatsSet = new Set();
          matchingHolds.forEach((h) => (h.seats || []).forEach((s) => heldSeatsSet.add(s)));

          const defaultSessionKey = `${ev.event_date || ev.releaseDate || 'upcoming'}_${String(ev.start_time || '07:30 PM').replace(/\s+/g, '')}`;
          const sessionBlockedSeats = getBlockedSeatsForSession(eventKey, defaultSessionKey);
          const availability = evaluateEventAvailability(ev, { bookings, tickets, activeHeldSeats: heldSeatsSet });
          const resolvedVenue = resolveVenueDetails(ev, liveVenues);
          const missingVenueLocation = !(
            (Number.isFinite(Number(resolvedVenue?.latitude)) && Number.isFinite(Number(resolvedVenue?.longitude))) ||
            (resolvedVenue?.address && resolvedVenue.address.trim().length > 4)
          );

          const evBookings = bookings.filter((b) => normalizeEventId(b.event_id) === eventKey);
          const activeEvBookings = evBookings.filter((b) => b.booking_status !== 'cancelled' && b.booking_status !== 'refunded');
          const confirmedLive = activeEvBookings
            .filter((b) => b.payment_status !== 'demo_paid' && b.payment_provider !== 'demo' && b.payment_mode !== 'demo')
            .reduce((sum, b) => sum + Number(b.quantity || b.ticket_quantity || 1), 0);
          const confirmedDemo = activeEvBookings
            .filter((b) => b.payment_status === 'demo_paid' || b.payment_provider === 'demo' || b.payment_mode === 'demo')
            .reduce((sum, b) => sum + Number(b.quantity || b.ticket_quantity || 1), 0);
          const evTickets = tickets.filter((t) => normalizeEventId(t.event_id) === eventKey);
          const checkedInCount = evTickets.filter((t) => t.status === 'used' || t.status === 'checked_in' || Boolean(t.checked_in_at || t.used_at)).length;
          const cancelledTicketsCount = evTickets.filter((t) => t.status === 'cancelled').length;

          const extraBlockedCount = sessionBlockedSeats.length > (availability.totalAdminBlocked || 0)
            ? sessionBlockedSeats.length - (availability.totalAdminBlocked || 0)
            : 0;
          const adjustedBlocked = (availability.totalAdminBlocked || 0) + extraBlockedCount;
          const adjustedRemaining = Math.max(0, availability.totalRemaining - extraBlockedCount);

          return {
            ...ev,
            starting_price: availability.lowestPurchasablePrice ?? ev.starting_price,
            computed_status: availability.lifecycleStatus,
            is_past_or_ended: availability.isPastOrEnded,
            is_sold_out: availability.isSoldOut,
            requires_schedule_confirmation: availability.requiresScheduleConfirmation,
            missing_venue_location: missingVenueLocation,
            max_tickets_per_booking: availability.maxTicketsPerBooking,
            inventory_summary: {
              totalCapacity: availability.totalCapacity,
              totalConfirmedLive: confirmedLive,
              totalConfirmedDemo: confirmedDemo,
              totalConfirmedSold: availability.totalConfirmedSold,
              totalActiveHeld: availability.totalActiveHeld,
              totalAdminBlocked: adjustedBlocked,
              totalCheckedIn: checkedInCount,
              totalUncheckedIn: Math.max(0, availability.totalConfirmedSold - checkedInCount),
              totalCancelledTickets: cancelledTicketsCount,
              totalRemaining: adjustedRemaining,
              soldOutCategories: availability.categories.filter((c) => c.permanentlySoldOut).map((c) => c.name)
            },
            ticket_types: availability.categories.length > 0 ? availability.categories : ev.ticket_types
          };
        });
      return res.status(200).json({ success: true, events: merged });
    }

    // POST: Create, Update, Duplicate, or Toggle status (Staff RBAC Enforced)
    if (req.method === 'POST') {
      const { action, event, ticket_types, id } = req.body || {};

      // 1. Toggle status / Publish / Unpublish / Cancel
      if (action === 'set_status') {
        const authCheck = await requireStaffPermission(req, res, 'publish_event', { eventId: id });
        if (!authCheck.authorized) return;
        const existing = getEventFromStore(id);
        if (!existing) {
          return res.status(404).json({ success: false, error: 'Event not found' });
        }
        const nextStatus = req.body.status || 'published';
        const updated = saveEventToStore({
          ...existing,
          status: nextStatus
        });

        if (supabase) {
          try {
            await supabase
              .from('events')
              .update({ status: nextStatus, updated_at: updated.updated_at })
              .or(`id.eq.${existing.id},slug.eq.${existing.slug || existing.id}`);
          } catch (_) { }
        }

        invalidateSitemapCache();

        recordActivityToStore({
          id: `act-evt-${Date.now()}`,
          timestamp: new Date().toISOString(),
          action: 'event_updated',
          customer: 'Admin',
          event: existing.event_name,
          status: 'success',
          details: `Event "${existing.event_name}" status changed to ${nextStatus}`
        });

        return res.status(200).json({ success: true, event: updated });
      }

      // 2. Duplicate event
      if (action === 'duplicate') {
        const authCheck = await requireStaffPermission(req, res, 'create_event');
        if (!authCheck.authorized) return;
        const original = getEventFromStore(id);
        if (!original) {
          return res.status(404).json({ success: false, error: 'Event not found to duplicate' });
        }

        const newId = `event-${Date.now()}`;
        const duplicated = saveEventToStore({
          ...original,
          id: newId,
          slug: `${original.slug || original.id}-copy-${Date.now().toString().slice(-4)}`,
          event_name: `${original.event_name} (Copy)`,
          status: 'draft',
          created_at: new Date().toISOString()
        }, original.ticket_types || []);

        invalidateSitemapCache();

        recordActivityToStore({
          id: `act-evt-${Date.now()}`,
          timestamp: new Date().toISOString(),
          action: 'event_created',
          customer: 'Admin',
          event: duplicated.event_name,
          status: 'success',
          details: `Duplicated event from "${original.event_name}"`
        });

        return res.status(201).json({ success: true, event: duplicated });
      }

      // 3. Normal Create or Update (with validation & affected booking check for schedule updates)
      const isUpdating = Boolean(event?.id && getEventFromStore(event.id));
      const reqPerm = isUpdating
        ? (event?.status === 'published' ? ['edit_event', 'publish_event'] : 'edit_event')
        : 'create_event';
      const authCheck = await requireStaffPermission(req, res, reqPerm, { eventId: event?.id || null });
      if (!authCheck.authorized) return;

      if (!event || !String(event.event_name || '').trim()) {
        return res.status(400).json({ success: false, error: 'Event name is required.' });
      }

      const catsList = Array.isArray(ticket_types) && ticket_types.length > 0 ? ticket_types : (event.ticket_types || []);
      for (const tc of catsList) {
        if (Number(tc.price) < 0 || !Number.isFinite(Number(tc.price))) {
          return res.status(400).json({ success: false, error: `Ticket category "${tc.name || 'Tier'}" cannot have a negative or invalid price.` });
        }
        if (Number(tc.capacity) < 0 || !Number.isFinite(Number(tc.capacity))) {
          return res.status(400).json({ success: false, error: `Ticket category "${tc.name || 'Tier'}" cannot have negative inventory capacity.` });
        }
      }

      if (event.sales_start_at && event.sales_end_at) {
        const sStart = new Date(event.sales_start_at).getTime();
        const sEnd = new Date(event.sales_end_at).getTime();
        if (Number.isFinite(sStart) && Number.isFinite(sEnd) && sEnd <= sStart) {
          return res.status(400).json({ success: false, error: 'Ticket sales closing time must be after ticket sales opening time.' });
        }
      }

      if (String(event.status || '').toLowerCase() === 'published') {
        if (!String(event.venue_name || '').trim()) {
          return res.status(400).json({ success: false, error: 'A verified venue is required before publishing an event.' });
        }
        if (!String(event.event_date || '').trim() && event.schedule_type !== 'ongoing_cinema') {
          return res.status(400).json({ success: false, error: 'A valid event date is required before publishing.' });
        }
        if (!String(event.event_image || '').trim()) {
          return res.status(400).json({ success: false, error: 'An event poster image is required before publishing.' });
        }
      }

      const prevEvent = event.id ? getEventFromStore(event.id) : null;
      const scheduleChanged = Boolean(
        prevEvent &&
        (prevEvent.event_date !== event.event_date ||
          prevEvent.start_time !== event.start_time ||
          prevEvent.venue_name !== event.venue_name)
      );
      const affectedBookings = prevEvent
        ? getAllBookingsFromStore().filter(
            (b) =>
              normalizeEventId(b.event_id) === normalizeEventId(prevEvent.id) &&
              b.booking_status !== 'cancelled' &&
              b.booking_status !== 'refunded'
          )
        : [];

      const saved = saveEventToStore(event, ticket_types || event.ticket_types || []);

      // Also try sync to Supabase if schema supports it
      if (supabase) {
        try {
          const payload = {
            id: saved.id,
            event_name: saved.event_name,
            slug: saved.slug,
            description: saved.description,
            category: saved.category,
            venue_name: saved.venue_name,
            city: saved.city,
            event_date: saved.event_date,
            start_time: saved.start_time,
            end_time: saved.end_time,
            event_image: saved.event_image,
            backdrop_image: saved.backdrop_image,
            starting_price: saved.starting_price,
            status: saved.status,
            organizer: saved.organizer,
            age_restriction: saved.age_restriction,
            language: saved.language,
            duration: saved.duration,
            doors_open: saved.doors_open,
            sales_start_at: saved.sales_start_at || null,
            sales_end_at: saved.sales_end_at || null,
            schedule_type: saved.schedule_type || 'fixed_date',
            entry_instructions: saved.entry_instructions || null,
            terms_and_conditions: saved.terms_and_conditions || null,
            vat_inclusive: Boolean(saved.vat_inclusive),
            service_fee: Number(saved.service_fee || 0)
          };
          await supabase.from('events').upsert([payload]);
        } catch (dbErr) {
          console.warn('[AdminEvents] Supabase sync notice:', dbErr.message);
        }
      }

      invalidateSitemapCache();

      recordActivityToStore({
        id: `act-evt-${Date.now()}`,
        timestamp: new Date().toISOString(),
        action: event.id ? 'event_updated' : 'event_created',
        customer: 'Admin',
        event: saved.event_name,
        status: 'success',
        details: `Saved event details for "${saved.event_name}" (Category: ${saved.category}, Venue: ${saved.venue_name})`
      });

      return res.status(200).json({
        success: true,
        event: saved,
        scheduleChanged: Boolean(scheduleChanged && affectedBookings.length > 0),
        affectedBookingsCount: affectedBookings.length,
        affectedBookings: affectedBookings.slice(0, 25).map((b) => ({
          booking_number: b.booking_number,
          customer_name: b.customer_name,
          customer_email: b.customer_email,
          quantity: b.quantity || 1,
        }))
      });
    }

    // DELETE: Safe deletion / Archive (Staff RBAC enforced)
    if (req.method === 'DELETE') {
      const { id } = req.body || req.query || {};
      const authCheck = await requireStaffPermission(req, res, 'edit_event', { eventId: id });
      if (!authCheck.authorized) return;
      if (!id) {
        return res.status(400).json({ success: false, error: 'Event ID is required' });
      }

      // Safety check: Are there any bookings referencing this event?
      const allBookings = getAllBookingsFromStore();
      const hasBookings = allBookings.some(b => b.event_id === id || b.events?.id === id);

      if (hasBookings) {
        // Requirement O: Never physically delete historical records with bookings
        const existing = getEventFromStore(id);
        if (existing) {
          const archived = saveEventToStore({ ...existing, status: 'cancelled' });
          if (supabase) {
            try {
              await supabase.from('events').update({ status: 'cancelled', updated_at: archived.updated_at }).eq('id', existing.id);
            } catch (_) { }
          }
          invalidateSitemapCache();
          return res.status(200).json({
            success: true,
            archived: true,
            message: 'Event has active booking history. To preserve audit and financial records, it has been marked Cancelled/Archived instead of being permanently deleted.',
            event: archived
          });
        }
      }

      const deleted = deleteEventFromStore(id);
      if (supabase) {
        try {
          await supabase.from('events').delete().eq('id', id);
        } catch (_) { }
      }
      invalidateSitemapCache();
      return res.status(200).json({ success: true, deleted: true, event: deleted });
    }

    return res.status(405).json({ success: false, error: 'Method not allowed' });
  } catch (error) {
    console.error('[Admin Events API Error]:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
}

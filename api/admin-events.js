import {
  getAllEventsFromStore,
  getEventFromStore,
  saveEventToStore,
  deleteEventFromStore,
  getAllBookingsFromStore,
  getAllTicketsFromStore,
  recordActivityToStore
} from '../server/services/persistenceService.js';
import { getSupabaseAdmin } from '../server/services/fulfillmentService.js';
import { invalidateSitemapCache } from '../server/services/sitemapService.js';
import { evaluateEventAvailability } from '../src/utils/availabilityUtils.js';
import { resolveVenueDetails } from '../src/data/verifiedVenues.js';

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
        const { action, categories, category } = req.body || {};
        if (action === 'reorder' && Array.isArray(categories)) {
          categories.forEach((item, index) => saveCategoryToStore({ ...item, display_order: index + 1 }));
          return res.status(200).json({ success: true, categories: getAllCategoriesFromStore() });
        }
        const saved = saveCategoryToStore(category || req.body);
        return res.status(200).json({ success: true, category: saved });
      }
      if (req.method === 'DELETE') {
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
        const { id } = req.body || req.query || {};
        const deleted = deleteVenueFromStore(id);
        return res.status(200).json({ success: true, venue: deleted });
      }
    }

    // GET: Fetch all events
    if (req.method === 'GET') {
      const id = req.query?.id || (req.url ? new URL(req.url, 'http://localhost').searchParams.get('id') : null);
      if (id) {
        const event = getEventFromStore(id);
        if (!event) {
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

      const merged = Array.from(eventsMap.values()).map((ev) => {
        const eventKey = String(ev.id || ev.slug || '').toLowerCase().replace(/^movie-/, '').replace(/[^a-z0-9]/g, '');
        const matchingHolds = activeHolds.filter((h) => h.eventKey === eventKey);
        const heldSeatsSet = new Set();
        matchingHolds.forEach((h) => (h.seats || []).forEach((s) => heldSeatsSet.add(s)));

        const availability = evaluateEventAvailability(ev, { bookings, tickets, activeHeldSeats: heldSeatsSet });
        const resolvedVenue = resolveVenueDetails(ev, liveVenues);
        const missingVenueLocation = !(
          (Number.isFinite(Number(resolvedVenue?.latitude)) && Number.isFinite(Number(resolvedVenue?.longitude))) ||
          (resolvedVenue?.address && resolvedVenue.address.trim().length > 4)
        );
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
            totalConfirmedSold: availability.totalConfirmedSold,
            totalActiveHeld: availability.totalActiveHeld,
            totalAdminBlocked: availability.totalAdminBlocked,
            totalRemaining: availability.totalRemaining,
            soldOutCategories: availability.categories.filter((c) => c.permanentlySoldOut).map((c) => c.name)
          },
          ticket_types: availability.categories.length > 0 ? availability.categories : ev.ticket_types
        };
      });
      return res.status(200).json({ success: true, events: merged });
    }

    // POST: Create, Update, Duplicate, or Toggle status
    if (req.method === 'POST') {
      const { action, event, ticket_types, id } = req.body || {};

      // 1. Toggle status / Publish / Unpublish / Cancel
      if (action === 'set_status') {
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

      // 3. Normal Create or Update
      if (!event || !event.event_name) {
        return res.status(400).json({ success: false, error: 'Event name is required' });
      }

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

      return res.status(200).json({ success: true, event: saved });
    }

    // DELETE: Safe deletion / Archive
    if (req.method === 'DELETE') {
      const { id } = req.body || req.query || {};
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

-- =====================================================================
-- Ticket Mahal — QA #26-27 Venue Google Maps Place ID Support
-- =====================================================================

ALTER TABLE IF EXISTS public.venues
  ADD COLUMN IF NOT EXISTS place_id TEXT;

COMMENT ON COLUMN public.venues.place_id IS
  'Optional verified Google Maps Place ID synchronized with Admin -> Venues for official place search and directions links.';

-- =====================================================================
-- Ticket Mahal — QA #16-24 Schema, Venues, Expiry, Inventory & Security Migration
-- =====================================================================

-- 1. Enrich venues table with verified location coordinates & map/directions metadata
ALTER TABLE IF EXISTS public.venues
  ADD COLUMN IF NOT EXISTS address TEXT,
  ADD COLUMN IF NOT EXISTS area TEXT,
  ADD COLUMN IF NOT EXISTS emirate TEXT,
  ADD COLUMN IF NOT EXISTS country TEXT DEFAULT 'United Arab Emirates',
  ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS map_url TEXT,
  ADD COLUMN IF NOT EXISTS entry_instructions TEXT,
  ADD COLUMN IF NOT EXISTS doors_open TEXT;

-- 2. Enrich events table with UAE schedule windows, pricing rules, and terms
ALTER TABLE IF EXISTS public.events
  ADD COLUMN IF NOT EXISTS sales_start_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS sales_end_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS event_end_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS schedule_type TEXT DEFAULT 'fixed_date',
  ADD COLUMN IF NOT EXISTS organizer_verified BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS doors_open TEXT,
  ADD COLUMN IF NOT EXISTS duration TEXT,
  ADD COLUMN IF NOT EXISTS language TEXT,
  ADD COLUMN IF NOT EXISTS age_restriction TEXT,
  ADD COLUMN IF NOT EXISTS entry_instructions TEXT,
  ADD COLUMN IF NOT EXISTS terms_and_conditions TEXT,
  ADD COLUMN IF NOT EXISTS vat_inclusive BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS vat_rate NUMERIC(5,4) DEFAULT 0.0500,
  ADD COLUMN IF NOT EXISTS service_fee NUMERIC(10,2) DEFAULT 0.00;

-- 3. Enrich ticket_types table for dynamic per-category availability & section pricing
ALTER TABLE IF EXISTS public.ticket_types
  ADD COLUMN IF NOT EXISTS section TEXT,
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS admin_blocked INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'active';

-- 4. Performance indexes for customer search, filters, sorting, and inventory validation
CREATE INDEX IF NOT EXISTS idx_events_status_cat_city_date
  ON public.events(status, category, city, event_date);

CREATE INDEX IF NOT EXISTS idx_events_starting_price
  ON public.events(starting_price);

CREATE INDEX IF NOT EXISTS idx_bookings_event_status
  ON public.bookings(event_id, booking_status);

CREATE INDEX IF NOT EXISTS idx_tickets_event_status
  ON public.tickets(event_id, status);

CREATE INDEX IF NOT EXISTS idx_ticket_types_event
  ON public.ticket_types(event_id, status);

-- 5. Atomic inventory reservation function to prevent concurrent overselling on ticket_types
CREATE OR REPLACE FUNCTION public.reserve_ticket_category_inventory(
  p_ticket_type_id UUID,
  p_qty INTEGER
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_updated_id UUID;
BEGIN
  IF p_qty IS NULL OR p_qty <= 0 THEN
    RETURN FALSE;
  END IF;

  UPDATE public.ticket_types
  SET sold_quantity = COALESCE(sold_quantity, 0) + p_qty
  WHERE id = p_ticket_type_id
    AND status = 'active'
    AND (COALESCE(capacity, 0) - COALESCE(sold_quantity, 0) - COALESCE(admin_blocked, 0)) >= p_qty
  RETURNING id INTO v_updated_id;

  RETURN v_updated_id IS NOT NULL;
END;
$$;

-- 6. Preserve RLS on public tables
ALTER TABLE IF EXISTS public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.ticket_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.venues ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view published events" ON public.events;
CREATE POLICY "Public can view published events"
  ON public.events FOR SELECT
  USING (status IN ('published', 'sold_out', 'completed', 'active'));

DROP POLICY IF EXISTS "Public can view ticket types" ON public.ticket_types;
CREATE POLICY "Public can view ticket types"
  ON public.ticket_types FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Public can view active venues" ON public.venues;
CREATE POLICY "Public can view active venues"
  ON public.venues FOR SELECT
  USING (status = 'active');

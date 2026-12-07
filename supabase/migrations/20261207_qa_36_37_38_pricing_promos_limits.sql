-- =====================================================================
-- Ticket Mahal — QA #36, #37 & #38 Pricing, Promo Security & Limits Migration
-- =====================================================================

-- 1. Extend events with configurable service fee modes & purchase limits
ALTER TABLE IF EXISTS public.events
  ADD COLUMN IF NOT EXISTS service_fee_type TEXT DEFAULT 'fixed_per_booking',
  ADD COLUMN IF NOT EXISTS service_fee_vat_inclusive BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS max_tickets_per_booking INTEGER DEFAULT 8,
  ADD COLUMN IF NOT EXISTS max_tickets_per_customer INTEGER;

-- 2. Extend bookings with complete historical pricing & tax snapshot
ALTER TABLE IF EXISTS public.bookings
  ADD COLUMN IF NOT EXISTS subtotal NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS discount_amount NUMERIC(10,2) DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS promo_code TEXT,
  ADD COLUMN IF NOT EXISTS service_fee NUMERIC(10,2) DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS service_fee_type TEXT DEFAULT 'fixed_per_booking',
  ADD COLUMN IF NOT EXISTS taxable_amount NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS vat NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS vat_rate NUMERIC(5,4) DEFAULT 0.0500,
  ADD COLUMN IF NOT EXISTS vat_inclusive BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS pricing_version TEXT DEFAULT '2026.1-fils',
  ADD COLUMN IF NOT EXISTS tax_incomplete_historical BOOLEAN DEFAULT FALSE;

-- 3. Extend promo_codes with event targeting & separated Live vs Demo usage accounting
ALTER TABLE IF EXISTS public.promo_codes
  ADD COLUMN IF NOT EXISTS event_id TEXT,
  ADD COLUMN IF NOT EXISTS applicable_events JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS live_uses_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS demo_uses_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS total_discount_aed NUMERIC(12,2) DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS enforce_demo_limit BOOLEAN DEFAULT FALSE;

-- 4. Atomic live promo redemption function to prevent exceeding campaign usage_limit under concurrency
CREATE OR REPLACE FUNCTION public.consume_live_promo_usage(
  p_promo_code TEXT,
  p_discount_aed NUMERIC DEFAULT 0
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_updated_id UUID;
BEGIN
  UPDATE public.promo_codes
  SET
    live_uses_count = COALESCE(live_uses_count, 0) + 1,
    total_discount_aed = COALESCE(total_discount_aed, 0) + COALESCE(p_discount_aed, 0)
  WHERE UPPER(code) = UPPER(p_promo_code)
    AND status = 'active'
    AND (usage_limit IS NULL OR COALESCE(live_uses_count, 0) < usage_limit)
  RETURNING id INTO v_updated_id;

  RETURN v_updated_id IS NOT NULL;
END;
$$;

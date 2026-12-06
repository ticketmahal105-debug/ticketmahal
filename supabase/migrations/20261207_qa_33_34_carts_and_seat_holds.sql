-- =====================================================================
-- Ticket Mahal — QA #33 & #34 Persistent Carts & Atomic Seat Holds
-- =====================================================================

-- 1. Support assigned vs general admission seating mode on events
ALTER TABLE IF EXISTS public.events
  ADD COLUMN IF NOT EXISTS seating_mode TEXT DEFAULT 'assigned';

-- 2. Add cart reference & idempotency key to bookings to prevent duplicate issuance
ALTER TABLE IF EXISTS public.bookings
  ADD COLUMN IF NOT EXISTS cart_id TEXT,
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_idempotency_key
  ON public.bookings(idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- 3. Authoritative Carts Table
CREATE TABLE IF NOT EXISTS public.carts (
  id TEXT PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  guest_session_token_hash TEXT,
  event_id TEXT NOT NULL,
  session_id TEXT NOT NULL,
  showtime TEXT NOT NULL,
  event_date TEXT,
  seating_mode TEXT NOT NULL DEFAULT 'assigned',
  hold_reference TEXT,
  promo_code TEXT,
  customer_name TEXT,
  customer_email TEXT,
  customer_phone TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  idempotency_key TEXT,
  booking_number TEXT,
  reserved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_carts_user_status ON public.carts(user_id, status);
CREATE INDEX IF NOT EXISTS idx_carts_status_expires ON public.carts(status, expires_at);

-- 4. Cart Items Table (stores assigned seats and GA category quantities)
CREATE TABLE IF NOT EXISTS public.cart_items (
  id TEXT PRIMARY KEY,
  cart_id TEXT NOT NULL REFERENCES public.carts(id) ON DELETE CASCADE,
  event_id TEXT NOT NULL,
  ticket_type_id TEXT,
  category_name TEXT NOT NULL,
  section TEXT,
  seat TEXT,
  row_label TEXT,
  seat_number TEXT,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  unit_price_fils BIGINT NOT NULL CHECK (unit_price_fils >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cart_items_cart_id ON public.cart_items(cart_id);

-- 5. Authoritative Seat Holds Table with Partial Unique Index to Prevent Double-Holding
CREATE TABLE IF NOT EXISTS public.seat_holds (
  id TEXT PRIMARY KEY,
  cart_id TEXT REFERENCES public.carts(id) ON DELETE CASCADE,
  hold_reference TEXT NOT NULL,
  event_key TEXT NOT NULL,
  session_id TEXT NOT NULL,
  seat TEXT NOT NULL,
  ticket_type_id TEXT,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  status TEXT NOT NULL DEFAULT 'active',
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_seat_holds_active_seat_unique
  ON public.seat_holds(event_key, session_id, seat)
  WHERE status = 'active' AND seat IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_seat_holds_cart_status
  ON public.seat_holds(cart_id, status);

CREATE INDEX IF NOT EXISTS idx_seat_holds_expires_status
  ON public.seat_holds(status, expires_at);

-- 6. Server-side stale reservation cleanup function
CREATE OR REPLACE FUNCTION public.expire_stale_ticket_carts()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_count INTEGER := 0;
BEGIN
  WITH expired_carts AS (
    UPDATE public.carts
    SET status = 'expired', updated_at = NOW()
    WHERE status = 'active' AND expires_at <= NOW()
    RETURNING id
  )
  SELECT COUNT(*) INTO v_count FROM expired_carts;

  UPDATE public.seat_holds
  SET status = 'expired', updated_at = NOW()
  WHERE status = 'active' AND expires_at <= NOW();

  RETURN v_count;
END;
$$;

-- 7. Strict Row Level Security Policies
ALTER TABLE IF EXISTS public.carts ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.cart_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.seat_holds ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own carts" ON public.carts;
CREATE POLICY "Users can view their own carts"
  ON public.carts FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can manage their own carts" ON public.carts;
CREATE POLICY "Users can manage their own carts"
  ON public.carts FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can access items in their own carts" ON public.cart_items;
CREATE POLICY "Users can access items in their own carts"
  ON public.cart_items FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.carts c
      WHERE c.id = cart_items.cart_id AND c.user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.carts c
      WHERE c.id = cart_items.cart_id AND c.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can view holds for their own carts" ON public.seat_holds;
CREATE POLICY "Users can view holds for their own carts"
  ON public.seat_holds FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.carts c
      WHERE c.id = seat_holds.cart_id AND c.user_id = auth.uid()
    )
  );

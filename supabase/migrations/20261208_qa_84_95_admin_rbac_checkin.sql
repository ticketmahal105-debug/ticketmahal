-- =====================================================================
-- Ticket Mahal — QA #84–#95 Admin Workspace, RBAC, Refunds & Check-in
-- Non-destructive migration preserving all existing data, bookings & tickets
-- =====================================================================

-- 1. Staff members & granular RBAC registry (authoritative server-side role source)
CREATE TABLE IF NOT EXISTS public.staff_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT,
  role TEXT NOT NULL DEFAULT 'booking_support',
  status TEXT NOT NULL DEFAULT 'active',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_disabled BOOLEAN NOT NULL DEFAULT FALSE,
  permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  assigned_event_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  last_login_at TIMESTAMPTZ,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_staff_members_email ON public.staff_members (LOWER(email));
CREATE INDEX IF NOT EXISTS idx_staff_members_role ON public.staff_members (role, is_active);

-- 2. Extend profiles with suspension / staff scoping fields
ALTER TABLE IF EXISTS public.profiles
  ADD COLUMN IF NOT EXISTS role TEXT DEFAULT 'customer',
  ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS is_disabled BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS permissions JSONB DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS assigned_event_ids JSONB DEFAULT '[]'::jsonb;

-- 3. Extend events with organizer, banner, policies & SEO metadata
ALTER TABLE IF EXISTS public.events
  ADD COLUMN IF NOT EXISTS organizer TEXT,
  ADD COLUMN IF NOT EXISTS backdrop_image TEXT,
  ADD COLUMN IF NOT EXISTS cancellation_policy TEXT,
  ADD COLUMN IF NOT EXISTS refund_policy TEXT,
  ADD COLUMN IF NOT EXISTS seo_title TEXT,
  ADD COLUMN IF NOT EXISTS seo_description TEXT;

-- 4. Extend bookings with cancellation, inventory release & demo/live refund audit fields
ALTER TABLE IF EXISTS public.bookings
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancelled_by TEXT,
  ADD COLUMN IF NOT EXISTS cancellation_reason TEXT,
  ADD COLUMN IF NOT EXISTS inventory_released BOOLEAN DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS refund_status TEXT DEFAULT 'not_requested',
  ADD COLUMN IF NOT EXISTS refund_amount NUMERIC(10,2),
  ADD COLUMN IF NOT EXISTS refund_notes TEXT,
  ADD COLUMN IF NOT EXISTS refund_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS refund_updated_by TEXT;

CREATE INDEX IF NOT EXISTS idx_bookings_refund_status ON public.bookings (refund_status);
CREATE INDEX IF NOT EXISTS idx_bookings_payment_mode_status ON public.bookings (payment_mode, booking_status);

-- 5. Extend tickets with gate check-in & super-admin reversal audit fields
ALTER TABLE IF EXISTS public.tickets
  ADD COLUMN IF NOT EXISTS checked_in_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS checked_in_by TEXT,
  ADD COLUMN IF NOT EXISTS check_in_gate TEXT,
  ADD COLUMN IF NOT EXISTS check_in_reversed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS check_in_reversed_by TEXT,
  ADD COLUMN IF NOT EXISTS check_in_reversal_reason TEXT;

CREATE INDEX IF NOT EXISTS idx_tickets_checked_in_at ON public.tickets (checked_in_at);

-- 6. Resend / notification email audit log
CREATE TABLE IF NOT EXISTS public.email_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_number TEXT,
  recipient_email TEXT NOT NULL,
  email_type TEXT NOT NULL,
  provider TEXT DEFAULT 'resend',
  provider_message_id TEXT,
  status TEXT NOT NULL DEFAULT 'queued',
  error_message TEXT,
  triggered_by TEXT,
  is_demo BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_email_logs_booking ON public.email_logs (booking_number, created_at DESC);

-- 7. QR scanner & gate admission audit trail
CREATE TABLE IF NOT EXISTS public.check_in_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id TEXT,
  ticket_number TEXT NOT NULL,
  booking_number TEXT,
  event_id TEXT,
  session_id TEXT,
  gate TEXT,
  mode TEXT NOT NULL DEFAULT 'live',
  result TEXT NOT NULL,
  reason TEXT,
  scanned_by TEXT,
  is_demo BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_check_in_logs_event_time ON public.check_in_logs (event_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_check_in_logs_ticket ON public.check_in_logs (ticket_number);

-- 8. Admin seat blocks per event session
CREATE TABLE IF NOT EXISTS public.admin_blocked_seats (
  session_key TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  seats JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. Atomic single-use QR ticket check-in RPC (race-safe under simultaneous scans)
CREATE OR REPLACE FUNCTION public.atomic_check_in_ticket(
  p_ticket_number TEXT,
  p_staff_email TEXT DEFAULT NULL,
  p_gate TEXT DEFAULT NULL
)
RETURNS TABLE (
  checked_in BOOLEAN,
  ticket_id UUID,
  ticket_number TEXT,
  status TEXT,
  checked_in_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  RETURN QUERY
  UPDATE public.tickets AS t
  SET
    status = 'used',
    checked_in_at = NOW(),
    checked_in_by = COALESCE(p_staff_email, t.checked_in_by),
    check_in_gate = COALESCE(p_gate, t.check_in_gate)
  WHERE t.ticket_number = p_ticket_number
    AND t.checked_in_at IS NULL
    AND LOWER(COALESCE(t.status, 'valid')) IN ('valid', 'active', 'confirmed')
  RETURNING TRUE, t.id, t.ticket_number, t.status, t.checked_in_at;
END;
$$;

-- 10. Strict RLS policies on sensitive admin/audit tables (service-role / backend only)
ALTER TABLE public.staff_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.check_in_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_blocked_seats ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "No public read on staff_members" ON public.staff_members;
CREATE POLICY "No public read on staff_members"
  ON public.staff_members FOR SELECT
  USING (FALSE);

DROP POLICY IF EXISTS "No public read on email_logs" ON public.email_logs;
CREATE POLICY "No public read on email_logs"
  ON public.email_logs FOR SELECT
  USING (FALSE);

DROP POLICY IF EXISTS "No public read on check_in_logs" ON public.check_in_logs;
CREATE POLICY "No public read on check_in_logs"
  ON public.check_in_logs FOR SELECT
  USING (FALSE);

DROP POLICY IF EXISTS "Public cannot mutate admin_blocked_seats" ON public.admin_blocked_seats;
CREATE POLICY "Public cannot mutate admin_blocked_seats"
  ON public.admin_blocked_seats FOR ALL
  USING (FALSE)
  WITH CHECK (FALSE);

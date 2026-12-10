-- =====================================================================
-- Ticket Mahal — QA #71, #72, #73, #74 & #81 Migration
-- Non-destructive schema extensions + Strict Row Level Security (RLS)
-- =====================================================================

-- 1. Extend bookings with cancellation request workflow & email/token tracking
ALTER TABLE IF EXISTS public.bookings
  ADD COLUMN IF NOT EXISTS cancellation_status TEXT DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS cancellation_requested_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancellation_reviewed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancellation_reviewed_by TEXT,
  ADD COLUMN IF NOT EXISTS cancellation_rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS resend_count INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_email_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_email_status TEXT,
  ADD COLUMN IF NOT EXISTS last_email_delivery_status TEXT,
  ADD COLUMN IF NOT EXISTS last_resend_id TEXT,
  ADD COLUMN IF NOT EXISTS access_token_expires_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_bookings_cancellation_status
  ON public.bookings (cancellation_status);

-- 2. Extend events with optional configurable cancellation deadline (hours before event start)
ALTER TABLE IF EXISTS public.events
  ADD COLUMN IF NOT EXISTS cancellation_deadline_hours INTEGER;

-- 3. Extend email_logs with delivery webhook lifecycle timestamps
ALTER TABLE IF EXISTS public.email_logs
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW(),
  ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS bounced_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_email_logs_provider_msg
  ON public.email_logs (provider_message_id);

-- 4. Strict Row Level Security on Customer & Operational Tables (QA #81)
ALTER TABLE IF EXISTS public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.activities ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.activity_logs ENABLE ROW LEVEL SECURITY;

-- Bookings: Authenticated customer can only SELECT their own rows (no anonymous enumeration)
DROP POLICY IF EXISTS "Customers can view their own bookings" ON public.bookings;
CREATE POLICY "Customers can view their own bookings"
  ON public.bookings FOR SELECT
  USING (auth.uid() IS NOT NULL AND auth.uid() = user_id);

-- Tickets: Authenticated customer can only SELECT their own tickets or tickets under their own bookings
DROP POLICY IF EXISTS "Customers can view their own tickets" ON public.tickets;
CREATE POLICY "Customers can view their own tickets"
  ON public.tickets FOR SELECT
  USING (
    auth.uid() IS NOT NULL
    AND (
      auth.uid() = user_id
      OR EXISTS (
        SELECT 1 FROM public.bookings b
        WHERE b.booking_number = tickets.booking_reference
          AND b.user_id = auth.uid()
      )
    )
  );

-- Profiles: Authenticated user can view/update only their own profile
DROP POLICY IF EXISTS "Users can view their own profile" ON public.profiles;
CREATE POLICY "Users can view their own profile"
  ON public.profiles FOR SELECT
  USING (auth.uid() IS NOT NULL AND auth.uid() = id);

DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
CREATE POLICY "Users can update their own profile"
  ON public.profiles FOR UPDATE
  USING (auth.uid() IS NOT NULL AND auth.uid() = id)
  WITH CHECK (auth.uid() IS NOT NULL AND auth.uid() = id);

-- Prevent authenticated customers from escalating their own role, permissions, or disabled state
CREATE OR REPLACE FUNCTION public.prevent_profile_privilege_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' AND current_user NOT IN ('postgres', 'supabase_admin') THEN
    NEW.role := OLD.role;
    NEW.is_disabled := OLD.is_disabled;
    NEW.status := OLD.status;
    NEW.permissions := OLD.permissions;
    NEW.assigned_event_ids := OLD.assigned_event_ids;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_profile_privilege_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_profile_privilege_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_profile_privilege_escalation();

-- Activity & Security Logs: Strictly server-only (no client SELECT or mutation)
DROP POLICY IF EXISTS "No public access to activities" ON public.activities;
CREATE POLICY "No public access to activities"
  ON public.activities FOR ALL
  USING (FALSE)
  WITH CHECK (FALSE);

DROP POLICY IF EXISTS "No public access to activity_logs" ON public.activity_logs;
CREATE POLICY "No public access to activity_logs"
  ON public.activity_logs FOR ALL
  USING (FALSE)
  WITH CHECK (FALSE);

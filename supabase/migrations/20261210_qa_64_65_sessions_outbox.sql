-- =====================================================================
-- Ticket Mahal — QA #64 & #65 Session Security & Durable Email Outbox
-- Non-destructive migration preserving all existing bookings & tickets
-- =====================================================================

-- 1. Durable Transactional Email Outbox Queue (QA #65)
CREATE TABLE IF NOT EXISTS public.email_outbox (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key TEXT NOT NULL UNIQUE,
  booking_number TEXT NOT NULL,
  notification_type TEXT NOT NULL DEFAULT 'booking_confirmation',
  recipient_email TEXT NOT NULL,
  sender_address TEXT,
  subject TEXT,
  status TEXT NOT NULL DEFAULT 'pending', -- pending | processing | accepted | delivered | delayed | bounced | failed
  attempt_count INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 4,
  next_retry_at TIMESTAMPTZ,
  provider_message_id TEXT,
  last_error TEXT,
  permanent_failure BOOLEAN NOT NULL DEFAULT FALSE,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  queued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  bounced_at TIMESTAMPTZ,
  payload_snapshot JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_email_outbox_status_retry
  ON public.email_outbox (status, next_retry_at);
CREATE INDEX IF NOT EXISTS idx_email_outbox_booking
  ON public.email_outbox (booking_number);
CREATE INDEX IF NOT EXISTS idx_email_outbox_provider_id
  ON public.email_outbox (provider_message_id);

-- 2. Extend bookings with confirmation email audit metrics
ALTER TABLE IF EXISTS public.bookings
  ADD COLUMN IF NOT EXISTS confirmation_email_status TEXT DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS confirmation_email_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS confirmation_email_accepted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS confirmation_email_delivered_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS confirmation_email_attempts INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS confirmation_email_error TEXT,
  ADD COLUMN IF NOT EXISTS owner_email_status TEXT;

-- 3. Strict RLS on email_outbox (server/service-role only)
ALTER TABLE public.email_outbox ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "No public read on email_outbox" ON public.email_outbox;
CREATE POLICY "No public read on email_outbox"
  ON public.email_outbox FOR ALL
  USING (FALSE)
  WITH CHECK (FALSE);

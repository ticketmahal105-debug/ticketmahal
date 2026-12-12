-- =====================================================================
-- Ticket Mahal — QA #40, #41, #42, #43, #56 & #57 Migration
-- Non-destructive schema extensions for Terms Acceptance, Guest Checkout,
-- Normalized Customer Profiles, and Duplicate Account Diagnostics.
-- Note: Never adds a UNIQUE constraint to bookings.customer_email
-- so customers can complete repeat guest or registered purchases.
-- =====================================================================

-- 1. Extend public.bookings with explicit Terms Acceptance & Guest/Auth audit fields
ALTER TABLE IF EXISTS public.bookings
  ADD COLUMN IF NOT EXISTS checkout_type TEXT,
  ADD COLUMN IF NOT EXISTS auth_provider TEXT,
  ADD COLUMN IF NOT EXISTS terms_accepted BOOLEAN,
  ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS terms_version TEXT,
  ADD COLUMN IF NOT EXISTS refund_policy_version TEXT;

CREATE INDEX IF NOT EXISTS idx_bookings_checkout_type
  ON public.bookings (checkout_type);

CREATE INDEX IF NOT EXISTS idx_bookings_customer_email_lower
  ON public.bookings (LOWER(TRIM(customer_email)));

-- 2. Extend public.carts with checkout_type metadata
ALTER TABLE IF EXISTS public.carts
  ADD COLUMN IF NOT EXISTS checkout_type TEXT;

-- 3. Extend public.profiles with auth_provider & normalized email trigger (idempotent on id)
ALTER TABLE IF EXISTS public.profiles
  ADD COLUMN IF NOT EXISTS auth_provider TEXT,
  ADD COLUMN IF NOT EXISTS email_verified BOOLEAN DEFAULT FALSE;

CREATE OR REPLACE FUNCTION public.normalize_profile_email_and_phone()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.email IS NOT NULL THEN
    NEW.email := LOWER(TRIM(NEW.email));
  END IF;
  IF NEW.phone IS NOT NULL THEN
    NEW.phone := NULLIF(TRIM(NEW.phone), '');
    IF NEW.phone = '+971500000000' THEN
      NEW.phone := NULL;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_normalize_profile_email_and_phone ON public.profiles;
CREATE TRIGGER trg_normalize_profile_email_and_phone
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.normalize_profile_email_and_phone();

-- 4. Non-destructive Duplicate Profile Email Diagnostic View (QA #56)
CREATE OR REPLACE VIEW public.v_duplicate_customer_profiles AS
SELECT
  LOWER(TRIM(email)) AS normalized_email,
  COUNT(*) AS profile_count,
  ARRAY_AGG(id ORDER BY created_at ASC) AS profile_ids,
  MIN(created_at) AS earliest_created_at,
  MAX(created_at) AS latest_created_at
FROM public.profiles
WHERE email IS NOT NULL AND TRIM(email) <> ''
GROUP BY LOWER(TRIM(email))
HAVING COUNT(*) > 1;

-- 5. Enforce case-insensitive email uniqueness on public.profiles when no legacy duplicates exist
DO $$
DECLARE
  dup_count INTEGER := 0;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'profiles'
  ) THEN
    SELECT COUNT(*) INTO dup_count FROM public.v_duplicate_customer_profiles;
    IF dup_count = 0 THEN
      -- Safe to normalize & enforce unique index on normalized email
      UPDATE public.profiles
      SET email = LOWER(TRIM(email))
      WHERE email IS NOT NULL AND email <> LOWER(TRIM(email));

      CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_normalized_email_unique
        ON public.profiles (LOWER(TRIM(email)))
        WHERE email IS NOT NULL AND TRIM(email) <> '';
    ELSE
      RAISE NOTICE 'Skipped unique email index on public.profiles: % duplicate normalized email group(s) found in public.v_duplicate_customer_profiles. Review manually before merging.', dup_count;
    END IF;
  END IF;
END
$$;

-- 6. Idempotent Supabase Auth user -> public.profiles sync function (uses ON CONFLICT (id))
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email TEXT := LOWER(TRIM(COALESCE(NEW.email, '')));
  v_first TEXT := NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data ->> 'first_name', '')), '');
  v_last TEXT := NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data ->> 'last_name', '')), '');
  v_phone TEXT := NULLIF(TRIM(COALESCE(NEW.raw_user_meta_data ->> 'phone', '')), '');
  v_provider TEXT := COALESCE(NEW.raw_app_meta_data ->> 'provider', 'email');
BEGIN
  IF v_phone = '+971500000000' THEN
    v_phone := NULL;
  END IF;

  INSERT INTO public.profiles (id, email, first_name, last_name, phone, auth_provider, email_verified, updated_at)
  VALUES (
    NEW.id,
    v_email,
    v_first,
    v_last,
    v_phone,
    v_provider,
    NEW.email_confirmed_at IS NOT NULL,
    NOW()
  )
  ON CONFLICT (id) DO UPDATE SET
    email = COALESCE(NULLIF(EXCLUDED.email, ''), public.profiles.email),
    first_name = COALESCE(EXCLUDED.first_name, public.profiles.first_name),
    last_name = COALESCE(EXCLUDED.last_name, public.profiles.last_name),
    phone = COALESCE(EXCLUDED.phone, public.profiles.phone),
    auth_provider = COALESCE(EXCLUDED.auth_provider, public.profiles.auth_provider),
    email_verified = public.profiles.email_verified OR EXCLUDED.email_verified,
    updated_at = NOW();

  RETURN NEW;
END;
$$;

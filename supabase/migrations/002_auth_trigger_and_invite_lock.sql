-- SafeDeal Migration 002: Auth Signup Trigger & Seller Acceptance Lock
-- Fixes:
-- 1. Guarantees a public.profiles row on auth.users signup (on_auth_user_created).
-- 2. Locks accept_deal() to either a single-use cryptographic invite token
--    (hashed with SHA-256) OR a verified email/phone match in auth.users.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. AUTO-CREATE PROFILE ON AUTH SIGNUP
-- ============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, phone, role)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', 'SafeDeal User'),
    NEW.phone,
    'USER'
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- ============================================================================
-- 2. INVITE TOKEN COLUMNS ON DEALS
-- ============================================================================

ALTER TABLE public.deals
  ADD COLUMN IF NOT EXISTS invite_token_hash TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS invite_expires_at TIMESTAMPTZ;

-- ============================================================================
-- 3. UPDATE submit_deal() TO ISSUE SINGLE-USE INVITE TOKEN
-- ============================================================================

DROP FUNCTION IF EXISTS public.submit_deal(UUID);

CREATE OR REPLACE FUNCTION public.submit_deal(p_deal_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deal public.deals;
  v_raw_token TEXT;
  v_token_hash TEXT;
BEGIN
  SELECT * INTO v_deal FROM public.deals WHERE id = p_deal_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Deal not found'; END IF;
  IF v_deal.buyer_id <> auth.uid() THEN RAISE EXCEPTION 'Only the buyer can submit this deal'; END IF;
  IF v_deal.status <> 'DRAFT' THEN RAISE EXCEPTION 'Deal must be in DRAFT state'; END IF;

  -- Generate 24 random bytes -> 48-char hex token; store only SHA-256 hash
  v_raw_token := encode(gen_random_bytes(24), 'hex');
  v_token_hash := encode(digest(v_raw_token, 'sha256'), 'hex');

  UPDATE public.deals
  SET status = 'PENDING_SELLER_ACCEPTANCE',
      invite_token_hash = v_token_hash,
      invite_expires_at = now() + interval '7 days',
      updated_at = now()
  WHERE id = p_deal_id
  RETURNING * INTO v_deal;

  INSERT INTO public.audit_logs (deal_id, actor_id, action, from_status, to_status)
  VALUES (p_deal_id, auth.uid(), 'SUBMIT_DEAL', 'DRAFT', 'PENDING_SELLER_ACCEPTANCE');

  RETURN jsonb_build_object(
    'deal_id', v_deal.id,
    'status', v_deal.status,
    'invite_token', v_raw_token,
    'invite_expires_at', v_deal.invite_expires_at
  );
END;
$$;

-- ============================================================================
-- 4. HARDEN accept_deal() WITH INVITE TOKEN OR VERIFIED CONTACT MATCH
-- ============================================================================

DROP FUNCTION IF EXISTS public.accept_deal(UUID);

CREATE OR REPLACE FUNCTION public.accept_deal(
  p_deal_id UUID,
  p_invite_token TEXT DEFAULT NULL
)
RETURNS public.deals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deal public.deals;
  v_caller_id UUID := auth.uid();
  v_verified_email TEXT;
  v_verified_phone TEXT;
  v_has_valid_token BOOLEAN := FALSE;
  v_has_verified_contact BOOLEAN := FALSE;
BEGIN
  IF v_caller_id IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;

  SELECT * INTO v_deal FROM public.deals WHERE id = p_deal_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Deal not found'; END IF;
  IF v_deal.buyer_id = v_caller_id THEN RAISE EXCEPTION 'Buyer cannot accept their own deal'; END IF;
  IF v_deal.status <> 'PENDING_SELLER_ACCEPTANCE' THEN
    RAISE EXCEPTION 'Deal is not awaiting seller acceptance';
  END IF;
  IF v_deal.seller_id IS NOT NULL AND v_deal.seller_id <> v_caller_id THEN
    RAISE EXCEPTION 'Deal is assigned to another seller';
  END IF;

  -- Check 1: Valid, unexpired cryptographic invite token
  IF p_invite_token IS NOT NULL AND v_deal.invite_token_hash IS NOT NULL THEN
    IF v_deal.invite_expires_at IS NOT NULL AND v_deal.invite_expires_at >= now() THEN
      IF encode(digest(p_invite_token, 'sha256'), 'hex') = v_deal.invite_token_hash THEN
        v_has_valid_token := TRUE;
      END IF;
    END IF;
  END IF;

  -- Check 2: Confirmed email or confirmed phone in auth.users matches seller_contact
  SELECT
    CASE WHEN email_confirmed_at IS NOT NULL THEN lower(email) ELSE NULL END,
    CASE WHEN phone_confirmed_at IS NOT NULL THEN phone ELSE NULL END
  INTO v_verified_email, v_verified_phone
  FROM auth.users
  WHERE id = v_caller_id;

  IF (v_verified_email IS NOT NULL AND v_verified_email = lower(trim(v_deal.seller_contact)))
     OR (v_verified_phone IS NOT NULL AND v_verified_phone = trim(v_deal.seller_contact)) THEN
    v_has_verified_contact := TRUE;
  END IF;

  IF NOT v_has_valid_token AND NOT v_has_verified_contact THEN
    RAISE EXCEPTION 'Acceptance denied: valid invite token or verified matching contact required';
  END IF;

  -- Bind seller and immediately invalidate the single-use invite token
  UPDATE public.deals
  SET seller_id = v_caller_id,
      status = 'PENDING_PAYMENT',
      invite_token_hash = NULL,
      invite_expires_at = NULL,
      updated_at = now()
  WHERE id = p_deal_id
  RETURNING * INTO v_deal;

  INSERT INTO public.audit_logs (deal_id, actor_id, action, from_status, to_status, metadata)
  VALUES (
    p_deal_id,
    v_caller_id,
    'ACCEPT_DEAL',
    'PENDING_SELLER_ACCEPTANCE',
    'PENDING_PAYMENT',
    jsonb_build_object(
      'accepted_via',
      CASE WHEN v_has_valid_token THEN 'invite_token' ELSE 'verified_contact' END
    )
  );

  RETURN v_deal;
END;
$$;

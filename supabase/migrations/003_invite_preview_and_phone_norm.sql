-- SafeDeal Migration 003: Invite Preview RPC & Nigerian Contact Normalization
-- Fixes:
-- 1. Allows authenticated sellers with a valid invite token to preview deal terms
--    before accept_deal() binds their seller_id.
-- 2. Normalizes Nigerian local phone formats (080.../234...) to E.164 (+234...)
--    and emails to lowercase for verified contact matching.

-- ============================================================================
-- 1. CONTACT NORMALIZATION HELPER
-- ============================================================================

CREATE OR REPLACE FUNCTION public.normalize_contact(p_contact TEXT)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_clean TEXT;
BEGIN
  IF p_contact IS NULL THEN
    RETURN NULL;
  END IF;

  v_clean := regexp_replace(trim(p_contact), '[\s\-()]+', '', 'g');

  IF v_clean LIKE '%@%' THEN
    RETURN lower(v_clean);
  END IF;

  -- Nigerian 11-digit local format (070, 080, 081, 090, 091) -> +234...
  IF v_clean ~ '^0[789][01][0-9]{8}$' THEN
    RETURN '+234' || substr(v_clean, 2);
  END IF;

  -- Nigerian 13-digit without '+' -> +234...
  IF v_clean ~ '^234[789][01][0-9]{8}$' THEN
    RETURN '+' || v_clean;
  END IF;

  RETURN v_clean;
END;
$$;

-- ============================================================================
-- 2. READ-ONLY INVITE PREVIEW RPC
-- ============================================================================

CREATE OR REPLACE FUNCTION public.preview_deal_invite(
  p_deal_id UUID,
  p_invite_token TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deal RECORD;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_invite_token IS NULL OR length(trim(p_invite_token)) = 0 THEN
    RAISE EXCEPTION 'Invite token is required';
  END IF;

  SELECT
    d.id,
    d.title,
    d.description,
    d.amount_kobo,
    d.currency,
    d.delivery_terms,
    d.confirmation_deadline,
    d.status,
    d.invite_token_hash,
    d.invite_expires_at,
    p.full_name AS buyer_name
  INTO v_deal
  FROM public.deals d
  JOIN public.profiles p ON p.id = d.buyer_id
  WHERE d.id = p_deal_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Deal not found';
  END IF;

  IF v_deal.status <> 'PENDING_SELLER_ACCEPTANCE'
     OR v_deal.invite_token_hash IS NULL
     OR v_deal.invite_expires_at IS NULL
     OR v_deal.invite_expires_at < now()
     OR encode(digest(p_invite_token, 'sha256'), 'hex') <> v_deal.invite_token_hash THEN
    RAISE EXCEPTION 'Invalid or expired invite link';
  END IF;

  RETURN jsonb_build_object(
    'id', v_deal.id,
    'title', v_deal.title,
    'description', v_deal.description,
    'amount_kobo', v_deal.amount_kobo,
    'currency', v_deal.currency,
    'delivery_terms', v_deal.delivery_terms,
    'confirmation_deadline', v_deal.confirmation_deadline,
    'status', v_deal.status,
    'buyer_name', v_deal.buyer_name
  );
END;
$$;

-- ============================================================================
-- 3. UPDATE accept_deal() TO USE normalize_contact()
-- ============================================================================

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
  v_norm_target TEXT;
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

  IF p_invite_token IS NOT NULL AND v_deal.invite_token_hash IS NOT NULL THEN
    IF v_deal.invite_expires_at IS NOT NULL AND v_deal.invite_expires_at >= now() THEN
      IF encode(digest(p_invite_token, 'sha256'), 'hex') = v_deal.invite_token_hash THEN
        v_has_valid_token := TRUE;
      END IF;
    END IF;
  END IF;

  SELECT
    CASE WHEN email_confirmed_at IS NOT NULL THEN public.normalize_contact(email) ELSE NULL END,
    CASE WHEN phone_confirmed_at IS NOT NULL THEN public.normalize_contact(phone) ELSE NULL END
  INTO v_verified_email, v_verified_phone
  FROM auth.users
  WHERE id = v_caller_id;

  v_norm_target := public.normalize_contact(v_deal.seller_contact);

  IF (v_verified_email IS NOT NULL AND v_verified_email = v_norm_target)
     OR (v_verified_phone IS NOT NULL AND v_verified_phone = v_norm_target) THEN
    v_has_verified_contact := TRUE;
  END IF;

  IF NOT v_has_valid_token AND NOT v_has_verified_contact THEN
    RAISE EXCEPTION 'Acceptance denied: valid invite token or verified matching contact required';
  END IF;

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

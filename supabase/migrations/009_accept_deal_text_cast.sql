-- SafeDeal Migration 009: Ensure public.normalize_contact(TEXT) & explicit TEXT casts in accept_deal()
-- Fixes: `ERROR: function public.normalize_contact(text) does not exist`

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

  IF v_clean ~ '^0[789][01][0-9]{8}$' THEN
    RETURN '+234' || substr(v_clean, 2);
  END IF;

  IF v_clean ~ '^234[789][01][0-9]{8}$' THEN
    RETURN '+' || v_clean;
  END IF;

  RETURN v_clean;
END;
$$;

CREATE OR REPLACE FUNCTION public.accept_deal(
  p_deal_id UUID,
  p_invite_token TEXT DEFAULT NULL
)
RETURNS deals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_deal deals;
  v_caller_id UUID := auth.uid();
  v_verified_email TEXT;
  v_verified_phone TEXT;
  v_norm_target TEXT;
  v_has_valid_token BOOLEAN := FALSE;
  v_has_verified_contact BOOLEAN := FALSE;
BEGIN
  IF v_caller_id IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;

  SELECT * INTO v_deal FROM deals WHERE id = p_deal_id FOR UPDATE;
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
    CASE WHEN email_confirmed_at IS NOT NULL THEN public.normalize_contact(email::TEXT) ELSE NULL END,
    CASE WHEN phone_confirmed_at IS NOT NULL THEN public.normalize_contact(phone::TEXT) ELSE NULL END
  INTO v_verified_email, v_verified_phone
  FROM auth.users
  WHERE id = v_caller_id;

  v_norm_target := public.normalize_contact(v_deal.seller_contact::TEXT);

  IF (v_verified_email IS NOT NULL AND v_verified_email = v_norm_target)
     OR (v_verified_phone IS NOT NULL AND v_verified_phone = v_norm_target) THEN
    v_has_verified_contact := TRUE;
  END IF;

  IF NOT v_has_valid_token AND NOT v_has_verified_contact THEN
    RAISE EXCEPTION 'Acceptance denied: valid invite token or verified matching contact required';
  END IF;

  UPDATE deals
  SET seller_id = v_caller_id,
      status = 'PENDING_PAYMENT',
      invite_token_hash = NULL,
      invite_expires_at = NULL,
      updated_at = now()
  WHERE id = p_deal_id
  RETURNING * INTO v_deal;

  INSERT INTO audit_logs (deal_id, actor_id, action, from_status, to_status, metadata)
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

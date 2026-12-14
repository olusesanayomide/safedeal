-- SafeDeal Migration 005: updated_at Triggers & Remaining Lifecycle RPCs

-- ============================================================================
-- 1. AUTO-MAINTAIN updated_at ON profiles & deals
-- ============================================================================

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON profiles
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_deals_updated_at
  BEFORE UPDATE ON deals
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- ============================================================================
-- 2. cancel_deal (DRAFT -> CANCELLED | PENDING_SELLER_ACCEPTANCE -> CANCELLED)
-- ============================================================================

CREATE OR REPLACE FUNCTION cancel_deal(p_deal_id UUID)
RETURNS deals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deal deals;
  v_caller_id UUID := auth.uid();
  v_prev_status TEXT;
BEGIN
  IF v_caller_id IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;

  SELECT * INTO v_deal FROM deals WHERE id = p_deal_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Deal not found'; END IF;

  IF v_deal.status = 'DRAFT' THEN
    IF v_deal.buyer_id <> v_caller_id THEN
      RAISE EXCEPTION 'Only the buyer can cancel a DRAFT deal';
    END IF;
  ELSIF v_deal.status = 'PENDING_SELLER_ACCEPTANCE' THEN
    IF v_caller_id <> v_deal.buyer_id
       AND (v_deal.seller_id IS NULL OR v_caller_id <> v_deal.seller_id) THEN
      RAISE EXCEPTION 'Only deal participants can cancel this deal';
    END IF;
  ELSE
    RAISE EXCEPTION 'Cannot cancel deal from state %', v_deal.status;
  END IF;

  v_prev_status := v_deal.status;

  UPDATE deals
  SET status = 'CANCELLED',
      invite_token_hash = NULL,
      invite_expires_at = NULL
  WHERE id = p_deal_id
  RETURNING * INTO v_deal;

  INSERT INTO audit_logs (deal_id, actor_id, action, from_status, to_status)
  VALUES (p_deal_id, v_caller_id, 'CANCEL_DEAL', v_prev_status, 'CANCELLED');

  RETURN v_deal;
END;
$$;

-- ============================================================================
-- 3. expire_deal (PENDING_PAYMENT -> EXPIRED)
-- ============================================================================

CREATE OR REPLACE FUNCTION expire_deal(p_deal_id UUID)
RETURNS deals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deal deals;
  v_caller_id UUID := auth.uid();
BEGIN
  SELECT * INTO v_deal FROM deals WHERE id = p_deal_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Deal not found'; END IF;

  IF v_deal.status <> 'PENDING_PAYMENT' THEN
    RAISE EXCEPTION 'Only PENDING_PAYMENT deals can expire (current: %)', v_deal.status;
  END IF;

  IF v_deal.confirmation_deadline >= now() THEN
    RAISE EXCEPTION 'Deal deadline has not passed yet';
  END IF;

  IF v_caller_id IS NOT NULL
     AND v_caller_id <> v_deal.buyer_id
     AND v_caller_id <> v_deal.seller_id
     AND NOT is_mediator(v_caller_id) THEN
    RAISE EXCEPTION 'Unauthorized to expire this deal';
  END IF;

  UPDATE deals
  SET status = 'EXPIRED'
  WHERE id = p_deal_id
  RETURNING * INTO v_deal;

  INSERT INTO audit_logs (deal_id, actor_id, action, from_status, to_status)
  VALUES (p_deal_id, v_caller_id, 'EXPIRE_DEAL', 'PENDING_PAYMENT', 'EXPIRED');

  RETURN v_deal;
END;
$$;

-- ============================================================================
-- 4. complete_refund (REFUND_PENDING -> REFUNDED)
-- ============================================================================

CREATE OR REPLACE FUNCTION complete_refund(
  p_deal_id UUID,
  p_refund_notes TEXT DEFAULT NULL
)
RETURNS deals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deal deals;
  v_caller_id UUID := auth.uid();
BEGIN
  IF NOT is_mediator(v_caller_id) THEN
    RAISE EXCEPTION 'Only a mediator can mark a refund completed';
  END IF;

  SELECT * INTO v_deal FROM deals WHERE id = p_deal_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Deal not found'; END IF;

  IF v_deal.status <> 'REFUND_PENDING' THEN
    RAISE EXCEPTION 'Deal must be in REFUND_PENDING state (current: %)', v_deal.status;
  END IF;

  UPDATE deals
  SET status = 'REFUNDED'
  WHERE id = p_deal_id
  RETURNING * INTO v_deal;

  INSERT INTO audit_logs (deal_id, actor_id, action, from_status, to_status, metadata)
  VALUES (
    p_deal_id,
    v_caller_id,
    'COMPLETE_REFUND',
    'REFUND_PENDING',
    'REFUNDED',
    jsonb_build_object('refund_notes', COALESCE(p_refund_notes, ''))
  );

  RETURN v_deal;
END;
$$;

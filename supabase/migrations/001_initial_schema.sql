-- SafeDeal MVP Initial Schema
-- Enforces: 6-table model, integer kobo (BIGINT), strict RLS,
-- append-only double-entry ledger, and atomic row-locked RPCs.

-- ============================================================================
-- 1. ENUMS
-- ============================================================================

CREATE TYPE public.user_role AS ENUM ('USER', 'MEDIATOR');

CREATE TYPE public.deal_status AS ENUM (
  'DRAFT',
  'PENDING_SELLER_ACCEPTANCE',
  'PENDING_PAYMENT',
  'FUNDED',
  'PROOF_SUBMITTED',
  'RELEASED',
  'CANCELLED',
  'EXPIRED',
  'DISPUTED',
  'REFUND_PENDING',
  'REFUNDED'
);

CREATE TYPE public.ledger_account AS ENUM (
  'BUYER_PAYSTACK',
  'ESCROW_POOL',
  'SELLER_PAYOUT',
  'BUYER_REFUND'
);

CREATE TYPE public.ledger_direction AS ENUM ('DEBIT', 'CREDIT');

CREATE TYPE public.dispute_status AS ENUM (
  'OPEN',
  'RESOLVED_RELEASE',
  'RESOLVED_REFUND'
);

-- ============================================================================
-- 2. TABLES (6 CORE TABLES)
-- ============================================================================

CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  phone TEXT,
  email TEXT NOT NULL,
  role public.user_role NOT NULL DEFAULT 'USER',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.deals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id UUID NOT NULL REFERENCES public.profiles(id),
  seller_id UUID REFERENCES public.profiles(id),
  seller_contact TEXT NOT NULL,
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 3 AND 120),
  description TEXT,
  amount_kobo BIGINT NOT NULL CHECK (amount_kobo >= 100000), -- min ₦1,000.00
  currency TEXT NOT NULL DEFAULT 'NGN' CHECK (currency = 'NGN'),
  delivery_terms TEXT NOT NULL,
  confirmation_deadline TIMESTAMPTZ NOT NULL,
  status public.deal_status NOT NULL DEFAULT 'DRAFT',
  provider_reference TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT deals_distinct_parties CHECK (seller_id IS NULL OR buyer_id <> seller_id)
);

CREATE TABLE public.delivery_proofs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id UUID NOT NULL REFERENCES public.deals(id) ON DELETE RESTRICT,
  submitted_by UUID NOT NULL REFERENCES public.profiles(id),
  storage_path TEXT NOT NULL,
  tracking_info TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.disputes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id UUID NOT NULL UNIQUE REFERENCES public.deals(id) ON DELETE RESTRICT,
  raised_by UUID NOT NULL REFERENCES public.profiles(id),
  reason TEXT NOT NULL CHECK (char_length(reason) >= 10),
  evidence_notes TEXT,
  status public.dispute_status NOT NULL DEFAULT 'OPEN',
  mediator_id UUID REFERENCES public.profiles(id),
  resolution_notes TEXT,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public.ledger_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id UUID NOT NULL REFERENCES public.deals(id) ON DELETE RESTRICT,
  transaction_group_id UUID NOT NULL,
  account public.ledger_account NOT NULL,
  direction public.ledger_direction NOT NULL,
  amount_kobo BIGINT NOT NULL CHECK (amount_kobo > 0),
  provider_reference TEXT,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX idx_ledger_provider_idempotency
  ON public.ledger_entries (provider_reference, account, direction)
  WHERE provider_reference IS NOT NULL;

CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deal_id UUID REFERENCES public.deals(id) ON DELETE RESTRICT,
  actor_id UUID REFERENCES public.profiles(id),
  action TEXT NOT NULL,
  from_status public.deal_status,
  to_status public.deal_status,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- 3. HELPER FUNCTIONS & ROW-LEVEL SECURITY (RLS)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_mediator(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = p_user_id AND role = 'MEDIATOR'
  );
$$;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_proofs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Profiles: users read own profile (or mediators read all); users cannot escalate role
CREATE POLICY "profiles_select_own_or_mediator"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id OR public.is_mediator(auth.uid()));

CREATE POLICY "profiles_insert_own"
  ON public.profiles FOR INSERT
  WITH CHECK (auth.uid() = id AND role = 'USER');

CREATE POLICY "profiles_update_own"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

REVOKE UPDATE (role) ON public.profiles FROM authenticated;

-- Deals: participants & mediators can read; buyer can insert DRAFT; NO direct client UPDATE/DELETE
CREATE POLICY "deals_select_participants"
  ON public.deals FOR SELECT
  USING (
    auth.uid() = buyer_id
    OR auth.uid() = seller_id
    OR public.is_mediator(auth.uid())
  );

CREATE POLICY "deals_insert_buyer_draft"
  ON public.deals FOR INSERT
  WITH CHECK (auth.uid() = buyer_id AND status = 'DRAFT');

REVOKE UPDATE, DELETE ON public.deals FROM authenticated;

-- Delivery proofs: participants & mediators can read; mutations via RPC
CREATE POLICY "proofs_select_participants"
  ON public.delivery_proofs FOR SELECT
  USING (
    public.is_mediator(auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.deals d
      WHERE d.id = deal_id AND (d.buyer_id = auth.uid() OR d.seller_id = auth.uid())
    )
  );

-- Disputes: participants & mediators can read; mutations via RPC
CREATE POLICY "disputes_select_participants"
  ON public.disputes FOR SELECT
  USING (
    public.is_mediator(auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.deals d
      WHERE d.id = deal_id AND (d.buyer_id = auth.uid() OR d.seller_id = auth.uid())
    )
  );

-- Ledger & Audit logs: append-only via RPC/Edge Functions; participants & mediators can read
CREATE POLICY "ledger_select_participants"
  ON public.ledger_entries FOR SELECT
  USING (
    public.is_mediator(auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.deals d
      WHERE d.id = deal_id AND (d.buyer_id = auth.uid() OR d.seller_id = auth.uid())
    )
  );

CREATE POLICY "audit_select_participants"
  ON public.audit_logs FOR SELECT
  USING (
    public.is_mediator(auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.deals d
      WHERE d.id = deal_id AND (d.buyer_id = auth.uid() OR d.seller_id = auth.uid())
    )
  );

-- ============================================================================
-- 4. ATOMIC ROW-LOCKED RPCs
-- ============================================================================

-- 4.1 Buyer submits DRAFT deal for seller acceptance
CREATE OR REPLACE FUNCTION public.submit_deal(p_deal_id UUID)
RETURNS public.deals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deal public.deals;
BEGIN
  SELECT * INTO v_deal FROM public.deals WHERE id = p_deal_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Deal not found'; END IF;
  IF v_deal.buyer_id <> auth.uid() THEN RAISE EXCEPTION 'Only the buyer can submit this deal'; END IF;
  IF v_deal.status <> 'DRAFT' THEN RAISE EXCEPTION 'Deal must be in DRAFT state'; END IF;

  UPDATE public.deals
  SET status = 'PENDING_SELLER_ACCEPTANCE', updated_at = now()
  WHERE id = p_deal_id
  RETURNING * INTO v_deal;

  INSERT INTO public.audit_logs (deal_id, actor_id, action, from_status, to_status)
  VALUES (p_deal_id, auth.uid(), 'SUBMIT_DEAL', 'DRAFT', 'PENDING_SELLER_ACCEPTANCE');

  RETURN v_deal;
END;
$$;

-- 4.2 Seller accepts deal terms
CREATE OR REPLACE FUNCTION public.accept_deal(p_deal_id UUID)
RETURNS public.deals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deal public.deals;
  v_caller_id UUID := auth.uid();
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

  UPDATE public.deals
  SET seller_id = v_caller_id, status = 'PENDING_PAYMENT', updated_at = now()
  WHERE id = p_deal_id
  RETURNING * INTO v_deal;

  INSERT INTO public.audit_logs (deal_id, actor_id, action, from_status, to_status)
  VALUES (p_deal_id, v_caller_id, 'ACCEPT_DEAL', 'PENDING_SELLER_ACCEPTANCE', 'PENDING_PAYMENT');

  RETURN v_deal;
END;
$$;

-- 4.3 Edge Function (service_role only) settles verified Paystack payment
CREATE OR REPLACE FUNCTION public.fund_deal_from_webhook(
  p_deal_id UUID,
  p_provider_reference TEXT,
  p_amount_kobo BIGINT
)
RETURNS public.deals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deal public.deals;
  v_tx_group UUID := gen_random_uuid();
BEGIN
  SELECT * INTO v_deal FROM public.deals WHERE id = p_deal_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Deal not found'; END IF;

  -- Idempotent return if this exact provider_reference already funded the deal
  IF v_deal.status = 'FUNDED' AND v_deal.provider_reference = p_provider_reference THEN
    RETURN v_deal;
  END IF;

  IF v_deal.status <> 'PENDING_PAYMENT' THEN
    RAISE EXCEPTION 'Deal is not in PENDING_PAYMENT state (current: %)', v_deal.status;
  END IF;

  IF v_deal.amount_kobo <> p_amount_kobo THEN
    RAISE EXCEPTION 'Amount mismatch: expected %, got %', v_deal.amount_kobo, p_amount_kobo;
  END IF;

  UPDATE public.deals
  SET status = 'FUNDED', provider_reference = p_provider_reference, updated_at = now()
  WHERE id = p_deal_id
  RETURNING * INTO v_deal;

  INSERT INTO public.ledger_entries (
    deal_id, transaction_group_id, account, direction, amount_kobo, provider_reference, description
  ) VALUES
    (p_deal_id, v_tx_group, 'BUYER_PAYSTACK', 'DEBIT', p_amount_kobo, p_provider_reference, 'Buyer Paystack funding'),
    (p_deal_id, v_tx_group, 'ESCROW_POOL', 'CREDIT', p_amount_kobo, p_provider_reference, 'Escrow pool holds deal funds');

  INSERT INTO public.audit_logs (deal_id, actor_id, action, from_status, to_status, metadata)
  VALUES (
    p_deal_id,
    NULL,
    'FUND_DEAL_WEBHOOK',
    'PENDING_PAYMENT',
    'FUNDED',
    jsonb_build_object('provider_reference', p_provider_reference, 'amount_kobo', p_amount_kobo)
  );

  RETURN v_deal;
END;
$$;

REVOKE ALL ON FUNCTION public.fund_deal_from_webhook(UUID, TEXT, BIGINT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fund_deal_from_webhook(UUID, TEXT, BIGINT) TO service_role;

-- 4.4 Seller submits delivery proof
CREATE OR REPLACE FUNCTION public.submit_delivery_proof(
  p_deal_id UUID,
  p_storage_path TEXT,
  p_tracking_info TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS public.deals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deal public.deals;
BEGIN
  SELECT * INTO v_deal FROM public.deals WHERE id = p_deal_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Deal not found'; END IF;
  IF v_deal.seller_id <> auth.uid() THEN RAISE EXCEPTION 'Only the seller can submit delivery proof'; END IF;
  IF v_deal.status <> 'FUNDED' THEN RAISE EXCEPTION 'Deal must be FUNDED before submitting proof'; END IF;

  INSERT INTO public.delivery_proofs (deal_id, submitted_by, storage_path, tracking_info, notes)
  VALUES (p_deal_id, auth.uid(), p_storage_path, p_tracking_info, p_notes);

  UPDATE public.deals
  SET status = 'PROOF_SUBMITTED', updated_at = now()
  WHERE id = p_deal_id
  RETURNING * INTO v_deal;

  INSERT INTO public.audit_logs (deal_id, actor_id, action, from_status, to_status)
  VALUES (p_deal_id, auth.uid(), 'SUBMIT_DELIVERY_PROOF', 'FUNDED', 'PROOF_SUBMITTED');

  RETURN v_deal;
END;
$$;

-- 4.5 Buyer releases funds atomically
CREATE OR REPLACE FUNCTION public.release_deal(p_deal_id UUID)
RETURNS public.deals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deal public.deals;
  v_tx_group UUID := gen_random_uuid();
BEGIN
  SELECT * INTO v_deal FROM public.deals WHERE id = p_deal_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Deal not found'; END IF;
  IF v_deal.buyer_id <> auth.uid() THEN RAISE EXCEPTION 'Only the buyer can release funds'; END IF;
  IF v_deal.status <> 'PROOF_SUBMITTED' THEN
    RAISE EXCEPTION 'Cannot release deal from state %', v_deal.status;
  END IF;

  UPDATE public.deals
  SET status = 'RELEASED', updated_at = now()
  WHERE id = p_deal_id
  RETURNING * INTO v_deal;

  INSERT INTO public.ledger_entries (
    deal_id, transaction_group_id, account, direction, amount_kobo, description
  ) VALUES
    (p_deal_id, v_tx_group, 'ESCROW_POOL', 'DEBIT', v_deal.amount_kobo, 'Escrow pool released'),
    (p_deal_id, v_tx_group, 'SELLER_PAYOUT', 'CREDIT', v_deal.amount_kobo, 'Seller payout credited');

  INSERT INTO public.audit_logs (deal_id, actor_id, action, from_status, to_status)
  VALUES (p_deal_id, auth.uid(), 'RELEASE_DEAL', 'PROOF_SUBMITTED', 'RELEASED');

  RETURN v_deal;
END;
$$;

-- 4.6 Buyer or Seller raises a dispute
CREATE OR REPLACE FUNCTION public.raise_dispute(
  p_deal_id UUID,
  p_reason TEXT,
  p_evidence_notes TEXT DEFAULT NULL
)
RETURNS public.deals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deal public.deals;
  v_prev_status public.deal_status;
BEGIN
  SELECT * INTO v_deal FROM public.deals WHERE id = p_deal_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Deal not found'; END IF;
  IF auth.uid() NOT IN (v_deal.buyer_id, v_deal.seller_id) THEN
    RAISE EXCEPTION 'Only deal participants can raise a dispute';
  END IF;
  IF v_deal.status NOT IN ('FUNDED', 'PROOF_SUBMITTED') THEN
    RAISE EXCEPTION 'Disputes can only be raised on FUNDED or PROOF_SUBMITTED deals';
  END IF;

  v_prev_status := v_deal.status;

  INSERT INTO public.disputes (deal_id, raised_by, reason, evidence_notes)
  VALUES (p_deal_id, auth.uid(), p_reason, p_evidence_notes);

  UPDATE public.deals
  SET status = 'DISPUTED', updated_at = now()
  WHERE id = p_deal_id
  RETURNING * INTO v_deal;

  INSERT INTO public.audit_logs (deal_id, actor_id, action, from_status, to_status, metadata)
  VALUES (
    p_deal_id, auth.uid(), 'RAISE_DISPUTE', v_prev_status, 'DISPUTED',
    jsonb_build_object('reason', p_reason)
  );

  RETURN v_deal;
END;
$$;

-- 4.7 Mediator resolves a disputed deal
CREATE OR REPLACE FUNCTION public.resolve_dispute(
  p_deal_id UUID,
  p_decision public.dispute_status,
  p_resolution_notes TEXT
)
RETURNS public.deals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_deal public.deals;
  v_target_status public.deal_status;
  v_credit_account public.ledger_account;
  v_tx_group UUID := gen_random_uuid();
BEGIN
  IF NOT public.is_mediator(auth.uid()) THEN
    RAISE EXCEPTION 'Only a mediator can resolve disputes';
  END IF;
  IF p_decision NOT IN ('RESOLVED_RELEASE', 'RESOLVED_REFUND') THEN
    RAISE EXCEPTION 'Invalid resolution decision';
  END IF;

  SELECT * INTO v_deal FROM public.deals WHERE id = p_deal_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Deal not found'; END IF;
  IF v_deal.status <> 'DISPUTED' THEN RAISE EXCEPTION 'Deal is not in DISPUTED state'; END IF;

  IF p_decision = 'RESOLVED_RELEASE' THEN
    v_target_status := 'RELEASED';
    v_credit_account := 'SELLER_PAYOUT';
  ELSE
    v_target_status := 'REFUND_PENDING';
    v_credit_account := 'BUYER_REFUND';
  END IF;

  UPDATE public.disputes
  SET status = p_decision,
      mediator_id = auth.uid(),
      resolution_notes = p_resolution_notes,
      resolved_at = now()
  WHERE deal_id = p_deal_id;

  UPDATE public.deals
  SET status = v_target_status, updated_at = now()
  WHERE id = p_deal_id
  RETURNING * INTO v_deal;

  INSERT INTO public.ledger_entries (
    deal_id, transaction_group_id, account, direction, amount_kobo, description
  ) VALUES
    (p_deal_id, v_tx_group, 'ESCROW_POOL', 'DEBIT', v_deal.amount_kobo, 'Dispute resolution debit from escrow'),
    (p_deal_id, v_tx_group, v_credit_account, 'CREDIT', v_deal.amount_kobo, p_resolution_notes);

  INSERT INTO public.audit_logs (deal_id, actor_id, action, from_status, to_status, metadata)
  VALUES (
    p_deal_id, auth.uid(), 'RESOLVE_DISPUTE', 'DISPUTED', v_target_status,
    jsonb_build_object('decision', p_decision, 'resolution_notes', p_resolution_notes)
  );

  RETURN v_deal;
END;
$$;

--  THIS IS A DUMMY IMPLEMENTATION OF THE DATABASE SCHEMA  for me to ptractice 

CREATE TABLE profiles (
    id UUID PRIMARY KEY,
    full_name VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    role TEXT NOT NULL DEFAULT 'USER' CHECK (role IN ('USER', 'MEDIATOR')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE deals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    buyer_id UUID NOT NULL REFERENCES profiles(id),
    seller_id UUID REFERENCES profiles(Id),
    title TEXT NOT NULL,
    amount_kobo BIGINT NOT NULL CHECK (amount_kobo >= 100000),
    status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT',
  'PENDING_SELLER_ACCEPTANCE',
  'PENDING_PAYMENT',
  'FUNDED',
  'PROOF_SUBMITTED',
  'RELEASED',
  'CANCELLED',
  'EXPIRED',
  'DISPUTED',
  'REFUND_PENDING',
  'REFUNDED')),
  provider_reference TEXT UNIQUE,
CONSTRAINT deals_distinct_parties CHECK (seller_id IS NULL OR buyer_id <> seller_id)
);

CREATE TABLE delivery_proofs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    deal_id UUID NOT NULL REFERENCES deals(id) ON DELETE RESTRICT ,
    submitted_by  UUID NOT NULL REFERENCES profiles(id),
    storage_path TEXT NOT NULL,
    tracking_info TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE disputes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    deal_id UUID NOT NULL UNIQUE REFERENCES deals(id) ON DELETE RESTRICT,
    raised_by UUID NOT NULL REFERENCES profiles(id),
    reason TEXT NOT NULL CHECK (char_length(reason) >= 10),
    status TEXT NOT NULL DEFAULT 'OPEN' CHECK(status IN ( 'OPEN',
    'RESOLVED_RELEASE',
    'RESOLVED_REFUND')),
    mediator_id UUID REFERENCES profiles(id),
    resolution_notes TEXT,
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE ledger_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    deal_id UUID NOT NULL REFERENCES deals(id) ON DELETE RESTRICT,
    transaction_group_id UUID NOT NULL,
    account TEXT NOT NULL CHECK (account IN ('BUYER_PAYSTACK', 'ESCROW_POOL', 'SELLER_PAYOUT', 'BUYER_REFUND')),
    direction TEXT NOT NULL CHECK (direction IN ('DEBIT', 'CREDIT')),
    amount_kobo BIGINT NOT NULL CHECK (amount_kobo > 0),
    provider_reference TEXT,
    description TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX idx_ledger_provider_idempotency
    ON ledger_entries (provider_reference, account, direction)
    WHERE provider_reference IS NOT NULL;

CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    deal_id UUID REFERENCES deals(id) ON DELETE RESTRICT,
    actor_id UUID REFERENCES profiles(id),
    action TEXT NOT NULL,
    from_status TEXT,
    to_status TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ROW LEVEL SECURITY
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE deals ENABLE ROW LEVEL SECURITY;
ALTER TABLE delivery_proofs ENABLE ROW LEVEL SECURITY ;
ALTER TABLE disputes ENABLE ROW LEVEL SECURITY;
ALTER TABLE ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated User can never update thier role"
REVOKE UPDATE (role) ON profiles FROM authenticated;

CREATE POLICY "Clients can onlu insert draft deals"
REVOKE UPDATE, DELETE ON (deals) FROM authenticated;
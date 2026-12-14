-- SafeDeal Migration 004: Index All Non-Unique Foreign Keys
-- PostgreSQL does not auto-index foreign keys. These indexes prevent sequential
-- scans on RLS participant checks, ON DELETE RESTRICT checks, and user queries.
-- (Skipped: profiles.id [PK] and disputes.deal_id [UNIQUE] are already indexed.)

CREATE INDEX IF NOT EXISTS idx_deals_buyer_id
  ON deals (buyer_id);

CREATE INDEX IF NOT EXISTS idx_deals_seller_id
  ON deals (seller_id)
  WHERE seller_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_delivery_proofs_deal_id
  ON delivery_proofs (deal_id);

CREATE INDEX IF NOT EXISTS idx_delivery_proofs_submitted_by
  ON delivery_proofs (submitted_by);

CREATE INDEX IF NOT EXISTS idx_disputes_raised_by
  ON disputes (raised_by);

CREATE INDEX IF NOT EXISTS idx_disputes_mediator_id
  ON disputes (mediator_id)
  WHERE mediator_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_ledger_entries_deal_id
  ON ledger_entries (deal_id);

CREATE INDEX IF NOT EXISTS idx_audit_logs_deal_id
  ON audit_logs (deal_id)
  WHERE deal_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_id
  ON audit_logs (actor_id)
  WHERE actor_id IS NOT NULL;

-- SafeDeal Migration 007: Least-Privilege Table GRANTs for authenticated
-- Note: RLS policies control *which rows* can be accessed, while GRANTs control
-- *which table/column operations* the authenticated role may attempt at all.

GRANT SELECT, INSERT ON profiles TO authenticated;
GRANT UPDATE (full_name, phone) ON profiles TO authenticated;

GRANT SELECT, INSERT ON deals TO authenticated;

GRANT SELECT ON delivery_proofs TO authenticated;
GRANT SELECT ON disputes TO authenticated;
GRANT SELECT ON ledger_entries TO authenticated;
GRANT SELECT ON audit_logs TO authenticated;

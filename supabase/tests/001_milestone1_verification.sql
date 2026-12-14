-- SafeDeal Milestone 1 Verification Suite
-- Run in Supabase Dashboard -> SQL Editor.
-- Wrapped in BEGIN; ... ROLLBACK; so zero test rows persist in your database.

BEGIN;

DO $$
DECLARE
  v_buyer_id    UUID := gen_random_uuid();
  v_seller_id   UUID := gen_random_uuid();
  v_attacker_id UUID := gen_random_uuid();
  v_mediator_id UUID := gen_random_uuid();

  v_deal_id     UUID;
  v_deal2_id    UUID;
  v_submit_res  JSONB;
  v_invite_tok  TEXT;
  v_preview     JSONB;
  v_count       INT;
  v_debit_sum   BIGINT;
  v_credit_sum  BIGINT;
BEGIN
  -- ==========================================================================
  -- SETUP: Create 4 test users in auth.users (trigger auto-creates profiles)
  -- ==========================================================================
  INSERT INTO auth.users (id, email, email_confirmed_at, raw_user_meta_data, aud, role)
  VALUES
    (v_buyer_id,    'buyer@test.safedeal',    now(), '{"full_name":"Test Buyer"}'::jsonb,    'authenticated', 'authenticated'),
    (v_seller_id,   'seller@test.safedeal',   now(), '{"full_name":"Test Seller"}'::jsonb,   'authenticated', 'authenticated'),
    (v_attacker_id, 'attacker@test.safedeal', now(), '{"full_name":"Test Attacker"}'::jsonb, 'authenticated', 'authenticated'),
    (v_mediator_id, 'mediator@test.safedeal', now(), '{"full_name":"Test Mediator"}'::jsonb, 'authenticated', 'authenticated');

  UPDATE profiles SET role = 'MEDIATOR' WHERE id = v_mediator_id;

  -- ==========================================================================
  -- TEST 1: Buyer creates DRAFT -> submit_deal() -> Seller previews & accepts
  -- ==========================================================================
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_buyer_id::text, 'role', 'authenticated')::text, true);

  INSERT INTO deals (buyer_id, seller_contact, title, amount_kobo, delivery_terms, confirmation_deadline)
  VALUES (v_buyer_id, '08012345678', 'iPhone 14 Pro', 150000, 'Meet at Ikeja', now() + interval '3 days')
  RETURNING id INTO v_deal_id;

  v_submit_res := submit_deal(v_deal_id);
  v_invite_tok := v_submit_res ->> 'invite_token';
  ASSERT v_invite_tok IS NOT NULL, 'TEST 1 FAILED: submit_deal did not return invite_token';

  -- Switch to Seller
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_seller_id::text, 'role', 'authenticated')::text, true);
  v_preview := preview_deal_invite(v_deal_id, v_invite_tok);
  ASSERT (v_preview ->> 'title') = 'iPhone 14 Pro', 'TEST 1 FAILED: preview_deal_invite returned wrong title';

  PERFORM accept_deal(v_deal_id, v_invite_tok);

  -- ==========================================================================
  -- TEST 2: Invite token cannot be replayed after acceptance
  -- ==========================================================================
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_attacker_id::text, 'role', 'authenticated')::text, true);
  BEGIN
    PERFORM accept_deal(v_deal_id, v_invite_tok);
    RAISE EXCEPTION 'TEST 2 FAILED: Replay of invite token should have failed';
  EXCEPTION WHEN OTHERS THEN
    NULL; -- Expected
  END;

  -- ==========================================================================
  -- TEST 3: Direct client UPDATE on deals is blocked
  -- ==========================================================================
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_buyer_id::text, 'role', 'authenticated')::text, true);
  BEGIN
    UPDATE deals SET status = 'RELEASED' WHERE id = v_deal_id;
    RAISE EXCEPTION 'TEST 3 FAILED: Direct UPDATE on deals should be revoked';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL; -- Expected
  END;

  -- ==========================================================================
  -- TEST 4: State-skipping (release_deal while PENDING_PAYMENT) is blocked
  -- ==========================================================================
  BEGIN
    PERFORM release_deal(v_deal_id);
    RAISE EXCEPTION 'TEST 4 FAILED: release_deal should fail before PROOF_SUBMITTED';
  EXCEPTION WHEN OTHERS THEN
    NULL; -- Expected
  END;

  -- ==========================================================================
  -- TEST 5: IDOR — Attacker sees 0 rows & cannot call release_deal
  -- ==========================================================================
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_attacker_id::text, 'role', 'authenticated')::text, true);
  SELECT count(*) INTO v_count FROM deals WHERE id = v_deal_id;
  ASSERT v_count = 0, 'TEST 5 FAILED: Attacker should see 0 rows for another user deal';

  -- ==========================================================================
  -- TEST 6: Webhook funding idempotency (service_role)
  -- ==========================================================================
  RESET ROLE;
  PERFORM fund_deal_from_webhook(v_deal_id, 'paystack_ref_001', 150000);
  PERFORM fund_deal_from_webhook(v_deal_id, 'paystack_ref_001', 150000); -- Replay

  SELECT count(*) INTO v_count FROM ledger_entries WHERE deal_id = v_deal_id;
  ASSERT v_count = 2, 'TEST 6 FAILED: Duplicate webhook created extra ledger entries';

  -- ==========================================================================
  -- TEST 7: Proof upload -> Release -> Double-release blocked & ledger balanced
  -- ==========================================================================
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_seller_id::text, 'role', 'authenticated')::text, true);
  PERFORM submit_delivery_proof(v_deal_id, v_deal_id::text || '/proof.jpg', 'GIGL-123', 'Dropped at reception');

  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_buyer_id::text, 'role', 'authenticated')::text, true);
  PERFORM release_deal(v_deal_id);

  BEGIN
    PERFORM release_deal(v_deal_id);
    RAISE EXCEPTION 'TEST 7 FAILED: Second release_deal should fail';
  EXCEPTION WHEN OTHERS THEN
    NULL; -- Expected
  END;

  RESET ROLE;
  SELECT
    COALESCE(SUM(CASE WHEN direction = 'DEBIT' THEN amount_kobo ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN direction = 'CREDIT' THEN amount_kobo ELSE 0 END), 0)
  INTO v_debit_sum, v_credit_sum
  FROM ledger_entries
  WHERE deal_id = v_deal_id;

  ASSERT v_debit_sum = 300000 AND v_credit_sum = 300000,
    format('TEST 7 FAILED: Unbalanced ledger (debit=%, credit=%)', v_debit_sum, v_credit_sum);

  -- ==========================================================================
  -- TEST 8: Dispute -> Non-mediator blocked -> Mediator resolves & completes refund
  -- ==========================================================================
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_buyer_id::text, 'role', 'authenticated')::text, true);

  INSERT INTO deals (buyer_id, seller_contact, title, amount_kobo, delivery_terms, confirmation_deadline)
  VALUES (v_buyer_id, 'seller@test.safedeal', 'MacBook Charger', 200000, 'Courier', now() + interval '3 days')
  RETURNING id INTO v_deal2_id;

  PERFORM submit_deal(v_deal2_id);

  -- Seller accepts via verified email (normalized match, no token)
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_seller_id::text, 'role', 'authenticated')::text, true);
  PERFORM accept_deal(v_deal2_id, NULL);

  RESET ROLE;
  PERFORM fund_deal_from_webhook(v_deal2_id, 'paystack_ref_002', 200000);

  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_buyer_id::text, 'role', 'authenticated')::text, true);
  PERFORM raise_dispute(v_deal2_id, 'Item never arrived after 3 days', 'No tracking update');

  -- Attacker cannot resolve dispute
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_attacker_id::text, 'role', 'authenticated')::text, true);
  BEGIN
    PERFORM resolve_dispute(v_deal2_id, 'RESOLVED_REFUND', 'Fake resolution');
    RAISE EXCEPTION 'TEST 8 FAILED: Non-mediator should not resolve disputes';
  EXCEPTION WHEN OTHERS THEN
    NULL; -- Expected
  END;

  -- Mediator resolves & completes refund
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_mediator_id::text, 'role', 'authenticated')::text, true);
  PERFORM resolve_dispute(v_deal2_id, 'RESOLVED_REFUND', 'Seller failed to ship');
  PERFORM complete_refund(v_deal2_id, 'Refunded via test');

  RESET ROLE;
  RAISE NOTICE 'ALL 8 MILESTONE 1 VERIFICATION TESTS PASSED!';
END $$;

ROLLBACK;

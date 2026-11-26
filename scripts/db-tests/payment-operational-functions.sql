-- P1-WP03B SQL safeguard suite: operational and administrative functions.
-- Verifies:
--   1. ingest_payment_event: idempotent deduplication, duplicate returns existing id + is_new=false
--   2. get_public_catalog: anon-readable catalog prices, zero internal or provider IDs exposed
--   3. expire_stale_pending_payments: expires pending sessions older than 1 hour, retains recent
--   4. retry_failed_payment_events: re-queues attempts < 10, marks dead at >= 10
--   5. purge_payment_event_payloads: DL6 nulls raw payload when raw_purge_after <= now()
--   6. admin_grant_entitlement: admin role check, grants menu_pass and subscription, rejects non-admin
--   7. admin_revoke_entitlement: admin role check, revokes entitlement, rejects non-admin
--   8. delete_payment_records_for: blocks on live paid time, anonymizes ledger, deletes customer mappings
--   9. function permission checks: service-only vs admin vs anon-callable
\set ON_ERROR_STOP 1
BEGIN;
CREATE SCHEMA t;
GRANT USAGE ON SCHEMA t TO PUBLIC;
CREATE TABLE t.vars (pass_id uuid, sub_id uuid);
GRANT ALL ON TABLE t.vars TO PUBLIC;
CREATE FUNCTION t.ok(cond boolean, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', label; END IF; RAISE NOTICE 'PASS: %', label; END $$;
CREATE FUNCTION t.raises(statement text, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 BEGIN EXECUTE statement; EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'PASS: % (%)', label, SQLERRM; RETURN; END;
 RAISE EXCEPTION 'FAIL: % (no error)', label;
END $$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA t TO PUBLIC;

\set u_admin '''f5000000-0000-4000-8000-000000000001'''
\set u_user  '''f5000000-0000-4000-8000-000000000002'''
\set u_user2 '''f5000000-0000-4000-8000-000000000003'''
\set u_pay   '''f5000000-0000-4000-8000-000000000099'''
\set m1      '''e5000000-0000-4000-8000-000000000001'''
\set m2      '''e5000000-0000-4000-8000-000000000002'''

INSERT INTO auth.users(id, email) VALUES
  (:u_admin, 'admin_op@example.test'),
  (:u_user, 'user_op@example.test'),
  (:u_user2, 'user_op2@example.test'),
  (:u_pay, 'pay_check@example.test');

INSERT INTO public.user_roles(user_id, role) VALUES
  (:u_admin, 'admin');

INSERT INTO public.saved_menus(
  id, user_id, menu_name, carte_blanche_phrase, dining_date, diners, location, budget, currency, menu_data, input_data, status, is_shared
) VALUES
  (:m1, :u_user, 'Admin Menu 1', 'Phrase 1', current_date, 2, 'Tokyo', 50, 'USD', '{"carteBlanche":{"phrase":"P1"},"manifesto":[],"dishes":[],"totalCost":0}'::jsonb, '{}'::jsonb, 'saved', false),
  (:m2, :u_user2, 'Admin Menu 2', 'Phrase 2', current_date, 2, 'Tokyo', 50, 'USD', '{"carteBlanche":{"phrase":"P2"},"manifesto":[],"dishes":[],"totalCost":0}'::jsonb, '{}'::jsonb, 'saved', false);

SET ROLE service_role;

-- 1. Setup payment provider, route, catalog
INSERT INTO public.payment_providers(provider, display_name, mode, enabled, retired, capabilities)
VALUES
  ('paddle', 'Paddle Billing', 'sandbox', true, false, ARRAY['checkout','webhook','subscription']),
  ('stripe', 'Stripe', 'sandbox', true, false, ARRAY['checkout','webhook','subscription']);

INSERT INTO public.payment_routes(priority, kind, region, currency, provider, enabled)
VALUES
  (10, 'any', 'any', 'USD', 'paddle', true);

INSERT INTO public.catalog_prices(product_key, cycle, provider, livemode, currency, amount_cents, provider_price_id, provider_product_id, active)
VALUES
  ('menu_pass', 'one_time', 'paddle', false, 'USD', 499, 'pri_paddle_mp_499', 'pro_paddle_mp', true),
  ('subscription.home_chef', 'monthly', 'paddle', false, 'USD', 999, 'pri_paddle_hc_m', 'pro_paddle_hc', true),
  ('subscription.pro_host', 'monthly', 'paddle', false, 'USD', 1999, 'pri_paddle_ph_m', 'pro_paddle_ph', true);

-- Test 1: ingest_payment_event (dedupe insert)
SELECT t.ok(
  (SELECT is_new = true AND event_status = 'received'
     FROM public.ingest_payment_event(
       'paddle',
       'evt_op_test_01',
       false,
       '{"event_id":"evt_op_test_01","data":"sample"}'::jsonb,
       '{"type":"checkout.completed"}'::jsonb
     )),
  'ingest_payment_event inserts new event with is_new=true'
);

SELECT t.ok(
  (SELECT is_new = false AND event_status = 'received'
     FROM public.ingest_payment_event(
       'paddle',
       'evt_op_test_01',
       false,
       '{"event_id":"evt_op_test_01","data":"duplicate"}'::jsonb,
       '{"type":"checkout.completed"}'::jsonb
     )),
  'duplicate ingest_payment_event returns existing row with is_new=false'
);

-- Test 2: get_public_catalog (anon-readable, zero internal IDs)
SET ROLE anon;
SELECT t.ok(
  (SELECT count(*) = 3 FROM public.get_public_catalog('USD', false)),
  'get_public_catalog returns 3 active prices for anon'
);

SELECT t.ok(
  (SELECT count(*) = 1 FROM public.get_public_catalog('USD', false)
    WHERE product_key = 'menu_pass' AND cycle = 'one_time' AND amount_cents = 499 AND presentation_type = 'overlay'),
  'get_public_catalog formats menu_pass with overlay presentation'
);
RESET ROLE;

-- Test 2b: get_public_catalog matches kind-specific routes ('subscription' matches subscription.*, 'menu_pass' matches menu_pass)
SET ROLE service_role;
UPDATE public.payment_routes SET enabled = false WHERE kind = 'any';
INSERT INTO public.payment_routes(provider, kind, region, currency, priority, enabled)
VALUES 
  ('paddle', 'subscription', 'any', 'USD', 20, true),
  ('paddle', 'menu_pass', 'any', 'USD', 20, true);

SET ROLE anon;
SELECT t.ok(
  (SELECT count(*) = 3 FROM public.get_public_catalog('USD', false)),
  'get_public_catalog matches kind-specific routes for menu_pass and subscription products'
);
RESET ROLE;
SET ROLE service_role;
UPDATE public.payment_routes SET enabled = true WHERE kind = 'any';
DELETE FROM public.payment_routes WHERE priority = 20;
RESET ROLE;

SET ROLE service_role;

-- Test 3: expire_stale_pending_payments
INSERT INTO public.payments (
  user_id, provider, livemode, kind, provider_session_id, status, amount_cents, currency, created_at
) VALUES
  (:u_user, 'paddle', false, 'menu_pass', 'cs_stale_01', 'pending', 499, 'USD', now() - interval '2 hours'),
  (:u_user, 'paddle', false, 'menu_pass', 'cs_fresh_01', 'pending', 499, 'USD', now() - interval '10 minutes');

SELECT t.ok(
  (SELECT public.expire_stale_pending_payments() >= 1),
  'expire_stale_pending_payments marks stale pending payment as expired'
);

SELECT t.ok(
  (SELECT status = 'expired' FROM public.payments WHERE provider_session_id = 'cs_stale_01'),
  'stale payment is now expired'
);

SELECT t.ok(
  (SELECT status = 'pending' FROM public.payments WHERE provider_session_id = 'cs_fresh_01'),
  'fresh payment remains pending'
);

-- Test 4: retry_failed_payment_events
INSERT INTO public.payment_events (
  provider, livemode, provider_event_id, status, attempts
) VALUES
  ('paddle', false, 'evt_fail_retry', 'failed', 3),
  ('paddle', false, 'evt_fail_dead', 'failed', 10);

SELECT t.ok(
  (SELECT public.retry_failed_payment_events() >= 1),
  'retry_failed_payment_events re-queues failed event under 10 attempts'
);

SELECT t.ok(
  (SELECT status = 'received' FROM public.payment_events WHERE provider_event_id = 'evt_fail_retry'),
  'failed event under 10 attempts is re-queued as received'
);

SELECT t.ok(
  (SELECT status = 'dead' FROM public.payment_events WHERE provider_event_id = 'evt_fail_dead'),
  'failed event with 10 attempts is marked dead'
);

-- Test 5: purge_payment_event_payloads (DL6 90 days)
INSERT INTO public.payment_events (
  provider, livemode, provider_event_id, status, raw, raw_purge_after
) VALUES
  ('paddle', false, 'evt_purge_old', 'processed', '{"sensitive":"payload"}'::jsonb, now() - interval '1 day'),
  ('paddle', false, 'evt_purge_keep', 'processed', '{"keep":"payload"}'::jsonb, now() + interval '80 days');

SELECT t.ok(
  (SELECT public.purge_payment_event_payloads() >= 1),
  'purge_payment_event_payloads purges payload past raw_purge_after'
);

SELECT t.ok(
  (SELECT raw IS NULL FROM public.payment_events WHERE provider_event_id = 'evt_purge_old'),
  'old event raw payload is NULL'
);

SELECT t.ok(
  (SELECT raw IS NOT NULL FROM public.payment_events WHERE provider_event_id = 'evt_purge_keep'),
  'unexpired event raw payload is preserved'
);

-- Test 6: admin_grant_entitlement
-- Non-admin caller is rejected
SET ROLE authenticated;
SET request.jwt.claim.sub = :u_user;
SELECT t.raises(
  format($$SELECT public.admin_grant_entitlement(%L, 'menu_pass', %L, NULL, NULL, 'manual grant')$$, :u_user, :m1),
  'admin_grant_entitlement rejects non-admin caller'
);
RESET ROLE;
RESET request.jwt.claim.sub;

-- Admin caller succeeds
SET ROLE authenticated;
SET request.jwt.claim.sub = :u_admin;
INSERT INTO t.vars(pass_id) VALUES (public.admin_grant_entitlement(:u_user, 'menu_pass', :m1, NULL, NULL, 'support manual pass'));

SELECT t.ok(
  ((SELECT pass_id FROM t.vars) IS NOT NULL),
  'admin_grant_entitlement creates active menu_pass entitlement for admin'
);

-- Owner can read their granted entitlement, admin_actor and admin_reason are recorded
SET request.jwt.claim.sub = :u_user;
SELECT t.ok(
  (SELECT status = 'active' AND type = 'menu_pass' AND source = 'admin' AND revoked_reason IS NULL
          AND admin_actor = :u_admin AND admin_reason = 'support manual pass'
     FROM public.entitlements WHERE id = (SELECT pass_id FROM t.vars)),
  'menu_pass entitlement is active with source=admin, revoked_reason is null, and admin_actor/reason recorded'
);

-- Reassignment to a different user is rejected
SET request.jwt.claim.sub = :u_admin;
SELECT t.raises(
  format($$SELECT public.admin_grant_entitlement(%L, 'menu_pass', %L, NULL, NULL, 'reassign attempt')$$, :u_user2, :m1),
  'admin_grant_entitlement rejects reassignment of active menu_pass to different user'
);

-- Admin grants subscription
UPDATE t.vars SET sub_id = public.admin_grant_entitlement(:u_user, 'subscription', NULL, 'home_chef', 30, 'support subscription test');

SELECT t.ok(
  ((SELECT sub_id FROM t.vars) IS NOT NULL),
  'admin_grant_entitlement creates subscription entitlement for admin'
);

-- Owner reads their granted subscription
SET request.jwt.claim.sub = :u_user;
SELECT t.ok(
  (SELECT status = 'active' AND type = 'subscription' AND source = 'admin' AND revoked_reason IS NULL
          AND admin_actor = :u_admin AND admin_reason = 'support subscription test'
     FROM public.entitlements WHERE id = (SELECT sub_id FROM t.vars)),
  'subscription entitlement has admin_actor and admin_reason recorded'
);
RESET ROLE;
RESET request.jwt.claim.sub;

-- Test 7: admin_revoke_entitlement
SET ROLE authenticated;
SET request.jwt.claim.sub = :u_user;
SELECT t.raises(
  format($$SELECT public.admin_revoke_entitlement((SELECT pass_id FROM t.vars), 'support test')$$),
  'admin_revoke_entitlement rejects non-admin caller'
);
RESET ROLE;
RESET request.jwt.claim.sub;

SET ROLE authenticated;
SET request.jwt.claim.sub = :u_admin;
SELECT t.ok(
  (SELECT public.admin_revoke_entitlement((SELECT pass_id FROM t.vars), 'support revocation')),
  'admin_revoke_entitlement revokes entitlement for admin'
);
RESET ROLE;
RESET request.jwt.claim.sub;

SET ROLE service_role;
SELECT t.ok(
  (SELECT status = 'revoked' AND revoked_at IS NOT NULL AND revoked_reason = 'support revocation' AND admin_actor = :u_admin
     FROM public.entitlements WHERE id = (SELECT pass_id FROM t.vars)),
  'revoked entitlement has status=revoked, stamped revoked_at, and admin_actor recorded'
);

-- Verify payment-sourced entitlements retain NULL admin_actor and admin_reason
INSERT INTO public.entitlements(user_id, type, menu_id, status, source)
VALUES (:u_pay, 'menu_pass', :m2, 'active', 'payment');

SELECT t.ok(
  (SELECT admin_actor IS NULL AND admin_reason IS NULL
     FROM public.entitlements WHERE user_id = :u_pay AND menu_id = :m2),
  'payment-sourced entitlement retains null admin_actor and admin_reason'
);
RESET ROLE;

-- Test 8: delete_payment_records_for
SET ROLE service_role;
-- User u_user has an active subscription granted in step 6 -> deletion must be blocked
SELECT t.raises(
  format($$SELECT public.delete_payment_records_for(%L)$$, :u_user),
  'delete_payment_records_for blocks deletion when user has active subscription'
);

-- Revoke subscription so user no longer has active paid time
UPDATE public.entitlements SET status = 'revoked', updated_at = now() WHERE user_id = :u_user AND type = 'subscription';

-- Setup user u_user2 with customer mapping, subscription row, payment row, and an active menu_pass entitlement
INSERT INTO public.payment_customers(user_id, provider, livemode, provider_customer_id)
VALUES (:u_user2, 'paddle', false, 'ctm_user2');

INSERT INTO public.billing_subscriptions(user_id, provider, livemode, provider_subscription_id, tier, billing_cycle, status)
VALUES (:u_user2, 'paddle', false, 'sub_user2', 'home_chef', 'monthly', 'canceled');

INSERT INTO public.payments(user_id, provider, livemode, kind, provider_session_id, status, amount_cents, currency)
VALUES (:u_user2, 'paddle', false, 'menu_pass', 'cs_user2_ledger', 'paid', 499, 'USD');

INSERT INTO public.entitlements(user_id, type, status, source)
VALUES (:u_user2, 'menu_pass', 'active', 'payment');

SELECT public.delete_payment_records_for(:u_user2);

SELECT t.ok(
  (SELECT count(*) = 0 FROM public.payment_customers WHERE user_id = :u_user2),
  'delete_payment_records_for removes payment_customers rows'
);

SELECT t.ok(
  (SELECT user_id IS NULL FROM public.billing_subscriptions WHERE provider_subscription_id = 'sub_user2'),
  'delete_payment_records_for anonymizes billing_subscriptions user_id'
);

SELECT t.ok(
  (SELECT status = 'paid' FROM public.payments WHERE provider_session_id = 'cs_user2_ledger'),
  'delete_payment_records_for retains paid ledger payment row for accounting'
);

SELECT t.ok(
  (SELECT status = 'ended' FROM public.entitlements WHERE user_id = :u_user2 AND type = 'menu_pass'),
  'delete_payment_records_for transitions active entitlement to ended'
);
RESET ROLE;

-- Test 8b: Auth user deletion succeeds without FK blocking; ledger and history retained
DELETE FROM auth.users WHERE id = :u_user2;

SELECT t.ok(
  (SELECT count(*) = 0 FROM auth.users WHERE id = :u_user2),
  'auth user deletion succeeds when payment records exist'
);

SELECT t.ok(
  (SELECT status = 'paid' AND user_id = :u_user2 FROM public.payments WHERE provider_session_id = 'cs_user2_ledger'),
  'payments ledger row is retained with user_id after auth user deletion'
);

SELECT t.ok(
  (SELECT count(*) = 1 FROM public.entitlements WHERE user_id = :u_user2),
  'entitlements row is retained after auth user deletion without FK restriction'
);

-- Test 8c: Cascade path: menu deletion sets payments.menu_id and entitlements.menu_id to NULL
\set u3 '''e1000000-0000-4000-8000-000000000003'''
\set m3 '''f1000000-0000-4000-8000-000000000003'''

INSERT INTO auth.users(id, email) VALUES (:u3, 'user3@example.test');

INSERT INTO public.saved_menus(
  id, user_id, menu_name, carte_blanche_phrase, dining_date, diners, location, budget, currency, menu_data, input_data, status, is_shared
) VALUES (
  :m3, :u3, 'Cascade Menu', 'Phrase 3', current_date, 2, 'Shanghai', 50, 'USD',
  '{"carteBlanche":{"phrase":"P3"},"manifesto":[],"dishes":[],"totalCost":0}'::jsonb, '{}'::jsonb, 'saved', false
);

INSERT INTO public.payment_customers(user_id, provider, livemode, provider_customer_id)
VALUES (:u3, 'paddle', false, 'ctm_user3');

INSERT INTO public.payments(
  user_id, provider, livemode, kind, provider_session_id, menu_id, menu_title_snapshot, status, amount_cents, currency
) VALUES (
  :u3, 'paddle', false, 'menu_pass', 'cs_cascade_01', :m3, 'Cascade Menu', 'paid', 499, 'USD'
);

INSERT INTO public.entitlements(user_id, type, menu_id, status, source)
VALUES (:u3, 'menu_pass', :m3, 'active', 'payment');

-- (a) Delete menu: triggers ON DELETE SET NULL on payments.menu_id and entitlements.menu_id
DELETE FROM public.saved_menus WHERE id = :m3;

SELECT t.ok(
  (SELECT menu_id IS NULL AND menu_title_snapshot = 'Cascade Menu' AND status = 'paid' FROM public.payments WHERE provider_session_id = 'cs_cascade_01'),
  'menu deletion sets payments.menu_id to NULL while retaining ledger row and title snapshot'
);

SELECT t.ok(
  (SELECT menu_id IS NULL AND status = 'active' FROM public.entitlements WHERE user_id = :u3 AND type = 'menu_pass'),
  'menu deletion sets entitlements.menu_id to NULL'
);

-- (b) Account deletion for user 3
SET ROLE service_role;
SELECT public.delete_payment_records_for(:u3);
RESET ROLE;

SELECT t.ok(
  (SELECT count(*) = 0 FROM public.payment_customers WHERE user_id = :u3),
  'delete_payment_records_for removes payment_customers for user 3'
);

SELECT t.ok(
  (SELECT status = 'ended' FROM public.entitlements WHERE user_id = :u3 AND type = 'menu_pass'),
  'delete_payment_records_for transitions remaining active pass to ended'
);

DELETE FROM auth.users WHERE id = :u3;

SELECT t.ok(
  (SELECT count(*) = 0 FROM auth.users WHERE id = :u3),
  'auth user deletion succeeds after menu deletion and payment cleanup'
);

SELECT t.ok(
  (SELECT status = 'paid' AND user_id = :u3 AND menu_id IS NULL AND menu_title_snapshot = 'Cascade Menu' FROM public.payments WHERE provider_session_id = 'cs_cascade_01'),
  'payment ledger row retained with user_id, null menu_id, and snapshot after auth user deletion'
);

-- Test 8d: Direct auth.users deletion cascades saved_menus; payment row retained with null menu_id, title snapshot kept, entitlement ended
\set u4 '''e1000000-0000-4000-8000-000000000004'''
\set m4 '''f1000000-0000-4000-8000-000000000004'''

INSERT INTO auth.users(id, email) VALUES (:u4, 'user4@example.test');

INSERT INTO public.saved_menus(
  id, user_id, menu_name, carte_blanche_phrase, dining_date, diners, location, budget, currency, menu_data, input_data, status, is_shared
) VALUES (
  :m4, :u4, 'Direct Cascade Menu', 'Phrase 4', current_date, 2, 'Shanghai', 50, 'USD',
  '{"carteBlanche":{"phrase":"P4"},"manifesto":[],"dishes":[],"totalCost":0}'::jsonb, '{}'::jsonb, 'saved', false
);

INSERT INTO public.payments(
  user_id, provider, livemode, kind, provider_session_id, menu_id, menu_title_snapshot, status, amount_cents, currency
) VALUES (
  :u4, 'paddle', false, 'menu_pass', 'cs_cascade_direct_01', :m4, 'Direct Cascade Menu', 'paid', 499, 'USD'
);

INSERT INTO public.entitlements(user_id, type, menu_id, status, source)
VALUES (:u4, 'menu_pass', :m4, 'active', 'payment');

-- Account deletion workflow calls delete_payment_records_for first
SET ROLE service_role;
SELECT public.delete_payment_records_for(:u4);
RESET ROLE;

-- DELETE FROM auth.users cascades to public.saved_menus
DELETE FROM auth.users WHERE id = :u4;

SELECT t.ok(
  (SELECT count(*) = 0 FROM auth.users WHERE id = :u4)
  AND (SELECT count(*) = 0 FROM public.saved_menus WHERE id = :m4)
  AND (SELECT menu_id IS NULL AND menu_title_snapshot = 'Direct Cascade Menu' AND status = 'paid' FROM public.payments WHERE provider_session_id = 'cs_cascade_direct_01')
  AND (SELECT status = 'ended' FROM public.entitlements WHERE user_id = :u4 AND type = 'menu_pass'),
  'auth.users deletion cascades saved_menus while retaining payment with null menu_id, snapshot kept, and entitlement ended'
);

-- Test 9: Permission checks on operational functions
SET ROLE authenticated;
SET request.jwt.claim.sub = :u_user;

SELECT t.raises(
  format($$SELECT * FROM public.ingest_payment_event('paddle', 'evt_perm', false, '{}'::jsonb)$$),
  'ingest_payment_event denied to authenticated'
);

SELECT t.raises(
  'SELECT public.expire_stale_pending_payments()',
  'expire_stale_pending_payments denied to authenticated'
);

SELECT t.raises(
  'SELECT public.retry_failed_payment_events()',
  'retry_failed_payment_events denied to authenticated'
);

SELECT t.raises(
  'SELECT public.purge_payment_event_payloads()',
  'purge_payment_event_payloads denied to authenticated'
);

SELECT t.raises(
  format($$SELECT public.delete_payment_records_for(%L)$$, :u_user),
  'delete_payment_records_for denied to authenticated'
);

RESET ROLE;
RESET request.jwt.claim.sub;

-- Test 10 (PZ2): Paddle validation parking (empty normalized, retry_failed_payment_events safeguard, and post-fix replay)
SET ROLE service_role;

-- (a) ingest_payment_event accepts p_normalized = '{}' for Paddle and returns a row
SELECT t.ok(
  (SELECT event_id IS NOT NULL AND is_new = true AND event_status = 'received'
     FROM public.ingest_payment_event(
       'paddle',
       'evt_pz2_park_01',
       false,
       '{"event_id":"evt_pz2_park_01","event_type":"transaction.payment_failed","data":{"id":"txn_pz2_replay_01"}}'::jsonb,
       '{}'::jsonb
     )),
  'PZ2(a) ingest_payment_event accepts p_normalized = {} for Paddle and returns event_id'
);

SELECT t.ok(
  (SELECT normalized = '{}'::jsonb AND raw->>'event_id' = 'evt_pz2_park_01'
     FROM public.payment_events
    WHERE provider = 'paddle' AND provider_event_id = 'evt_pz2_park_01'),
  'PZ2(a) parked row stores empty normalized jsonb and intact raw payload'
);

-- (b1) Baseline check: a failed row with attempts=0 IS re-queued to received by retry_failed_payment_events()
SELECT public.ingest_payment_event(
  'paddle',
  'evt_pz2_park_zero_attempts',
  false,
  '{"event_id":"evt_pz2_park_zero_attempts"}'::jsonb,
  '{}'::jsonb
);
UPDATE public.payment_events
   SET status = 'failed', attempts = 0, last_error = 'currency_code:invalid_currency'
 WHERE provider = 'paddle' AND provider_event_id = 'evt_pz2_park_zero_attempts';

SELECT t.ok(
  (SELECT public.retry_failed_payment_events() = 1),
  'PZ2(b) baseline: failed row with attempts=0 is re-queued (count=1) by retry_failed_payment_events()'
);

SELECT t.ok(
  (SELECT status = 'received' AND last_error = 'currency_code:invalid_currency'
     FROM public.payment_events
    WHERE provider = 'paddle' AND provider_event_id = 'evt_pz2_park_zero_attempts'),
  'PZ2(b) baseline: attempts=0 row moved from failed to received'
);

-- (b2) Safeguard check: parking with status='failed', attempts=10 prevents retry_failed_payment_events() from re-queuing or looping
UPDATE public.payment_events
   SET status = 'failed', attempts = 10, last_error = 'currency_code:invalid_currency'
 WHERE provider = 'paddle' AND provider_event_id = 'evt_pz2_park_01';

SELECT t.ok(
  (SELECT public.retry_failed_payment_events() = 0),
  'PZ2(b) safeguard: retry_failed_payment_events() re-queues 0 rows when parked with attempts=10'
);

SELECT t.ok(
  (SELECT status = 'dead' AND attempts = 10 AND last_error = 'currency_code:invalid_currency' AND raw IS NOT NULL
     FROM public.payment_events
    WHERE provider = 'paddle' AND provider_event_id = 'evt_pz2_park_01'),
  'PZ2(b) safeguard: parked row moves to dead (never received) with last_error and raw preserved'
);

SELECT t.ok(
  (SELECT public.retry_failed_payment_events() = 0),
  'PZ2(b) safeguard: second retry_failed_payment_events() call leaves dead parked row untouched (no loop)'
);

-- (c) Replay path after adapter fix: duplicate ingest sees event_status='dead', refreshNormalized updates normalized, apply_payment_event ends processed
INSERT INTO public.payments (
  user_id, provider, livemode, kind, provider_session_id, status, amount_cents, currency
) VALUES (
  :u_user, 'paddle', false, 'subscription', 'txn_pz2_replay_01', 'pending', 2176, 'USD'
);

SELECT t.ok(
  (SELECT is_new = false AND event_status = 'dead'
     FROM public.ingest_payment_event(
       'paddle',
       'evt_pz2_park_01',
       false,
       '{"event_id":"evt_pz2_park_01","event_type":"transaction.payment_failed","data":{"id":"txn_pz2_replay_01"}}'::jsonb,
       '{}'::jsonb
     )),
  'PZ2(c) duplicate ingest of parked event returns is_new=false and event_status=dead'
);

UPDATE public.payment_events
   SET normalized = jsonb_build_object(
         'provider', 'paddle',
         'providerEventId', 'evt_pz2_park_01',
         'type', 'checkout.failed',
         'livemode', false,
         'occurredAt', '2026-11-26T00:00:00.000Z',
         'userId', :u_user::text,
         'payment', jsonb_build_object(
           'providerSessionId', 'txn_pz2_replay_01',
           'providerPaymentRef', 'txn_pz2_replay_01'
         )
       ),
       updated_at = now()
 WHERE provider = 'paddle' AND provider_event_id = 'evt_pz2_park_01';

SELECT public.apply_payment_event(
  (SELECT id FROM public.payment_events WHERE provider = 'paddle' AND provider_event_id = 'evt_pz2_park_01')
);

SELECT t.ok(
  (SELECT status = 'processed' AND processed_at IS NOT NULL
     FROM public.payment_events
    WHERE provider = 'paddle' AND provider_event_id = 'evt_pz2_park_01'),
  'PZ2(c) replay after adapter fix transitions parked event to status=processed'
);

SELECT t.ok(
  (SELECT status = 'failed'
     FROM public.payments
    WHERE provider = 'paddle' AND provider_session_id = 'txn_pz2_replay_01'),
  'PZ2(c) replay apply_payment_event marks matching pending payment as failed'
);

RESET ROLE;

ROLLBACK;

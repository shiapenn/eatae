-- P1-WP02 SQL safeguard suite: ported safety triggers on neutral tables and legacy trigger isolation test.
-- Verifies:
--   1. Set-once subscription start (first_paid_at, first_cycle_end) on billing_subscriptions
--   2. Refunded/disputed subscription regrant guard on billing_subscriptions
--   3. Cumulative refund-facts preservation & Menu Pass purchase context on payments
--   4. Payment ledger retention (no hard delete of paid/refunded/disputed rows) + deleted-menu retention shortening
--   5. Revoked-entitlement guard (rows revoked for refund/dispute cannot return to active)
--   6. Legacy isolation: writes to dormant legacy tables (subscriptions, subscription_starts, subscription_refunds, menu_purchases)
--      fire legacy triggers without mutating any neutral-table row.
\set ON_ERROR_STOP 1
BEGIN;
CREATE SCHEMA t;
GRANT USAGE ON SCHEMA t TO PUBLIC;
CREATE FUNCTION t.ok(cond boolean, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', label; END IF; RAISE NOTICE 'PASS: %', label; END $$;
CREATE FUNCTION t.raises(statement text, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
 BEGIN EXECUTE statement; EXCEPTION WHEN OTHERS THEN RAISE NOTICE 'PASS: % (%)', label, SQLERRM; RETURN; END;
 RAISE EXCEPTION 'FAIL: % (no error)', label;
END $$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA t TO PUBLIC;

\set u1 '''e0000000-0000-4000-8000-000000000001'''
\set u2 '''e0000000-0000-4000-8000-000000000002'''
\set m1 '''f0000000-0000-4000-8000-000000000001'''
\set m2 '''f0000000-0000-4000-8000-000000000002'''

INSERT INTO auth.users(id, email) VALUES
  (:u1, 'triggers1@example.test'),
  (:u2, 'triggers2@example.test');

INSERT INTO public.saved_menus(
  id, user_id, menu_name, carte_blanche_phrase, dining_date, diners, location, budget, currency, menu_data, input_data, status, is_shared
) VALUES
  (:m1, :u1, 'Trigger Menu 1', 'Phrase 1', current_date, 2, 'Shanghai', 50, 'CNY', '{"carteBlanche":{"phrase":"P1"},"manifesto":[],"dishes":[],"totalCost":0}'::jsonb, '{}'::jsonb, 'saved', false),
  (:m2, :u1, 'Trigger Menu 2', 'Phrase 2', current_date, 2, 'Shanghai', 50, 'CNY', '{"carteBlanche":{"phrase":"P2"},"manifesto":[],"dishes":[],"totalCost":0}'::jsonb, '{}'::jsonb, 'saved', false);

SET ROLE service_role;

INSERT INTO public.payment_providers(provider, display_name, mode, enabled, retired, capabilities)
VALUES
  ('paddle', 'Paddle Billing', 'sandbox', false, false, ARRAY['checkout','webhook','subscription','refund','reconcile']),
  ('stripe', 'Stripe', 'sandbox', false, false, ARRAY['checkout','webhook','subscription','refund','reconcile']);

-- 1. Set-once subscription start on billing_subscriptions
INSERT INTO public.billing_subscriptions(
  user_id, provider, livemode, provider_subscription_id, tier, billing_cycle, status, first_paid_at, first_cycle_end
) VALUES (
  :u1, 'paddle', false, 'sub_start_1', 'home_chef', 'monthly', 'active',
  '2026-11-01T00:00:00Z', '2026-12-01T00:00:00Z'
);

SELECT t.raises(
  $$UPDATE public.billing_subscriptions SET first_paid_at = '2026-11-02T00:00:00Z' WHERE provider_subscription_id = 'sub_start_1'$$,
  'billing_subscriptions rejects changing first_paid_at once set'
);

SELECT t.raises(
  $$UPDATE public.billing_subscriptions SET first_cycle_end = '2026-12-02T00:00:00Z' WHERE provider_subscription_id = 'sub_start_1'$$,
  'billing_subscriptions rejects changing first_cycle_end once set'
);

SELECT t.raises(
  format(
    $$INSERT INTO public.billing_subscriptions(user_id, provider, livemode, provider_subscription_id, tier, billing_cycle, status, first_paid_at, first_cycle_end)
      VALUES (%L, 'paddle', false, 'sub_bad_window', 'home_chef', 'monthly', 'canceled', '2026-12-01T00:00:00Z', '2026-11-01T00:00:00Z')$$,
    :u1
  ),
  'billing_subscriptions rejects first_cycle_end earlier than first_paid_at'
);

-- 2. Refunded subscription regrant guard on billing_subscriptions
INSERT INTO public.payments(
  user_id, provider, livemode, kind, provider_payment_ref, provider_subscription_id, status, amount_cents, refunded_amount_cents, currency, refunded_at
) VALUES (
  :u1, 'paddle', false, 'subscription', 'txn_sub_ref_1', 'sub_start_1', 'refunded', 999, 999, 'USD', '2026-11-03T00:00:00Z'
);

UPDATE public.billing_subscriptions
   SET status = 'active',
       tier = 'pro_host',
       current_period_end = '2027-01-01T00:00:00Z',
       cancel_at_period_end = true
 WHERE provider_subscription_id = 'sub_start_1';

SELECT t.ok(
  (SELECT status = 'canceled' AND current_period_end IS NULL AND NOT cancel_at_period_end AND canceled_at IS NOT NULL
     FROM public.billing_subscriptions WHERE provider_subscription_id = 'sub_start_1'),
  'refunded subscription payment forces billing_subscriptions update to canceled and blocks regrant'
);

-- 3. Cumulative refund-facts preservation & Menu Pass purchase context on payments
-- Create an active subscription entitlement for u1 so Menu Pass purchase context stamps true
INSERT INTO public.entitlements(user_id, type, tier, status, source, ends_at)
VALUES (:u1, 'subscription', 'home_chef', 'active', 'subscription', now() + interval '15 days');

INSERT INTO public.payments(
  user_id, provider, livemode, kind, provider_session_id, provider_payment_ref, menu_id, status, amount_cents, currency
) VALUES (
  :u1, 'paddle', false, 'menu_pass', 'ses_ctx_1', 'txn_ctx_1', :m1, 'paid', 499, 'USD'
);

SELECT t.ok(
  (SELECT paid_at IS NOT NULL AND had_active_subscription_at_purchase = true
     FROM public.payments WHERE provider_payment_ref = 'txn_ctx_1'),
  'paid Menu Pass stamps paid_at and had_active_subscription_at_purchase=true when subscriber is active'
);

-- Partial refund followed by out-of-order replay and null attempt
UPDATE public.payments
   SET status = 'partially_refunded',
       refunded_amount_cents = 150,
       refunded_at = '2026-11-04T05:00:00Z',
       refund_id = 'adj_1',
       refund_reason = 'partial'
 WHERE provider_payment_ref = 'txn_ctx_1';

UPDATE public.payments
   SET status = 'refunded',
       refunded_amount_cents = 499,
       refunded_at = '2026-11-04T06:00:00Z'
 WHERE provider_payment_ref = 'txn_ctx_1';

-- Out-of-order lower amount/earlier timestamp and attempt to flip had_active_subscription_at_purchase
UPDATE public.payments
   SET refunded_amount_cents = 150,
       refunded_at = '2026-11-04T05:00:00Z',
       had_active_subscription_at_purchase = false,
       refund_id = NULL,
       refund_reason = NULL
 WHERE provider_payment_ref = 'txn_ctx_1';

SELECT t.ok(
  (SELECT refunded_amount_cents = 499
      AND refunded_at = '2026-11-04T06:00:00Z'
      AND had_active_subscription_at_purchase = true
      AND refund_id = 'adj_1'
      AND refund_reason = 'partial'
     FROM public.payments WHERE provider_payment_ref = 'txn_ctx_1'),
  'payments trigger preserves cumulative refunded_amount_cents, latest refunded_at, refund_id/reason, and set-once purchase context'
);

-- 4a. Payment ledger retention (no hard delete of paid/refunded/disputed rows; pending/failed/expired may be deleted)
SELECT t.raises(
  $$DELETE FROM public.payments WHERE provider_payment_ref = 'txn_ctx_1'$$,
  'payments trigger blocks hard DELETE of refunded ledger row'
);

INSERT INTO public.payments(
  user_id, provider, livemode, kind, provider_session_id, status, amount_cents, currency
) VALUES (:u1, 'paddle', false, 'menu_pass', 'ses_pending_del', 'pending', 499, 'USD');

DELETE FROM public.payments WHERE provider_session_id = 'ses_pending_del';
SELECT t.ok(
  (SELECT count(*) FROM public.payments WHERE provider_session_id = 'ses_pending_del') = 0,
  'unpaid pending payment row without refund facts can be deleted'
);

-- 4b. Deleted-menu retention shortening when a Menu Pass payment is refunded or disputed
INSERT INTO public.payments(
  user_id, provider, livemode, kind, provider_session_id, provider_payment_ref, menu_id, status, amount_cents, currency
) VALUES (:u1, 'paddle', false, 'menu_pass', 'ses_ret_m2', 'txn_ret_m2', :m2, 'paid', 499, 'USD');

RESET ROLE;
UPDATE public.saved_menus
   SET status = 'deleted',
       deleted_at = now(),
       purge_at = now() + interval '30 days'
 WHERE id = :m2;
SET ROLE service_role;

UPDATE public.payments SET status = 'refunded' WHERE provider_payment_ref = 'txn_ret_m2';

SELECT t.ok(
  (SELECT purge_at = deleted_at + interval '7 days' FROM public.saved_menus WHERE id = :m2),
  'refunding a Menu Pass payment shortens already-deleted menu retention to 7 days'
);

-- 5. Revoked-entitlement guard (rows revoked for refund/dispute/chargeback can never return to active)
INSERT INTO public.entitlements(user_id, type, menu_id, status, source)
VALUES (:u1, 'menu_pass', :m1, 'active', 'payment');

UPDATE public.entitlements
   SET status = 'revoked',
       revoked_reason = 'refund'
 WHERE user_id = :u1 AND type = 'menu_pass' AND menu_id = :m1;

SELECT t.ok(
  (SELECT revoked_at IS NOT NULL AND revoked_reason = 'refund'
     FROM public.entitlements WHERE user_id = :u1 AND type = 'menu_pass' AND menu_id = :m1),
  'revoking an entitlement automatically stamps revoked_at'
);

SELECT t.raises(
  format(
    $$UPDATE public.entitlements SET status = 'active' WHERE user_id = %L AND type = 'menu_pass' AND menu_id = %L$$,
    :u1, :m1
  ),
  'entitlement revoked for refund cannot return to active'
);

-- 6. Legacy trigger isolation test: writes to all 4 dormant legacy tables fire legacy triggers
-- without changing any row in the 8 neutral tables.
CREATE TEMP TABLE neutral_snapshot_before AS
SELECT
  (SELECT count(*) FROM public.payment_providers) AS providers_n,
  (SELECT count(*) FROM public.payment_routes) AS routes_n,
  (SELECT count(*) FROM public.catalog_prices) AS catalog_n,
  (SELECT count(*) FROM public.payment_customers) AS customers_n,
  (SELECT count(*) FROM public.billing_subscriptions) AS subs_n,
  (SELECT count(*) FROM public.payments) AS payments_n,
  (SELECT count(*) FROM public.entitlements) AS entitlements_n,
  (SELECT count(*) FROM public.payment_events) AS events_n,
  (SELECT status FROM public.billing_subscriptions WHERE provider_subscription_id = 'sub_start_1') AS sub_status,
  (SELECT status FROM public.entitlements WHERE user_id = :u1 AND type = 'subscription') AS ent_status;

-- Mutate legacy tables (subscriptions, subscription_starts, subscription_refunds, menu_purchases)
UPDATE public.subscriptions SET tier = 'pro_host', status = 'active' WHERE user_id = :u2;
INSERT INTO public.subscription_starts(stripe_subscription_id, user_id, first_paid_at, first_cycle_end)
VALUES ('sub_legacy_iso_1', :u2, now() - interval '1 day', now() + interval '29 days');
INSERT INTO public.subscription_refunds(
  charge_id, user_id, stripe_subscription_id, amount_paid_cents, amount_refunded_cents, currency
) VALUES ('ch_legacy_iso_1', :u2, 'sub_legacy_iso_1', 999, 999, 'USD');
INSERT INTO public.menu_purchases(user_id, menu_id, provider, provider_session_id, amount_cents, currency, status)
VALUES (:u2, :m1, 'stripe', 'cs_legacy_iso_1', 499, 'USD', 'paid');
UPDATE public.menu_purchases
   SET status = 'refunded', refunded_amount_cents = 499, refunded_at = now()
 WHERE provider_session_id = 'cs_legacy_iso_1';

SELECT t.ok(
  EXISTS (
    SELECT 1 FROM neutral_snapshot_before b
     WHERE b.providers_n = (SELECT count(*) FROM public.payment_providers)
       AND b.routes_n = (SELECT count(*) FROM public.payment_routes)
       AND b.catalog_n = (SELECT count(*) FROM public.catalog_prices)
       AND b.customers_n = (SELECT count(*) FROM public.payment_customers)
       AND b.subs_n = (SELECT count(*) FROM public.billing_subscriptions)
       AND b.payments_n = (SELECT count(*) FROM public.payments)
       AND b.entitlements_n = (SELECT count(*) FROM public.entitlements)
       AND b.events_n = (SELECT count(*) FROM public.payment_events)
       AND b.sub_status = (SELECT status FROM public.billing_subscriptions WHERE provider_subscription_id = 'sub_start_1')
       AND b.ent_status = (SELECT status FROM public.entitlements WHERE user_id = :u1 AND type = 'subscription')
  ),
  'writes and trigger executions on dormant legacy tables do not affect any neutral payment table'
);

RESET ROLE;

-- 7. Trigger function security: invoker and not executable by anon/authenticated
SELECT t.ok(
  NOT has_function_privilege('anon', 'preserve_billing_subscription_start()', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'preserve_billing_subscription_start()', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'prevent_refunded_billing_subscription_regrant()', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'prevent_refunded_billing_subscription_regrant()', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'preserve_payment_refund_and_context_facts()', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'preserve_payment_refund_and_context_facts()', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'prevent_paid_or_refunded_payment_delete()', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'prevent_paid_or_refunded_payment_delete()', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'guard_revoked_entitlement()', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'guard_revoked_entitlement()', 'EXECUTE'),
  'ported safety trigger functions are not callable by anon or authenticated'
);

ROLLBACK;

-- P1-WP01 SQL safeguard suite: neutral payment tables, livemode scoping, constraints,
-- partial unique indexes, RLS owner-read isolation, service-only write enforcement,
-- and legacy table deprecation comments.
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

\set u1 '''c0000000-0000-4000-8000-000000000001'''
\set u2 '''c0000000-0000-4000-8000-000000000002'''
\set m1 '''d0000000-0000-4000-8000-000000000001'''
\set m2 '''d0000000-0000-4000-8000-000000000002'''

INSERT INTO auth.users(id, email) VALUES
  (:u1, 'neutral1@example.test'),
  (:u2, 'neutral2@example.test');

INSERT INTO public.saved_menus(
  id, user_id, menu_name, carte_blanche_phrase, dining_date, diners, location, budget, currency, menu_data, input_data, status, is_shared
) VALUES
  (:m1, :u1, 'Menu 1', 'Phrase 1', current_date, 2, 'Shanghai', 50, 'CNY', '{"carteBlanche":{"phrase":"P1"},"manifesto":[],"dishes":[],"totalCost":0}'::jsonb, '{}'::jsonb, 'saved', false),
  (:m2, :u2, 'Menu 2', 'Phrase 2', current_date, 2, 'Shanghai', 50, 'CNY', '{"carteBlanche":{"phrase":"P2"},"manifesto":[],"dishes":[],"totalCost":0}'::jsonb, '{}'::jsonb, 'saved', false);

-- 1. All 8 neutral tables have RLS enabled
SELECT t.ok(
  (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public'
     AND c.relname IN (
       'payment_providers', 'payment_routes', 'catalog_prices', 'payment_customers',
       'billing_subscriptions', 'payments', 'entitlements', 'payment_events'
     )
     AND c.relrowsecurity = true) = 8,
  'all 8 neutral payment tables have RLS enabled'
);

-- 2. livemode NOT NULL exists on catalog_prices, payment_customers, billing_subscriptions, payments, payment_events
SELECT t.ok(
  (SELECT count(*) FROM information_schema.columns
   WHERE table_schema = 'public'
     AND column_name = 'livemode'
     AND is_nullable = 'NO'
     AND data_type = 'boolean'
     AND table_name IN ('catalog_prices', 'payment_customers', 'billing_subscriptions', 'payments', 'payment_events')) = 5,
  'livemode boolean NOT NULL present on catalog_prices, payment_customers, billing_subscriptions, payments, and payment_events'
);

-- 3. Legacy tables carry DEPRECATED comments
SELECT t.ok(
  obj_description('public.subscriptions'::regclass) LIKE 'DEPRECATED%'
  AND obj_description('public.subscription_starts'::regclass) LIKE 'DEPRECATED%'
  AND obj_description('public.subscription_refunds'::regclass) LIKE 'DEPRECATED%'
  AND obj_description('public.menu_purchases'::regclass) LIKE 'DEPRECATED%',
  'all 4 legacy payment tables carry DEPRECATED comments'
);

-- 4. Service role populates providers, routes, catalog, customers, subscriptions, payments, entitlements, events
SET ROLE service_role;

INSERT INTO public.payment_providers(provider, display_name, mode, enabled, retired, capabilities)
VALUES
  ('paddle', 'Paddle Billing', 'sandbox', false, false, ARRAY['checkout','webhook','subscription','refund','reconcile']),
  ('stripe', 'Stripe', 'sandbox', false, false, ARRAY['checkout','webhook','subscription','refund','reconcile']);

SELECT t.raises(
  $$INSERT INTO public.payment_providers(provider, display_name, mode, enabled, retired) VALUES ('bad', 'Bad', 'sandbox', true, true)$$,
  'payment_providers rejects enabled=true when retired=true'
);

SELECT t.raises(
  $$INSERT INTO public.payment_providers(provider, display_name, mode) VALUES ('bad_mode', 'Bad Mode', 'staging')$$,
  'payment_providers rejects invalid mode'
);

INSERT INTO public.payment_routes(priority, kind, region, currency, provider, enabled)
VALUES (10, 'any', 'any', 'USD', 'paddle', true);

SELECT t.raises(
  $$INSERT INTO public.payment_routes(priority, kind, region, currency, provider) VALUES (20, 'any', 'any', 'usd', 'paddle')$$,
  'payment_routes enforces uppercase 3-letter ISO currency'
);

INSERT INTO public.catalog_prices(product_key, cycle, provider, livemode, currency, amount_cents, provider_price_id, active)
VALUES
  ('menu_pass', 'one_time', 'paddle', false, 'USD', 499, 'pri_test_mp_499', true),
  ('menu_pass', 'one_time', 'paddle', true, 'USD', 499, 'pri_test_mp_499', true),
  ('subscription.home_chef', 'monthly', 'paddle', false, 'USD', 999, 'pri_test_hc_m', true);

SELECT t.raises(
  $$INSERT INTO public.catalog_prices(product_key, cycle, provider, livemode, currency, amount_cents, provider_price_id, active)
    VALUES ('menu_pass', 'one_time', 'paddle', false, 'USD', 499, 'pri_test_mp_dup_slot', true)$$,
  'catalog_prices allows only one active price per (product_key, cycle, provider, livemode, currency)'
);

SELECT t.raises(
  $$INSERT INTO public.catalog_prices(product_key, cycle, provider, livemode, currency, amount_cents, provider_price_id, active)
    VALUES ('subscription.pro_host', 'monthly', 'paddle', false, 'USD', 1999, 'pri_test_mp_499', false)$$,
  'catalog_prices enforces unique (provider, livemode, provider_price_id)'
);

SELECT t.raises(
  $$INSERT INTO public.catalog_prices(product_key, cycle, provider, livemode, currency, amount_cents, provider_price_id, active)
    VALUES ('menu_pass', 'one_time', 'paddle', false, 'USD', 0, 'pri_test_zero', false)$$,
  'catalog_prices rejects non-positive amount_cents'
);

INSERT INTO public.payment_customers(user_id, provider, livemode, provider_customer_id)
VALUES
  (:u1, 'paddle', false, 'ctm_u1'),
  (:u1, 'paddle', true, 'ctm_u1'),
  (:u2, 'paddle', false, 'ctm_u2');

SELECT t.raises(
  format($$INSERT INTO public.payment_customers(user_id, provider, livemode, provider_customer_id) VALUES (%L, 'paddle', false, 'ctm_u1_dup')$$, :u1),
  'payment_customers enforces unique (user_id, provider, livemode)'
);

INSERT INTO public.billing_subscriptions(
  user_id, provider, livemode, provider_subscription_id, provider_customer_id, provider_price_id, tier, billing_cycle, status
) VALUES
  (:u1, 'paddle', false, 'sub_u1_live', 'ctm_u1', 'pri_test_hc_m', 'home_chef', 'monthly', 'active'),
  (:u2, 'paddle', false, 'sub_u2_live', 'ctm_u2', 'pri_test_hc_m', 'home_chef', 'monthly', 'past_due');

-- Partial unique index: one live subscription per user across providers and modes
SELECT t.raises(
  format(
    $$INSERT INTO public.billing_subscriptions(user_id, provider, livemode, provider_subscription_id, tier, billing_cycle, status)
      VALUES (%L, 'stripe', true, 'sub_u1_second_live', 'pro_host', 'monthly', 'trialing')$$,
    :u1
  ),
  'billing_subscriptions enforces at most one live (active/trialing/past_due) subscription per user'
);

-- Historical canceled, expired, and ended subscriptions for the same user in sandbox or live are allowed
INSERT INTO public.billing_subscriptions(
  user_id, provider, livemode, provider_subscription_id, tier, billing_cycle, status
) VALUES 
  (:u1, 'stripe', false, 'sub_u1_old_canceled', 'home_chef', 'monthly', 'canceled'),
  (:u1, 'stripe', false, 'sub_u1_old_expired', 'home_chef', 'monthly', 'expired'),
  (:u1, 'stripe', false, 'sub_u1_old_ended', 'home_chef', 'monthly', 'ended');

SELECT t.ok(
  (SELECT count(*) = 2 FROM public.billing_subscriptions WHERE provider_subscription_id IN ('sub_u1_old_expired', 'sub_u1_old_ended')),
  'billing_subscriptions accepts widened status values expired and ended'
);

INSERT INTO public.payments(
  user_id, provider, livemode, kind, provider_session_id, provider_payment_ref, menu_id, status, amount_cents, currency
) VALUES
  (:u1, 'paddle', false, 'menu_pass', 'ses_u1_1', 'txn_u1_1', :m1, 'paid', 499, 'USD'),
  (:u2, 'paddle', false, 'menu_pass', 'ses_u2_1', 'txn_u2_1', :m2, 'paid', 499, 'USD');

-- Status widening validation: payments accepts partially_refunded and canceled
INSERT INTO public.payments(
  user_id, provider, livemode, kind, provider_session_id, provider_payment_ref, status, amount_cents, refunded_amount_cents, currency
) VALUES 
  (:u1, 'paddle', false, 'menu_pass', 'ses_u1_part_ref', 'txn_u1_part_ref', 'partially_refunded', 499, 200, 'USD'),
  (:u1, 'paddle', false, 'menu_pass', 'ses_u1_canceled', 'txn_u1_canceled', 'canceled', 499, 0, 'USD');

SELECT t.ok(
  (SELECT count(*) = 2 FROM public.payments WHERE provider_session_id IN ('ses_u1_part_ref', 'ses_u1_canceled')),
  'payments accepts widened status values partially_refunded and canceled'
);

-- Same session/payment ref in a different livemode is allowed for non-paid rows
INSERT INTO public.payments(
  user_id, provider, livemode, kind, provider_session_id, provider_payment_ref, status, amount_cents, currency
) VALUES (:u1, 'paddle', true, 'menu_pass', 'ses_u1_1', 'txn_u1_1', 'pending', 499, 'USD');

-- Partial unique index: one paid pass per menu
SELECT t.raises(
  format(
    $$INSERT INTO public.payments(user_id, provider, livemode, kind, provider_session_id, provider_payment_ref, menu_id, status, amount_cents, currency)
      VALUES (%L, 'stripe', false, 'menu_pass', 'ses_u1_dup', 'txn_u1_dup', %L, 'paid', 499, 'USD')$$,
    :u1, :m1
  ),
  'payments enforces at most one paid menu_pass per menu_id'
);

SELECT t.raises(
  format(
    $$INSERT INTO public.payments(user_id, provider, livemode, kind, status, amount_cents, refunded_amount_cents, currency)
      VALUES (%L, 'paddle', false, 'menu_pass', 'refunded', 499, 500, 'USD')$$,
    :u1
  ),
  'payments rejects refunded_amount_cents greater than amount_cents'
);

INSERT INTO public.entitlements(user_id, type, menu_id, status, source)
VALUES (:u1, 'menu_pass', :m1, 'active', 'payment');

INSERT INTO public.entitlements(user_id, type, tier, status, source)
VALUES
  (:u1, 'subscription', 'home_chef', 'active', 'subscription'),
  (:u2, 'subscription', 'home_chef', 'active', 'subscription');

SELECT t.raises(
  format(
    $$INSERT INTO public.entitlements(user_id, type, menu_id, status, source)
      VALUES (%L, 'menu_pass', %L, 'active', 'payment')$$,
    :u1, :m1
  ),
  'entitlements enforces at most one active menu_pass per menu_id'
);

SELECT t.raises(
  format(
    $$INSERT INTO public.entitlements(user_id, type, tier, status, source)
      VALUES (%L, 'subscription', 'pro_host', 'active', 'subscription')$$,
    :u1
  ),
  'entitlements enforces at most one active subscription entitlement per user'
);

INSERT INTO public.payment_events(provider, provider_event_id, livemode, status, raw, normalized)
VALUES ('paddle', 'evt_01', false, 'received', '{"id":"evt_01"}'::jsonb, '{"type":"checkout.completed"}'::jsonb);

SELECT t.raises(
  $$INSERT INTO public.payment_events(provider, provider_event_id, livemode, status)
    VALUES ('paddle', 'evt_01', false, 'received')$$,
  'payment_events enforces unique (provider, provider_event_id)'
);

RESET ROLE;

-- 5. RLS owner-read isolation for authenticated users
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :u1, true);

SELECT t.ok((SELECT count(*) FROM public.payment_customers) = 2 AND (SELECT count(*) FROM public.payment_customers WHERE user_id = :u2) = 0,
  'authenticated user reads only own payment_customers rows');
SELECT t.ok((SELECT count(*) FROM public.billing_subscriptions) = 4 AND (SELECT count(*) FROM public.billing_subscriptions WHERE user_id = :u2) = 0,
  'authenticated user reads only own billing_subscriptions rows');
SELECT t.ok((SELECT count(*) FROM public.payments) = 4 AND (SELECT count(*) FROM public.payments WHERE user_id = :u2) = 0,
  'authenticated user reads only own payments rows');
SELECT t.ok((SELECT count(*) FROM public.entitlements) = 2 AND (SELECT count(*) FROM public.entitlements WHERE user_id = :u2) = 0,
  'authenticated user reads only own entitlements rows');

-- Authenticated user cannot read internal config/webhook tables directly
SELECT t.raises('SELECT count(*) FROM public.payment_providers', 'authenticated user cannot read payment_providers directly');
SELECT t.raises('SELECT count(*) FROM public.payment_routes', 'authenticated user cannot read payment_routes directly');
SELECT t.raises('SELECT count(*) FROM public.catalog_prices', 'authenticated user cannot read catalog_prices directly');
SELECT t.raises('SELECT count(*) FROM public.payment_events', 'authenticated user cannot read payment_events directly');

-- Authenticated user cannot insert, update, or delete on owner-readable tables
SELECT t.raises(
  format($$INSERT INTO public.payments(user_id, provider, livemode, kind, status, amount_cents, currency) VALUES (%L, 'paddle', false, 'menu_pass', 'paid', 499, 'USD')$$, :u1),
  'authenticated user cannot insert into payments'
);
SELECT t.raises(
  format($$UPDATE public.payments SET status = 'refunded' WHERE user_id = %L$$, :u1),
  'authenticated user cannot update payments'
);
SELECT t.raises(
  format($$DELETE FROM public.payments WHERE user_id = %L$$, :u1),
  'authenticated user cannot delete payments'
);
SELECT t.raises(
  format($$INSERT INTO public.entitlements(user_id, type, tier, status, source) VALUES (%L, 'subscription', 'pro_host', 'active', 'admin')$$, :u1),
  'authenticated user cannot insert into entitlements'
);

RESET ROLE;

-- 6. Anonymous caller cannot read or write any neutral payment table
SET ROLE anon;
SELECT t.raises('SELECT count(*) FROM public.payment_providers', 'anon cannot read payment_providers');
SELECT t.raises('SELECT count(*) FROM public.payment_routes', 'anon cannot read payment_routes');
SELECT t.raises('SELECT count(*) FROM public.catalog_prices', 'anon cannot read catalog_prices');
SELECT t.raises('SELECT count(*) FROM public.payment_customers', 'anon cannot read payment_customers');
SELECT t.raises('SELECT count(*) FROM public.billing_subscriptions', 'anon cannot read billing_subscriptions');
SELECT t.raises('SELECT count(*) FROM public.payments', 'anon cannot read payments');
SELECT t.raises('SELECT count(*) FROM public.entitlements', 'anon cannot read entitlements');
SELECT t.raises('SELECT count(*) FROM public.payment_events', 'anon cannot read payment_events');
RESET ROLE;

-- 7. Task AC: Admin read access on public.payments and public.admin_list_pdf_exports
\set u_admin '''c0000000-0000-4000-8000-000000000099'''
INSERT INTO auth.users(id, email) VALUES (:u_admin, 'neutral-admin@example.test');
INSERT INTO public.user_roles(user_id, role) VALUES (:u_admin, 'admin');

INSERT INTO public.pdf_export_log(user_id, menu_id, menu_pass_at_export, subscription_id, export_key) VALUES
  (:u1, :m1, true, NULL, 'export-key-ac-0001'),
  (:u2, :m2, false, 'sub_ac_0001', 'export-key-ac-0002');

SELECT t.ok(
  NOT has_function_privilege('anon', 'public.admin_list_pdf_exports(int)', 'EXECUTE')
  AND has_function_privilege('authenticated', 'public.admin_list_pdf_exports(int)', 'EXECUTE'),
  'admin_list_pdf_exports revoked from anon and granted to authenticated'
);

-- Non-admin authenticated user: sees only own payments and gets 42501 from admin_list_pdf_exports
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', :u1, true);

SELECT t.ok(
  (SELECT count(*) FROM public.payments WHERE user_id = :u1) = 4
  AND (SELECT count(*) FROM public.payments WHERE user_id = :u2) = 0,
  'non-admin authenticated user sees only own payments after admin policy'
);

DO $$
DECLARE
  v_code text;
BEGIN
  BEGIN
    PERFORM * FROM public.admin_list_pdf_exports(10);
    RAISE EXCEPTION 'FAIL: non-admin admin_list_pdf_exports did not raise';
  EXCEPTION WHEN OTHERS THEN
    v_code := SQLSTATE;
    IF v_code <> '42501' THEN
      RAISE EXCEPTION 'FAIL: non-admin admin_list_pdf_exports raised %, expected 42501', v_code;
    END IF;
    RAISE NOTICE 'PASS: non-admin admin_list_pdf_exports raises 42501';
  END;
END $$;

-- Admin authenticated user: sees other users payments and receives rows from admin_list_pdf_exports
SELECT set_config('request.jwt.claim.sub', :u_admin, true);

SELECT t.ok(
  (SELECT count(*) FROM public.payments WHERE user_id = :u1) = 4
  AND (SELECT count(*) FROM public.payments WHERE user_id = :u2) > 0,
  'admin authenticated user sees other users payments'
);

SELECT t.ok(
  (SELECT count(*) FROM public.admin_list_pdf_exports(10)
    WHERE menu_id_prefix = left(:m1::text, 8)
      AND menu_pass_at_export = true
      AND has_subscription = false
      AND exported_at IS NOT NULL) = 1
  AND (SELECT count(*) FROM public.admin_list_pdf_exports(10)
    WHERE menu_id_prefix = left(:m2::text, 8)
      AND menu_pass_at_export = false
      AND has_subscription = true
      AND exported_at IS NOT NULL) = 1,
  'admin_list_pdf_exports returns sanitized rows for admin'
);

RESET ROLE;

ROLLBACK;

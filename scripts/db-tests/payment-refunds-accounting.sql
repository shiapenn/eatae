-- P3-WP02e SQL safeguard suite: incremental Paddle refund accounting via payment_refunds,
-- duplicate adjustment.created + adjustment.updated deduplication, refund before payment,
-- full refund, and Stripe cumulative refund regression.
\set ON_ERROR_STOP 1
BEGIN;
CREATE SCHEMA t;
GRANT USAGE ON SCHEMA t TO PUBLIC;
CREATE FUNCTION t.ok(cond boolean, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', label; END IF; RAISE NOTICE 'PASS: %', label; END $$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA t TO PUBLIC;

\set u1 '''a9000000-0000-4000-8000-000000000001'''
\set m1 '''b9000000-0000-4000-8000-000000000001'''
\set m2 '''b9000000-0000-4000-8000-000000000002'''
\set m3 '''b9000000-0000-4000-8000-000000000003'''
\set m4 '''b9000000-0000-4000-8000-000000000004'''
\set m5 '''b9000000-0000-4000-8000-000000000005'''

INSERT INTO auth.users(id, email) VALUES (:u1, 'refundacc@example.test');

INSERT INTO public.saved_menus(
  id, user_id, menu_name, carte_blanche_phrase, dining_date, diners, location, budget, currency, menu_data, input_data, status, is_shared
) VALUES
  (:m1, :u1, 'Menu 1', 'P1', current_date, 2, 'Tokyo', 50, 'USD', '{"carteBlanche":{"phrase":"P1"},"manifesto":[],"dishes":[],"totalCost":0}'::jsonb, '{}'::jsonb, 'saved', false),
  (:m2, :u1, 'Menu 2', 'P2', current_date, 2, 'Tokyo', 50, 'USD', '{"carteBlanche":{"phrase":"P2"},"manifesto":[],"dishes":[],"totalCost":0}'::jsonb, '{}'::jsonb, 'saved', false),
  (:m3, :u1, 'Menu 3', 'P3', current_date, 2, 'Tokyo', 50, 'USD', '{"carteBlanche":{"phrase":"P3"},"manifesto":[],"dishes":[],"totalCost":0}'::jsonb, '{}'::jsonb, 'saved', false),
  (:m4, :u1, 'Menu 4', 'P4', current_date, 2, 'Tokyo', 50, 'USD', '{"carteBlanche":{"phrase":"P4"},"manifesto":[],"dishes":[],"totalCost":0}'::jsonb, '{}'::jsonb, 'saved', false),
  (:m5, :u1, 'Menu 5', 'P5', current_date, 2, 'Tokyo', 50, 'USD', '{"carteBlanche":{"phrase":"P5"},"manifesto":[],"dishes":[],"totalCost":0}'::jsonb, '{}'::jsonb, 'saved', false);

SET ROLE service_role;

INSERT INTO public.payment_providers(provider, display_name, mode, enabled, retired, capabilities)
VALUES
  ('stripe', 'Stripe', 'sandbox', true, false, ARRAY['checkout','webhook','subscription','refund','reconcile']),
  ('paddle', 'Paddle', 'sandbox', true, false, ARRAY['checkout','webhook','subscription','reconcile'])
ON CONFLICT (provider) DO UPDATE SET enabled = true, retired = false;

-- 1. Two partial Paddle refunds (200c + 299c = 499c) accumulate in payment_refunds and revoke access
INSERT INTO public.payments(id, user_id, provider, livemode, kind, provider_session_id, provider_payment_ref, menu_id, status, amount_cents, currency)
VALUES ('c9000000-0000-4000-8000-000000000001'::uuid, :u1, 'paddle', false, 'menu_pass', 'txn_01part', 'txn_01part', :m1, 'paid', 499, 'USD');
INSERT INTO public.entitlements(user_id, type, menu_id, status, source, payment_id)
VALUES (:u1, 'menu_pass', :m1, 'active', 'payment', 'c9000000-0000-4000-8000-000000000001'::uuid);

INSERT INTO public.payment_events(id, provider, provider_event_id, livemode, status, normalized) VALUES
  ('d9000000-0000-4000-8000-000000000001'::uuid, 'paddle', 'evt_p_part_1', false, 'received',
    jsonb_build_object('type', 'payment.refunded', 'occurredAt', '2026-11-24T10:00:00Z',
      'payment', jsonb_build_object('providerPaymentRef', 'txn_01part', 'amountCents', 200, 'refundedAmountCents', 200, 'currency', 'USD', 'refundId', 'adj_01part_1', 'reason', 'partial 1'))),
  ('d9000000-0000-4000-8000-000000000002'::uuid, 'paddle', 'evt_p_part_2', false, 'received',
    jsonb_build_object('type', 'payment.refunded', 'occurredAt', '2026-11-24T10:05:00Z',
      'payment', jsonb_build_object('providerPaymentRef', 'txn_01part', 'amountCents', 299, 'refundedAmountCents', 299, 'currency', 'USD', 'refundId', 'adj_01part_2', 'reason', 'partial 2')));

SELECT public.apply_payment_event('d9000000-0000-4000-8000-000000000001'::uuid);
SELECT t.ok(
  (SELECT status = 'refunded' AND refunded_amount_cents = 200 FROM public.payments WHERE id = 'c9000000-0000-4000-8000-000000000001'::uuid)
  AND (SELECT status = 'revoked' FROM public.entitlements WHERE user_id = :u1 AND menu_id = :m1 AND type = 'menu_pass'),
  'Paddle first partial refund (200c) records 200c and revokes access (v1 decision)'
);

SELECT public.apply_payment_event('d9000000-0000-4000-8000-000000000002'::uuid);
SELECT t.ok(
  (SELECT status = 'refunded' AND refunded_amount_cents = 499 FROM public.payments WHERE id = 'c9000000-0000-4000-8000-000000000001'::uuid)
  AND (SELECT count(*) = 2 FROM public.payment_refunds WHERE payment_id = 'c9000000-0000-4000-8000-000000000001'::uuid),
  'Paddle second partial refund (299c) sums to 499c across 2 payment_refunds rows'
);

-- 2. Duplicate created+updated events for the same adjustment refund_id do NOT double-count
INSERT INTO public.payments(id, user_id, provider, livemode, kind, provider_session_id, provider_payment_ref, menu_id, status, amount_cents, currency)
VALUES ('c9000000-0000-4000-8000-000000000002'::uuid, :u1, 'paddle', false, 'menu_pass', 'txn_01dup', 'txn_01dup', :m2, 'paid', 499, 'USD');

INSERT INTO public.payment_events(id, provider, provider_event_id, livemode, status, normalized) VALUES
  ('d9000000-0000-4000-8000-000000000003'::uuid, 'paddle', 'evt_p_dup_created', false, 'received',
    jsonb_build_object('type', 'payment.refunded', 'occurredAt', '2026-11-24T11:00:00Z',
      'payment', jsonb_build_object('providerPaymentRef', 'txn_01dup', 'amountCents', 200, 'refundedAmountCents', 200, 'currency', 'USD', 'refundId', 'adj_01dup_same'))),
  ('d9000000-0000-4000-8000-000000000004'::uuid, 'paddle', 'evt_p_dup_updated', false, 'received',
    jsonb_build_object('type', 'payment.refunded', 'occurredAt', '2026-11-24T11:01:00Z',
      'payment', jsonb_build_object('providerPaymentRef', 'txn_01dup', 'amountCents', 200, 'refundedAmountCents', 200, 'currency', 'USD', 'refundId', 'adj_01dup_same')));

SELECT public.apply_payment_event('d9000000-0000-4000-8000-000000000003'::uuid);
SELECT public.apply_payment_event('d9000000-0000-4000-8000-000000000004'::uuid);
SELECT t.ok(
  (SELECT refunded_amount_cents = 200 FROM public.payments WHERE id = 'c9000000-0000-4000-8000-000000000002'::uuid)
  AND (SELECT count(*) = 1 FROM public.payment_refunds WHERE payment_id = 'c9000000-0000-4000-8000-000000000002'::uuid),
  'Paddle duplicate created+updated for same adjustment refund_id deduplicates (200c, not 400c)'
);

-- 3. Refund arrives before checkout.completed -> tombstone created, subsequent checkout.completed ignored
INSERT INTO public.payment_events(id, provider, provider_event_id, livemode, status, normalized) VALUES
  ('d9000000-0000-4000-8000-000000000005'::uuid, 'paddle', 'evt_p_early_ref', false, 'received',
    jsonb_build_object('type', 'payment.refunded', 'userId', :u1, 'occurredAt', '2026-11-24T12:00:00Z',
      'payment', jsonb_build_object('providerPaymentRef', 'txn_01early', 'menuId', :m3, 'amountCents', 499, 'refundedAmountCents', 499, 'currency', 'USD', 'refundId', 'adj_01early'))),
  ('d9000000-0000-4000-8000-000000000006'::uuid, 'paddle', 'evt_p_late_co', false, 'received',
    jsonb_build_object('type', 'checkout.completed', 'userId', :u1, 'occurredAt', '2026-11-24T12:01:00Z',
      'payment', jsonb_build_object('providerSessionId', 'txn_01early', 'providerPaymentRef', 'txn_01early', 'menuId', :m3, 'amountCents', 499, 'currency', 'USD')));

SELECT public.apply_payment_event('d9000000-0000-4000-8000-000000000005'::uuid);
SELECT public.apply_payment_event('d9000000-0000-4000-8000-000000000006'::uuid);
SELECT t.ok(
  (SELECT status = 'refunded' AND refunded_amount_cents = 499 FROM public.payments WHERE provider = 'paddle' AND provider_payment_ref = 'txn_01early')
  AND (SELECT status = 'ignored' FROM public.payment_events WHERE id = 'd9000000-0000-4000-8000-000000000006'::uuid)
  AND (SELECT count(*) = 1 FROM public.payment_refunds WHERE refund_id = 'adj_01early'),
  'Paddle refund before payment writes tombstone + payment_refunds and ignores late checkout.completed'
);

-- 4. Full Paddle refund (499c on 499c Menu Pass) revokes entitlement
INSERT INTO public.payments(id, user_id, provider, livemode, kind, provider_session_id, provider_payment_ref, menu_id, status, amount_cents, currency)
VALUES ('c9000000-0000-4000-8000-000000000004'::uuid, :u1, 'paddle', false, 'menu_pass', 'txn_01full', 'txn_01full', :m4, 'paid', 499, 'USD');
INSERT INTO public.entitlements(user_id, type, menu_id, status, source, payment_id)
VALUES (:u1, 'menu_pass', :m4, 'active', 'payment', 'c9000000-0000-4000-8000-000000000004'::uuid);

INSERT INTO public.payment_events(id, provider, provider_event_id, livemode, status, normalized) VALUES
  ('d9000000-0000-4000-8000-000000000007'::uuid, 'paddle', 'evt_p_full', false, 'received',
    jsonb_build_object('type', 'payment.refunded', 'occurredAt', '2026-11-24T13:00:00Z',
      'payment', jsonb_build_object('providerPaymentRef', 'txn_01full', 'amountCents', 499, 'refundedAmountCents', 499, 'currency', 'USD', 'refundId', 'adj_01full', 'reason', 'customer request')));

SELECT public.apply_payment_event('d9000000-0000-4000-8000-000000000007'::uuid);
SELECT t.ok(
  (SELECT status = 'refunded' AND refunded_amount_cents = 499 AND refund_id = 'adj_01full' FROM public.payments WHERE id = 'c9000000-0000-4000-8000-000000000004'::uuid)
  AND (SELECT status = 'revoked' AND revoked_reason = 'refund' FROM public.entitlements WHERE user_id = :u1 AND menu_id = :m4 AND type = 'menu_pass'),
  'Paddle full refund persists 499c and revokes Menu Pass entitlement'
);

-- 5. Stripe cumulative refund regression (200c -> 499c -> out-of-order replay of 200c never regresses)
INSERT INTO public.payments(id, user_id, provider, livemode, kind, provider_session_id, provider_payment_ref, menu_id, status, amount_cents, currency)
VALUES ('c9000000-0000-4000-8000-000000000005'::uuid, :u1, 'stripe', false, 'menu_pass', 'cs_stripe_reg', 'pi_stripe_reg', :m5, 'paid', 499, 'USD');
INSERT INTO public.entitlements(user_id, type, menu_id, status, source, payment_id)
VALUES (:u1, 'menu_pass', :m5, 'active', 'payment', 'c9000000-0000-4000-8000-000000000005'::uuid);

INSERT INTO public.payment_events(id, provider, provider_event_id, livemode, status, normalized) VALUES
  ('d9000000-0000-4000-8000-000000000008'::uuid, 'stripe', 'evt_s_ref_1', false, 'received',
    jsonb_build_object('type', 'payment.refunded',
      'payment', jsonb_build_object('providerPaymentRef', 'pi_stripe_reg', 'amountCents', 200, 'refundedAmountCents', 200, 'currency', 'USD', 'refundId', 're_s_1'))),
  ('d9000000-0000-4000-8000-000000000009'::uuid, 'stripe', 'evt_s_ref_2', false, 'received',
    jsonb_build_object('type', 'payment.refunded',
      'payment', jsonb_build_object('providerPaymentRef', 'pi_stripe_reg', 'amountCents', 499, 'refundedAmountCents', 499, 'currency', 'USD', 'refundId', 're_s_2'))),
  ('d9000000-0000-4000-8000-000000000010'::uuid, 'stripe', 'evt_s_ref_stale', false, 'received',
    jsonb_build_object('type', 'payment.refunded',
      'payment', jsonb_build_object('providerPaymentRef', 'pi_stripe_reg', 'amountCents', 200, 'refundedAmountCents', 200, 'currency', 'USD', 'refundId', 're_s_1')));

SELECT public.apply_payment_event('d9000000-0000-4000-8000-000000000008'::uuid);
SELECT public.apply_payment_event('d9000000-0000-4000-8000-000000000009'::uuid);
SELECT public.apply_payment_event('d9000000-0000-4000-8000-000000000010'::uuid);
SELECT t.ok(
  (SELECT status = 'refunded' AND refunded_amount_cents = 499 FROM public.payments WHERE id = 'c9000000-0000-4000-8000-000000000005'::uuid)
  AND (SELECT status = 'revoked' FROM public.entitlements WHERE user_id = :u1 AND menu_id = :m5 AND type = 'menu_pass'),
  'Stripe cumulative refund regression preserves 499c under stale 200c replay and revokes access'
);

-- 6. Explicit privileges on public.payment_refunds (service-only, matching other neutral tables)
SELECT t.ok(
  NOT has_table_privilege('anon', 'public.payment_refunds', 'SELECT')
  AND NOT has_table_privilege('authenticated', 'public.payment_refunds', 'SELECT')
  AND has_table_privilege('service_role', 'public.payment_refunds', 'SELECT')
  AND has_table_privilege('service_role', 'public.payment_refunds', 'INSERT'),
  'public.payment_refunds privileges are revoked from anon/authenticated and granted to service_role'
);

ROLLBACK;

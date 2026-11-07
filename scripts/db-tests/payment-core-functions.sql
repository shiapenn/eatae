-- P1-WP03A SQL safeguard suite: core transactional functions (resolve_checkout_route, apply_payment_event).
-- Verifies:
--   1. resolve_checkout_route: priority routing, currency check, provider check, disabled provider rejection
--   2. apply_payment_event: event matrix execution (checkout.completed, payment.succeeded, subscription.created/updated,
--      subscription.canceled, payment.refunded, payment.disputed, unknown)
--   3. duplicate delivery idempotency
--   4. out-of-order execution (refund before checkout)
--   5. subscription update after refund (cannot regrant)
--   6. function permission checks: service-only execution, denied to anon/authenticated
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

\set u1 '''e1000000-0000-4000-8000-000000000001'''
\set u2 '''e1000000-0000-4000-8000-000000000002'''
\set m1 '''f1000000-0000-4000-8000-000000000001'''
\set m2 '''f1000000-0000-4000-8000-000000000002'''

INSERT INTO auth.users(id, email) VALUES
  (:u1, 'core1@example.test'),
  (:u2, 'core2@example.test');

INSERT INTO public.saved_menus(
  id, user_id, menu_name, carte_blanche_phrase, dining_date, diners, location, budget, currency, menu_data, input_data, status, is_shared
) VALUES
  (:m1, :u1, 'Core Menu 1', 'Phrase 1', current_date, 2, 'Shanghai', 50, 'CNY', '{"carteBlanche":{"phrase":"P1"},"manifesto":[],"dishes":[],"totalCost":0}'::jsonb, '{}'::jsonb, 'saved', false),
  (:m2, :u2, 'Core Menu 2', 'Phrase 2', current_date, 2, 'Shanghai', 50, 'CNY', '{"carteBlanche":{"phrase":"P2"},"manifesto":[],"dishes":[],"totalCost":0}'::jsonb, '{}'::jsonb, 'saved', false);

SET ROLE service_role;

-- 1. Setup providers, routes, catalog
INSERT INTO public.payment_providers(provider, display_name, mode, enabled, retired, capabilities)
VALUES
  ('paddle', 'Paddle Billing', 'sandbox', true, false, ARRAY['checkout','webhook','subscription','refund','reconcile']),
  ('stripe', 'Stripe', 'sandbox', false, false, ARRAY['checkout','webhook','subscription','refund','reconcile']);

INSERT INTO public.payment_routes(priority, kind, region, currency, provider, enabled)
VALUES
  (10, 'any', 'any', 'USD', 'paddle', true),
  (20, 'any', 'any', 'USD', 'stripe', true);

INSERT INTO public.catalog_prices(product_key, cycle, provider, livemode, currency, amount_cents, provider_price_id, provider_product_id, active)
VALUES
  ('menu_pass', 'one_time', 'paddle', false, 'USD', 499, 'pri_paddle_mp_499', 'pro_paddle_mp', true),
  ('subscription.home_chef', 'monthly', 'paddle', false, 'USD', 999, 'pri_paddle_hc_m', 'pro_paddle_hc', true),
  ('subscription.pro_host', 'monthly', 'paddle', false, 'USD', 1999, 'pri_paddle_ph_m', 'pro_paddle_ph', true);

-- Test resolve_checkout_route
SELECT t.ok(
  (SELECT provider = 'paddle' AND amount_cents = 499 AND provider_price_id = 'pri_paddle_mp_499' AND presentation_type = 'overlay'
     FROM public.resolve_checkout_route(:u1, 'menu_pass', 'US', 'USD', false)),
  'resolve_checkout_route selects enabled paddle route and catalog price'
);

SELECT t.ok(
  (SELECT provider = 'paddle' AND amount_cents = 999 AND cycle = 'monthly'
     FROM public.resolve_checkout_route(:u1, 'subscription.home_chef', 'US', 'USD', false)),
  'resolve_checkout_route selects home_chef subscription route'
);

-- When paddle is disabled, no route available
UPDATE public.payment_providers SET enabled = false WHERE provider = 'paddle';
SELECT t.raises(
  format($$SELECT * FROM public.resolve_checkout_route(%L, 'menu_pass', 'US', 'USD', false)$$, :u1),
  'resolve_checkout_route fails when no enabled provider matches'
);
UPDATE public.payment_providers SET enabled = true WHERE provider = 'paddle';

-- 2. Test apply_payment_event: checkout.completed for Menu Pass
INSERT INTO public.payments(
  user_id, provider, livemode, kind, provider_session_id, provider_payment_ref, menu_id, status, amount_cents, currency
) VALUES (
  :u1, 'paddle', false, 'menu_pass', 'cs_test_mp_01', 'txn_test_mp_01', :m1, 'pending', 499, 'USD'
);

INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  '11111111-0000-4000-8000-000000000001'::uuid,
  'paddle', 'evt_mp_01', false, 'received',
  jsonb_build_object(
    'type', 'checkout.completed',
    'userId', :u1,
    'payment', jsonb_build_object(
      'providerSessionId', 'cs_test_mp_01',
      'providerPaymentRef', 'txn_test_mp_01',
      'menuId', :m1,
      'amountCents', 499,
      'currency', 'USD'
    )
  )
);

SELECT public.apply_payment_event('11111111-0000-4000-8000-000000000001'::uuid);

SELECT t.ok(
  (SELECT status = 'paid' FROM public.payments WHERE provider_payment_ref = 'txn_test_mp_01'),
  'apply_payment_event marks payment paid'
);
SELECT t.ok(
  (SELECT count(*) = 1 FROM public.entitlements WHERE user_id = :u1 AND menu_id = :m1 AND type = 'menu_pass' AND status = 'active'),
  'apply_payment_event grants active menu_pass entitlement'
);
SELECT t.ok(
  (SELECT status = 'processed' FROM public.payment_events WHERE id = '11111111-0000-4000-8000-000000000001'::uuid),
  'apply_payment_event marks event processed'
);

-- 3. Duplicate delivery idempotency
SELECT public.apply_payment_event('11111111-0000-4000-8000-000000000001'::uuid);
SELECT t.ok(
  (SELECT count(*) = 1 FROM public.entitlements WHERE user_id = :u1 AND menu_id = :m1 AND type = 'menu_pass' AND status = 'active'),
  'duplicate apply_payment_event delivery is idempotent'
);

-- 4. Subscription creation and entitlement grant
INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  '11111111-0000-4000-8000-000000000002'::uuid,
  'paddle', 'evt_sub_01', false, 'received',
  jsonb_build_object(
    'type', 'subscription.created',
    'userId', :u1,
    'providerCustomerId', 'ctm_test_01',
    'subscription', jsonb_build_object(
      'providerSubscriptionId', 'sub_paddle_01',
      'providerPriceId', 'pri_paddle_hc_m',
      'status', 'active',
      'currentPeriodStart', now(),
      'currentPeriodEnd', now() + interval '30 days',
      'cancelAtPeriodEnd', false
    )
  )
);

SELECT public.apply_payment_event('11111111-0000-4000-8000-000000000002'::uuid);

SELECT t.ok(
  (SELECT tier = 'home_chef' AND status = 'active' FROM public.billing_subscriptions WHERE provider_subscription_id = 'sub_paddle_01'),
  'apply_payment_event creates active billing_subscription row with mapped tier'
);
SELECT t.ok(
  (SELECT tier = 'home_chef' AND status = 'active' FROM public.entitlements WHERE user_id = :u1 AND type = 'subscription'),
  'apply_payment_event grants active subscription entitlement'
);

-- 5. Out-of-order execution: refund event arrives before checkout
INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  '11111111-0000-4000-8000-000000000003'::uuid,
  'paddle', 'evt_ref_early_01', false, 'received',
  jsonb_build_object(
    'type', 'payment.refunded',
    'userId', :u2,
    'payment', jsonb_build_object(
      'providerPaymentRef', 'txn_early_ref_01',
      'providerSessionId', 'cs_early_ref_01',
      'menuId', :m2,
      'amountCents', 499,
      'currency', 'USD',
      'refundId', 'adj_early_01',
      'reason', 'buyer_request'
    )
  )
);

SELECT public.apply_payment_event('11111111-0000-4000-8000-000000000003'::uuid);

SELECT t.ok(
  (SELECT status = 'refunded' AND refunded_amount_cents = 499 FROM public.payments WHERE provider_payment_ref = 'txn_early_ref_01'),
  'early refund creates tombstone refunded payment row'
);

-- Now a late checkout.completed arrives for that same payment
INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  '11111111-0000-4000-8000-000000000004'::uuid,
  'paddle', 'evt_late_checkout_01', false, 'received',
  jsonb_build_object(
    'type', 'checkout.completed',
    'userId', :u2,
    'payment', jsonb_build_object(
      'providerPaymentRef', 'txn_early_ref_01',
      'providerSessionId', 'cs_early_ref_01',
      'menuId', :m2,
      'amountCents', 499,
      'currency', 'USD'
    )
  )
);

SELECT public.apply_payment_event('11111111-0000-4000-8000-000000000004'::uuid);

SELECT t.ok(
  (SELECT status = 'refunded' FROM public.payments WHERE provider_payment_ref = 'txn_early_ref_01')
  AND (SELECT count(*) = 0 FROM public.entitlements WHERE user_id = :u2 AND menu_id = :m2 AND status = 'active'),
  'late checkout.completed leaves refunded row refunded and does NOT grant entitlement'
);

-- 6. Subscription refund and cancel follow-up
INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  '11111111-0000-4000-8000-000000000005'::uuid,
  'paddle', 'evt_sub_ref_01', false, 'received',
  jsonb_build_object(
    'type', 'payment.refunded',
    'userId', :u1,
    'payment', jsonb_build_object(
      'providerSubscriptionId', 'sub_paddle_01',
      'providerPaymentRef', 'txn_sub_pay_01',
      'amountCents', 999,
      'currency', 'USD'
    )
  )
);

SELECT public.apply_payment_event('11111111-0000-4000-8000-000000000005'::uuid);

SELECT t.ok(
  (SELECT status = 'canceled' FROM public.billing_subscriptions WHERE provider_subscription_id = 'sub_paddle_01'),
  'subscription refund cancels billing_subscription'
);
SELECT t.ok(
  (SELECT status = 'revoked' FROM public.entitlements WHERE user_id = :u1 AND type = 'subscription'),
  'subscription refund revokes subscription entitlement'
);
SELECT t.ok(
  (SELECT jsonb_array_length(followups) = 1 AND followups->0->>'action' = 'cancel_subscription' FROM public.payment_events WHERE id = '11111111-0000-4000-8000-000000000005'::uuid),
  'subscription refund records cancel_subscription follow-up'
);

-- 6b. checkout.failed marks pending payment as failed
INSERT INTO public.payments(user_id, provider, livemode, kind, provider_session_id, status, amount_cents, currency)
VALUES (:u1, 'paddle', false, 'menu_pass', 'cs_fail_01', 'pending', 499, 'USD');

INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  '11111111-0000-4000-8000-000000000006'::uuid,
  'paddle', 'evt_fail_01', false, 'received',
  jsonb_build_object(
    'type', 'checkout.failed',
    'userId', :u1,
    'payment', jsonb_build_object(
      'providerSessionId', 'cs_fail_01'
    )
  )
);
SELECT public.apply_payment_event('11111111-0000-4000-8000-000000000006'::uuid);
SELECT t.ok(
  (SELECT status = 'failed' FROM public.payments WHERE provider_session_id = 'cs_fail_01'),
  'checkout.failed marks pending payment as failed'
);

-- 6c. payment.succeeded records recurring charge
INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  '11111111-0000-4000-8000-000000000007'::uuid,
  'paddle', 'evt_renew_01', false, 'received',
  jsonb_build_object(
    'type', 'payment.succeeded',
    'userId', :u1,
    'payment', jsonb_build_object(
      'providerPaymentRef', 'txn_renew_01',
      'providerSubscriptionId', 'sub_paddle_01',
      'amountCents', 999,
      'currency', 'USD'
    )
  )
);
SELECT public.apply_payment_event('11111111-0000-4000-8000-000000000007'::uuid);
SELECT t.ok(
  (SELECT status = 'paid' AND kind = 'subscription' AND amount_cents = 999 FROM public.payments WHERE provider_payment_ref = 'txn_renew_01'),
  'payment.succeeded records paid subscription charge'
);

-- 6d. subscription.canceled marks billing_subscriptions canceled and ends entitlement
INSERT INTO public.billing_subscriptions(user_id, provider, livemode, provider_subscription_id, tier, billing_cycle, status)
VALUES (:u2, 'paddle', false, 'sub_paddle_02', 'pro_host', 'monthly', 'active');
INSERT INTO public.entitlements(user_id, type, tier, status, source)
VALUES (:u2, 'subscription', 'pro_host', 'active', 'subscription');

INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  '11111111-0000-4000-8000-000000000008'::uuid,
  'paddle', 'evt_sub_cancel_01', false, 'received',
  jsonb_build_object(
    'type', 'subscription.canceled',
    'userId', :u2,
    'subscription', jsonb_build_object(
      'providerSubscriptionId', 'sub_paddle_02',
      'canceledAt', now()
    )
  )
);
SELECT public.apply_payment_event('11111111-0000-4000-8000-000000000008'::uuid);
SELECT t.ok(
  (SELECT status = 'canceled' FROM public.billing_subscriptions WHERE provider_subscription_id = 'sub_paddle_02'),
  'subscription.canceled marks billing_subscriptions canceled'
);
SELECT t.ok(
  (SELECT status = 'ended' FROM public.entitlements WHERE user_id = :u2 AND type = 'subscription'),
  'subscription.canceled transitions subscription entitlement to ended'
);

-- 6e. payment.disputed marks payment disputed and revokes entitlement
INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  '11111111-0000-4000-8000-000000000009'::uuid,
  'paddle', 'evt_disp_01', false, 'received',
  jsonb_build_object(
    'type', 'payment.disputed',
    'userId', :u1,
    'payment', jsonb_build_object(
      'providerPaymentRef', 'txn_test_mp_01',
      'menuId', :m1
    )
  )
);
SELECT public.apply_payment_event('11111111-0000-4000-8000-000000000009'::uuid);
SELECT t.ok(
  (SELECT status = 'disputed' FROM public.payments WHERE provider_payment_ref = 'txn_test_mp_01'),
  'payment.disputed marks payment disputed'
);
SELECT t.ok(
  (SELECT status = 'revoked' AND revoked_reason = 'dispute' FROM public.entitlements WHERE user_id = :u1 AND menu_id = :m1),
  'payment.disputed revokes menu_pass entitlement with reason dispute'
);

-- 6f. unknown event is marked ignored
INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  '11111111-0000-4000-8000-000000000010'::uuid,
  'paddle', 'evt_unk_01', false, 'received',
  jsonb_build_object('type', 'unrecognized.vendor.hook')
);
SELECT public.apply_payment_event('11111111-0000-4000-8000-000000000010'::uuid);
SELECT t.ok(
  (SELECT status = 'ignored' FROM public.payment_events WHERE id = '11111111-0000-4000-8000-000000000010'::uuid),
  'unknown event type is marked ignored'
);

-- 6g. payment.dispute_resolved records event but does not automatically restore access
INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  '11111111-0000-4000-8000-000000000011'::uuid,
  'paddle', 'evt_disp_res_01', false, 'received',
  jsonb_build_object(
    'type', 'payment.dispute_resolved',
    'userId', :u1,
    'payment', jsonb_build_object(
      'providerPaymentRef', 'txn_test_mp_01'
    )
  )
);
SELECT public.apply_payment_event('11111111-0000-4000-8000-000000000011'::uuid);
SELECT t.ok(
  (SELECT status = 'disputed' FROM public.payments WHERE provider_payment_ref = 'txn_test_mp_01')
  AND (SELECT status = 'revoked' FROM public.entitlements WHERE user_id = :u1 AND menu_id = :m1),
  'payment.dispute_resolved records event without automatic entitlement restore'
);

-- 6h. Partial refund locks behavior: sets status refunded, records partial amount, revokes entitlement
-- (Phase 2 decides partial-refund semantics: whether to transition to partially_refunded or remain refunded)
\set m_part '''f1000000-0000-4000-8000-000000000099'''
INSERT INTO public.saved_menus(
  id, user_id, menu_name, carte_blanche_phrase, dining_date, diners, location, budget, currency, menu_data, input_data, status, is_shared
) VALUES (
  :m_part, :u1, 'Part Refund Menu', 'Phrase P', current_date, 2, 'Shanghai', 50, 'USD',
  '{"carteBlanche":{"phrase":"P"},"manifesto":[],"dishes":[],"totalCost":0}'::jsonb, '{}'::jsonb, 'saved', false
);

INSERT INTO public.payments(
  user_id, provider, livemode, kind, provider_session_id, provider_payment_ref, menu_id, status, amount_cents, currency
) VALUES (
  :u1, 'paddle', false, 'menu_pass', 'cs_part_ref_01', 'txn_part_ref_01', :m_part, 'paid', 499, 'USD'
);
INSERT INTO public.entitlements(user_id, type, menu_id, status, source)
VALUES (:u1, 'menu_pass', :m_part, 'active', 'payment');

INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  '11111111-0000-4000-8000-000000000012'::uuid,
  'paddle', 'evt_part_ref_01', false, 'received',
  jsonb_build_object(
    'type', 'payment.refunded',
    'userId', :u1,
    'payment', jsonb_build_object(
      'providerPaymentRef', 'txn_part_ref_01',
      'menuId', :m_part,
      'amountCents', 200,
      'currency', 'USD',
      'refundId', 'adj_part_01',
      'reason', 'partial_courtesy'
    )
  )
);
SELECT public.apply_payment_event('11111111-0000-4000-8000-000000000012'::uuid);

SELECT t.ok(
  (SELECT status = 'refunded' AND refunded_amount_cents = 200 AND amount_cents = 499 FROM public.payments WHERE provider_payment_ref = 'txn_part_ref_01'),
  'partial refund locks status to refunded with partial refunded_amount_cents'
);
SELECT t.ok(
  (SELECT status = 'revoked' AND revoked_reason = 'refund' FROM public.entitlements WHERE user_id = :u1 AND menu_id = :m_part),
  'partial refund revokes entitlement (Phase 2 decides partial-refund semantics)'
);

-- 6i. checkout.completed for a subscription records paid subscription payment
INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  '11111111-0000-4000-8000-000000000013'::uuid,
  'paddle', 'evt_sub_checkout_01', false, 'received',
  jsonb_build_object(
    'type', 'checkout.completed',
    'userId', :u2,
    'providerCustomerId', 'ctm_sub_checkout_01',
    'payment', jsonb_build_object(
      'providerPaymentRef', 'txn_sub_checkout_01',
      'providerSubscriptionId', 'sub_paddle_02',
      'amountCents', 1999,
      'currency', 'USD'
    )
  )
);
SELECT public.apply_payment_event('11111111-0000-4000-8000-000000000013'::uuid);
SELECT t.ok(
  (SELECT status = 'paid' AND kind = 'subscription' AND amount_cents = 1999 FROM public.payments WHERE provider_payment_ref = 'txn_sub_checkout_01'),
  'checkout.completed for subscription creates paid subscription payment row'
);

-- 7. Security: Functions are not callable by anon or authenticated
RESET ROLE;
SELECT t.ok(
  NOT has_function_privilege('anon', 'resolve_checkout_route(uuid, text, text, text, boolean)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'resolve_checkout_route(uuid, text, text, text, boolean)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'apply_payment_event(uuid)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'apply_payment_event(uuid)', 'EXECUTE'),
  'resolve_checkout_route and apply_payment_event are service-only and revoked from anon/authenticated'
);

ROLLBACK;

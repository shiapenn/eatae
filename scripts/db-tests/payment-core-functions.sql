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
\set u_rg '''e1000000-0000-4000-8000-000000000088'''
\set u_multi '''e1000000-0000-4000-8000-000000000089'''
\set m1 '''f1000000-0000-4000-8000-000000000001'''
\set m2 '''f1000000-0000-4000-8000-000000000002'''

INSERT INTO auth.users(id, email) VALUES
  (:u1, 'core1@example.test'),
  (:u2, 'core2@example.test'),
  (:u_rg, 'revguard@example.test'),
  (:u_multi, 'multisub@example.test');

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
  ('subscription.home_chef', 'annual', 'paddle', false, 'USD', 9900, 'pri_paddle_hc_y', 'pro_paddle_hc', true),
  ('subscription.pro_host', 'monthly', 'paddle', false, 'USD', 1999, 'pri_paddle_ph_m', 'pro_paddle_ph', true),
  ('subscription.pro_host', 'annual', 'paddle', false, 'USD', 19900, 'pri_paddle_ph_y', 'pro_paddle_ph', true);

-- Test resolve_checkout_route
-- 1. menu_pass works without cycle (defaults to one_time)
SELECT t.ok(
  (SELECT provider = 'paddle' AND amount_cents = 499 AND cycle = 'one_time' AND provider_price_id = 'pri_paddle_mp_499' AND presentation_type = 'overlay'
     FROM public.resolve_checkout_route(:u1, 'menu_pass', p_region => 'US', p_currency => 'USD', p_livemode => false)),
  'resolve_checkout_route selects enabled paddle route and catalog price for menu_pass without cycle'
);

-- 2. home_chef monthly vs annual return distinct prices
SELECT t.ok(
  (SELECT provider = 'paddle' AND amount_cents = 999 AND cycle = 'monthly'
     FROM public.resolve_checkout_route(:u1, 'subscription.home_chef', 'monthly', 'US', 'USD', false)),
  'resolve_checkout_route selects home_chef monthly price'
);

SELECT t.ok(
  (SELECT provider = 'paddle' AND amount_cents = 9900 AND cycle = 'annual'
     FROM public.resolve_checkout_route(:u1, 'subscription.home_chef', 'annual', 'US', 'USD', false)),
  'resolve_checkout_route selects home_chef annual price'
);

-- 3. pro_host monthly vs annual return distinct prices
SELECT t.ok(
  (SELECT provider = 'paddle' AND amount_cents = 1999 AND cycle = 'monthly'
     FROM public.resolve_checkout_route(:u1, 'subscription.pro_host', 'monthly', 'US', 'USD', false)),
  'resolve_checkout_route selects pro_host monthly price'
);

SELECT t.ok(
  (SELECT provider = 'paddle' AND amount_cents = 19900 AND cycle = 'annual'
     FROM public.resolve_checkout_route(:u1, 'subscription.pro_host', 'annual', 'US', 'USD', false)),
  'resolve_checkout_route selects pro_host annual price'
);

-- 4. subscription missing cycle raises cycle_required
SELECT t.raises(
  format($$SELECT * FROM public.resolve_checkout_route(%L, 'subscription.home_chef')$$, :u1),
  'resolve_checkout_route raises cycle_required when cycle is missing for subscription'
);

-- When paddle is disabled, no route available
UPDATE public.payment_providers SET enabled = false WHERE provider = 'paddle';
SELECT t.raises(
  format($$SELECT * FROM public.resolve_checkout_route(%L, 'menu_pass', 'one_time', 'US', 'USD', false)$$, :u1),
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

-- 6b2. checkout.expired marks pending payment as expired
INSERT INTO public.payments(user_id, provider, livemode, kind, provider_session_id, status, amount_cents, currency)
VALUES (:u1, 'paddle', false, 'menu_pass', 'cs_exp_01', 'pending', 499, 'USD');

INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  '11111111-0000-4000-8000-000000000014'::uuid,
  'paddle', 'evt_exp_01', false, 'received',
  jsonb_build_object(
    'type', 'checkout.expired',
    'userId', :u1,
    'payment', jsonb_build_object(
      'providerSessionId', 'cs_exp_01'
    )
  )
);
SELECT public.apply_payment_event('11111111-0000-4000-8000-000000000014'::uuid);
SELECT t.ok(
  (SELECT status = 'expired' FROM public.payments WHERE provider_session_id = 'cs_exp_01'),
  'checkout.expired marks pending payment as expired'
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

-- Seed catalog_prices fixture for 6j and 6l2 (pri_01m6jn1q648sj4h0r3shh82ywz)
INSERT INTO public.catalog_prices(product_key, cycle, provider, livemode, currency, amount_cents, provider_price_id, active)
VALUES ('subscription.home_chef', 'monthly', 'paddle', false, 'USD', 999, 'pri_01m6jn1q648sj4h0r3shh82ywz', false)
ON CONFLICT (provider, livemode, provider_price_id) DO NOTHING;

-- 6j. Revenue guard: subscription.updated after a refund leaves billing_subscriptions canceled, no active entitlement, revoked stays revoked
INSERT INTO public.billing_subscriptions(user_id, provider, livemode, provider_subscription_id, tier, billing_cycle, status)
VALUES (:u_rg, 'paddle', false, 'sub_paddle_rg_01', 'home_chef', 'monthly', 'canceled');

INSERT INTO public.payments(user_id, provider, livemode, kind, provider_session_id, provider_payment_ref, provider_subscription_id, status, amount_cents, refunded_amount_cents, currency)
VALUES (:u_rg, 'paddle', false, 'subscription', 'cs_rg_01', 'txn_rg_01', 'sub_paddle_rg_01', 'refunded', 999, 999, 'USD');

INSERT INTO public.entitlements(user_id, type, tier, status, source)
VALUES (:u_rg, 'subscription', 'home_chef', 'revoked', 'subscription');

INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  '11111111-0000-4000-8000-000000000015'::uuid,
  'paddle', 'evt_rg_updated_01', false, 'received',
  jsonb_build_object(
    'type', 'subscription.updated',
    'userId', :u_rg,
    'subscription', jsonb_build_object(
      'providerSubscriptionId', 'sub_paddle_rg_01',
      'providerPriceId', 'pri_01m6jn1q648sj4h0r3shh82ywz',
      'status', 'active'
    )
  )
);
SELECT public.apply_payment_event('11111111-0000-4000-8000-000000000015'::uuid);

SELECT t.ok(
  (SELECT status = 'canceled' FROM public.billing_subscriptions WHERE provider_subscription_id = 'sub_paddle_rg_01')
  AND (SELECT count(*) = 0 FROM public.entitlements WHERE user_id = :u_rg AND status = 'active')
  AND (SELECT count(*) = 1 FROM public.entitlements WHERE user_id = :u_rg AND status = 'revoked'),
  'subscription.updated after a refund leaves billing_subscriptions canceled and no active entitlement'
);

-- 6k. Subscription refund isolates revocation to its own subscription_id (does not revoke newer subscription)
INSERT INTO public.billing_subscriptions(id, user_id, provider, livemode, provider_subscription_id, tier, billing_cycle, status)
VALUES 
  ('22222222-0000-4000-8000-000000000001'::uuid, :u_multi, 'paddle', false, 'sub_old', 'home_chef', 'monthly', 'canceled'),
  ('22222222-0000-4000-8000-000000000002'::uuid, :u_multi, 'paddle', false, 'sub_new', 'pro_host', 'monthly', 'active');

INSERT INTO public.payments(user_id, provider, livemode, kind, provider_session_id, provider_payment_ref, provider_subscription_id, status, amount_cents, currency)
VALUES (:u_multi, 'paddle', false, 'subscription', 'cs_old_sub', 'txn_old_sub', 'sub_old', 'paid', 999, 'USD');

INSERT INTO public.entitlements(user_id, type, tier, status, source, subscription_id)
VALUES 
  (:u_multi, 'subscription', 'home_chef', 'ended', 'subscription', '22222222-0000-4000-8000-000000000001'::uuid),
  (:u_multi, 'subscription', 'pro_host', 'active', 'subscription', '22222222-0000-4000-8000-000000000002'::uuid);

INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  '11111111-0000-4000-8000-000000000016'::uuid,
  'paddle', 'evt_refund_old_sub_01', false, 'received',
  jsonb_build_object(
    'type', 'payment.refunded',
    'userId', :u_multi,
    'payment', jsonb_build_object(
      'providerPaymentRef', 'txn_old_sub',
      'providerSubscriptionId', 'sub_old',
      'amountCents', 999,
      'currency', 'USD',
      'refundId', 'ref_old_01'
    )
  )
);
SELECT public.apply_payment_event('11111111-0000-4000-8000-000000000016'::uuid);

SELECT t.ok(
  (SELECT status = 'active' AND tier = 'pro_host' FROM public.entitlements WHERE user_id = :u_multi AND subscription_id = '22222222-0000-4000-8000-000000000002'::uuid)
  AND (SELECT status = 'revoked' FROM public.entitlements WHERE user_id = :u_multi AND subscription_id = '22222222-0000-4000-8000-000000000001'::uuid),
  'subscription refund revokes only its own subscription entitlement and preserves newer active subscription'
);

-- 6l. Unknown customer handling
-- 6l1. checkout.failed without userId resolves from existing payment and ends processed
INSERT INTO public.payments(user_id, provider, livemode, kind, provider_session_id, provider_payment_ref, status, amount_cents, currency)
VALUES (:u1, 'paddle', false, 'menu_pass', 'cs_nouser_fail', 'txn_nouser_fail', 'pending', 499, 'USD');

INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  '11111111-0000-4000-8000-000000000017'::uuid,
  'paddle', 'evt_nouser_fail_01', false, 'received',
  jsonb_build_object(
    'type', 'checkout.failed',
    'payment', jsonb_build_object('providerSessionId', 'cs_nouser_fail')
  )
);
SELECT public.apply_payment_event('11111111-0000-4000-8000-000000000017'::uuid);

SELECT t.ok(
  (SELECT status = 'processed' FROM public.payment_events WHERE id = '11111111-0000-4000-8000-000000000017'::uuid)
  AND (SELECT status = 'failed' FROM public.payments WHERE provider_session_id = 'cs_nouser_fail'),
  'checkout.failed without userId resolves from existing row and ends processed'
);

-- 6l2. subscription.created with unknown user ends failed, last_error unknown_customer, attempts 1
INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  '11111111-0000-4000-8000-000000000018'::uuid,
  'paddle', 'evt_unknown_cust_01', false, 'received',
  jsonb_build_object(
    'type', 'subscription.created',
    'providerCustomerId', 'ctm_nonexistent_999',
    'subscription', jsonb_build_object(
      'providerSubscriptionId', 'sub_unk_cust_01',
      'providerPriceId', 'pri_01m6jn1q648sj4h0r3shh82ywz',
      'status', 'active'
    )
  )
);
SELECT public.apply_payment_event('11111111-0000-4000-8000-000000000018'::uuid);

SELECT t.ok(
  (SELECT status = 'failed' AND last_error = 'unknown_customer' AND attempts = 1 FROM public.payment_events WHERE id = '11111111-0000-4000-8000-000000000018'::uuid),
  'subscription.created with unknown user ends failed with last_error unknown_customer and attempts 1'
);

-- 6m. Exception handling & retry
-- 6m1. payment_event_not_found still raises and is not swallowed
SELECT t.raises(
  $$SELECT public.apply_payment_event('00000000-0000-0000-0000-000000000000'::uuid)$$,
  'payment_event_not_found raises exception and is not swallowed'
);

-- 6m2. Constraint violation sets status failed, last_error set, attempts incremented, no partial writes
INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  '11111111-0000-4000-8000-000000000019'::uuid,
  'paddle', 'evt_err_cur_01', false, 'received',
  jsonb_build_object(
    'type', 'checkout.completed',
    'userId', :u1,
    'payment', jsonb_build_object(
      'providerSessionId', 'cs_err_cur_01',
      'currency', 'INVALID_CURRENCY',
      'amountCents', 499
    )
  )
);
SELECT public.apply_payment_event('11111111-0000-4000-8000-000000000019'::uuid);

SELECT t.ok(
  (SELECT status = 'failed' AND last_error LIKE '%payments_currency_check%' AND attempts = 1 FROM public.payment_events WHERE id = '11111111-0000-4000-8000-000000000019'::uuid)
  AND (SELECT count(*) = 0 FROM public.payments WHERE provider_session_id = 'cs_err_cur_01'),
  'constraint violation in apply_payment_event sets status failed, records last_error, and rolls back partial writes'
);

-- 6m3. retry_failed_payment_events re-queues the failed event
SELECT public.retry_failed_payment_events();
SELECT t.ok(
  (SELECT status = 'received' FROM public.payment_events WHERE id = '11111111-0000-4000-8000-000000000019'::uuid),
  'retry_failed_payment_events re-queues failed event under 10 attempts back to received'
);

-- 6m4. Refund of subscription payment arriving before subscription exists preserves v_user_id
INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  '11111111-0000-4000-8000-000000000020'::uuid,
  'stripe', 'evt_refund_nosub_01', false, 'received',
  jsonb_build_object(
    'type', 'payment.refunded',
    'userId', :u1,
    'payment', jsonb_build_object(
      'providerPaymentRef', 'ch_ref_nosub_01',
      'providerSubscriptionId', 'sub_nosub_01',
      'amountCents', 1999,
      'currency', 'USD',
      'refundId', 're_nosub_01'
    )
  )
);
SELECT public.apply_payment_event('11111111-0000-4000-8000-000000000020'::uuid);

SELECT t.ok(
  (SELECT status = 'processed' FROM public.payment_events WHERE id = '11111111-0000-4000-8000-000000000020'::uuid)
  AND (SELECT count(*) = 1 FROM public.payments WHERE provider_payment_ref = 'ch_ref_nosub_01' AND status = 'refunded' AND user_id = :u1)
  AND (SELECT count(*) = 1 FROM public.menu_events WHERE event_type = 'refund_issued' AND source = 'server' AND user_id = :u1 AND props->>'purchase_id' = 'ch_ref_nosub_01'),
  'refund of subscription payment without prior subscription preserves v_user_id in payments and menu_events'
);

-- 6m5. subscription.canceled for unknown subscription preserves v_user_id
INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  '11111111-0000-4000-8000-000000000021'::uuid,
  'stripe', 'evt_sub_canc_unk_01', false, 'received',
  jsonb_build_object(
    'type', 'subscription.canceled',
    'userId', :u1,
    'subscription', jsonb_build_object(
      'providerSubscriptionId', 'sub_unknown_canc_01'
    )
  )
);
SELECT public.apply_payment_event('11111111-0000-4000-8000-000000000021'::uuid);

SELECT t.ok(
  (SELECT status = 'processed' FROM public.payment_events WHERE id = '11111111-0000-4000-8000-000000000021'::uuid)
  AND (SELECT count(*) >= 1 FROM public.menu_events WHERE event_type = 'subscription_canceled' AND source = 'server' AND user_id = :u1),
  'subscription.canceled for unknown subscription preserves v_user_id in menu_events'
);

-- 6n. Task 1 (0053): provider_price_id update on conflict + late-event guard
RESET ROLE;
INSERT INTO auth.users(id, email) VALUES
  ('e1000000-0000-4000-8000-000000005301'::uuid, 't0053_plan@example.test'),
  ('e1000000-0000-4000-8000-000000005302'::uuid, 't0053_stale@example.test'),
  ('e1000000-0000-4000-8000-000000005303'::uuid, 't0053_norow@example.test'),
  ('e1000000-0000-4000-8000-000000005304'::uuid, 't0053_created_late@example.test'),
  ('e1000000-0000-4000-8000-000000005305'::uuid, 't0053_canc@example.test'),
  ('e1000000-0000-4000-8000-000000005306'::uuid, 't0053_retry@example.test'),
  ('e1000000-0000-4000-8000-000000005307'::uuid, 't0053_equal@example.test');
SET ROLE service_role;

-- 0053-1: Plan change updates provider_price_id, tier, and billing_cycle together (webhook + reconcile + blank/unknown price invariants)
INSERT INTO public.payment_events(id, provider, provider_event_id, livemode, status, normalized) VALUES
  ('53000000-0000-4000-8000-000000000001'::uuid, 'paddle', 'evt_0053_1_create', false, 'received',
    jsonb_build_object(
      'type', 'subscription.created',
      'occurredAt', '2026-11-29T10:00:00Z',
      'userId', 'e1000000-0000-4000-8000-000000005301',
      'providerCustomerId', 'ctm_0053_1',
      'subscription', jsonb_build_object(
        'providerSubscriptionId', 'sub_0053_plan',
        'providerPriceId', 'pri_paddle_ph_y',
        'status', 'active',
        'currentPeriodStart', '2026-11-29T10:00:00Z',
        'currentPeriodEnd', '2027-11-29T10:00:00Z',
        'cancelAtPeriodEnd', false
      )
    )),
  ('53000000-0000-4000-8000-000000000002'::uuid, 'paddle', 'evt_0053_1_webhook_downgrade', false, 'received',
    jsonb_build_object(
      'type', 'subscription.updated',
      'occurredAt', '2026-11-29T10:17:00Z',
      'userId', 'e1000000-0000-4000-8000-000000005301',
      'providerCustomerId', 'ctm_0053_1',
      'subscription', jsonb_build_object(
        'providerSubscriptionId', 'sub_0053_plan',
        'providerPriceId', 'pri_paddle_hc_m',
        'status', 'active',
        'currentPeriodStart', '2026-11-29T10:17:00Z',
        'currentPeriodEnd', '2026-12-29T10:17:00Z',
        'cancelAtPeriodEnd', false
      )
    )),
  ('53000000-0000-4000-8000-000000000003'::uuid, 'paddle', 'reconcile:subscription:paddle:sub_0053_plan:active:2026-12-29T10:17:00.000Z:0:pri_paddle_ph_m:2026-11-29T11', false, 'received',
    jsonb_build_object(
      'type', 'subscription.updated',
      'occurredAt', '2026-11-29T11:17:00Z',
      'userId', 'e1000000-0000-4000-8000-000000005301',
      'providerCustomerId', 'ctm_0053_1',
      'subscription', jsonb_build_object(
        'providerSubscriptionId', 'sub_0053_plan',
        'providerPriceId', 'pri_paddle_ph_m',
        'status', 'active',
        'currentPeriodStart', '2026-11-29T10:17:00Z',
        'currentPeriodEnd', '2026-12-29T10:17:00Z',
        'cancelAtPeriodEnd', false
      )
    )),
  ('53000000-0000-4000-8000-000000000004'::uuid, 'paddle', 'evt_0053_1_blank_price', false, 'received',
    jsonb_build_object(
      'type', 'subscription.updated',
      'occurredAt', '2026-11-29T11:20:00Z',
      'userId', 'e1000000-0000-4000-8000-000000005301',
      'providerCustomerId', 'ctm_0053_1',
      'subscription', jsonb_build_object(
        'providerSubscriptionId', 'sub_0053_plan',
        'providerPriceId', '   ',
        'status', 'active',
        'currentPeriodStart', '2026-11-29T10:17:00Z',
        'currentPeriodEnd', '2026-12-29T10:17:00Z',
        'cancelAtPeriodEnd', true
      )
    )),
  ('53000000-0000-4000-8000-000000000005'::uuid, 'paddle', 'evt_0053_1_uncatalogued', false, 'received',
    jsonb_build_object(
      'type', 'subscription.updated',
      'occurredAt', '2026-11-29T11:25:00Z',
      'userId', 'e1000000-0000-4000-8000-000000005301',
      'providerCustomerId', 'ctm_0053_1',
      'subscription', jsonb_build_object(
        'providerSubscriptionId', 'sub_0053_plan',
        'providerPriceId', 'pri_paddle_unmapped_01',
        'status', 'active',
        'currentPeriodStart', '2026-11-29T10:17:00Z',
        'currentPeriodEnd', '2026-12-29T10:17:00Z',
        'cancelAtPeriodEnd', false
      )
    ));

SELECT public.apply_payment_event('53000000-0000-4000-8000-000000000001'::uuid);
SELECT public.apply_payment_event('53000000-0000-4000-8000-000000000002'::uuid);
SELECT t.ok(
  (SELECT provider_price_id = 'pri_paddle_hc_m' AND tier = 'home_chef' AND billing_cycle = 'monthly'
     FROM public.billing_subscriptions WHERE provider_subscription_id = 'sub_0053_plan')
  AND (SELECT tier = 'home_chef' FROM public.entitlements WHERE user_id = 'e1000000-0000-4000-8000-000000005301'::uuid AND status = 'active'),
  '0053-1a: webhook plan change updates provider_price_id, tier, and billing_cycle together'
);

SELECT public.apply_payment_event('53000000-0000-4000-8000-000000000003'::uuid);
SELECT t.ok(
  (SELECT provider_price_id = 'pri_paddle_ph_m' AND tier = 'pro_host' AND billing_cycle = 'monthly'
     FROM public.billing_subscriptions WHERE provider_subscription_id = 'sub_0053_plan')
  AND (SELECT tier = 'pro_host' FROM public.entitlements WHERE user_id = 'e1000000-0000-4000-8000-000000005301'::uuid AND status = 'active'),
  '0053-1b: reconcile plan change updates provider_price_id, tier, and billing_cycle together'
);

SELECT public.apply_payment_event('53000000-0000-4000-8000-000000000004'::uuid);
SELECT t.ok(
  (SELECT provider_price_id = 'pri_paddle_ph_m' AND tier = 'pro_host' AND billing_cycle = 'monthly' AND cancel_at_period_end = true
     FROM public.billing_subscriptions WHERE provider_subscription_id = 'sub_0053_plan')
  AND (SELECT tier = 'pro_host' FROM public.entitlements WHERE user_id = 'e1000000-0000-4000-8000-000000005301'::uuid AND status = 'active'),
  '0053-1c: blank incoming providerPriceId preserves existing (provider_price_id, tier, billing_cycle) atomically'
);

SELECT public.apply_payment_event('53000000-0000-4000-8000-000000000005'::uuid);
SELECT t.ok(
  (SELECT status = 'failed' AND last_error = 'unknown_catalog_price:pri_paddle_unmapped_01'
     FROM public.payment_events WHERE id = '53000000-0000-4000-8000-000000000005'::uuid)
  AND (SELECT provider_price_id = 'pri_paddle_ph_m' AND tier = 'pro_host' AND billing_cycle = 'monthly'
         FROM public.billing_subscriptions WHERE provider_subscription_id = 'sub_0053_plan')
  AND (SELECT tier = 'pro_host' FROM public.entitlements WHERE user_id = 'e1000000-0000-4000-8000-000000005301'::uuid AND status = 'active'),
  '0053-1d (updated by 0056): uncatalogued non-blank providerPriceId fails closed with unknown_catalog_price and leaves subscription/entitlement unchanged'
);

-- 0053-2: Older subscription.updated after newer is ignored without mutating billing_subscriptions or entitlements
INSERT INTO public.payment_events(id, provider, provider_event_id, livemode, status, normalized) VALUES
  ('53000000-0000-4000-8000-000000000011'::uuid, 'paddle', 'evt_0053_2_newer', false, 'received',
    jsonb_build_object(
      'type', 'subscription.updated',
      'occurredAt', '2026-11-29T12:10:00Z',
      'userId', 'e1000000-0000-4000-8000-000000005302',
      'providerCustomerId', 'ctm_0053_2',
      'subscription', jsonb_build_object(
        'providerSubscriptionId', 'sub_0053_stale',
        'providerPriceId', 'pri_paddle_ph_y',
        'status', 'active',
        'currentPeriodStart', '2026-11-29T12:10:00Z',
        'currentPeriodEnd', '2027-11-29T12:10:00Z',
        'cancelAtPeriodEnd', false
      )
    )),
  ('53000000-0000-4000-8000-000000000012'::uuid, 'paddle', 'evt_0053_2_older', false, 'received',
    jsonb_build_object(
      'type', 'subscription.updated',
      'occurredAt', '2026-11-29T12:05:00Z',
      'userId', 'e1000000-0000-4000-8000-000000005302',
      'providerCustomerId', 'ctm_0053_2',
      'subscription', jsonb_build_object(
        'providerSubscriptionId', 'sub_0053_stale',
        'providerPriceId', 'pri_paddle_hc_m',
        'status', 'past_due',
        'currentPeriodStart', '2026-11-29T12:00:00Z',
        'currentPeriodEnd', '2026-12-29T12:00:00Z',
        'cancelAtPeriodEnd', true
      )
    ));

SELECT public.apply_payment_event('53000000-0000-4000-8000-000000000011'::uuid);
SELECT public.apply_payment_event('53000000-0000-4000-8000-000000000012'::uuid);
SELECT t.ok(
  (SELECT status = 'ignored' FROM public.payment_events WHERE id = '53000000-0000-4000-8000-000000000012'::uuid)
  AND (SELECT provider_price_id = 'pri_paddle_ph_y' AND tier = 'pro_host' AND billing_cycle = 'annual' AND status = 'active' AND cancel_at_period_end = false
         FROM public.billing_subscriptions WHERE provider_subscription_id = 'sub_0053_stale')
  AND (SELECT tier = 'pro_host' AND status = 'active' FROM public.entitlements WHERE user_id = 'e1000000-0000-4000-8000-000000005302'::uuid),
  '0053-2: older subscription.updated after newer processed event is marked ignored and leaves newer state intact'
);

-- 0053-3: With no billing_subscriptions row, an older event still creates the row
INSERT INTO public.payment_events(id, provider, provider_event_id, livemode, status, normalized) VALUES
  ('53000000-0000-4000-8000-000000000021'::uuid, 'paddle', 'evt_0053_3_canc_first', false, 'received',
    jsonb_build_object(
      'type', 'subscription.canceled',
      'occurredAt', '2026-11-29T13:10:00Z',
      'userId', 'e1000000-0000-4000-8000-000000005303',
      'subscription', jsonb_build_object('providerSubscriptionId', 'sub_0053_norow')
    )),
  ('53000000-0000-4000-8000-000000000022'::uuid, 'paddle', 'evt_0053_3_older_create', false, 'received',
    jsonb_build_object(
      'type', 'subscription.created',
      'occurredAt', '2026-11-29T13:00:00Z',
      'userId', 'e1000000-0000-4000-8000-000000005303',
      'providerCustomerId', 'ctm_0053_3',
      'subscription', jsonb_build_object(
        'providerSubscriptionId', 'sub_0053_norow',
        'providerPriceId', 'pri_paddle_hc_y',
        'status', 'active',
        'currentPeriodStart', '2026-11-29T13:00:00Z',
        'currentPeriodEnd', '2027-11-29T13:00:00Z',
        'cancelAtPeriodEnd', false
      )
    ));

SELECT public.apply_payment_event('53000000-0000-4000-8000-000000000021'::uuid);
SELECT public.apply_payment_event('53000000-0000-4000-8000-000000000022'::uuid);
SELECT t.ok(
  (SELECT status = 'processed' FROM public.payment_events WHERE id = '53000000-0000-4000-8000-000000000022'::uuid)
  AND (SELECT provider_price_id = 'pri_paddle_hc_y' AND tier = 'home_chef' AND billing_cycle = 'annual'
         FROM public.billing_subscriptions WHERE provider_subscription_id = 'sub_0053_norow'),
  '0053-3: with no existing billing_subscriptions row, an older event still creates the row'
);

-- 0053-4: subscription.created arriving after activated/updated emits purchase_completed exactly once (even on replay) without overwriting newer state
INSERT INTO public.payment_events(id, provider, provider_event_id, livemode, status, normalized) VALUES
  ('53000000-0000-4000-8000-000000000031'::uuid, 'paddle', 'evt_0053_4_activated_first', false, 'received',
    jsonb_build_object(
      'type', 'subscription.updated',
      'occurredAt', '2026-11-29T14:05:00Z',
      'userId', 'e1000000-0000-4000-8000-000000005304',
      'providerCustomerId', 'ctm_0053_4',
      'subscription', jsonb_build_object(
        'providerSubscriptionId', 'sub_0053_act_first',
        'providerPriceId', 'pri_paddle_ph_y',
        'status', 'active',
        'currentPeriodStart', '2026-11-29T14:05:00Z',
        'currentPeriodEnd', '2027-11-29T14:05:00Z',
        'cancelAtPeriodEnd', false
      )
    )),
  ('53000000-0000-4000-8000-000000000032'::uuid, 'paddle', 'evt_0053_4_created_late', false, 'received',
    jsonb_build_object(
      'type', 'subscription.created',
      'occurredAt', '2026-11-29T14:00:00Z',
      'providerCustomerId', 'ctm_0053_4',
      'subscription', jsonb_build_object(
        'providerSubscriptionId', 'sub_0053_act_first',
        'providerPriceId', 'pri_paddle_hc_m',
        'status', 'trialing',
        'currentPeriodStart', '2026-11-29T14:00:00Z',
        'currentPeriodEnd', '2026-12-29T14:00:00Z',
        'cancelAtPeriodEnd', false
      )
    ));

SELECT public.apply_payment_event('53000000-0000-4000-8000-000000000031'::uuid);
SELECT public.apply_payment_event('53000000-0000-4000-8000-000000000032'::uuid);
SELECT t.ok(
  (public.apply_payment_event('53000000-0000-4000-8000-000000000032'::uuid)->>'status' = 'already_ignored')
  AND (SELECT status = 'ignored' FROM public.payment_events WHERE id = '53000000-0000-4000-8000-000000000032'::uuid)
  AND (SELECT provider_price_id = 'pri_paddle_ph_y' AND tier = 'pro_host' AND billing_cycle = 'annual' AND status = 'active'
         FROM public.billing_subscriptions WHERE provider_subscription_id = 'sub_0053_act_first')
  AND (SELECT tier = 'pro_host' AND status = 'active' FROM public.entitlements WHERE user_id = 'e1000000-0000-4000-8000-000000005304'::uuid)
  AND (SELECT count(*) = 1 FROM public.menu_events
        WHERE event_type = 'purchase_completed' AND source = 'server'
          AND user_id = 'e1000000-0000-4000-8000-000000005304'::uuid
          AND props->>'purchase_id' = 'evt_0053_4_created_late'),
  '0053-4: late subscription.created after activated/updated leaves newer state untouched and emits purchase_completed exactly once'
);

-- 0053-5: Older-timestamped subscription.canceled is never suppressed and still cancels
INSERT INTO public.payment_events(id, provider, provider_event_id, livemode, status, normalized) VALUES
  ('53000000-0000-4000-8000-000000000041'::uuid, 'paddle', 'evt_0053_5_create', false, 'received',
    jsonb_build_object(
      'type', 'subscription.created',
      'occurredAt', '2026-11-29T15:10:00Z',
      'userId', 'e1000000-0000-4000-8000-000000005305',
      'providerCustomerId', 'ctm_0053_5',
      'subscription', jsonb_build_object(
        'providerSubscriptionId', 'sub_0053_canc',
        'providerPriceId', 'pri_paddle_ph_m',
        'status', 'active',
        'currentPeriodStart', '2026-11-29T15:10:00Z',
        'currentPeriodEnd', '2026-12-29T15:10:00Z',
        'cancelAtPeriodEnd', false
      )
    )),
  ('53000000-0000-4000-8000-000000000042'::uuid, 'paddle', 'evt_0053_5_older_cancel', false, 'received',
    jsonb_build_object(
      'type', 'subscription.canceled',
      'occurredAt', '2026-11-29T15:05:00Z',
      'userId', 'e1000000-0000-4000-8000-000000005305',
      'subscription', jsonb_build_object(
        'providerSubscriptionId', 'sub_0053_canc',
        'status', 'canceled',
        'canceledAt', '2026-11-29T15:05:00Z'
      )
    ));

SELECT public.apply_payment_event('53000000-0000-4000-8000-000000000041'::uuid);
SELECT public.apply_payment_event('53000000-0000-4000-8000-000000000042'::uuid);
SELECT t.ok(
  (SELECT status = 'processed' FROM public.payment_events WHERE id = '53000000-0000-4000-8000-000000000042'::uuid)
  AND (SELECT status = 'canceled' FROM public.billing_subscriptions WHERE provider_subscription_id = 'sub_0053_canc')
  AND (SELECT count(*) = 0 FROM public.entitlements WHERE user_id = 'e1000000-0000-4000-8000-000000005305'::uuid AND status = 'active'),
  '0053-5: older-timestamped subscription.canceled is never suppressed and cancels subscription + ends entitlement'
);

-- 0053-6: Retry of an old failed event does not overwrite newer processed state
INSERT INTO public.payment_events(id, provider, provider_event_id, livemode, status, normalized) VALUES
  ('53000000-0000-4000-8000-000000000051'::uuid, 'paddle', 'evt_0053_6_old_fail', false, 'received',
    jsonb_build_object(
      'type', 'subscription.updated',
      'occurredAt', '2026-11-29T16:00:00Z',
      'providerCustomerId', 'ctm_0053_6',
      'subscription', jsonb_build_object(
        'providerSubscriptionId', 'sub_0053_retry',
        'providerPriceId', 'pri_paddle_hc_m',
        'status', 'active',
        'currentPeriodStart', '2026-11-29T16:00:00Z',
        'currentPeriodEnd', '2026-12-29T16:00:00Z',
        'cancelAtPeriodEnd', false
      )
    )),
  ('53000000-0000-4000-8000-000000000052'::uuid, 'paddle', 'evt_0053_6_newer_ok', false, 'received',
    jsonb_build_object(
      'type', 'subscription.created',
      'occurredAt', '2026-11-29T16:05:00Z',
      'userId', 'e1000000-0000-4000-8000-000000005306',
      'providerCustomerId', 'ctm_0053_6',
      'subscription', jsonb_build_object(
        'providerSubscriptionId', 'sub_0053_retry',
        'providerPriceId', 'pri_paddle_ph_y',
        'status', 'active',
        'currentPeriodStart', '2026-11-29T16:05:00Z',
        'currentPeriodEnd', '2027-11-29T16:05:00Z',
        'cancelAtPeriodEnd', false
      )
    ));

SELECT public.apply_payment_event('53000000-0000-4000-8000-000000000051'::uuid);
SELECT t.ok(
  (SELECT status = 'failed' AND last_error = 'unknown_customer' FROM public.payment_events WHERE id = '53000000-0000-4000-8000-000000000051'::uuid),
  '0053-6a: old event initially fails with unknown_customer before customer mapping exists'
);
SELECT public.apply_payment_event('53000000-0000-4000-8000-000000000052'::uuid);
SELECT public.apply_payment_event('53000000-0000-4000-8000-000000000051'::uuid);
SELECT t.ok(
  (SELECT status = 'ignored' FROM public.payment_events WHERE id = '53000000-0000-4000-8000-000000000051'::uuid)
  AND (SELECT provider_price_id = 'pri_paddle_ph_y' AND tier = 'pro_host' AND billing_cycle = 'annual'
         FROM public.billing_subscriptions WHERE provider_subscription_id = 'sub_0053_retry')
  AND (SELECT tier = 'pro_host' FROM public.entitlements WHERE user_id = 'e1000000-0000-4000-8000-000000005306'::uuid AND status = 'active'),
  '0053-6b: retry of old failed event after newer processed event is marked ignored and does not overwrite newer state'
);

-- 0053-7: Equal occurredAt timestamps apply (only strictly newer suppresses)
INSERT INTO public.payment_events(id, provider, provider_event_id, livemode, status, normalized) VALUES
  ('53000000-0000-4000-8000-000000000061'::uuid, 'paddle', 'evt_0053_7_eq1', false, 'received',
    jsonb_build_object(
      'type', 'subscription.created',
      'occurredAt', '2026-11-29T17:00:00Z',
      'userId', 'e1000000-0000-4000-8000-000000005307',
      'providerCustomerId', 'ctm_0053_7',
      'subscription', jsonb_build_object(
        'providerSubscriptionId', 'sub_0053_equal',
        'providerPriceId', 'pri_paddle_hc_m',
        'status', 'active',
        'currentPeriodStart', '2026-11-29T17:00:00Z',
        'currentPeriodEnd', '2026-12-29T17:00:00Z',
        'cancelAtPeriodEnd', false
      )
    )),
  ('53000000-0000-4000-8000-000000000062'::uuid, 'paddle', 'evt_0053_7_eq2', false, 'received',
    jsonb_build_object(
      'type', 'subscription.updated',
      'occurredAt', '2026-11-29T17:00:00Z',
      'userId', 'e1000000-0000-4000-8000-000000005307',
      'providerCustomerId', 'ctm_0053_7',
      'subscription', jsonb_build_object(
        'providerSubscriptionId', 'sub_0053_equal',
        'providerPriceId', 'pri_paddle_ph_m',
        'status', 'active',
        'currentPeriodStart', '2026-11-29T17:00:00Z',
        'currentPeriodEnd', '2026-12-29T17:00:00Z',
        'cancelAtPeriodEnd', false
      )
    ));

SELECT public.apply_payment_event('53000000-0000-4000-8000-000000000061'::uuid);
SELECT public.apply_payment_event('53000000-0000-4000-8000-000000000062'::uuid);
SELECT t.ok(
  (SELECT status = 'processed' FROM public.payment_events WHERE id = '53000000-0000-4000-8000-000000000062'::uuid)
  AND (SELECT provider_price_id = 'pri_paddle_ph_m' AND tier = 'pro_host' AND billing_cycle = 'monthly'
         FROM public.billing_subscriptions WHERE provider_subscription_id = 'sub_0053_equal'),
  '0053-7: equal occurredAt timestamp is not suppressed and applies cleanly'
);

-- 0056-1: Blank/null providerPriceId with NO existing billing_subscriptions row fails closed with unknown_catalog_price:missing
INSERT INTO public.payment_events(id, provider, provider_event_id, livemode, status, normalized)
VALUES (
  '56000000-0000-4000-8000-000000000001'::uuid,
  'paddle', 'evt_0056_missing_price_new_sub', false, 'received',
  jsonb_build_object(
    'type', 'subscription.created',
    'occurredAt', '2026-12-01T10:00:00Z',
    'userId', 'e1000000-0000-4000-8000-000000005307',
    'providerCustomerId', 'ctm_0053_7',
    'subscription', jsonb_build_object(
      'providerSubscriptionId', 'sub_0056_missing_price',
      'providerPriceId', '',
      'status', 'active',
      'currentPeriodStart', '2026-12-01T10:00:00Z',
      'currentPeriodEnd', '2027-01-01T10:00:00Z'
    )
  )
);
SELECT public.apply_payment_event('56000000-0000-4000-8000-000000000001'::uuid);
SELECT t.ok(
  (SELECT status = 'failed' AND last_error = 'unknown_catalog_price:missing'
     FROM public.payment_events WHERE id = '56000000-0000-4000-8000-000000000001'::uuid)
  AND NOT EXISTS (SELECT 1 FROM public.billing_subscriptions WHERE provider_subscription_id = 'sub_0056_missing_price'),
  '0056-1: blank providerPriceId with no existing subscription row fails closed with unknown_catalog_price:missing'
);

-- 0056-2: Late payment.succeeded after refund (and partially_refunded / disputed) must not overwrite payment status back to paid
INSERT INTO public.payments(user_id, provider, livemode, kind, provider_payment_ref, provider_subscription_id, status, amount_cents, refunded_amount_cents, currency)
VALUES
  (:u1, 'paddle', false, 'subscription', 'txn_0056_late_ref', 'sub_0056_late', 'refunded', 1999, 1999, 'USD'),
  (:u1, 'paddle', false, 'subscription', 'txn_0056_late_part', 'sub_0056_late', 'partially_refunded', 1999, 500, 'USD'),
  (:u1, 'paddle', false, 'subscription', 'txn_0056_late_disp', 'sub_0056_late', 'disputed', 1999, 0, 'USD');

INSERT INTO public.payment_events(id, provider, provider_event_id, livemode, status, normalized) VALUES
  ('56000000-0000-4000-8000-000000000002'::uuid, 'paddle', 'evt_0056_late_succ_ref', false, 'received',
    jsonb_build_object('type', 'payment.succeeded', 'userId', :u1, 'payment', jsonb_build_object(
      'providerPaymentRef', 'txn_0056_late_ref', 'providerSubscriptionId', 'sub_0056_late', 'amountCents', 1999, 'currency', 'USD'
    ))),
  ('56000000-0000-4000-8000-000000000003'::uuid, 'paddle', 'evt_0056_late_succ_part', false, 'received',
    jsonb_build_object('type', 'payment.succeeded', 'userId', :u1, 'payment', jsonb_build_object(
      'providerPaymentRef', 'txn_0056_late_part', 'providerSubscriptionId', 'sub_0056_late', 'amountCents', 1999, 'currency', 'USD'
    ))),
  ('56000000-0000-4000-8000-000000000004'::uuid, 'paddle', 'evt_0056_late_succ_disp', false, 'received',
    jsonb_build_object('type', 'payment.succeeded', 'userId', :u1, 'payment', jsonb_build_object(
      'providerPaymentRef', 'txn_0056_late_disp', 'providerSubscriptionId', 'sub_0056_late', 'amountCents', 1999, 'currency', 'USD'
    )));

SELECT public.apply_payment_event('56000000-0000-4000-8000-000000000002'::uuid);
SELECT public.apply_payment_event('56000000-0000-4000-8000-000000000003'::uuid);
SELECT public.apply_payment_event('56000000-0000-4000-8000-000000000004'::uuid);

SELECT t.ok(
  (SELECT status = 'refunded' FROM public.payments WHERE provider_payment_ref = 'txn_0056_late_ref')
  AND (SELECT status = 'partially_refunded' FROM public.payments WHERE provider_payment_ref = 'txn_0056_late_part')
  AND (SELECT status = 'disputed' FROM public.payments WHERE provider_payment_ref = 'txn_0056_late_disp'),
  '0056-2: late payment.succeeded does not overwrite refunded, partially_refunded, or disputed payment status'
);

-- 0056-3: Subscription partial refund records payment_refunds, revokes entitlement, cancels subscription, and emits cancel_subscription followup
RESET ROLE;
INSERT INTO auth.users(id, email)
VALUES
  ('e1000000-0000-4000-8000-000000005603'::uuid, 'partial_ref_0056@example.com'),
  ('e1000000-0000-4000-8000-000000005604'::uuid, 'credit_ref_0056@example.com')
ON CONFLICT (id) DO NOTHING;
SET ROLE service_role;

INSERT INTO public.billing_subscriptions(id, user_id, provider, livemode, provider_subscription_id, provider_price_id, tier, billing_cycle, status)
VALUES ('56000000-0000-4000-8000-000000000103'::uuid, 'e1000000-0000-4000-8000-000000005603'::uuid, 'paddle', false, 'sub_0056_partial_ref', 'pri_paddle_ph_m', 'pro_host', 'monthly', 'active');

INSERT INTO public.entitlements(user_id, type, tier, status, source, subscription_id)
VALUES ('e1000000-0000-4000-8000-000000005603'::uuid, 'subscription', 'pro_host', 'active', 'subscription', '56000000-0000-4000-8000-000000000103'::uuid);

INSERT INTO public.payments(user_id, provider, livemode, kind, provider_payment_ref, provider_subscription_id, status, amount_cents, currency)
VALUES ('e1000000-0000-4000-8000-000000005603'::uuid, 'paddle', false, 'subscription', 'txn_0056_partial_ref', 'sub_0056_partial_ref', 'paid', 1999, 'USD');

INSERT INTO public.payment_events(id, provider, provider_event_id, livemode, status, normalized)
VALUES (
  '56000000-0000-4000-8000-000000000005'::uuid,
  'paddle', 'evt_0056_partial_ref_01', false, 'received',
  jsonb_build_object(
    'type', 'payment.refunded',
    'occurredAt', '2026-12-01T11:00:00Z',
    'userId', 'e1000000-0000-4000-8000-000000005603',
    'payment', jsonb_build_object(
      'providerPaymentRef', 'txn_0056_partial_ref',
      'providerSubscriptionId', 'sub_0056_partial_ref',
      'refundedAmountCents', 500,
      'currency', 'USD',
      'refundId', 'adj_0056_partial_500',
      'reason', 'partial_goodwill'
    )
  )
);
SELECT public.apply_payment_event('56000000-0000-4000-8000-000000000005'::uuid);
SELECT t.ok(
  (SELECT status = 'refunded' AND refunded_amount_cents = 500 FROM public.payments WHERE provider_payment_ref = 'txn_0056_partial_ref')
  AND (SELECT amount_cents = 500 FROM public.payment_refunds WHERE refund_id = 'adj_0056_partial_500')
  AND (SELECT status = 'canceled' FROM public.billing_subscriptions WHERE provider_subscription_id = 'sub_0056_partial_ref')
  AND (SELECT status = 'revoked' AND revoked_reason = 'refund' FROM public.entitlements WHERE subscription_id = '56000000-0000-4000-8000-000000000103'::uuid)
  AND (SELECT followups->0->>'action' = 'cancel_subscription' AND followups->0->>'provider_subscription_id' = 'sub_0056_partial_ref'
         FROM public.payment_events WHERE id = '56000000-0000-4000-8000-000000000005'::uuid),
  '0056-3: subscription partial refund records payment_refunds, revokes entitlement, cancels subscription, and emits cancel_subscription followup'
);

-- 0056-4: Refund on a credit-reduced payment caps refunded_amount_cents at the credit-reduced amount_cents
INSERT INTO public.billing_subscriptions(id, user_id, provider, livemode, provider_subscription_id, provider_price_id, tier, billing_cycle, status)
VALUES ('56000000-0000-4000-8000-000000000104'::uuid, 'e1000000-0000-4000-8000-000000005604'::uuid, 'paddle', false, 'sub_0056_credit_ref', 'pri_paddle_ph_m', 'pro_host', 'monthly', 'active');

INSERT INTO public.entitlements(user_id, type, tier, status, source, subscription_id)
VALUES ('e1000000-0000-4000-8000-000000005604'::uuid, 'subscription', 'pro_host', 'active', 'subscription', '56000000-0000-4000-8000-000000000104'::uuid);

-- Original plan $19.99, $5.49 credit applied -> actual charged grand_total amount_cents = 1450
INSERT INTO public.payments(user_id, provider, livemode, kind, provider_payment_ref, provider_subscription_id, status, amount_cents, currency)
VALUES ('e1000000-0000-4000-8000-000000005604'::uuid, 'paddle', false, 'subscription', 'txn_0056_credit_ref', 'sub_0056_credit_ref', 'paid', 1450, 'USD');

INSERT INTO public.payment_events(id, provider, provider_event_id, livemode, status, normalized)
VALUES (
  '56000000-0000-4000-8000-000000000006'::uuid,
  'paddle', 'evt_0056_credit_ref_01', false, 'received',
  jsonb_build_object(
    'type', 'payment.refunded',
    'occurredAt', '2026-12-01T11:10:00Z',
    'userId', 'e1000000-0000-4000-8000-000000005604',
    'payment', jsonb_build_object(
      'providerPaymentRef', 'txn_0056_credit_ref',
      'providerSubscriptionId', 'sub_0056_credit_ref',
      'refundedAmountCents', 1450,
      'currency', 'USD',
      'refundId', 'adj_0056_credit_1450',
      'reason', 'customer_request'
    )
  )
);
SELECT public.apply_payment_event('56000000-0000-4000-8000-000000000006'::uuid);
SELECT t.ok(
  (SELECT status = 'refunded' AND refunded_amount_cents = 1450 AND amount_cents = 1450 FROM public.payments WHERE provider_payment_ref = 'txn_0056_credit_ref')
  AND (SELECT amount_cents = 1450 FROM public.payment_refunds WHERE refund_id = 'adj_0056_credit_1450')
  AND (SELECT status = 'canceled' FROM public.billing_subscriptions WHERE provider_subscription_id = 'sub_0056_credit_ref')
  AND (SELECT status = 'revoked' AND revoked_reason = 'refund' FROM public.entitlements WHERE subscription_id = '56000000-0000-4000-8000-000000000104'::uuid)
  AND (SELECT followups->0->>'action' = 'cancel_subscription' FROM public.payment_events WHERE id = '56000000-0000-4000-8000-000000000006'::uuid),
  '0056-4: refund on credit-reduced payment records credit-reduced refunded_amount_cents, revokes entitlement, cancels subscription, and emits followup'
);

-- 7. Security: Functions are not callable by anon or authenticated
RESET ROLE;
SELECT t.ok(
  NOT has_function_privilege('anon', 'resolve_checkout_route(uuid, text, text, text, text, boolean)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'resolve_checkout_route(uuid, text, text, text, text, boolean)', 'EXECUTE')
  AND NOT has_function_privilege('anon', 'apply_payment_event(uuid)', 'EXECUTE')
  AND NOT has_function_privilege('authenticated', 'apply_payment_event(uuid)', 'EXECUTE')
  AND NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'resolve_checkout_route' AND pronargs = 5),
  'resolve_checkout_route and apply_payment_event are service-only, old 5-arg signature dropped'
);

ROLLBACK;

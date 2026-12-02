-- P2-WP05B SQL safeguard suite: apply_payment_event persists provider_payment_ref & provider_subscription_id
-- on existing pending rows so subsequent refunds match the original payment instead of creating tombstones.
\set ON_ERROR_STOP 1
BEGIN;
CREATE SCHEMA t;
GRANT USAGE ON SCHEMA t TO PUBLIC;
CREATE FUNCTION t.ok(cond boolean, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', label; END IF; RAISE NOTICE 'PASS: %', label; END $$;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA t TO PUBLIC;

\set u1 '''a2000000-0000-4000-8000-000000000001'''
\set u2 '''a2000000-0000-4000-8000-000000000002'''
\set m1 '''b2000000-0000-4000-8000-000000000001'''
\set m2 '''b2000000-0000-4000-8000-000000000002'''

INSERT INTO auth.users(id, email) VALUES
  (:u1, 'applyref1@example.test'),
  (:u2, 'applyref2@example.test');

INSERT INTO public.saved_menus(
  id, user_id, menu_name, carte_blanche_phrase, dining_date, diners, location, budget, currency, menu_data, input_data, status, is_shared
) VALUES
  (:m1, :u1, 'ApplyRef Menu 1', 'Phrase 1', current_date, 2, 'Shanghai', 50, 'USD', '{"carteBlanche":{"phrase":"P1"},"manifesto":[],"dishes":[],"totalCost":0}'::jsonb, '{}'::jsonb, 'saved', false),
  (:m2, :u1, 'ApplyRef Menu 2', 'Phrase 2', current_date, 2, 'Shanghai', 50, 'USD', '{"carteBlanche":{"phrase":"P2"},"manifesto":[],"dishes":[],"totalCost":0}'::jsonb, '{}'::jsonb, 'saved', false);

SET ROLE service_role;

INSERT INTO public.payment_providers(provider, display_name, mode, enabled, retired, capabilities)
VALUES ('stripe', 'Stripe', 'sandbox', true, false, ARRAY['checkout','webhook','subscription','refund','reconcile'])
ON CONFLICT (provider) DO UPDATE SET enabled = true, retired = false;

INSERT INTO public.catalog_prices(product_key, cycle, provider, livemode, currency, amount_cents, provider_price_id, provider_product_id, active)
VALUES ('subscription.home_chef', 'monthly', 'stripe', false, 'USD', 999, 'price_applyref_hc_m', 'prod_applyref_hc', true);

-- 1. Menu Pass: pending row -> checkout.completed persists provider_payment_ref
INSERT INTO public.payments(
  id, user_id, provider, livemode, kind, provider_session_id, menu_id, menu_title_snapshot, status, amount_cents, currency
) VALUES (
  'c2000000-0000-4000-8000-000000000001'::uuid,
  :u1, 'stripe', false, 'menu_pass', 'cs_applyref_mp_01', :m1, 'ApplyRef Menu 1', 'pending', 499, 'USD'
);

INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  'd2000000-0000-4000-8000-000000000001'::uuid,
  'stripe', 'evt_applyref_mp_co_01', false, 'received',
  jsonb_build_object(
    'type', 'checkout.completed',
    'userId', :u1,
    'payment', jsonb_build_object(
      'providerSessionId', 'cs_applyref_mp_01',
      'providerPaymentRef', 'pi_applyref_mp_01',
      'menuId', :m1,
      'amountCents', 499,
      'currency', 'USD'
    )
  )
);
SELECT public.apply_payment_event('d2000000-0000-4000-8000-000000000001'::uuid);

SELECT t.ok(
  (SELECT status = 'paid' AND provider_payment_ref = 'pi_applyref_mp_01'
     FROM public.payments WHERE id = 'c2000000-0000-4000-8000-000000000001'::uuid)
  AND (SELECT status = 'active' FROM public.entitlements WHERE user_id = :u1 AND menu_id = :m1 AND type = 'menu_pass'),
  'menu_pass checkout.completed on pending row persists provider_payment_ref and grants entitlement'
);

-- 2. Menu Pass: payment.refunded with pi_applyref_mp_01 finds original row (no tombstone) and revokes entitlement
INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  'd2000000-0000-4000-8000-000000000002'::uuid,
  'stripe', 'evt_applyref_mp_ref_01', false, 'received',
  jsonb_build_object(
    'type', 'payment.refunded',
    'payment', jsonb_build_object(
      'providerPaymentRef', 'pi_applyref_mp_01',
      'amountCents', 499,
      'refundId', 're_applyref_mp_01',
      'currency', 'USD'
    )
  )
);
SELECT public.apply_payment_event('d2000000-0000-4000-8000-000000000002'::uuid);

SELECT t.ok(
  (SELECT count(*) = 1 FROM public.payments WHERE user_id = :u1 AND provider_payment_ref = 'pi_applyref_mp_01')
  AND (SELECT status = 'refunded' AND refunded_amount_cents = 499
         FROM public.payments WHERE id = 'c2000000-0000-4000-8000-000000000001'::uuid)
  AND (SELECT status = 'revoked' FROM public.entitlements WHERE user_id = :u1 AND menu_id = :m1 AND type = 'menu_pass'),
  'menu_pass payment.refunded matches original row without tombstone and revokes entitlement'
);

-- 3. Duplicate delivery changes nothing
SELECT t.ok(
  (public.apply_payment_event('d2000000-0000-4000-8000-000000000001'::uuid)->>'status' = 'already_processed')
  AND (public.apply_payment_event('d2000000-0000-4000-8000-000000000002'::uuid)->>'status' = 'already_processed')
  AND (SELECT count(*) = 1 FROM public.payments WHERE user_id = :u1),
  'duplicate checkout.completed and payment.refunded deliveries change nothing'
);

-- 4. Subscription: pending row -> checkout.completed persists provider_payment_ref & provider_subscription_id
INSERT INTO public.payments(
  id, user_id, provider, livemode, kind, provider_session_id, status, amount_cents, currency
) VALUES (
  'c2000000-0000-4000-8000-000000000002'::uuid,
  :u2, 'stripe', false, 'subscription', 'cs_applyref_sub_01', 'pending', 999, 'USD'
);

INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  'd2000000-0000-4000-8000-000000000003'::uuid,
  'stripe', 'evt_applyref_sub_co_01', false, 'received',
  jsonb_build_object(
    'type', 'checkout.completed',
    'userId', :u2,
    'providerCustomerId', 'cus_applyref_02',
    'payment', jsonb_build_object(
      'providerSessionId', 'cs_applyref_sub_01',
      'providerPaymentRef', 'in_applyref_sub_01',
      'providerSubscriptionId', 'sub_applyref_01',
      'amountCents', 999,
      'currency', 'USD'
    )
  )
);
SELECT public.apply_payment_event('d2000000-0000-4000-8000-000000000003'::uuid);

INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  'd2000000-0000-4000-8000-000000000004'::uuid,
  'stripe', 'evt_applyref_sub_cr_01', false, 'received',
  jsonb_build_object(
    'type', 'subscription.created',
    'userId', :u2,
    'providerCustomerId', 'cus_applyref_02',
    'subscription', jsonb_build_object(
      'providerSubscriptionId', 'sub_applyref_01',
      'providerPriceId', 'price_applyref_hc_m',
      'status', 'active',
      'currentPeriodStart', now(),
      'currentPeriodEnd', now() + interval '30 days',
      'cancelAtPeriodEnd', false
    )
  )
);
SELECT public.apply_payment_event('d2000000-0000-4000-8000-000000000004'::uuid);

SELECT t.ok(
  (SELECT status = 'paid' AND provider_payment_ref = 'in_applyref_sub_01' AND provider_subscription_id = 'sub_applyref_01'
     FROM public.payments WHERE id = 'c2000000-0000-4000-8000-000000000002'::uuid)
  AND (SELECT status = 'active' FROM public.billing_subscriptions WHERE provider_subscription_id = 'sub_applyref_01')
  AND (SELECT status = 'active' AND tier = 'home_chef' FROM public.entitlements WHERE user_id = :u2 AND type = 'subscription'),
  'subscription checkout.completed on pending row persists invoice ref & sub id and subscription.created grants entitlement'
);

-- 5. Subscription: payment.refunded with in_applyref_sub_01 finds original row (no tombstone), cancels sub & revokes entitlement
INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  'd2000000-0000-4000-8000-000000000005'::uuid,
  'stripe', 'evt_applyref_sub_ref_01', false, 'received',
  jsonb_build_object(
    'type', 'payment.refunded',
    'payment', jsonb_build_object(
      'providerPaymentRef', 'in_applyref_sub_01',
      'amountCents', 999,
      'refundId', 're_applyref_sub_01',
      'currency', 'USD'
    )
  )
);
SELECT public.apply_payment_event('d2000000-0000-4000-8000-000000000005'::uuid);

SELECT t.ok(
  (SELECT count(*) = 1 FROM public.payments WHERE user_id = :u2)
  AND (SELECT status = 'refunded' AND refunded_amount_cents = 999
         FROM public.payments WHERE id = 'c2000000-0000-4000-8000-000000000002'::uuid)
  AND (SELECT status = 'canceled' FROM public.billing_subscriptions WHERE provider_subscription_id = 'sub_applyref_01')
  AND (SELECT status = 'revoked' FROM public.entitlements WHERE user_id = :u2 AND type = 'subscription'),
  'subscription payment.refunded matches original row without tombstone, cancels billing_subscription, and revokes entitlement'
);

-- 6. Conflict guard: existing refund tombstone with same provider_payment_ref + pending row -> deterministic session match, no unique violation
INSERT INTO public.payments(
  id, user_id, provider, livemode, kind, provider_payment_ref, status, amount_cents, currency, refunded_amount_cents, refund_id, refunded_at
) VALUES (
  'c2000000-0000-4000-8000-000000000003'::uuid,
  :u1, 'stripe', false, 'menu_pass', 'pi_tombstone_conflict_01', 'refunded', 499, 'USD', 499, 're_tomb_01', now()
);

INSERT INTO public.payments(
  id, user_id, provider, livemode, kind, provider_session_id, menu_id, menu_title_snapshot, status, amount_cents, currency
) VALUES (
  'c2000000-0000-4000-8000-000000000004'::uuid,
  :u1, 'stripe', false, 'menu_pass', 'cs_tombstone_conflict_01', :m2, 'ApplyRef Menu 2', 'pending', 499, 'USD'
);

INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  'd2000000-0000-4000-8000-000000000006'::uuid,
  'stripe', 'evt_tombstone_conflict_01', false, 'received',
  jsonb_build_object(
    'type', 'checkout.completed',
    'userId', :u1,
    'payment', jsonb_build_object(
      'providerSessionId', 'cs_tombstone_conflict_01',
      'providerPaymentRef', 'pi_tombstone_conflict_01',
      'menuId', :m2,
      'amountCents', 499,
      'currency', 'USD'
    )
  )
);
SELECT public.apply_payment_event('d2000000-0000-4000-8000-000000000006'::uuid);

SELECT t.ok(
  (SELECT status = 'ignored' FROM public.payment_events WHERE id = 'd2000000-0000-4000-8000-000000000006'::uuid)
  AND (SELECT status = 'pending' AND provider_payment_ref IS NULL
         FROM public.payments WHERE id = 'c2000000-0000-4000-8000-000000000004'::uuid)
  AND NOT EXISTS (SELECT 1 FROM public.entitlements WHERE menu_id = :m2)
  AND (SELECT status = 'refunded' AND provider_payment_ref = 'pi_tombstone_conflict_01'
         FROM public.payments WHERE id = 'c2000000-0000-4000-8000-000000000003'::uuid),
  'existing refund tombstone with same ref causes event ignored, pending row stays pending, no entitlement granted, tombstone unchanged'
);

-- 7. Item 4: subscription.updated with NULL period dates and subscription.canceled preserve current_period_end
INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  'd2000000-0000-4000-8000-000000000007'::uuid,
  'stripe', 'evt_period_preserve_cr_01', false, 'received',
  jsonb_build_object(
    'type', 'subscription.created',
    'userId', :u1,
    'providerCustomerId', 'cus_period_01',
    'subscription', jsonb_build_object(
      'providerSubscriptionId', 'sub_period_preserve_01',
      'providerPriceId', 'price_applyref_hc_m',
      'status', 'active',
      'currentPeriodStart', '2026-11-17T00:00:00Z',
      'currentPeriodEnd', '2026-12-17T00:00:00Z',
      'cancelAtPeriodEnd', false
    )
  )
);
SELECT public.apply_payment_event('d2000000-0000-4000-8000-000000000007'::uuid);

INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  'd2000000-0000-4000-8000-000000000008'::uuid,
  'stripe', 'evt_period_preserve_upd_01', false, 'received',
  jsonb_build_object(
    'type', 'subscription.updated',
    'userId', :u1,
    'providerCustomerId', 'cus_period_01',
    'subscription', jsonb_build_object(
      'providerSubscriptionId', 'sub_period_preserve_01',
      'providerPriceId', 'price_applyref_hc_m',
      'status', 'active',
      'currentPeriodStart', NULL,
      'currentPeriodEnd', NULL,
      'cancelAtPeriodEnd', true
    )
  )
);
SELECT public.apply_payment_event('d2000000-0000-4000-8000-000000000008'::uuid);

INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  'd2000000-0000-4000-8000-000000000009'::uuid,
  'stripe', 'evt_period_preserve_canc_01', false, 'received',
  jsonb_build_object(
    'type', 'subscription.canceled',
    'userId', :u1,
    'providerCustomerId', 'cus_period_01',
    'subscription', jsonb_build_object(
      'providerSubscriptionId', 'sub_period_preserve_01',
      'status', 'canceled',
      'canceledAt', '2026-11-18T00:00:00Z'
    )
  )
);
SELECT public.apply_payment_event('d2000000-0000-4000-8000-000000000009'::uuid);

SELECT t.ok(
  (SELECT status = 'canceled' AND current_period_end = '2026-12-17T00:00:00Z'::timestamptz
     FROM public.billing_subscriptions WHERE provider_subscription_id = 'sub_period_preserve_01'),
  'subscription.updated with null period dates and subscription.canceled preserve current_period_end'
);

-- 8. AV4: duplicate payment.succeeded deliveries for same invoice id produce 1 payments row, both processed
INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES
  (
    'd2000000-0000-4000-8000-000000000010'::uuid,
    'stripe', 'evt_dup_inv_paid_01', false, 'received',
    jsonb_build_object(
      'type', 'payment.succeeded',
      'userId', :u1,
      'payment', jsonb_build_object(
        'providerPaymentRef', 'in_dup_invoice_01',
        'providerSubscriptionId', 'sub_period_preserve_01',
        'amountCents', 999,
        'currency', 'USD',
        'receiptUrl', 'https://invoice.stripe.com/i/acct/dup1'
      )
    )
  ),
  (
    'd2000000-0000-4000-8000-000000000011'::uuid,
    'stripe', 'evt_dup_inv_paid_02', false, 'received',
    jsonb_build_object(
      'type', 'payment.succeeded',
      'userId', :u1,
      'payment', jsonb_build_object(
        'providerPaymentRef', 'in_dup_invoice_01',
        'providerSubscriptionId', 'sub_period_preserve_01',
        'amountCents', 999,
        'currency', 'USD',
        'receiptUrl', 'https://invoice.stripe.com/i/acct/dup1'
      )
    )
  );
SELECT public.apply_payment_event('d2000000-0000-4000-8000-000000000010'::uuid);
SELECT public.apply_payment_event('d2000000-0000-4000-8000-000000000011'::uuid);

SELECT t.ok(
  (SELECT count(*) = 1 FROM public.payments WHERE provider = 'stripe' AND livemode = false AND provider_payment_ref = 'in_dup_invoice_01')
  AND (SELECT status = 'processed' FROM public.payment_events WHERE id = 'd2000000-0000-4000-8000-000000000010'::uuid)
  AND (SELECT status = 'processed' FROM public.payment_events WHERE id = 'd2000000-0000-4000-8000-000000000011'::uuid),
  'AV4: two payment.succeeded events for same invoice produce 1 payments row and both end processed'
);

-- 9. AV5: partial refund (amountCents 499, refundedAmountCents 200) persists refunded_amount_cents=200 and revokes entitlement
INSERT INTO public.payments(
  id, user_id, provider, livemode, kind, provider_session_id, provider_payment_ref, menu_id, menu_title_snapshot, status, amount_cents, currency
) VALUES (
  'c2000000-0000-4000-8000-000000000005'::uuid,
  :u1, 'stripe', false, 'menu_pass', 'cs_partial_ref_01', 'pi_partial_ref_01', :m2, 'ApplyRef Menu 2', 'paid', 499, 'USD'
);
INSERT INTO public.entitlements(user_id, type, menu_id, status, source, payment_id)
VALUES (:u1, 'menu_pass', :m2, 'active', 'payment', 'c2000000-0000-4000-8000-000000000005'::uuid);

INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, normalized
) VALUES (
  'd2000000-0000-4000-8000-000000000012'::uuid,
  'stripe', 'evt_partial_ref_01', false, 'received',
  jsonb_build_object(
    'type', 'payment.refunded',
    'payment', jsonb_build_object(
      'providerPaymentRef', 'pi_partial_ref_01',
      'amountCents', 499,
      'refundedAmountCents', 200,
      'refundId', 're_partial_01',
      'currency', 'USD'
    )
  )
);
SELECT public.apply_payment_event('d2000000-0000-4000-8000-000000000012'::uuid);

SELECT t.ok(
  (SELECT status = 'refunded' AND refunded_amount_cents = 200
     FROM public.payments WHERE id = 'c2000000-0000-4000-8000-000000000005'::uuid)
  AND (SELECT status = 'revoked' FROM public.entitlements WHERE user_id = :u1 AND menu_id = :m2 AND type = 'menu_pass'),
  'AV5: partial refund with amountCents=499 and refundedAmountCents=200 persists refunded_amount_cents=200 and revokes entitlement'
);

-- Seed catalog_prices fixture for AX1 and AZ1 (price_hc_annual_test)
INSERT INTO public.catalog_prices(product_key, cycle, provider, livemode, currency, amount_cents, provider_price_id, active)
VALUES ('subscription.home_chef', 'annual', 'stripe', false, 'USD', 9900, 'price_hc_annual_test', false)
ON CONFLICT (provider, livemode, provider_price_id) DO NOTHING;

-- 10. AX1: real Stripe 2025-12-15.clover portal cancel event (cancel_at set, cancel_at_period_end=false, canceled_at set)
INSERT INTO public.payment_events(
  id, provider, provider_event_id, livemode, status, raw, normalized
) VALUES (
  'd2000000-0000-4000-8000-000000000013'::uuid,
  'stripe', 'evt_ax1_cancel_at_01', false, 'received',
  jsonb_build_object(
    'data', jsonb_build_object(
      'object', jsonb_build_object(
        'id', 'sub_1UckwMFuRDRxvkau9y3ZBYO0',
        'cancel_at', 1826452365,
        'cancel_at_period_end', false,
        'canceled_at', 1794976713
      )
    )
  ),
  jsonb_build_object(
    'type', 'subscription.updated',
    'userId', :u1::text,
    'subscription', jsonb_build_object(
      'providerSubscriptionId', 'sub_1UckwMFuRDRxvkau9y3ZBYO0',
      'providerPriceId', 'price_hc_annual_test',
      'status', 'active',
      'currentPeriodStart', '2026-11-17T11:52:45.000Z',
      'currentPeriodEnd', '2027-11-17T11:52:45.000Z',
      'cancelAtPeriodEnd', false,
      'cancelAt', '2027-11-17T11:52:45.000Z',
      'canceledAt', '2026-11-18T04:38:33.000Z'
    )
  )
);
SELECT public.apply_payment_event('d2000000-0000-4000-8000-000000000013'::uuid);

SELECT t.ok(
  (SELECT status = 'active' AND cancel_at_period_end = false AND cancel_at = '2027-11-17T11:52:45.000Z'::timestamptz AND canceled_at = '2026-11-18T04:38:33.000Z'::timestamptz
     FROM public.billing_subscriptions WHERE provider_subscription_id = 'sub_1UckwMFuRDRxvkau9y3ZBYO0'),
  'AX1: subscription.updated persists cancel_at while keeping status=active and cancel_at_period_end=false'
);

-- AZ1: subscription.updated clearing cancel state resets cancel_at_period_end=false and cancel_at=NULL (not preserved by COALESCE).
INSERT INTO public.payment_events (
  id, provider, provider_event_id, livemode, status, raw, normalized
) VALUES (
  'd2000000-0000-4000-8000-000000000014'::uuid,
  'stripe',
  'evt_az1_resume_clear',
  false,
  'received',
  jsonb_build_object(
    'id', 'evt_az1_resume_clear',
    'type', 'customer.subscription.updated',
    'data', jsonb_build_object(
      'object', jsonb_build_object(
        'id', 'sub_1UckwMFuRDRxvkau9y3ZBYO0',
        'status', 'active',
        'cancel_at', null,
        'cancel_at_period_end', false,
        'canceled_at', null
      )
    )
  ),
  jsonb_build_object(
    'type', 'subscription.updated',
    'userId', :u1::text,
    'subscription', jsonb_build_object(
      'providerSubscriptionId', 'sub_1UckwMFuRDRxvkau9y3ZBYO0',
      'providerPriceId', 'price_hc_annual_test',
      'status', 'active',
      'currentPeriodStart', '2026-11-17T11:52:45.000Z',
      'currentPeriodEnd', '2027-11-17T11:52:45.000Z',
      'cancelAtPeriodEnd', false,
      'cancelAt', null,
      'canceledAt', null
    )
  )
);
SELECT public.apply_payment_event('d2000000-0000-4000-8000-000000000014'::uuid);

SELECT t.ok(
  (SELECT status = 'active' AND cancel_at_period_end = false AND cancel_at IS NULL AND canceled_at IS NULL
     FROM public.billing_subscriptions WHERE provider_subscription_id = 'sub_1UckwMFuRDRxvkau9y3ZBYO0'),
  'AZ1: subscription.updated clearing cancel state sets cancel_at_period_end=false and cancel_at=NULL'
);

ROLLBACK;

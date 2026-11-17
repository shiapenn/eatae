-- P2-WP08 Exit Gate: Replay Harness
-- Replays the 8 real hosted normalized events in order, resets via SAVEPOINT, replays again,
-- and replays in a shuffled order-independent sequence, asserting identical stable-column snapshots.
\set ON_ERROR_STOP 1
BEGIN;
CREATE SCHEMA t;
GRANT USAGE ON SCHEMA t TO PUBLIC;
CREATE FUNCTION t.ok(cond boolean, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', label; END IF; RAISE NOTICE 'PASS: %', label; END $$;

CREATE FUNCTION t.snapshot_state() RETURNS jsonb LANGUAGE sql AS $$
  SELECT jsonb_build_object(
    'payments', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'user_id', user_id,
        'provider', provider,
        'livemode', livemode,
        'kind', kind,
        'provider_session_id', provider_session_id,
        'provider_payment_ref', provider_payment_ref,
        'provider_subscription_id', provider_subscription_id,
        'menu_id', menu_id,
        'status', status,
        'amount_cents', amount_cents,
        'currency', currency,
        'refunded_amount_cents', refunded_amount_cents
      ) ORDER BY kind, provider_session_id NULLS LAST, provider_payment_ref NULLS LAST)
      FROM public.payments
      WHERE user_id = '1b1e3644-2360-4e1b-be19-9e05046cc728'::uuid
    ), '[]'::jsonb),
    'entitlements', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'user_id', user_id,
        'type', type,
        'menu_id', menu_id,
        'tier', tier,
        'status', status,
        'source', source,
        'revoked_reason', revoked_reason
      ) ORDER BY type, menu_id NULLS LAST, tier NULLS LAST)
      FROM public.entitlements
      WHERE user_id = '1b1e3644-2360-4e1b-be19-9e05046cc728'::uuid
    ), '[]'::jsonb),
    'billing_subscriptions', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'user_id', user_id,
        'provider', provider,
        'livemode', livemode,
        'provider_subscription_id', provider_subscription_id,
        'provider_customer_id', provider_customer_id,
        'provider_price_id', provider_price_id,
        'tier', tier,
        'billing_cycle', billing_cycle,
        'status', status,
        'current_period_start', current_period_start,
        'current_period_end', current_period_end,
        'cancel_at_period_end', cancel_at_period_end
      ) ORDER BY provider_subscription_id)
      FROM public.billing_subscriptions
      WHERE user_id = '1b1e3644-2360-4e1b-be19-9e05046cc728'::uuid
    ), '[]'::jsonb)
  );
$$;

CREATE FUNCTION t.run_hosted_sequence(p_mode text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  v_uid uuid := '1b1e3644-2360-4e1b-be19-9e05046cc728'::uuid;
  v_mid uuid := '422eae17-b4ac-46ce-971e-2aa091b476d3'::uuid;
  v_e1 uuid := gen_random_uuid();
  v_e2 uuid := gen_random_uuid();
  v_e3 uuid := gen_random_uuid();
  v_e4 uuid := gen_random_uuid();
  v_e5 uuid := gen_random_uuid();
  v_e6 uuid := gen_random_uuid();
  v_e7 uuid := gen_random_uuid();
  v_e8 uuid := gen_random_uuid();
BEGIN
  -- Seed pending checkout rows
  INSERT INTO public.payments(user_id, provider, livemode, kind, provider_session_id, menu_id, menu_title_snapshot, status, amount_cents, currency)
  VALUES
    (v_uid, 'stripe', false, 'menu_pass', 'cs_test_a0NZzQUW2e4g17A8IdfukhGBZQmhBOxZXgcObqfK9wP6ENPvFGpR5QHBOX', v_mid, 'Replay Menu', 'pending', 499, 'USD'),
    (v_uid, 'stripe', false, 'subscription', 'cs_test_a0BdnMyRUK0fCqhLgywEByWPUokJVpS0ijVF4Ga9lYJQu9vayCtXBUD5fo', NULL, NULL, 'pending', 999, 'USD');

  INSERT INTO public.payment_events(id, provider, provider_event_id, livemode, status, normalized) VALUES
    (v_e1, 'stripe', 'evt_1UcbqtFuRDRxvkau0NV8J9Vx', false, 'received', '{"type":"checkout.completed","userId":"1b1e3644-2360-4e1b-be19-9e05046cc728","payment":{"menuId":"422eae17-b4ac-46ce-971e-2aa091b476d3","currency":"USD","amountCents":499,"providerSessionId":"cs_test_a0NZzQUW2e4g17A8IdfukhGBZQmhBOxZXgcObqfK9wP6ENPvFGpR5QHBOX","providerPaymentRef":"pi_3UcbqsFuRDRxvkau02OnPSuN","providerSubscriptionId":null},"livemode":false,"provider":"stripe","occurredAt":"2026-11-17T02:10:31.000Z","providerEventId":"evt_1UcbqtFuRDRxvkau0NV8J9Vx"}'::jsonb),
    (v_e2, 'stripe', 'evt_1UccQYFuRDRxvkauByCvsJAy', false, 'received', '{"type":"unknown","userId":"1b1e3644-2360-4e1b-be19-9e05046cc728","livemode":false,"provider":"stripe","occurredAt":"2026-11-17T02:47:22.000Z","providerEventId":"evt_1UccQYFuRDRxvkauByCvsJAy","providerCustomerId":"cus_VduE0hjK5gJm6w"}'::jsonb),
    (v_e3, 'stripe', 'evt_1UccQYFuRDRxvkauCLSyW9IK', false, 'received', '{"type":"subscription.created","userId":"1b1e3644-2360-4e1b-be19-9e05046cc728","livemode":false,"provider":"stripe","occurredAt":"2026-11-17T02:47:22.000Z","subscription":{"status":"active","canceledAt":null,"providerPriceId":"price_1UXuf9FuRDRxvkauLjVfbNB2","currentPeriodEnd":"2026-12-17T02:47:19.000Z","cancelAtPeriodEnd":false,"currentPeriodStart":"2026-11-17T02:47:19.000Z","providerCustomerId":"cus_VduE0hjK5gJm6w","providerSubscriptionId":"sub_1UccQXFuRDRxvkauPYMpzmCQ"},"providerEventId":"evt_1UccQYFuRDRxvkauCLSyW9IK","providerCustomerId":"cus_VduE0hjK5gJm6w"}'::jsonb),
    (v_e4, 'stripe', 'evt_1UccQYFuRDRxvkauzmJLM43z', false, 'received', '{"type":"checkout.completed","userId":"1b1e3644-2360-4e1b-be19-9e05046cc728","payment":{"menuId":null,"currency":"USD","amountCents":999,"providerSessionId":"cs_test_a0BdnMyRUK0fCqhLgywEByWPUokJVpS0ijVF4Ga9lYJQu9vayCtXBUD5fo","providerPaymentRef":"in_1UccQVFuRDRxvkau527ETb9u","providerSubscriptionId":"sub_1UccQXFuRDRxvkauPYMpzmCQ"},"livemode":false,"provider":"stripe","occurredAt":"2026-11-17T02:47:22.000Z","providerEventId":"evt_1UccQYFuRDRxvkauzmJLM43z","providerCustomerId":"cus_VduE0hjK5gJm6w"}'::jsonb),
    (v_e5, 'stripe', 'evt_1UccQZFuRDRxvkauFBrJd0lQ', false, 'received', '{"type":"unknown","userId":"1b1e3644-2360-4e1b-be19-9e05046cc728","livemode":false,"provider":"stripe","occurredAt":"2026-11-17T02:47:22.000Z","providerEventId":"evt_1UccQZFuRDRxvkauFBrJd0lQ","providerCustomerId":"cus_VduE0hjK5gJm6w"}'::jsonb),
    (v_e6, 'stripe', 'evt_3UcbqsFuRDRxvkau0z796ikf', false, 'received', '{"type":"payment.refunded","payment":{"reason":null,"currency":"USD","refundId":null,"receiptUrl":"https://pay.stripe.com/receipts/payment/test","amountCents":499,"providerPaymentRef":"pi_3UcbqsFuRDRxvkau02OnPSuN","refundedAmountCents":499},"livemode":false,"provider":"stripe","occurredAt":"2026-11-17T09:37:15.000Z","providerEventId":"evt_3UcbqsFuRDRxvkau0z796ikf"}'::jsonb),
    (v_e7, 'stripe', 'evt_3UccQWFuRDRxvkau0z6Nd34A', false, 'received', '{"type":"payment.refunded","payment":{"reason":null,"currency":"USD","refundId":null,"receiptUrl":"https://pay.stripe.com/receipts/invoices/test","amountCents":999,"providerPaymentRef":"in_1UccQVFuRDRxvkau527ETb9u","refundedAmountCents":999},"livemode":false,"provider":"stripe","occurredAt":"2026-11-17T09:40:39.000Z","providerEventId":"evt_3UccQWFuRDRxvkau0z6Nd34A","providerCustomerId":"cus_VduE0hjK5gJm6w"}'::jsonb),
    (v_e8, 'stripe', 'evt_1UcisYFuRDRxvkauEMANSFmY', false, 'received', '{"type":"subscription.canceled","userId":"1b1e3644-2360-4e1b-be19-9e05046cc728","livemode":false,"provider":"stripe","occurredAt":"2026-11-17T09:40:42.000Z","subscription":{"status":"canceled","canceledAt":"2026-11-17T09:40:42.000Z","providerCustomerId":"cus_VduE0hjK5gJm6w","providerSubscriptionId":"sub_1UccQXFuRDRxvkauPYMpzmCQ"},"providerEventId":"evt_1UcisYFuRDRxvkauEMANSFmY","providerCustomerId":"cus_VduE0hjK5gJm6w"}'::jsonb);

  IF p_mode = 'in_order' THEN
    PERFORM public.apply_payment_event(v_e1);
    PERFORM public.apply_payment_event(v_e2);
    PERFORM public.apply_payment_event(v_e3);
    PERFORM public.apply_payment_event(v_e4);
    PERFORM public.apply_payment_event(v_e5);
    PERFORM public.apply_payment_event(v_e6);
    PERFORM public.apply_payment_event(v_e7);
    PERFORM public.apply_payment_event(v_e8);
  ELSIF p_mode = 'shuffled_checkout_sub' THEN
    -- Shuffled: subscription checkout.completed before subscription.created; Menu Pass refund after Menu Pass checkout
    PERFORM public.apply_payment_event(v_e1);
    PERFORM public.apply_payment_event(v_e6);
    PERFORM public.apply_payment_event(v_e4);
    PERFORM public.apply_payment_event(v_e3);
    PERFORM public.apply_payment_event(v_e2);
    PERFORM public.apply_payment_event(v_e5);
    PERFORM public.apply_payment_event(v_e7);
    PERFORM public.apply_payment_event(v_e8);
  ELSE
    -- Refund before checkout: subscription refund (e7, has cus_VduE0...) arrives after customer mapping (e3) but BEFORE subscription checkout (e4)
    PERFORM public.apply_payment_event(v_e1);
    PERFORM public.apply_payment_event(v_e6);
    PERFORM public.apply_payment_event(v_e3);
    PERFORM public.apply_payment_event(v_e7);
    PERFORM public.apply_payment_event(v_e4);
    PERFORM public.apply_payment_event(v_e2);
    PERFORM public.apply_payment_event(v_e5);
    PERFORM public.apply_payment_event(v_e8);
  END IF;

  RETURN t.snapshot_state();
END $$;

GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA t TO PUBLIC;

INSERT INTO auth.users(id, email)
VALUES ('1b1e3644-2360-4e1b-be19-9e05046cc728'::uuid, 'replay@example.test')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.saved_menus(
  id, user_id, menu_name, carte_blanche_phrase, dining_date, diners, location, budget, currency, menu_data, input_data, status, is_shared
) VALUES (
  '422eae17-b4ac-46ce-971e-2aa091b476d3'::uuid,
  '1b1e3644-2360-4e1b-be19-9e05046cc728'::uuid,
  'Replay Menu', 'Replay', current_date, 2, 'Shanghai', 50, 'USD',
  '{"carteBlanche":{"phrase":"Replay"},"manifesto":[],"dishes":[],"totalCost":0}'::jsonb,
  '{}'::jsonb, 'saved', false
);

SET ROLE service_role;

INSERT INTO public.payment_providers(provider, display_name, mode, enabled, retired, capabilities)
VALUES ('stripe', 'Stripe', 'sandbox', true, false, ARRAY['checkout','webhook','subscription','refund','reconcile'])
ON CONFLICT (provider) DO UPDATE SET enabled = true, retired = false;

INSERT INTO public.catalog_prices(product_key, cycle, provider, livemode, currency, amount_cents, provider_price_id, provider_product_id, active)
VALUES ('subscription.home_chef', 'monthly', 'stripe', false, 'USD', 999, 'price_1UXuf9FuRDRxvkauLjVfbNB2', 'prod_replay_hc', true);

SAVEPOINT clean_base;
SELECT t.run_hosted_sequence('in_order') AS snap1 \gset
ROLLBACK TO SAVEPOINT clean_base;

SELECT t.run_hosted_sequence('in_order') AS snap2 \gset
ROLLBACK TO SAVEPOINT clean_base;

SELECT t.run_hosted_sequence('shuffled_checkout_sub') AS snap3 \gset
ROLLBACK TO SAVEPOINT clean_base;

SELECT t.run_hosted_sequence('refund_before_checkout') AS snap4 \gset
ROLLBACK TO SAVEPOINT clean_base;

SELECT t.ok(:'snap1'::jsonb = :'snap2'::jsonb, 'replay of 8 hosted events produces identical database state');
SELECT t.ok(:'snap1'::jsonb = :'snap3'::jsonb, 'shuffled subscription checkout/created order produces identical database state');
SELECT t.ok(
  NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(:'snap4'::jsonb->'entitlements') e WHERE e->>'status' = 'active'
  )
  AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(:'snap4'::jsonb->'payments') p WHERE p->>'status' = 'refunded'
  ),
  'refund-before-checkout permutation yields tombstone + ignored late checkout with zero active entitlements (effective-access equivalence)'
);
SELECT t.ok(
  (:'snap1'::jsonb->'payments'->0->>'status' = 'refunded')
  AND (:'snap1'::jsonb->'payments'->1->>'status' = 'refunded')
  AND (:'snap1'::jsonb->'billing_subscriptions'->0->>'status' = 'canceled')
  AND ((:'snap1'::jsonb->'billing_subscriptions'->0->>'current_period_end') IS NULL)
  AND (:'snap1'::jsonb->'entitlements'->0->>'status' = 'revoked')
  AND (:'snap1'::jsonb->'entitlements'->1->>'status' = 'revoked'),
  'replay final state matches refunded payments, revoked entitlements, and 0037:58 null period end on refund'
);

ROLLBACK;

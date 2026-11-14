-- Database safeguard suite for staged P2-WP05 cutover migration (drizzle/unapplied/p2_wp05_payment_cutover.sql).
-- Wrapped in BEGIN / ROLLBACK so it leaves zero state behind.

BEGIN;

DO $$
DECLARE
  v_user uuid := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  v_menu uuid := 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  v_sub_id uuid;
  v_pay_id uuid;
  v_limits record;
  v_quota record;
  v_elig jsonb;
  v_noop integer;
BEGIN
  INSERT INTO auth.users (id, email)
  VALUES (v_user, 'cutover-test@example.com')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.saved_menus (
    id, user_id, menu_name, carte_blanche_phrase, dining_date, diners, location, budget, currency, menu_data, input_data, status, is_shared
  )
  VALUES (
    v_menu, v_user, 'Cutover Test Menu', 'Cutover Phrase', current_date, 2, 'Tokyo', 50, 'USD',
    '{"carteBlanche":{"phrase":"Cutover"},"manifesto":[],"dishes":[],"totalCost":0}'::jsonb, '{}'::jsonb, 'saved', false
  );

  -- 1. Free fallback when no active subscription entitlement exists
  PERFORM set_config('request.jwt.claim.sub', v_user::text, true);
  PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
  SELECT * INTO v_limits FROM public.get_effective_limits();
  IF v_limits.can_view_full_recipes IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'FAIL: expected free tier when no entitlement exists';
  END IF;
  RAISE NOTICE 'PASS: get_effective_limits defaults to free without active subscription entitlement';

  -- 2. Active subscription entitlement drives get_effective_limits & consume_usage_quota_for
  INSERT INTO public.billing_subscriptions (
    user_id, provider, livemode, provider_subscription_id, provider_customer_id,
    provider_price_id, tier, billing_cycle, status,
    current_period_start, current_period_end, first_paid_at, first_cycle_end
  )
  VALUES (
    v_user, 'stripe', false, 'sub_cutover_1', 'cus_cutover_1',
    'price_cutover_1', 'home_chef', 'monthly', 'active',
    now() - interval '2 days', now() + interval '28 days',
    now() - interval '2 days', now() + interval '28 days'
  )
  RETURNING id INTO v_sub_id;

  INSERT INTO public.entitlements (
    user_id, type, tier, status, starts_at, ends_at, source, subscription_id
  )
  VALUES (
    v_user, 'subscription', 'home_chef', 'active',
    now() - interval '2 days', now() + interval '28 days', 'subscription', v_sub_id
  );

  SELECT * INTO v_limits FROM public.get_effective_limits();
  IF v_limits.can_view_full_recipes IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'FAIL: expected home_chef full recipes from entitlements';
  END IF;
  RAISE NOTICE 'PASS: get_effective_limits reads active subscription entitlement';

  SELECT * INTO v_quota FROM public.consume_usage_quota_for('menu', v_user);
  IF NOT v_quota.allowed OR v_quota.tier <> 'home_chef' THEN
    RAISE EXCEPTION 'FAIL: consume_usage_quota_for expected allowed=true, tier=home_chef, got %', v_quota;
  END IF;
  RAISE NOTICE 'PASS: consume_usage_quota_for reads active subscription entitlement';

  -- 3. refund_eligibility_for reads billing_subscriptions and payments
  INSERT INTO public.payments (
    user_id, provider, livemode, kind, provider_session_id, provider_payment_ref,
    menu_id, menu_title_snapshot, status, amount_cents, currency,
    had_active_subscription_at_purchase, paid_at
  )
  VALUES (
    v_user, 'stripe', false, 'menu_pass', 'cs_cutover_pass_1', 'pi_cutover_pass_1',
    v_menu, 'Cutover Test Menu', 'paid', 499, 'USD',
    false, now() - interval '1 day'
  )
  RETURNING id INTO v_pay_id;

  v_elig := public.refund_eligibility_for(v_user, now());
  IF (v_elig->'subscription'->>'eligible')::boolean IS DISTINCT FROM true
     OR (v_elig->'subscription'->>'subscriptionId') <> 'sub_cutover_1' THEN
    RAISE EXCEPTION 'FAIL: unexpected subscription eligibility payload: %', v_elig->'subscription';
  END IF;
  IF jsonb_array_length(v_elig->'menuPasses') <> 1
     OR (v_elig->'menuPasses'->0->>'eligible')::boolean IS DISTINCT FROM true
     OR (v_elig->'menuPasses'->0->>'purchaseId')::uuid <> v_pay_id THEN
    RAISE EXCEPTION 'FAIL: unexpected menuPasses eligibility payload: %', v_elig->'menuPasses';
  END IF;
  RAISE NOTICE 'PASS: refund_eligibility_for reads billing_subscriptions and payments';

  -- 4. expire_stale_pending_purchases is a safe no-op returning 0
  SELECT public.expire_stale_pending_purchases() INTO v_noop;
  IF v_noop <> 0 THEN
    RAISE EXCEPTION 'FAIL: expire_stale_pending_purchases expected 0, got %', v_noop;
  END IF;
  RAISE NOTICE 'PASS: expire_stale_pending_purchases returns 0 no-op';
END $$;

ROLLBACK;

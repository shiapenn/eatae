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

  -- 5. Paid Menu Pass in payments keeps 30-day retention and can be restored (menu_purchases empty)
  UPDATE public.saved_menus SET status = 'deleted' WHERE id = v_menu;
  IF (SELECT purge_at FROM public.saved_menus WHERE id = v_menu) < now() + interval '25 days' THEN
    RAISE EXCEPTION 'FAIL: paid Menu Pass in payments should grant 30-day retention';
  END IF;
  IF (public.restore_saved_menu(v_menu)->>'state') IS DISTINCT FROM 'restored' THEN
    RAISE EXCEPTION 'FAIL: restore_saved_menu should restore paid Menu Pass';
  END IF;
  RAISE NOTICE 'PASS: paid Menu Pass in payments keeps 30-day retention and restores via RPC';

  -- 6. Pending Menu Pass in payments protects deleted menu from purge_deleted_menus
  INSERT INTO public.saved_menus (
    id, user_id, menu_name, carte_blanche_phrase, dining_date, diners, location, budget, currency, menu_data, input_data, status, is_shared
  )
  VALUES (
    'cccccccc-cccc-4ccc-8ccc-cccccccccccc'::uuid, v_user, 'Pending Purge Menu', 'Pending', current_date, 2, 'Tokyo', 50, 'USD',
    '{"carteBlanche":{"phrase":"Pending"},"manifesto":[],"dishes":[],"totalCost":0}'::jsonb, '{}'::jsonb, 'deleted', false
  );
  UPDATE public.saved_menus SET purge_at = now() - interval '1 hour' WHERE id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'::uuid;
  INSERT INTO public.payments (
    user_id, provider, livemode, kind, provider_session_id,
    menu_id, menu_title_snapshot, status, amount_cents, currency
  )
  VALUES (
    v_user, 'stripe', false, 'menu_pass', 'cs_cutover_pending_1',
    'cccccccc-cccc-4ccc-8ccc-cccccccccccc'::uuid, 'Pending Purge Menu', 'pending', 499, 'USD'
  );
  PERFORM public.purge_deleted_menus();
  IF NOT EXISTS (SELECT 1 FROM public.saved_menus WHERE id = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'::uuid) THEN
    RAISE EXCEPTION 'FAIL: pending Menu Pass in payments should protect deleted menu from purge';
  END IF;
  RAISE NOTICE 'PASS: purge_deleted_menus protects recent pending payment in payments';

  -- 7. Active subscription entitlement blocks disabling offers.subscription.enabled via update_setting
  INSERT INTO public.user_roles (user_id, role)
  VALUES (v_user, 'admin')
  ON CONFLICT (user_id, role) DO NOTHING;
  BEGIN
    PERFORM public.update_setting(
      'offers.subscription.enabled',
      'false'::jsonb,
      (SELECT version FROM public.app_settings WHERE key = 'offers.subscription.enabled'),
      'cutover test disable subscriptions',
      false,
      NULL
    );
    RAISE EXCEPTION 'FAIL: update_setting should block disabling offers.subscription.enabled when active entitlement exists';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'active_subscribers_require_override:%' THEN
      RAISE;
    END IF;
  END;
  RAISE NOTICE 'PASS: update_setting blocks disabling offers.subscription.enabled with active entitlement';

  -- 8. get_effective_limits honours offers.subscription.enabled = false
  PERFORM public.update_setting(
    'offers.subscription.enabled',
    'false'::jsonb,
    (SELECT version FROM public.app_settings WHERE key = 'offers.subscription.enabled'),
    'cutover test disable with override',
    true,
    NULL
  );
  SELECT * INTO v_limits FROM public.get_effective_limits();
  IF v_limits.can_view_full_recipes IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'FAIL: get_effective_limits should return free limits when offers.subscription.enabled is false';
  END IF;
  RAISE NOTICE 'PASS: get_effective_limits honours offers.subscription.enabled = false';

  -- 9. log_pdf_export records billing_subscriptions.provider_subscription_id and updates refund_eligibility_for
  IF NOT public.log_pdf_export(v_user, v_menu, false, 'export-key-cutover-1') THEN
    RAISE EXCEPTION 'FAIL: log_pdf_export should insert new export key';
  END IF;
  IF (SELECT subscription_id FROM public.pdf_export_log WHERE export_key = 'export-key-cutover-1') IS DISTINCT FROM 'sub_cutover_1' THEN
    RAISE EXCEPTION 'FAIL: log_pdf_export should record provider_subscription_id from billing_subscriptions';
  END IF;
  v_elig := public.refund_eligibility_for(v_user, now());
  IF (v_elig->'subscription'->>'exportsCounted')::integer <> 1
     OR (v_elig->'subscription'->>'reason') <> 'exports_used' THEN
    RAISE EXCEPTION 'FAIL: expected exports_used after log_pdf_export, got %', v_elig->'subscription';
  END IF;
  RAISE NOTICE 'PASS: log_pdf_export records billing_subscriptions ref and keeps refund_eligibility_for consistent';
END $$;

ROLLBACK;

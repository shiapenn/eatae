-- P3-WP06 safeguard suite: public.subscription_scheduled_changes schema, partial unique index, RLS & grants.
BEGIN;

DO $$
DECLARE
  v_user_id uuid := '00000000-0000-4000-8000-000000005101';
  v_first_id uuid;
  v_second_id uuid;
  v_dup_failed boolean := false;
  v_anon_denied boolean := false;
  v_auth_denied boolean := false;
BEGIN
  INSERT INTO auth.users (id, email)
  VALUES (v_user_id, 'p3wp06-test@example.com')
  ON CONFLICT (id) DO NOTHING;

  -- 1. Insert first pending scheduled change
  INSERT INTO public.subscription_scheduled_changes (
    user_id, provider, livemode, provider_subscription_id,
    from_price_id, to_price_id, to_tier, to_cycle, effective_at
  )
  VALUES (
    v_user_id, 'paddle', false, 'sub_01test_sched_01',
    'pri_pro_annual', 'pri_hc_monthly', 'home_chef', 'monthly', now() + interval '10 days'
  )
  RETURNING id INTO v_first_id;
  RAISE NOTICE 'PASS: inserted initial pending scheduled change %', v_first_id;

  -- 2. Partial unique index blocks second pending change for same subscription
  BEGIN
    INSERT INTO public.subscription_scheduled_changes (
      user_id, provider, livemode, provider_subscription_id,
      from_price_id, to_price_id, to_tier, to_cycle, effective_at
    )
    VALUES (
      v_user_id, 'paddle', false, 'sub_01test_sched_01',
      'pri_pro_annual', 'pri_hc_annual', 'home_chef', 'annual', now() + interval '10 days'
    );
  EXCEPTION WHEN unique_violation THEN
    v_dup_failed := true;
  END;
  IF NOT v_dup_failed THEN
    RAISE EXCEPTION 'FAIL: duplicate pending scheduled change was allowed';
  END IF;
  RAISE NOTICE 'PASS: partial unique index blocks duplicate pending change';

  -- 3. Canceling the first pending change allows inserting a replacement pending change
  UPDATE public.subscription_scheduled_changes
  SET status = 'canceled'
  WHERE id = v_first_id;

  INSERT INTO public.subscription_scheduled_changes (
    user_id, provider, livemode, provider_subscription_id,
    from_price_id, to_price_id, to_tier, to_cycle, effective_at
  )
  VALUES (
    v_user_id, 'paddle', false, 'sub_01test_sched_01',
    'pri_pro_annual', 'pri_hc_annual', 'home_chef', 'annual', now() + interval '10 days'
  )
  RETURNING id INTO v_second_id;
  RAISE NOTICE 'PASS: replacement pending change allowed after cancel %', v_second_id;

  -- 4. Verify RLS enabled and forced
  IF NOT EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'subscription_scheduled_changes'
      AND c.relrowsecurity = true
      AND c.relforcerowsecurity = true
  ) THEN
    RAISE EXCEPTION 'FAIL: RLS not enabled/forced on subscription_scheduled_changes';
  END IF;
  RAISE NOTICE 'PASS: RLS enabled and forced on subscription_scheduled_changes';

  -- 5. Verify anon and authenticated have zero table privileges
  IF has_table_privilege('anon', 'public.subscription_scheduled_changes', 'SELECT')
     OR has_table_privilege('anon', 'public.subscription_scheduled_changes', 'INSERT') THEN
    RAISE EXCEPTION 'FAIL: anon has privileges on subscription_scheduled_changes';
  END IF;
  v_anon_denied := true;
  IF has_table_privilege('authenticated', 'public.subscription_scheduled_changes', 'SELECT')
     OR has_table_privilege('authenticated', 'public.subscription_scheduled_changes', 'INSERT') THEN
    RAISE EXCEPTION 'FAIL: authenticated has privileges on subscription_scheduled_changes';
  END IF;
  v_auth_denied := true;
  IF NOT (v_anon_denied AND v_auth_denied) THEN
    RAISE EXCEPTION 'FAIL: privilege guard failed';
  END IF;
  RAISE NOTICE 'PASS: anon and authenticated denied on subscription_scheduled_changes';

  -- 6. Verify service_role has SELECT/INSERT/UPDATE/DELETE
  IF NOT (
    has_table_privilege('service_role', 'public.subscription_scheduled_changes', 'SELECT')
    AND has_table_privilege('service_role', 'public.subscription_scheduled_changes', 'INSERT')
    AND has_table_privilege('service_role', 'public.subscription_scheduled_changes', 'UPDATE')
    AND has_table_privilege('service_role', 'public.subscription_scheduled_changes', 'DELETE')
  ) THEN
    RAISE EXCEPTION 'FAIL: service_role missing privileges on subscription_scheduled_changes';
  END IF;
  RAISE NOTICE 'PASS: service_role has full CRUD on subscription_scheduled_changes';
END $$;

ROLLBACK;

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

  -- 7. F1f (migration 0054): 'processing' status accepted and idx_subscription_scheduled_changes_one_active
  --    rejects a second pending or processing row for the same subscription.
  DECLARE
    v_constraint text;
    v_failed_id uuid;
    v_rejected boolean := false;
  BEGIN
    -- Transition v_second_id from pending -> processing with claim metadata
    UPDATE public.subscription_scheduled_changes
    SET status = 'processing',
        claimed_at = now(),
        claim_token = '00000000-0000-4000-8000-000000005199'::uuid,
        claim_owner = 'executor',
        claim_expires_at = now() + interval '10 minutes',
        claim_previous_status = 'pending',
        claim_sentinel = false
    WHERE id = v_second_id;
    RAISE NOTICE 'PASS: processing status accepted on subscription_scheduled_changes';

    -- 7a. Second pending row for same subscription while processing -> rejected by idx_subscription_scheduled_changes_one_active
    v_rejected := false;
    v_constraint := NULL;
    BEGIN
      INSERT INTO public.subscription_scheduled_changes (
        user_id, provider, livemode, provider_subscription_id,
        from_price_id, to_price_id, to_tier, to_cycle, effective_at, status
      )
      VALUES (
        v_user_id, 'paddle', false, 'sub_01test_sched_01',
        'pri_pro_annual', 'pri_hc_monthly', 'home_chef', 'monthly', now() + interval '10 days', 'pending'
      );
    EXCEPTION WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
      v_rejected := true;
    END;
    IF NOT v_rejected OR v_constraint IS DISTINCT FROM 'idx_subscription_scheduled_changes_one_active' THEN
      RAISE EXCEPTION 'FAIL: expected 23505 on idx_subscription_scheduled_changes_one_active for pending during processing (rejected=%, constraint=%)', v_rejected, v_constraint;
    END IF;
    RAISE NOTICE 'PASS: second pending row blocked while processing (%)', v_constraint;

    -- 7b. Second processing row (sentinel) for same subscription while processing -> rejected
    v_rejected := false;
    v_constraint := NULL;
    BEGIN
      INSERT INTO public.subscription_scheduled_changes (
        user_id, provider, livemode, provider_subscription_id,
        from_price_id, to_price_id, to_tier, to_cycle, effective_at,
        status, claimed_at, claim_token, claim_owner, claim_expires_at, claim_sentinel
      )
      VALUES (
        v_user_id, 'paddle', false, 'sub_01test_sched_01',
        'pri_pro_annual', 'user_action_lock', 'pro_host', 'annual', now() + interval '10 days',
        'processing', now(), '00000000-0000-4000-8000-000000005198'::uuid, 'user_action', now() + interval '10 minutes', true
      );
    EXCEPTION WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
      v_rejected := true;
    END;
    IF NOT v_rejected OR v_constraint IS DISTINCT FROM 'idx_subscription_scheduled_changes_one_active' THEN
      RAISE EXCEPTION 'FAIL: expected 23505 on idx_subscription_scheduled_changes_one_active for second processing row (rejected=%, constraint=%)', v_rejected, v_constraint;
    END IF;
    RAISE NOTICE 'PASS: second processing row blocked while processing (%)', v_constraint;

    -- 7c. Promoting a failed row to processing while another row is processing -> rejected
    INSERT INTO public.subscription_scheduled_changes (
      user_id, provider, livemode, provider_subscription_id,
      from_price_id, to_price_id, to_tier, to_cycle, effective_at, status, last_error
    )
    VALUES (
      v_user_id, 'paddle', false, 'sub_01test_sched_01',
      'pri_pro_annual', 'pri_hc_monthly', 'home_chef', 'monthly', now() + interval '10 days', 'failed', 'transient'
    )
    RETURNING id INTO v_failed_id;

    v_rejected := false;
    v_constraint := NULL;
    BEGIN
      UPDATE public.subscription_scheduled_changes
      SET status = 'processing',
          claimed_at = now(),
          claim_token = '00000000-0000-4000-8000-000000005197'::uuid,
          claim_owner = 'user_action',
          claim_expires_at = now() + interval '10 minutes',
          claim_previous_status = 'failed'
      WHERE id = v_failed_id;
    EXCEPTION WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
      v_rejected := true;
    END;
    IF NOT v_rejected OR v_constraint IS DISTINCT FROM 'idx_subscription_scheduled_changes_one_active' THEN
      RAISE EXCEPTION 'FAIL: expected 23505 on idx_subscription_scheduled_changes_one_active when promoting failed while processing (rejected=%, constraint=%)', v_rejected, v_constraint;
    END IF;
    RAISE NOTICE 'PASS: promoting failed row to processing blocked while another row is processing (%)', v_constraint;
  END;
END $$;

ROLLBACK;

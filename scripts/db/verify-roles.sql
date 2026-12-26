-- ============================================================================
-- WP1 Role Isolation, Security & Risk Verification Suite
-- ============================================================================
-- Runs inside a single rolled-back transaction against local Supabase Postgres.
-- Verifies:
--   - auth.users triggers (on_auth_user_created, on_auth_user_created_tier)
--   - anon isolation across all user tables & public-only reads
--   - User B cross-user isolation against User A rows across all user tables
--   - R1: set_menu_unshared (owner succeeds, User B denied, anon denied)
--   - R4: option_policy_current security_barrier + SELECT-only grants + isolation
--   - R5: feedback & payment_contexts TO authenticated only + anon denied
--   - R9: explicit Data API grants independent of platform defaults
--   - R10: sandbox-only payment providers & catalog prices; live route fails closed
--   - M1: cron_invoke_edge_function 60s timeout + payment_contexts/menu_feedback
--         menu_id ownership enforcement on INSERT and UPDATE
--   - menu_recipes: service-role-only user data (client roles cannot read)
--   - Storage buckets ('avatars', 'menu-exports') and 4 storage.objects policies
-- ============================================================================

BEGIN;

DO $$
DECLARE
  v_user_a uuid := '11111111-1111-4111-8111-111111111111';
  v_user_b uuid := '22222222-2222-4222-8222-222222222222';
  v_menu_a uuid;
  v_menu_b uuid;
  v_feedback_a uuid;
  v_ctx_a uuid;
  v_ctx_b uuid;
  v_fn_def text;
  v_req_a uuid := '33333333-3333-4333-8333-333333333333';
  v_cnt integer;
  v_bool boolean;
  v_txt text;
  v_denied boolean;
  v_rec record;
BEGIN
  -- --------------------------------------------------------------------------
  -- 1. Bootstrap two real auth.users and verify auth.users triggers fired
  -- --------------------------------------------------------------------------
  INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at
  ) VALUES
  (
    '00000000-0000-0000-0000-000000000000', v_user_a, 'authenticated', 'authenticated',
    'wp1-user-a@example.test', '$2a$10$abcdefghijklmnopqrstuv', now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{"avatar_url":"https://example.test/a.png"}'::jsonb, now(), now()
  ),
  (
    '00000000-0000-0000-0000-000000000000', v_user_b, 'authenticated', 'authenticated',
    'wp1-user-b@example.test', '$2a$10$abcdefghijklmnopqrstuv', now(),
    '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
  );

  SELECT count(*) INTO v_cnt FROM public.profiles WHERE user_id IN (v_user_a, v_user_b);
  IF v_cnt <> 2 THEN
    RAISE EXCEPTION 'FAIL: on_auth_user_created did not create 2 profiles (got %)', v_cnt;
  END IF;

  SELECT count(*) INTO v_cnt FROM public.subscriptions WHERE user_id IN (v_user_a, v_user_b);
  IF v_cnt <> 2 THEN
    RAISE EXCEPTION 'FAIL: on_auth_user_created_tier did not create 2 subscriptions (got %)', v_cnt;
  END IF;

  SELECT count(*) INTO v_cnt FROM public.usage_counters WHERE user_id IN (v_user_a, v_user_b);
  IF v_cnt <> 2 THEN
    RAISE EXCEPTION 'FAIL: on_auth_user_created_tier did not create 2 usage_counters (got %)', v_cnt;
  END IF;
  RAISE NOTICE 'PASS: auth.users bootstrap triggers created profiles, subscriptions, and usage_counters';

  -- --------------------------------------------------------------------------
  -- 2. Seed User A rows across user-scoped tables (as postgres/service_role)
  -- --------------------------------------------------------------------------
  INSERT INTO public.saved_menus (
    user_id, menu_name, carte_blanche_phrase, dining_date, diners,
    location, budget, currency, menu_data, input_data, status
  ) VALUES (
    v_user_a, 'User A Private Feast', 'Autumn Harvest', '2026-12-25', 4,
    'Paris', 200, 'USD',
    '{"title":"User A Private Feast","dishes":[{"name":"Duck Confit"}]}'::jsonb,
    '{"language":"en","location":"Paris"}'::jsonb,
    'saved'
  ) RETURNING id INTO v_menu_a;

  INSERT INTO public.saved_menus (
    user_id, menu_name, carte_blanche_phrase, dining_date, diners,
    location, budget, currency, menu_data, input_data, status
  ) VALUES (
    v_user_b, 'User B Private Feast', 'Winter Warmth', '2026-12-26', 2,
    'Lyon', 120, 'USD',
    '{"title":"User B Private Feast","dishes":[{"name":"Coq au Vin"}]}'::jsonb,
    '{"language":"en","location":"Lyon"}'::jsonb,
    'saved'
  ) RETURNING id INTO v_menu_b;

  INSERT INTO public.menu_recipes (menu_id, dish_index, recipe)
  VALUES (v_menu_a, 0, '{"ingredients":["duck leg","salt"],"steps":["cure","confit"]}'::jsonb);

  INSERT INTO public.feedback (user_id, user_email, category, message)
  VALUES (v_user_a, 'wp1-user-a@example.test', 'suggestion', 'Private feedback from A')
  RETURNING id INTO v_feedback_a;

  INSERT INTO public.menu_feedback (user_id, menu_id, rating, other_text)
  VALUES (v_user_a, v_menu_a, 'up', 'Great menu A');

  INSERT INTO public.payment_contexts (user_id, menu_id, intended_action, tier_selection, billing_cycle)
  VALUES (v_user_a, v_menu_a, 'upgrade', 'home_chef', 'monthly')
  RETURNING id INTO v_ctx_a;

  INSERT INTO public.payment_customers (user_id, provider, livemode, provider_customer_id)
  VALUES (v_user_a, 'paddle', false, 'ctm_wp1_test_a');

  INSERT INTO public.billing_subscriptions (
    user_id, provider, livemode, provider_subscription_id, tier, billing_cycle, status
  ) VALUES (
    v_user_a, 'paddle', false, 'sub_wp1_test_a', 'home_chef', 'monthly', 'active'
  );

  INSERT INTO public.payments (
    user_id, provider, livemode, kind, status, amount_cents, currency, menu_id, provider_session_id
  ) VALUES (
    v_user_a, 'paddle', false, 'menu_pass', 'paid', 499, 'USD', v_menu_a, 'txn_wp1_test_a'
  );

  INSERT INTO public.entitlements (user_id, type, menu_id, source)
  VALUES (v_user_a, 'menu_pass', v_menu_a, 'payment');

  INSERT INTO public.menu_purchases (user_id, menu_id, status, amount_cents, currency, provider_session_id)
  VALUES (v_user_a, v_menu_a, 'paid', 499, 'USD', 'cs_wp1_test_a');

  INSERT INTO public.generation_requests (request_id, user_id, input_hash, status)
  VALUES (v_req_a, v_user_a, 'hash_wp1_a', 'succeeded');

  INSERT INTO public.subscription_refunds (charge_id, user_id, stripe_subscription_id, amount_paid_cents, amount_refunded_cents, currency, refunded_at)
  VALUES ('ch_wp1_test_a', v_user_a, 'sub_legacy_wp1_a', 999, 999, 'USD', now());

  INSERT INTO public.user_roles (user_id, role)
  VALUES (v_user_a, 'moderator');

  INSERT INTO public.waitlist_signups (email, feature)
  VALUES ('wp1-waitlist@example.test', 'pdf_export');

  -- --------------------------------------------------------------------------
  -- 3. Verify Storage Buckets & Policies
  -- --------------------------------------------------------------------------
  SELECT count(*) INTO v_cnt FROM storage.buckets WHERE id = 'avatars' AND public = true;
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'FAIL: avatars public bucket missing'; END IF;

  SELECT count(*) INTO v_cnt FROM storage.buckets WHERE id = 'menu-exports' AND public = false;
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'FAIL: menu-exports private bucket missing'; END IF;

  SELECT count(*) INTO v_cnt FROM storage.buckets WHERE id = 'database_export_14_12_26';
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL: old database_export_14_12_26 bucket should not exist'; END IF;

  SELECT count(*) INTO v_cnt
    FROM pg_policies
   WHERE schemaname = 'storage' AND tablename = 'objects'
     AND policyname IN (
       'Users can delete their own avatar',
       'Users can list their own avatar folder',
       'Users can update their own avatar',
       'Users can upload their own avatar'
     );
  IF v_cnt <> 4 THEN RAISE EXCEPTION 'FAIL: expected 4 storage.objects avatar policies, got %', v_cnt; END IF;
  RAISE NOTICE 'PASS: storage buckets (avatars, menu-exports) and 4 avatar policies verified';

  -- --------------------------------------------------------------------------
  -- 4. Verify R4 metadata (option_policy_current view options & grants)
  -- --------------------------------------------------------------------------
  SELECT count(*) INTO v_cnt
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relname = 'option_policy_current'
     AND c.reloptions @> ARRAY['security_invoker=false', 'security_barrier=true'];
  IF v_cnt <> 1 THEN
    RAISE EXCEPTION 'FAIL (R4): option_policy_current missing security_invoker=false, security_barrier=true';
  END IF;

  IF NOT has_table_privilege('anon', 'public.option_policy_current', 'SELECT')
     OR has_table_privilege('anon', 'public.option_policy_current', 'INSERT')
     OR has_table_privilege('anon', 'public.option_policy_current', 'UPDATE')
     OR has_table_privilege('anon', 'public.option_policy_current', 'DELETE') THEN
    RAISE EXCEPTION 'FAIL (R4): anon privileges on option_policy_current must be SELECT-only';
  END IF;

  IF NOT has_table_privilege('authenticated', 'public.option_policy_current', 'SELECT')
     OR has_table_privilege('authenticated', 'public.option_policy_current', 'INSERT')
     OR has_table_privilege('authenticated', 'public.option_policy_current', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.option_policy_current', 'DELETE') THEN
    RAISE EXCEPTION 'FAIL (R4): authenticated privileges on option_policy_current must be SELECT-only';
  END IF;
  RAISE NOTICE 'PASS (R4): option_policy_current is security_barrier=true with SELECT-only grants for anon/authenticated';

  -- --------------------------------------------------------------------------
  -- 5. Verify R5 metadata (feedback & payment_contexts policies & grants)
  -- --------------------------------------------------------------------------
  SELECT count(*) INTO v_cnt
    FROM pg_policies
   WHERE schemaname = 'public'
     AND tablename IN ('feedback', 'payment_contexts')
     AND roles <> ARRAY['authenticated']::name[];
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL (R5): found % policies on feedback/payment_contexts not scoped exclusively to authenticated', v_cnt;
  END IF;

  IF has_table_privilege('anon', 'public.feedback', 'SELECT')
     OR has_table_privilege('anon', 'public.feedback', 'INSERT')
     OR has_table_privilege('anon', 'public.feedback', 'UPDATE')
     OR has_table_privilege('anon', 'public.feedback', 'DELETE')
     OR has_table_privilege('anon', 'public.payment_contexts', 'SELECT')
     OR has_table_privilege('anon', 'public.payment_contexts', 'INSERT')
     OR has_table_privilege('anon', 'public.payment_contexts', 'UPDATE')
     OR has_table_privilege('anon', 'public.payment_contexts', 'DELETE') THEN
    RAISE EXCEPTION 'FAIL (R5): anon still has privileges on feedback or payment_contexts';
  END IF;
  RAISE NOTICE 'PASS (R5): feedback & payment_contexts policies are authenticated-only and anon privileges revoked';

  -- 5b. Verify least-privilege metadata on 5 settings/admin tables
  FOR v_txt IN
    SELECT unnest(ARRAY[
      'public.app_settings',
      'public.app_settings_history',
      'public.menu_events',
      'public.option_catalog',
      'public.option_policy_versions'
    ])
  LOOP
    IF has_table_privilege('anon', v_txt, 'MAINTAIN')
       OR has_table_privilege('anon', v_txt, 'TRIGGER')
       OR has_table_privilege('anon', v_txt, 'REFERENCES')
       OR has_table_privilege('authenticated', v_txt, 'MAINTAIN')
       OR has_table_privilege('authenticated', v_txt, 'TRIGGER')
       OR has_table_privilege('authenticated', v_txt, 'REFERENCES') THEN
      RAISE EXCEPTION 'FAIL: % retains excess MAINTAIN/TRIGGER/REFERENCES privileges for anon/authenticated', v_txt;
    END IF;
    IF NOT has_table_privilege('authenticated', v_txt, 'SELECT') THEN
      RAISE EXCEPTION 'FAIL: authenticated missing SELECT on %', v_txt;
    END IF;
    IF v_txt = 'public.app_settings' THEN
      IF NOT has_table_privilege('anon', v_txt, 'SELECT') THEN
        RAISE EXCEPTION 'FAIL: anon missing SELECT on public.app_settings';
      END IF;
    ELSE
      IF has_table_privilege('anon', v_txt, 'SELECT') THEN
        RAISE EXCEPTION 'FAIL: anon still has SELECT on admin-only table %', v_txt;
      END IF;
    END IF;
  END LOOP;
  RAISE NOTICE 'PASS: 5 settings/admin tables tightened (MAINTAIN/TRIGGER/REFERENCES removed; anon SELECT on app_settings only)';

  -- 5c. Verify M1: cron_invoke_edge_function has 60s timeout, SECURITY DEFINER, empty search_path, and postgres-only EXECUTE
  SELECT pg_catalog.pg_get_functiondef('public.cron_invoke_edge_function(text, jsonb, text)'::regprocedure)
    INTO v_fn_def;
  IF v_fn_def IS NULL OR v_fn_def NOT LIKE '%timeout_milliseconds := 60000%' THEN
    RAISE EXCEPTION 'FAIL (M1): cron_invoke_edge_function source missing timeout_milliseconds := 60000';
  END IF;
  IF v_fn_def NOT LIKE '%SECURITY DEFINER%' OR v_fn_def NOT LIKE '%SET search_path TO ''''%' THEN
    RAISE EXCEPTION 'FAIL (M1): cron_invoke_edge_function missing SECURITY DEFINER or empty search_path';
  END IF;
  IF has_function_privilege('public', 'public.cron_invoke_edge_function(text, jsonb, text)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.cron_invoke_edge_function(text, jsonb, text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.cron_invoke_edge_function(text, jsonb, text)', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.cron_invoke_edge_function(text, jsonb, text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'FAIL (M1): cron_invoke_edge_function must not grant EXECUTE to PUBLIC/anon/authenticated/service_role';
  END IF;
  RAISE NOTICE 'PASS (M1): cron_invoke_edge_function has timeout_milliseconds := 60000, SECURITY DEFINER, empty search_path, and postgres-only EXECUTE';

  -- --------------------------------------------------------------------------
  -- 6. Verify R10 (sandbox enforcement & live route fails closed)
  -- --------------------------------------------------------------------------
  SELECT count(*) INTO v_cnt FROM public.payment_providers WHERE mode <> 'sandbox';
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL (R10): non-sandbox payment_providers present'; END IF;

  SELECT count(*) INTO v_cnt FROM public.catalog_prices WHERE livemode = true;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL (R10): livemode=true catalog_prices present'; END IF;

  SELECT * INTO v_rec FROM public.resolve_checkout_route(v_user_a, 'menu_pass', 'one_time', 'any', 'USD', false);
  IF v_rec.provider <> 'paddle' OR v_rec.provider_price_id <> 'pri_01m6jmyx4dzt8jm95ddzf49ete' THEN
    RAISE EXCEPTION 'FAIL (R10): expected Paddle sandbox menu_pass price, got % / %', v_rec.provider, v_rec.provider_price_id;
  END IF;

  v_denied := false;
  BEGIN
    PERFORM * FROM public.resolve_checkout_route(v_user_a, 'menu_pass', 'one_time', 'any', 'USD', true);
  EXCEPTION WHEN no_data_found THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (R10): resolve_checkout_route with p_livemode=true must fail closed';
  END IF;
  RAISE NOTICE 'PASS (R10): sandbox checkout route resolves Paddle sandbox price and livemode=true fails closed';

  -- --------------------------------------------------------------------------
  -- 7. Test as ANON role (no user data readable; public settings/policy OK; R1/R4/R5 denied)
  -- --------------------------------------------------------------------------
  SET LOCAL ROLE anon;
  PERFORM set_config('request.jwt.claims', '{}', true);

  -- Public reads allowed
  SELECT count(*) INTO v_cnt FROM public.app_settings;
  IF v_cnt = 0 THEN RAISE EXCEPTION 'FAIL (R9): anon could not read public app_settings'; END IF;
  SELECT count(*) INTO v_cnt FROM public.app_settings WHERE NOT is_public;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL: anon read % non-public app_settings rows', v_cnt; END IF;

  SELECT count(*) INTO v_cnt FROM public.option_policy_current;
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'FAIL (R4/R9): anon expected 1 row from option_policy_current, got %', v_cnt; END IF;

  SELECT count(*) INTO v_cnt FROM public.get_public_catalog('USD', false);
  IF v_cnt <> 5 THEN RAISE EXCEPTION 'FAIL (R9/R10): anon expected 5 sandbox catalog items, got %', v_cnt; END IF;

  -- saved_menus returns 0 rows for anon (explicit SELECT grant with owner RLS)
  SELECT count(*) INTO v_cnt FROM public.saved_menus;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL: anon read % saved_menus', v_cnt; END IF;

  -- waitlist_signups allows anon INSERT with valid email (but no SELECT/TRUNCATE)
  INSERT INTO public.waitlist_signups (email, feature)
  VALUES ('anon-waitlist@example.test', 'pdf_export');

  -- Direct permission denied checks for anon (R4, R5, excess anon revocations, TRUNCATE, setval)
  FOR v_txt IN
    SELECT unnest(ARRAY[
      'SELECT 1 FROM public.feedback',
      'INSERT INTO public.feedback(user_id,user_email,category,message) VALUES (''11111111-1111-4111-8111-111111111111'',''x@test'',''bug'',''nope'')',
      'SELECT 1 FROM public.payment_contexts',
      'INSERT INTO public.payment_contexts(user_id,intended_action) VALUES (''11111111-1111-4111-8111-111111111111'',''upgrade'')',
      'SELECT 1 FROM public.profiles',
      'SELECT 1 FROM public.subscriptions',
      'SELECT 1 FROM public.usage_counters',
      'SELECT 1 FROM public.generation_requests',
      'SELECT 1 FROM public.menu_purchases',
      'SELECT 1 FROM public.menu_feedback',
      'SELECT 1 FROM public.rate_limit_windows',
      'SELECT 1 FROM public.user_roles',
      'SELECT 1 FROM public.waitlist_signups',
      'TRUNCATE public.profiles CASCADE',
      'TRUNCATE public.menu_purchases CASCADE',
      'TRUNCATE public.generation_requests CASCADE',
      'TRUNCATE public.waitlist_signups CASCADE',
      'SELECT setval(''public.app_settings_history_id_seq'', 99999)',
      'SELECT setval(''public.option_policy_versions_version_seq'', 99999)',
      'SELECT 1 FROM public.app_settings_history',
      'SELECT 1 FROM public.menu_events',
      'SELECT 1 FROM public.option_catalog',
      'SELECT 1 FROM public.option_policy_versions',
      'SELECT 1 FROM public.menu_recipes',
      'SELECT 1 FROM public.payments',
      'SELECT 1 FROM public.billing_subscriptions',
      'SELECT 1 FROM public.entitlements',
      'SELECT 1 FROM public.payment_customers',
      'SELECT 1 FROM public.subscription_refunds',
      'SELECT 1 FROM public.catalog_prices',
      'SELECT 1 FROM public.payment_events',
      'SELECT 1 FROM public.export_cleanup_codes'
    ])
  LOOP
    v_denied := false;
    BEGIN
      EXECUTE v_txt;
    EXCEPTION WHEN insufficient_privilege THEN
      v_denied := true;
    END;
    IF NOT v_denied THEN
      RAISE EXCEPTION 'FAIL: anon was NOT denied insufficient_privilege for: %', v_txt;
    END IF;
  END LOOP;

  -- R1: anon cannot execute set_menu_unshared
  v_denied := false;
  BEGIN
    PERFORM public.set_menu_unshared(v_menu_a);
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (R1): anon was allowed to execute set_menu_unshared';
  END IF;

  RESET ROLE;
  RAISE NOTICE 'PASS: anon role isolation verified across all user/protected tables, R1, R4, R5, R9';

  -- --------------------------------------------------------------------------
  -- 8. Test as USER A (owner): own CRUD works; R1 share/unshare works; menu_recipes denied
  -- --------------------------------------------------------------------------
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);

  -- Owner sees own rows
  SELECT count(*) INTO v_cnt FROM public.profiles;
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'FAIL: User A expected 1 profile, got %', v_cnt; END IF;
  SELECT count(*) INTO v_cnt FROM public.saved_menus;
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'FAIL: User A expected 1 saved_menu, got %', v_cnt; END IF;
  SELECT count(*) INTO v_cnt FROM public.feedback;
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'FAIL (R5): User A expected 1 feedback, got %', v_cnt; END IF;
  SELECT count(*) INTO v_cnt FROM public.payment_contexts;
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'FAIL (R5): User A expected 1 payment_context, got %', v_cnt; END IF;
  SELECT count(*) INTO v_cnt FROM public.payments;
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'FAIL: User A expected 1 payment, got %', v_cnt; END IF;
  SELECT count(*) INTO v_cnt FROM public.billing_subscriptions;
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'FAIL: User A expected 1 billing_subscription, got %', v_cnt; END IF;
  SELECT count(*) INTO v_cnt FROM public.entitlements;
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'FAIL: User A expected 1 entitlement, got %', v_cnt; END IF;

  -- Owner can read option_policy_current (R4), CANNOT read option_policy_versions or option_catalog (non-admin)
  SELECT count(*) INTO v_cnt FROM public.option_policy_current;
  IF v_cnt <> 1 THEN RAISE EXCEPTION 'FAIL (R4): User A expected 1 option_policy_current row, got %', v_cnt; END IF;
  SELECT count(*) INTO v_cnt FROM public.option_policy_versions;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL (R4): non-admin User A read % option_policy_versions rows', v_cnt; END IF;
  SELECT count(*) INTO v_cnt FROM public.option_catalog;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL (R4): non-admin User A read % option_catalog rows', v_cnt; END IF;

  -- Owner CANNOT read menu_recipes directly (service-role only paywall boundary)
  v_denied := false;
  BEGIN
    PERFORM 1 FROM public.menu_recipes;
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL: authenticated owner was NOT denied direct access to menu_recipes';
  END IF;

  -- Owner can update own payment_contexts; direct feedback writes are denied (service-only via submit-feedback)
  UPDATE public.payment_contexts SET used_at = now() WHERE id = v_ctx_a;
  FOR v_txt IN
    SELECT unnest(ARRAY[
      format('INSERT INTO public.feedback(user_id,user_email,category,message) VALUES (%L,''a@test'',''bug'',''direct'')', v_user_a),
      format('UPDATE public.feedback SET message = ''Updated by A'' WHERE id = %L', v_feedback_a),
      format('DELETE FROM public.feedback WHERE id = %L', v_feedback_a)
    ])
  LOOP
    v_denied := false;
    BEGIN
      EXECUTE v_txt;
    EXCEPTION WHEN insufficient_privilege THEN
      v_denied := true;
    END;
    IF NOT v_denied THEN
      RAISE EXCEPTION 'FAIL: authenticated owner was NOT denied direct write on public.feedback: %', v_txt;
    END IF;
  END LOOP;

  -- Column-level grants on saved_menus (R9): owner can rename menu_name, cannot mutate menu_data
  UPDATE public.saved_menus SET menu_name = 'User A Renamed Feast' WHERE id = v_menu_a;
  v_denied := false;
  BEGIN
    UPDATE public.saved_menus SET menu_data = '{}'::jsonb WHERE id = v_menu_a;
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (R9): authenticated owner was allowed to update saved_menus.menu_data directly';
  END IF;

  -- R1: Owner can share and unshare their own saved menu
  SELECT public.set_menu_shared(v_menu_a) INTO v_bool;
  IF NOT v_bool THEN RAISE EXCEPTION 'FAIL (R1): set_menu_shared did not return true'; END IF;
  SELECT is_shared INTO v_bool FROM public.saved_menus WHERE id = v_menu_a;
  IF NOT v_bool THEN RAISE EXCEPTION 'FAIL (R1): saved_menus.is_shared was not set to true'; END IF;

  SELECT public.set_menu_unshared(v_menu_a) INTO v_bool;
  IF NOT v_bool THEN RAISE EXCEPTION 'FAIL (R1): set_menu_unshared did not return true'; END IF;
  SELECT is_shared INTO v_bool FROM public.saved_menus WHERE id = v_menu_a;
  IF v_bool THEN RAISE EXCEPTION 'FAIL (R1): saved_menus.is_shared was not reset to false'; END IF;

  -- Least-privilege negative assertions for authenticated (with valid JWT sub):
  --   - CANNOT TRUNCATE any of the 9 hardened tables
  --   - CANNOT call setval() on app_settings_history_id_seq or option_policy_versions_version_seq
  --   - CANNOT INSERT/UPDATE/DELETE on rate_limit_windows, user_roles, menu_purchases,
  --     subscriptions, usage_counters, or generation_requests (nor SELECT rate_limit_windows)
  --   - CANNOT INSERT/DELETE on profiles or SELECT/UPDATE/DELETE on waitlist_signups
  FOR v_txt IN
    SELECT unnest(ARRAY[
      'TRUNCATE public.generation_requests CASCADE',
      'TRUNCATE public.menu_feedback CASCADE',
      'TRUNCATE public.menu_purchases CASCADE',
      'TRUNCATE public.profiles CASCADE',
      'TRUNCATE public.rate_limit_windows CASCADE',
      'TRUNCATE public.subscriptions CASCADE',
      'TRUNCATE public.usage_counters CASCADE',
      'TRUNCATE public.user_roles CASCADE',
      'TRUNCATE public.waitlist_signups CASCADE',
      'SELECT setval(''public.app_settings_history_id_seq'', 99999)',
      'SELECT setval(''public.option_policy_versions_version_seq'', 99999)',
      'SELECT 1 FROM public.rate_limit_windows',
      'INSERT INTO public.rate_limit_windows(key, window_start, count) VALUES (''wp1_forged'', now(), 1)',
      'UPDATE public.rate_limit_windows SET count = 0',
      'DELETE FROM public.rate_limit_windows',
      'INSERT INTO public.user_roles(user_id, role) VALUES (''11111111-1111-4111-8111-111111111111'', ''admin'')',
      'UPDATE public.user_roles SET role = ''admin''',
      'DELETE FROM public.user_roles',
      'INSERT INTO public.menu_purchases(user_id, provider_session_id, status, amount_cents, currency) VALUES (''11111111-1111-4111-8111-111111111111'', ''cs_wp1_forged'', ''paid'', 499, ''USD'')',
      'UPDATE public.menu_purchases SET status = ''paid''',
      'DELETE FROM public.menu_purchases',
      'INSERT INTO public.subscriptions(user_id, tier, status) VALUES (''11111111-1111-4111-8111-111111111111'', ''pro_host'', ''active'')',
      'UPDATE public.subscriptions SET tier = ''pro_host''',
      'DELETE FROM public.subscriptions',
      'INSERT INTO public.usage_counters(user_id, weekly_menus) VALUES (''11111111-1111-4111-8111-111111111111'', 0)',
      'UPDATE public.usage_counters SET weekly_menus = 0',
      'DELETE FROM public.usage_counters',
      'INSERT INTO public.generation_requests(request_id, user_id, input_hash, status) VALUES (''44444444-4444-4444-8444-444444444444'', ''11111111-1111-4111-8111-111111111111'', ''forged'', ''pending'')',
      'UPDATE public.generation_requests SET status = ''failed''',
      'DELETE FROM public.generation_requests',
      'INSERT INTO public.profiles(user_id, email) VALUES (''11111111-1111-4111-8111-111111111111'', ''forged@example.test'')',
      'DELETE FROM public.profiles',
      'SELECT 1 FROM public.waitlist_signups',
      'UPDATE public.waitlist_signups SET feature = ''hacked''',
      'DELETE FROM public.waitlist_signups'
    ])
  LOOP
    v_denied := false;
    BEGIN
      EXECUTE v_txt;
    EXCEPTION WHEN insufficient_privilege THEN
      v_denied := true;
    END;
    IF NOT v_denied THEN
      RAISE EXCEPTION 'FAIL: authenticated was NOT denied insufficient_privilege for: %', v_txt;
    END IF;
  END LOOP;

  -- Positive least-privilege checks: authenticated can still UPDATE own profile, INSERT waitlist, CRUD own menu_feedback, and create own payment_contexts (with NULL or owned menu_id)
  UPDATE public.profiles SET display_name = 'User A Updated' WHERE user_id = v_user_a;
  INSERT INTO public.waitlist_signups (email, feature) VALUES ('auth-waitlist@example.test', 'pdf_export');
  UPDATE public.menu_feedback SET other_text = 'Updated menu feedback A' WHERE user_id = v_user_a;
  INSERT INTO public.payment_contexts (user_id, menu_id, intended_action, tier_selection, billing_cycle)
  VALUES (v_user_a, NULL, 'upgrade', 'home_chef', 'monthly');
  INSERT INTO public.payment_contexts (user_id, menu_id, intended_action)
  VALUES (v_user_a, v_menu_a, 'view_recipe');

  RESET ROLE;
  RAISE NOTICE 'PASS: User A owner access, R1 share/unshare, R4 policy view, R5 CRUD, menu_recipes isolation, and authenticated least-privilege hardening verified';

  -- --------------------------------------------------------------------------
  -- 9. Test as USER B (second authenticated user): CANNOT read/mutate User A's rows
  -- --------------------------------------------------------------------------
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_b::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);

  SELECT count(*) INTO v_cnt FROM public.profiles WHERE user_id = v_user_a;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL: User B read User A profile'; END IF;
  SELECT count(*) INTO v_cnt FROM public.saved_menus WHERE user_id = v_user_a;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL: User B read User A saved_menus'; END IF;
  SELECT count(*) INTO v_cnt FROM public.subscriptions WHERE user_id = v_user_a;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL: User B read User A subscriptions'; END IF;
  SELECT count(*) INTO v_cnt FROM public.billing_subscriptions WHERE user_id = v_user_a;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL: User B read User A billing_subscriptions'; END IF;
  SELECT count(*) INTO v_cnt FROM public.payments WHERE user_id = v_user_a;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL: User B read User A payments'; END IF;
  SELECT count(*) INTO v_cnt FROM public.entitlements WHERE user_id = v_user_a;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL: User B read User A entitlements'; END IF;
  SELECT count(*) INTO v_cnt FROM public.menu_purchases WHERE user_id = v_user_a;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL: User B read User A menu_purchases'; END IF;
  SELECT count(*) INTO v_cnt FROM public.usage_counters WHERE user_id = v_user_a;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL: User B read User A usage_counters'; END IF;
  SELECT count(*) INTO v_cnt FROM public.generation_requests WHERE user_id = v_user_a;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL: User B read User A generation_requests'; END IF;
  SELECT count(*) INTO v_cnt FROM public.feedback WHERE user_id = v_user_a;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL (R5): User B read User A feedback'; END IF;
  SELECT count(*) INTO v_cnt FROM public.menu_feedback WHERE user_id = v_user_a;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL: User B read User A menu_feedback'; END IF;
  SELECT count(*) INTO v_cnt FROM public.payment_contexts WHERE user_id = v_user_a;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL (R5): User B read User A payment_contexts'; END IF;
  SELECT count(*) INTO v_cnt FROM public.payment_customers WHERE user_id = v_user_a;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL: User B read User A payment_customers'; END IF;
  SELECT count(*) INTO v_cnt FROM public.subscription_refunds WHERE user_id = v_user_a;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL: User B read User A subscription_refunds'; END IF;
  SELECT count(*) INTO v_cnt FROM public.user_roles WHERE user_id = v_user_a;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL: User B read User A user_roles'; END IF;

  -- User B cannot mutate User A's feedback (denied by privilege) or payment_contexts
  v_denied := false;
  BEGIN
    UPDATE public.feedback SET message = 'Hacked by B' WHERE id = v_feedback_a;
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (R5): User B was NOT denied UPDATE on public.feedback';
  END IF;

  DELETE FROM public.payment_contexts WHERE id = v_ctx_a;
  GET DIAGNOSTICS v_cnt = ROW_COUNT;
  IF v_cnt <> 0 THEN RAISE EXCEPTION 'FAIL (R5): User B deleted User A payment_context'; END IF;

  -- R1: User B cannot unshare User A's menu
  v_denied := false;
  BEGIN
    PERFORM public.set_menu_unshared(v_menu_a);
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (R1): User B was NOT denied set_menu_unshared on User A menu';
  END IF;

  -- M1: User B cannot INSERT payment_contexts or menu_feedback referencing User A's menu_id
  v_denied := false;
  BEGIN
    INSERT INTO public.payment_contexts (user_id, menu_id, intended_action)
    VALUES (v_user_b, v_menu_a, 'view_recipe');
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (M1): User B was allowed to INSERT payment_contexts referencing User A menu_id';
  END IF;

  v_denied := false;
  BEGIN
    INSERT INTO public.menu_feedback (user_id, menu_id, rating, other_text)
    VALUES (v_user_b, v_menu_a, 'down', 'Cross-user feedback attempt');
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (M1): User B was allowed to INSERT menu_feedback referencing User A menu_id';
  END IF;

  -- M1: User B can INSERT own subscription payment_context (menu_id IS NULL) and own menu_feedback,
  --     but CANNOT UPDATE either row to reference User A's menu_id
  INSERT INTO public.payment_contexts (user_id, menu_id, intended_action, tier_selection, billing_cycle)
  VALUES (v_user_b, NULL, 'upgrade', 'pro_host', 'annual')
  RETURNING id INTO v_ctx_b;

  v_denied := false;
  BEGIN
    UPDATE public.payment_contexts SET menu_id = v_menu_a WHERE id = v_ctx_b;
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (M1): User B was allowed to UPDATE payment_contexts.menu_id to User A menu_id';
  END IF;

  INSERT INTO public.menu_feedback (user_id, menu_id, rating, other_text)
  VALUES (v_user_b, v_menu_b, 'up', 'User B own feedback');

  v_denied := false;
  BEGIN
    UPDATE public.menu_feedback SET menu_id = v_menu_a WHERE user_id = v_user_b AND menu_id = v_menu_b;
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL (M1): User B was allowed to UPDATE menu_feedback.menu_id to User A menu_id';
  END IF;

  RESET ROLE;
  RAISE NOTICE 'PASS: User B cross-user isolation verified across all 15 user-scoped tables, R1 set_menu_unshared, and M1 payment_contexts/menu_feedback ownership checks';
END $$;

ROLLBACK;

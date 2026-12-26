-- ## Modification Guide
-- Run only against disposable replay; all fixtures and mutations roll back.
-- Verifies column-level UPDATE least privilege and RLS on public.profiles:
--   - authenticated has no table-level UPDATE grant on public.profiles
--   - authenticated can UPDATE only (display_name, avatar_url, dietary_preferences, cooking_methods)
--   - direct UPDATEs to server-owned columns (email, subscription_end_notice_dismissed,
--     waitlist_*, created_at, updated_at, id, user_id) fail with insufficient_privilege (42501)
--   - UPDATE RLS policy is scoped TO authenticated with explicit WITH CHECK (auth.uid() = user_id)
--   - dismiss_subscription_end_notice RPC still updates subscription_end_notice_dismissed
--   - cross-user updates and anon updates are denied
\set ON_ERROR_STOP 1
BEGIN;
CREATE SCHEMA t;
CREATE FUNCTION t.ok(cond boolean, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', label; END IF; RAISE NOTICE 'PASS: %', label; END $$;
GRANT USAGE ON SCHEMA t TO PUBLIC;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA t TO PUBLIC;

-- 1. Privilege metadata assertions
SELECT t.ok(NOT has_table_privilege('authenticated', 'public.profiles', 'UPDATE'),
  'authenticated has no table-level UPDATE grant on public.profiles');
SELECT t.ok(NOT has_table_privilege('anon', 'public.profiles', 'UPDATE'),
  'anon has no table-level UPDATE grant on public.profiles');
SELECT t.ok(NOT has_table_privilege('public', 'public.profiles', 'UPDATE'),
  'PUBLIC has no table-level UPDATE grant on public.profiles');
SELECT t.ok(has_table_privilege('authenticated', 'public.profiles', 'SELECT'),
  'authenticated retains SELECT on public.profiles');
SELECT t.ok(has_table_privilege('service_role', 'public.profiles', 'UPDATE'),
  'service_role retains UPDATE on public.profiles');

SELECT t.ok(has_column_privilege('authenticated', 'public.profiles', col, 'UPDATE'),
  'authenticated has column-level UPDATE on public.profiles.' || col)
  FROM unnest(ARRAY['display_name', 'avatar_url', 'dietary_preferences', 'cooking_methods']) AS col;

SELECT t.ok(NOT has_column_privilege('authenticated', 'public.profiles', col, 'UPDATE'),
  'authenticated lacks column-level UPDATE on server-owned public.profiles.' || col)
  FROM unnest(ARRAY[
    'id', 'user_id', 'email', 'created_at', 'updated_at',
    'waitlist_status', 'waitlist_intent', 'first_waitlist_submitted_at',
    'subscription_end_notice_dismissed'
  ]) AS col;

-- 2. RLS UPDATE policy assertions
SELECT t.ok(
  EXISTS (
    SELECT 1
      FROM pg_policies
     WHERE schemaname = 'public'
       AND tablename = 'profiles'
       AND policyname = 'Users can update their own profile'
       AND cmd = 'UPDATE'
       AND roles = ARRAY['authenticated']::name[]
       AND qual IS NOT NULL
       AND with_check IS NOT NULL
  ),
  'profiles UPDATE policy is scoped TO authenticated with explicit USING and WITH CHECK'
);

-- 3. Runtime behavior assertions
\set u1 '''c0000000-0000-4000-8000-000000000001'''
\set u2 '''c0000000-0000-4000-8000-000000000002'''

INSERT INTO auth.users (id, email) VALUES
  (:u1, 'profiles-u1@example.test'),
  (:u2, 'profiles-u2@example.test');

DO $$
DECLARE
  v_u1 uuid := 'c0000000-0000-4000-8000-000000000001';
  v_u2 uuid := 'c0000000-0000-4000-8000-000000000002';
  v_stmt text;
  v_denied boolean;
  v_cnt integer;
  v_updated_at_before timestamptz;
  v_updated_at_after timestamptz;
  v_dismissed text;
BEGIN
  ALTER TABLE public.profiles DISABLE TRIGGER update_profiles_updated_at;
  UPDATE public.profiles
     SET updated_at = now() - interval '1 hour'
   WHERE user_id = v_u1
   RETURNING updated_at INTO v_updated_at_before;
  ALTER TABLE public.profiles ENABLE TRIGGER update_profiles_updated_at;

  -- Authenticated user 1
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_u1::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_u1::text, true);

  -- Direct updates to server-owned columns must fail with insufficient_privilege (42501)
  FOREACH v_stmt IN ARRAY ARRAY[
    format('UPDATE public.profiles SET email = %L WHERE user_id = %L', 'spoofed@example.test', v_u1),
    format('UPDATE public.profiles SET subscription_end_notice_dismissed = %L WHERE user_id = %L', 'bypass-key', v_u1),
    format('UPDATE public.profiles SET waitlist_status = %L WHERE user_id = %L', 'approved', v_u1),
    format('UPDATE public.profiles SET waitlist_intent = ARRAY[%L] WHERE user_id = %L', 'pro_host', v_u1),
    format('UPDATE public.profiles SET first_waitlist_submitted_at = now() WHERE user_id = %L', v_u1),
    format('UPDATE public.profiles SET created_at = now() - interval ''1 year'' WHERE user_id = %L', v_u1),
    format('UPDATE public.profiles SET updated_at = now() - interval ''1 year'' WHERE user_id = %L', v_u1),
    format('UPDATE public.profiles SET id = gen_random_uuid() WHERE user_id = %L', v_u1),
    format('UPDATE public.profiles SET user_id = %L WHERE user_id = %L', v_u2, v_u1),
    format('UPDATE public.profiles SET display_name = %L, email = %L WHERE user_id = %L', 'Valid', 'spoofed@example.test', v_u1)
  ]
  LOOP
    v_denied := false;
    BEGIN
      EXECUTE v_stmt;
    EXCEPTION WHEN insufficient_privilege THEN
      v_denied := true;
    END;
    IF NOT v_denied THEN
      RAISE EXCEPTION 'FAIL: authenticated was NOT denied insufficient_privilege for: %', v_stmt;
    END IF;
  END LOOP;
  RAISE NOTICE 'PASS: direct UPDATE to all server-owned profile columns rejected with permission denied';

  -- Allowed user-editable columns succeed (including BEFORE UPDATE trigger updating updated_at)
  UPDATE public.profiles
     SET display_name = 'Chef Alice',
         avatar_url = 'https://example.test/avatars/c0000000-0000-4000-8000-000000000001/avatar.webp',
         dietary_preferences = '{"allergens":["peanuts"],"restrictions":["vegetarian"],"accordionExpanded":true}'::jsonb,
         cooking_methods = '{"selected":["oven"],"custom":[],"accordionExpanded":false}'::jsonb
   WHERE user_id = v_u1;
  GET DIAGNOSTICS v_cnt = ROW_COUNT;
  IF v_cnt <> 1 THEN
    RAISE EXCEPTION 'FAIL: expected 1 updated row for allowed profile columns, got %', v_cnt;
  END IF;

  SELECT updated_at INTO v_updated_at_after FROM public.profiles WHERE user_id = v_u1;
  IF v_updated_at_after <= v_updated_at_before THEN
    RAISE EXCEPTION 'FAIL: update_profiles_updated_at trigger did not advance updated_at';
  END IF;
  RAISE NOTICE 'PASS: allowed profile/avatar/preference/cooking_methods updates succeed and advance updated_at';

  -- Owner RPC dismissal still succeeds
  IF NOT public.dismiss_subscription_end_notice('sub_end_2026_12') THEN
    RAISE EXCEPTION 'FAIL: dismiss_subscription_end_notice returned false';
  END IF;
  SELECT subscription_end_notice_dismissed INTO v_dismissed FROM public.profiles WHERE user_id = v_u1;
  IF v_dismissed <> 'sub_end_2026_12' THEN
    RAISE EXCEPTION 'FAIL: dismiss_subscription_end_notice did not persist key (got %)', v_dismissed;
  END IF;
  RAISE NOTICE 'PASS: dismiss_subscription_end_notice RPC still updates subscription_end_notice_dismissed';

  -- Cross-user update on allowed columns affects 0 rows
  UPDATE public.profiles SET display_name = 'Hijacked' WHERE user_id = v_u2;
  GET DIAGNOSTICS v_cnt = ROW_COUNT;
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL: u1 updated u2 profile (row_count=%)', v_cnt;
  END IF;
  RAISE NOTICE 'PASS: cross-user UPDATE on public.profiles affects 0 rows';

  -- Anon update is denied with insufficient_privilege
  RESET ROLE;
  SET LOCAL ROLE anon;
  PERFORM set_config('request.jwt.claims', '{}', true);
  PERFORM set_config('request.jwt.claim.sub', '', true);
  v_denied := false;
  BEGIN
    UPDATE public.profiles SET display_name = 'Anon' WHERE user_id = v_u1;
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL: anon was NOT denied UPDATE on public.profiles';
  END IF;
  RESET ROLE;
  RAISE NOTICE 'PASS: anon UPDATE on public.profiles rejected with permission denied';
END $$;

ROLLBACK;

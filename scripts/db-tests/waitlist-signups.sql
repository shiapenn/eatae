-- ## Modification Guide: waitlist_signups direct-write revocation and length constraints; disposable fixtures, rollback only.
BEGIN;
INSERT INTO auth.users(id, email, email_confirmed_at) VALUES
  ('00000000-0000-0000-0000-0000000000f1', 'waitlist-auth@example.test', now());

DO $$
DECLARE
  v_user uuid := '00000000-0000-0000-0000-0000000000f1';
  v_denied boolean;
  v_cnt integer;
  v_priv text;
  v_anon_writes text;
BEGIN
  -- 1. anon and authenticated must have zero privileges on public.waitlist_signups
  FOREACH v_priv IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'] LOOP
    IF has_table_privilege('anon', 'public.waitlist_signups', v_priv) THEN
      RAISE EXCEPTION 'FAIL: anon unexpectedly has % privilege on public.waitlist_signups', v_priv;
    END IF;
    IF has_table_privilege('authenticated', 'public.waitlist_signups', v_priv) THEN
      RAISE EXCEPTION 'FAIL: authenticated unexpectedly has % privilege on public.waitlist_signups', v_priv;
    END IF;
  END LOOP;
  IF NOT has_table_privilege('service_role', 'public.waitlist_signups', 'INSERT') THEN
    RAISE EXCEPTION 'FAIL: service_role must retain INSERT privilege on public.waitlist_signups';
  END IF;
  RAISE NOTICE 'PASS: public.waitlist_signups table grants restricted to service_role';

  -- 2. Defense-in-depth: anon must have zero write privileges on any public table
  SELECT string_agg(table_name || ':' || privilege_type, ', ' ORDER BY table_name, privilege_type)
  INTO v_anon_writes
  FROM information_schema.role_table_grants
  WHERE grantee = 'anon'
    AND table_schema = 'public'
    AND privilege_type IN ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE');
  IF v_anon_writes IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL: anon has write privileges on public tables: %', v_anon_writes;
  END IF;
  RAISE NOTICE 'PASS: anon has zero write privileges across all public tables';

  -- 3. Open client INSERT RLS policy must be dropped and no permissive INSERT policy may exist
  SELECT count(*) INTO v_cnt
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename = 'waitlist_signups'
    AND policyname = 'Anyone can sign up for waitlist with valid email';
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL: open waitlist_signups INSERT policy still exists';
  END IF;

  SELECT count(*) INTO v_cnt
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename = 'waitlist_signups'
    AND cmd IN ('INSERT', 'ALL')
    AND coalesce(lower(btrim(with_check)), '') NOT IN ('false', '(false)');
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL: permissive waitlist_signups INSERT policy found (% rows)', v_cnt;
  END IF;
  RAISE NOTICE 'PASS: public.waitlist_signups has no permissive INSERT RLS policy';

  -- 4. Direct INSERT as anon must fail with insufficient_privilege
  SET LOCAL ROLE anon;
  v_denied := false;
  BEGIN
    INSERT INTO public.waitlist_signups (email, feature)
    VALUES ('anon-blocked@example.test', 'pdf_export');
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  RESET ROLE;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL: anon was allowed to INSERT into public.waitlist_signups';
  END IF;
  RAISE NOTICE 'PASS: anon direct INSERT into public.waitlist_signups fails';

  -- 5. Direct INSERT as authenticated must fail with insufficient_privilege
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user::text, true);
  v_denied := false;
  BEGIN
    INSERT INTO public.waitlist_signups (email, feature)
    VALUES ('auth-blocked@example.test', 'pdf_export');
  EXCEPTION WHEN insufficient_privilege THEN
    v_denied := true;
  END;
  RESET ROLE;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL: authenticated was allowed to INSERT into public.waitlist_signups';
  END IF;
  RAISE NOTICE 'PASS: authenticated direct INSERT into public.waitlist_signups fails';

  -- 6. service_role can still insert valid rows (nullable and non-null source_page)
  SET LOCAL ROLE service_role;
  INSERT INTO public.waitlist_signups (email, feature, source_page)
  VALUES ('valid-null-source@example.test', 'pdf_export', NULL);
  INSERT INTO public.waitlist_signups (email, feature, source_page)
  VALUES ('valid-with-source@example.test', repeat('f', 100), '/' || repeat('p', 499));

  -- 7. Length CHECK constraints reject blank and oversized values even for service_role
  v_denied := false;
  BEGIN
    INSERT INTO public.waitlist_signups (email, feature)
    VALUES (repeat('a', 245) || '@example.test', 'pdf_export');
  EXCEPTION WHEN check_violation THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL: waitlist_signups accepted email > 254 chars';
  END IF;

  v_denied := false;
  BEGIN
    INSERT INTO public.waitlist_signups (email, feature)
    VALUES ('   ', 'pdf_export');
  EXCEPTION WHEN check_violation THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL: waitlist_signups accepted blank email';
  END IF;

  v_denied := false;
  BEGIN
    INSERT INTO public.waitlist_signups (email, feature)
    VALUES ('long-feature@example.test', repeat('f', 101));
  EXCEPTION WHEN check_violation THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL: waitlist_signups accepted feature > 100 chars';
  END IF;

  v_denied := false;
  BEGIN
    INSERT INTO public.waitlist_signups (email, feature)
    VALUES ('blank-feature@example.test', '   ');
  EXCEPTION WHEN check_violation THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL: waitlist_signups accepted blank feature';
  END IF;

  v_denied := false;
  BEGIN
    INSERT INTO public.waitlist_signups (email, feature, source_page)
    VALUES ('long-source@example.test', 'pdf_export', '/' || repeat('p', 500));
  EXCEPTION WHEN check_violation THEN
    v_denied := true;
  END;
  IF NOT v_denied THEN
    RAISE EXCEPTION 'FAIL: waitlist_signups accepted source_page > 500 chars';
  END IF;
  RESET ROLE;
  RAISE NOTICE 'PASS: service_role writes obey email, feature, and source_page length CHECK constraints';
END $$;
ROLLBACK;

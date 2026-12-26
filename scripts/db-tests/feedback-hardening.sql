-- ## Modification Guide: public.feedback service-only writes, text-length CHECK bounds, and feedback rate limit; disposable fixtures, rollback only.
BEGIN;

DO $$
DECLARE
  v_user_a uuid := '00000000-0000-4000-8000-0000000000f1';
  v_user_b uuid := '00000000-0000-4000-8000-0000000000f2';
  v_feedback_id uuid;
  v_cnt integer;
  v_denied boolean;
  v_allowed boolean;
  v_stmt text;
  i integer;
BEGIN
  INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
    (v_user_a, 'feedback-a@example.test', now()),
    (v_user_b, 'feedback-b@example.test', now());

  -- 1. Privilege checks: anon has zero privileges; authenticated has SELECT only; service_role can write
  IF has_table_privilege('anon', 'public.feedback', 'SELECT')
     OR has_table_privilege('anon', 'public.feedback', 'INSERT')
     OR has_table_privilege('anon', 'public.feedback', 'UPDATE')
     OR has_table_privilege('anon', 'public.feedback', 'DELETE') THEN
    RAISE EXCEPTION 'FAIL: anon must have no privileges on public.feedback';
  END IF;

  IF NOT has_table_privilege('authenticated', 'public.feedback', 'SELECT')
     OR has_table_privilege('authenticated', 'public.feedback', 'INSERT')
     OR has_table_privilege('authenticated', 'public.feedback', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.feedback', 'DELETE') THEN
    RAISE EXCEPTION 'FAIL: authenticated must have SELECT-only privilege on public.feedback';
  END IF;

  IF NOT has_table_privilege('service_role', 'public.feedback', 'INSERT') THEN
    RAISE EXCEPTION 'FAIL: service_role must retain INSERT privilege on public.feedback';
  END IF;

  SELECT count(*) INTO v_cnt
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename = 'feedback'
    AND cmd IN ('INSERT', 'UPDATE', 'DELETE');
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL: expected 0 write RLS policies on public.feedback, found %', v_cnt;
  END IF;
  RAISE NOTICE 'PASS: public.feedback grants and RLS policies prohibit direct client writes';

  -- 2. Service role can insert valid feedback rows
  SET LOCAL ROLE service_role;
  INSERT INTO public.feedback (
    user_id, user_email, category, message, current_url, browser_info, device_info, location_city, location_country
  )
  VALUES (
    v_user_a, 'feedback-a@example.test', 'bug', 'Valid feedback message',
    'https://eatae.xyz/account/billing', 'Chrome on MacIntel', 'Desktop (1440x900)', NULL, 'US'
  )
  RETURNING id INTO v_feedback_id;
  RESET ROLE;
  RAISE NOTICE 'PASS: service_role can insert valid public.feedback rows';

  -- 3. Text-length CHECK constraints reject oversized/blank fields
  FOR v_stmt IN
    SELECT unnest(ARRAY[
      format('INSERT INTO public.feedback(user_id,user_email,category,message) VALUES (%L,''a@test'',''bug'',''   '')', v_user_a),
      format('INSERT INTO public.feedback(user_id,user_email,category,message) VALUES (%L,''a@test'',''bug'',repeat(''m'', 2001))', v_user_a),
      format('INSERT INTO public.feedback(user_id,user_email,category,message,current_url) VALUES (%L,''a@test'',''bug'',''ok'',repeat(''u'', 501))', v_user_a),
      format('INSERT INTO public.feedback(user_id,user_email,category,message,browser_info) VALUES (%L,''a@test'',''bug'',''ok'',repeat(''b'', 201))', v_user_a),
      format('INSERT INTO public.feedback(user_id,user_email,category,message,device_info) VALUES (%L,''a@test'',''bug'',''ok'',repeat(''d'', 201))', v_user_a),
      format('INSERT INTO public.feedback(user_id,user_email,category,message) VALUES (%L,repeat(''e'', 321),''bug'',''ok'')', v_user_a),
      format('INSERT INTO public.feedback(user_id,user_email,category,message,location_city) VALUES (%L,''a@test'',''bug'',''ok'',repeat(''c'', 121))', v_user_a),
      format('INSERT INTO public.feedback(user_id,user_email,category,message,location_country) VALUES (%L,''a@test'',''bug'',''ok'',repeat(''k'', 121))', v_user_a)
    ])
  LOOP
    v_denied := false;
    BEGIN
      SET LOCAL ROLE service_role;
      EXECUTE v_stmt;
      RESET ROLE;
    EXCEPTION WHEN check_violation THEN
      RESET ROLE;
      v_denied := true;
    END;
    IF NOT v_denied THEN
      RAISE EXCEPTION 'FAIL: public.feedback CHECK constraint did not reject: %', v_stmt;
    END IF;
  END LOOP;
  RAISE NOTICE 'PASS: public.feedback text-length CHECK constraints reject blank/oversized fields';

  -- 4. Authenticated owner can SELECT own feedback, CANNOT INSERT/UPDATE/DELETE directly
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);

  SELECT count(*) INTO v_cnt FROM public.feedback WHERE id = v_feedback_id;
  IF v_cnt <> 1 THEN
    RAISE EXCEPTION 'FAIL: owner could not SELECT own feedback row';
  END IF;

  FOR v_stmt IN
    SELECT unnest(ARRAY[
      format('INSERT INTO public.feedback(user_id,user_email,category,message) VALUES (%L,''spoof@example.test'',''bug'',''direct insert'')', v_user_a),
      format('UPDATE public.feedback SET message = ''tampered'' WHERE id = %L', v_feedback_id),
      format('DELETE FROM public.feedback WHERE id = %L', v_feedback_id)
    ])
  LOOP
    v_denied := false;
    BEGIN
      EXECUTE v_stmt;
    EXCEPTION WHEN insufficient_privilege THEN
      v_denied := true;
    END;
    IF NOT v_denied THEN
      RAISE EXCEPTION 'FAIL: authenticated was NOT denied direct write on public.feedback: %', v_stmt;
    END IF;
  END LOOP;
  RESET ROLE;
  RAISE NOTICE 'PASS: authenticated direct INSERT/UPDATE/DELETE on public.feedback denied with insufficient_privilege';

  -- 5. Cross-user SELECT isolation remains intact
  SET LOCAL ROLE authenticated;
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_b::text, 'role', 'authenticated')::text, true);
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);
  SELECT count(*) INTO v_cnt FROM public.feedback WHERE id = v_feedback_id;
  IF v_cnt <> 0 THEN
    RAISE EXCEPTION 'FAIL: User B read User A feedback row';
  END IF;
  RESET ROLE;
  RAISE NOTICE 'PASS: public.feedback cross-user SELECT isolation preserved';

  -- 6. Feedback per-user rate limit via check_rate_limit allows 5 then rejects 6th
  SET LOCAL ROLE service_role;
  FOR i IN 1..5 LOOP
    SELECT r.allowed INTO v_allowed
    FROM public.check_rate_limit('feedback:user:' || v_user_a::text, 600, 5) r;
    IF v_allowed IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'FAIL: feedback rate limit rejected request % within cap', i;
    END IF;
  END LOOP;
  SELECT r.allowed INTO v_allowed
  FROM public.check_rate_limit('feedback:user:' || v_user_a::text, 600, 5) r;
  IF v_allowed IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'FAIL: feedback rate limit failed to reject 6th request';
  END IF;
  RESET ROLE;
  RAISE NOTICE 'PASS: feedback per-user check_rate_limit allows 5 submissions and rejects burst';
END $$;

ROLLBACK;

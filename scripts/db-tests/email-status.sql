-- ## Modification Guide: sign-in email-step status RPC; disposable fixtures, rollback only.
BEGIN;
INSERT INTO auth.users(id,email,email_confirmed_at) VALUES
  ('00000000-0000-0000-0000-0000000000e1','confirmed@example.test',now()),
  ('00000000-0000-0000-0000-0000000000e2','pending@example.test',NULL),
  ('00000000-0000-0000-0000-0000000000e3','google@example.test',now()),
  ('00000000-0000-0000-0000-0000000000e4','both@example.test',now()),
  ('00000000-0000-0000-0000-0000000000e5','sso@example.test',now());
INSERT INTO auth.users(id,email,email_confirmed_at,deleted_at) VALUES
  ('00000000-0000-0000-0000-0000000000e6','gone@example.test',now(),now());
INSERT INTO auth.identities(user_id,provider) VALUES
  ('00000000-0000-0000-0000-0000000000e1','email'),('00000000-0000-0000-0000-0000000000e2','email'),
  ('00000000-0000-0000-0000-0000000000e3','google'),('00000000-0000-0000-0000-0000000000e4','email'),
  ('00000000-0000-0000-0000-0000000000e4','google'),('00000000-0000-0000-0000-0000000000e5','azure');
DO $$
DECLARE r record; e text; got text;
BEGIN
  FOR e, got IN SELECT * FROM (VALUES
    ('Confirmed@Example.test ','registered:'), ('pending@example.test','unconfirmed:'),
    ('google@example.test','registered:google'), ('both@example.test','registered:'),
    ('sso@example.test','registered:other'), ('gone@example.test','not_registered:'),
    ('nobody@example.test','not_registered:')) v(email, expected) LOOP
    SELECT * INTO r FROM public.auth_email_status(e);
    IF r.status || ':' || coalesce(r.provider,'') IS DISTINCT FROM got THEN
      RAISE EXCEPTION 'FAIL: % expected % got %:%', e, got, r.status, r.provider;
    END IF;
  END LOOP;
  RAISE NOTICE 'PASS: email status maps registered/unconfirmed/not_registered and provider buckets';
  BEGIN
    PERFORM public.auth_email_status('not-an-email');
    RAISE EXCEPTION 'FAIL: invalid email accepted';
  EXCEPTION WHEN invalid_parameter_value THEN NULL;
  END;
  RAISE NOTICE 'PASS: email status rejects malformed emails';
  IF has_function_privilege('anon','public.auth_email_status(text)','EXECUTE')
     OR has_function_privilege('authenticated','public.auth_email_status(text)','EXECUTE')
     OR NOT has_function_privilege('service_role','public.auth_email_status(text)','EXECUTE') THEN
    RAISE EXCEPTION 'FAIL: email status must be service-role only';
  END IF;
  IF NOT (SELECT prosecdef AND proconfig @> ARRAY['search_path=public, pg_temp']
          FROM pg_proc WHERE oid='public.auth_email_status(text)'::regprocedure) THEN
    RAISE EXCEPTION 'FAIL: email status must be SECURITY DEFINER with fixed search_path';
  END IF;
  RAISE NOTICE 'PASS: email status is service-role only, SECURITY DEFINER, fixed search_path';
  IF (SELECT array_agg(attname ORDER BY attnum) FROM pg_attribute
      WHERE attrelid=(SELECT prorettype FROM pg_proc WHERE oid='public.auth_email_status(text)'::regprocedure)
      ) IS NOT NULL THEN NULL; END IF;
  IF (SELECT proargnames FROM pg_proc WHERE oid='public.auth_email_status(text)'::regprocedure)
     IS DISTINCT FROM ARRAY['p_email','status','provider'] THEN
    RAISE EXCEPTION 'FAIL: email status must return only status and provider';
  END IF;
  RAISE NOTICE 'PASS: email status returns only status and provider columns';
END $$;
ROLLBACK;

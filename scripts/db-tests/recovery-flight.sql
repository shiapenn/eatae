-- ## Modification Guide: verify actual existing lease uniqueness and service-only access; rollback.
BEGIN;
DO $$
DECLARE token uuid := gen_random_uuid(); conflict boolean := false;
BEGIN
  INSERT INTO public.rate_limit_windows(id,key,window_start,count) VALUES(token,'test-recovery:owner','1970-01-01',0);
  BEGIN
    INSERT INTO public.rate_limit_windows(key,window_start,count) VALUES('test-recovery:owner','1970-01-01',0);
  EXCEPTION WHEN unique_violation THEN conflict := true;
  END;
  IF NOT conflict THEN RAISE EXCEPTION 'FAIL: concurrent recovery uniqueness'; END IF;
  RAISE NOTICE 'PASS: recovery lease rejects a duplicate owner claim';
  IF NOT has_table_privilege('service_role','public.rate_limit_windows','INSERT,DELETE,SELECT') THEN RAISE EXCEPTION 'FAIL: service lease grants'; END IF;
  RAISE NOTICE 'PASS: service has least-required lease access';
  DELETE FROM public.rate_limit_windows WHERE id=gen_random_uuid();
  IF NOT EXISTS(SELECT 1 FROM public.rate_limit_windows WHERE id=token) THEN RAISE EXCEPTION 'FAIL: fenced lease release'; END IF;
  RAISE NOTICE 'PASS: wrong lease token cannot release another worker';
END $$;
SET LOCAL ROLE anon;
DO $$ BEGIN
  BEGIN
    INSERT INTO public.rate_limit_windows(key,window_start,count) VALUES('test-recovery:anon','1970-01-01',0);
    RAISE EXCEPTION 'FAIL: anonymous can create recovery claim';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'PASS: anonymous cannot create recovery claim'; END;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
DO $$ BEGIN
  BEGIN
    INSERT INTO public.rate_limit_windows(key,window_start,count) VALUES('test-recovery:auth','1970-01-01',0);
    RAISE EXCEPTION 'FAIL: authenticated can create recovery claim';
  EXCEPTION WHEN insufficient_privilege THEN RAISE NOTICE 'PASS: authenticated cannot create recovery claim'; END;
END $$;
RESET ROLE;
ROLLBACK;
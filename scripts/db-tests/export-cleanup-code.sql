-- ## Modification Guide
-- Run only against disposable replay; all fixtures and mutations roll back.
-- Weekly export cleanup codes: only a SHA-256 hash and a 5-minute expiry are stored;
-- a valid code is accepted once; replayed, expired, forged and missing codes are
-- rejected; clients can neither read the table nor call the issue/consume functions.
\set ON_ERROR_STOP 1
BEGIN;
CREATE SCHEMA t;
CREATE FUNCTION t.ok(cond boolean,label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %',label; END IF; RAISE NOTICE 'PASS: %',label; END $$;
GRANT USAGE ON SCHEMA t TO PUBLIC;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA t TO PUBLIC;
CREATE TABLE t.codes(name text PRIMARY KEY, code text);
GRANT ALL ON t.codes TO PUBLIC;

SET ROLE service_role;
INSERT INTO t.codes VALUES ('a', public.issue_export_cleanup_code()), ('b', public.issue_export_cleanup_code());
RESET ROLE;
SELECT t.ok((SELECT bool_and(code ~ '^[0-9a-f]{64}$') FROM t.codes),'issued codes are 32 random bytes (64 hex characters)');
SELECT t.ok((SELECT count(*) FROM public.export_cleanup_codes)=2 AND NOT EXISTS (SELECT 1 FROM public.export_cleanup_codes c JOIN t.codes x ON encode(c.code_hash,'hex')=x.code OR convert_from(c.code_hash,'SQL_ASCII')=x.code),'only hashes are stored, never the code');
SELECT t.ok((SELECT bool_and(c.code_hash=sha256(convert_to(x.code,'UTF8'))) FROM t.codes x JOIN public.export_cleanup_codes c ON c.code_hash=sha256(convert_to(x.code,'UTF8')))
  AND (SELECT bool_and(expires_at BETWEEN now()+interval '4 minutes 59 seconds' AND now()+interval '5 minutes') FROM public.export_cleanup_codes),'stored hash is SHA-256 and expiry is five minutes');

SET ROLE service_role;
SELECT t.ok(public.consume_export_cleanup_code((SELECT code FROM t.codes WHERE name='a')),'a valid code is accepted');
SELECT t.ok(NOT public.consume_export_cleanup_code((SELECT code FROM t.codes WHERE name='a')),'replaying the same code is rejected');
SELECT t.ok(NOT public.consume_export_cleanup_code(encode(sha256('forged'),'hex')),'a forged code is rejected');
SELECT t.ok(NOT public.consume_export_cleanup_code(NULL) AND NOT public.consume_export_cleanup_code('') AND NOT public.consume_export_cleanup_code('short'),'missing or malformed codes are rejected');
RESET ROLE;
UPDATE public.export_cleanup_codes SET expires_at=now()-interval '1 second'
  WHERE code_hash=sha256(convert_to((SELECT code FROM t.codes WHERE name='b'),'UTF8'));
SET ROLE service_role;
SELECT t.ok(NOT public.consume_export_cleanup_code((SELECT code FROM t.codes WHERE name='b')),'an expired code is rejected');
RESET ROLE;
SELECT t.ok((SELECT count(*) FROM public.export_cleanup_codes)=0,'used and expired codes are purged');

SELECT t.ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.export_cleanup_codes'::regclass),'RLS is enabled on the code table');
SELECT t.ok(NOT has_table_privilege(r,'public.export_cleanup_codes',p),'no '||p||' on the code table for '||r)
  FROM unnest(ARRAY['anon','authenticated','public']) r, unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE']) p;
SELECT t.ok(NOT has_function_privilege(r,f,'EXECUTE'),r||' cannot execute '||f)
  FROM unnest(ARRAY['anon','authenticated','public']) r,
       unnest(ARRAY['public.issue_export_cleanup_code()','public.consume_export_cleanup_code(text)']) f;
SELECT t.ok(has_function_privilege('service_role',f,'EXECUTE'),'service role can execute '||f)
  FROM unnest(ARRAY['public.issue_export_cleanup_code()','public.consume_export_cleanup_code(text)']) f;
SELECT t.ok((SELECT bool_and(prosecdef AND proconfig=ARRAY['search_path=""']) FROM pg_proc WHERE oid IN ('public.issue_export_cleanup_code()'::regprocedure,'public.consume_export_cleanup_code(text)'::regprocedure)),'both functions are SECURITY DEFINER with a fixed empty search_path');

DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
    EXECUTE format('SET LOCAL ROLE %I', r);
    BEGIN PERFORM 1 FROM public.export_cleanup_codes; RAISE EXCEPTION 'FAIL: % read the code table', r;
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN PERFORM public.issue_export_cleanup_code(); RAISE EXCEPTION 'FAIL: % issued a code', r;
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    BEGIN PERFORM public.consume_export_cleanup_code(repeat('a',64)); RAISE EXCEPTION 'FAIL: % consumed a code', r;
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    RESET ROLE;
    RAISE NOTICE 'PASS: % is denied reading the table and calling both functions', r;
  END LOOP;
END $$;
ROLLBACK;

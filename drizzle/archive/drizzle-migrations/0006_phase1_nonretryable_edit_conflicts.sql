-- Optimistic edit conflicts are HTTP 409, not serialization failures that SDKs retry.
-- Preserve each live function's signature, security mode and current body.
DO $$
DECLARE target regprocedure; definition text;
BEGIN
 FOREACH target IN ARRAY ARRAY[
  'public.update_setting(text,jsonb,integer,text,boolean,bigint)'::regprocedure,
  'public.validate_setting_mutation()'::regprocedure,
  'public.update_option(text,text,text,bigint,text)'::regprocedure,
  'public.rollback_option_policy(bigint,bigint,text)'::regprocedure
 ] LOOP
  definition := pg_get_functiondef(target);
  definition := replace(definition, 'ERRCODE=''40001''', 'ERRCODE=''PT409''');
  EXECUTE definition;
 END LOOP;
END $$;
COMMENT ON FUNCTION public.update_setting(text,jsonb,integer,text,boolean,bigint) IS 'Admin-only optimistic write. PT409 yields HTTP 409 without automatic transaction retries; refresh and explicitly resubmit. Atomic history, validation, cross-field guards.';
-- ============================================================================
-- Eatae Idempotent Admin Role Grant Script (WP7c / B5)
-- ============================================================================
-- Usage:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -v admin_email='info@eatae.xyz' -f scripts/db/grant-admin.sql
--
-- Prerequisites:
--   - The target admin account MUST already exist in `auth.users` (sign up via
--     the app first). This script refuses to invent or insert `auth.users` rows.
--
-- Safety:
--   - Idempotent (`ON CONFLICT (user_id, role) DO NOTHING`).
--   - Verifies both the `public.user_roles` row and `public.has_role('admin')`.
--   - Never prints email addresses or credentials to stdout/stderr.
-- ============================================================================

\if :{?admin_email}
\else
  \set admin_email ''
\endif

BEGIN;

-- Store email in transaction-local GUC without echoing it to stdout
\o /dev/null
SELECT pg_catalog.set_config('eatae.grant_admin_email', :'admin_email', true);
\o

DO $$
DECLARE
  v_email text := pg_catalog.lower(pg_catalog.btrim(COALESCE(pg_catalog.current_setting('eatae.grant_admin_email', true), '')));
  v_user_id uuid;
  v_inserted integer;
  v_row_exists boolean;
  v_has_role boolean;
BEGIN
  IF v_email = '' THEN
    RAISE EXCEPTION 'admin_email is required and cannot be empty. Usage: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -v admin_email=''info@eatae.xyz'' -f scripts/db/grant-admin.sql';
  END IF;

  SELECT u.id
    INTO v_user_id
    FROM auth.users u
   WHERE pg_catalog.lower(pg_catalog.btrim(u.email)) = v_email
   ORDER BY u.created_at ASC
   LIMIT 1;

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Admin grant aborted: no matching user found in auth.users. Sign up the admin account in the app first, then re-run scripts/db/grant-admin.sql.';
  END IF;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (v_user_id, 'admin')
  ON CONFLICT (user_id, role) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  SELECT EXISTS (
    SELECT 1
      FROM public.user_roles
     WHERE user_id = v_user_id
       AND role = 'admin'
  ) INTO v_row_exists;

  IF NOT v_row_exists THEN
    RAISE EXCEPTION 'Verification failed: (%, ''admin'') not present in public.user_roles', v_user_id;
  END IF;

  -- Verify public.has_role('admin') resolves true for the granted user_id
  PERFORM pg_catalog.set_config(
    'request.jwt.claims',
    pg_catalog.json_build_object('sub', v_user_id::text, 'role', 'authenticated')::text,
    true
  );
  PERFORM pg_catalog.set_config('request.jwt.claim.sub', v_user_id::text, true);

  SELECT public.has_role('admin') INTO v_has_role;

  PERFORM pg_catalog.set_config('request.jwt.claims', '', true);
  PERFORM pg_catalog.set_config('request.jwt.claim.sub', '', true);

  IF v_has_role IS NOT TRUE THEN
    RAISE EXCEPTION 'Verification failed: public.has_role(''admin'') returned % for user_id=%', v_has_role, v_user_id;
  END IF;

  RAISE NOTICE 'PASS: admin role granted & verified for user_id=% (rows_inserted=%, has_role=true)',
    v_user_id, v_inserted;
END $$;

COMMIT;

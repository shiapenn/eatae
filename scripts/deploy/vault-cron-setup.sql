-- ============================================================================
-- Eatae Vault & pg_cron Setup Template (WP7 / R2, R3, R8)
-- ============================================================================
-- PURPOSE:
--   Idempotently populates the 4 Supabase Vault secrets required by
--   `public.cron_invoke_edge_function(...)` (migration 20261223010000_cron_jobs.sql)
--   and verifies that all 8 `cron.job` rows exist and remain DISABLED
--   (`active = false`) on staging until the owner approves cutover (WP8).
--
-- SECURITY:
--   - NEVER commit real secret values to Git.
--   - NEVER print or SELECT `vault.decrypted_secrets.decrypted_secret`.
--   - Refuses retired Lovable Cloud project ref `yityvtolpcpbmxqnddan`.
--
-- USAGE (psql — recommended, keeps secrets out of files):
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -X \
--     -v cron_project_url="https://<project-ref>.supabase.co" \
--     -v cron_publishable_key="$STAGING_SUPABASE_PUBLISHABLE_KEY" \
--     -v cron_secret="$CRON_SECRET" \
--     -v payment_reconcile_secret="$PAYMENT_RECONCILE_SECRET" \
--     -f scripts/deploy/vault-cron-setup.sql
--
-- USAGE (Supabase Dashboard SQL Editor):
--   Replace the 4 `:'...'` placeholders in the `SELECT (... set_config ...)`
--   statement below with the real values inside the Dashboard SQL Editor
--   (do NOT save the edited file to disk or Git), then execute.
-- ============================================================================

BEGIN;

-- Load psql `-v` parameters into transaction-local settings without echoing
-- their values in query output (returns a single boolean only).
SELECT (
  pg_catalog.set_config('eatae.vault_cron_project_url', :'cron_project_url', true) IS NOT NULL
  AND pg_catalog.set_config('eatae.vault_cron_publishable_key', :'cron_publishable_key', true) IS NOT NULL
  AND pg_catalog.set_config('eatae.vault_cron_secret', :'cron_secret', true) IS NOT NULL
  AND pg_catalog.set_config('eatae.vault_payment_reconcile_secret', :'payment_reconcile_secret', true) IS NOT NULL
) AS vault_inputs_loaded;

DO $$
DECLARE
  v_entry record;
  v_existing_id uuid;
  v_project_url text := pg_catalog.btrim(COALESCE(pg_catalog.current_setting('eatae.vault_cron_project_url', true), ''));
  v_publishable_key text := pg_catalog.btrim(COALESCE(pg_catalog.current_setting('eatae.vault_cron_publishable_key', true), ''));
  v_cron_secret text := pg_catalog.btrim(COALESCE(pg_catalog.current_setting('eatae.vault_cron_secret', true), ''));
  v_reconcile_secret text := pg_catalog.btrim(COALESCE(pg_catalog.current_setting('eatae.vault_payment_reconcile_secret', true), ''));
BEGIN
  -- 1. Validate inputs and refuse legacy Lovable ref or unreplaced placeholders
  IF v_project_url = '' OR v_project_url LIKE '%<%>%' OR v_project_url LIKE '%REPLACE_ME%' THEN
    RAISE EXCEPTION 'cron_project_url must be provided (received empty or placeholder value)';
  END IF;

  IF lower(v_project_url) LIKE '%yityvtolpcpbmxqnddan%'
     OR lower(v_project_url) LIKE '%lovable.app%'
     OR lower(v_project_url) LIKE '%lovableproject.com%' THEN
    RAISE EXCEPTION 'REFUSING: cron_project_url points to retired Lovable project';
  END IF;

  v_project_url := pg_catalog.rtrim(v_project_url, '/');
  IF v_project_url !~ '^https://[A-Za-z0-9._-]+(:[0-9]+)?$' THEN
    RAISE EXCEPTION 'cron_project_url must be a valid https:// origin without a path';
  END IF;

  IF v_publishable_key = '' OR v_publishable_key LIKE '%<%>%' OR v_publishable_key LIKE '%REPLACE_ME%' THEN
    RAISE EXCEPTION 'cron_publishable_key must be provided';
  END IF;

  IF v_cron_secret = '' OR v_cron_secret LIKE '%<%>%' OR v_cron_secret LIKE '%REPLACE_ME%' THEN
    RAISE EXCEPTION 'cron_secret must be provided';
  END IF;

  IF v_reconcile_secret = '' OR v_reconcile_secret LIKE '%<%>%' OR v_reconcile_secret LIKE '%REPLACE_ME%' THEN
    RAISE EXCEPTION 'payment_reconcile_secret must be provided';
  END IF;

  -- 2. Idempotently upsert all 4 Vault secrets (never prints secret values)
  FOR v_entry IN
    SELECT *
    FROM (
      VALUES
        ('cron_project_url',         v_project_url,      'Target Supabase project HTTPS origin for pg_cron Edge calls (R2)'),
        ('cron_publishable_key',     v_publishable_key,  'Target Supabase publishable key sent on apikey header (R8)'),
        ('cron_secret',              v_cron_secret,      'Shared secret matching Edge Function CRON_SECRET (R3/R8)'),
        ('payment_reconcile_secret', v_reconcile_secret, 'Shared secret matching Edge Function PAYMENT_RECONCILE_SECRET (R2/R8)')
    ) AS s(secret_name, secret_value, secret_desc)
  LOOP
    SELECT id INTO v_existing_id
      FROM vault.secrets
     WHERE name = v_entry.secret_name
     ORDER BY updated_at DESC
     LIMIT 1;

    IF v_existing_id IS NOT NULL THEN
      PERFORM vault.update_secret(
        v_existing_id,
        v_entry.secret_value,
        v_entry.secret_name,
        v_entry.secret_desc
      );
    ELSE
      PERFORM vault.create_secret(
        v_entry.secret_value,
        v_entry.secret_name,
        v_entry.secret_desc
      );
    END IF;
  END LOOP;

  RAISE NOTICE 'PASS: Upserted 4 Vault secrets (cron_project_url, cron_publishable_key, cron_secret, payment_reconcile_secret)';
END $$;

-- 3. Verify all 4 Vault secrets exist (metadata only — never output secret values)
DO $$
DECLARE
  v_vault_count integer;
BEGIN
  SELECT count(DISTINCT name) INTO v_vault_count
    FROM vault.secrets
   WHERE name IN (
     'cron_project_url',
     'cron_publishable_key',
     'cron_secret',
     'payment_reconcile_secret'
   );

  IF v_vault_count <> 4 THEN
    RAISE EXCEPTION 'Expected 4 Vault secrets, found %', v_vault_count;
  END IF;

  RAISE NOTICE 'PASS: Verified all 4 required Vault secret records exist';
END $$;

-- 4. Verify all 8 pg_cron jobs exist, have no legacy hardcoded URLs/keys (R2),
--    and remain DISABLED (active = false) on staging (R3 / cutover safety).
DO $$
DECLARE
  v_expected_jobs text[] := ARRAY[
    'eatae-menu-purge',
    'eatae-export-cleanup',
    'expire-stale-pending-payments',
    'retry-failed-payment-events',
    'purge-payment-event-payloads',
    'payment-reconcile-hourly',
    'cleanup-draft-menus',
    'reset-weekly-counters'
  ];
  v_present_count integer;
  v_active_count integer;
  v_legacy_count integer;
BEGIN
  SELECT count(*) INTO v_present_count
    FROM cron.job
   WHERE jobname = ANY(v_expected_jobs);

  IF v_present_count <> 8 THEN
    RAISE EXCEPTION 'Expected 8 Eatae cron.job rows, found % (apply 20261223010000_cron_jobs.sql first)', v_present_count;
  END IF;

  SELECT count(*) INTO v_active_count
    FROM cron.job
   WHERE jobname = ANY(v_expected_jobs)
     AND active = true;

  IF v_active_count <> 0 THEN
    RAISE EXCEPTION 'STAGING SAFETY VIOLATION: % of 8 Eatae cron jobs are active = true (must remain active = false until WP8 cutover)', v_active_count;
  END IF;

  SELECT count(*) INTO v_legacy_count
    FROM cron.job
   WHERE lower(command) LIKE '%yityvtolpcpbmxqnddan%'
      OR lower(command) LIKE '%https://%.supabase.co%'
      OR lower(command) LIKE '%eyj%'
      OR lower(command) LIKE '%sb_publishable_%'
      OR lower(command) LIKE '%sb_secret_%';

  IF v_legacy_count <> 0 THEN
    RAISE EXCEPTION 'R2 VIOLATION: % cron.job command(s) contain hardcoded project ref or API key', v_legacy_count;
  END IF;

  RAISE NOTICE 'PASS: Verified all 8 pg_cron jobs exist, contain zero hardcoded URLs/keys (R2), and have active = false on staging';
END $$;

COMMIT;

-- Read-only summary table (safe metadata only: no secrets)
SELECT jobid, jobname, schedule, active
  FROM cron.job
 WHERE jobname IN (
   'eatae-menu-purge',
   'eatae-export-cleanup',
   'expire-stale-pending-payments',
   'retry-failed-payment-events',
   'purge-payment-event-payloads',
   'payment-reconcile-hourly',
   'cleanup-draft-menus',
   'reset-weekly-counters'
 )
 ORDER BY jobname;

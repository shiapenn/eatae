-- ============================================================================
-- Eatae Vault-Backed pg_cron Schedules (WP4: R2, R3, R8)
-- ============================================================================
-- Resolves:
--   - R2: Removes all hardcoded project URLs and API keys from cron commands;
--         HTTP cron jobs read target URLs and credentials exclusively from
--         Supabase Vault (`vault.decrypted_secrets`).
--   - R3: Schedules the two previously unscheduled cron Edge Functions
--         (`cleanup-draft-menus` and `reset-weekly-counters`) alongside the
--         six existing jobs (8 jobs total).
--   - R8: Sends the project publishable key on the `apikey` header (never as a
--         Bearer JWT) and authenticates each Edge Function via its dedicated
--         in-handler credential (`x-cleanup-code`, `x-cron-secret`, or
--         `Authorization: Bearer <payment_reconcile_secret>`).
--
-- Cutover safety:
--   All 8 jobs are created DISABLED (`active = false`) so staging and
--   pre-cutover production environments never fire scheduled jobs before the
--   owner populates Vault secrets and explicitly approves cutover.
--
-- Required Vault secrets (populate via Supabase Dashboard Vault or SQL before
-- enabling jobs — never commit real values):
--   1. `cron_project_url`         Base HTTPS origin of the target project (no trailing slash)
--   2. `cron_publishable_key`     Project publishable API key (`sb_publishable_*`), sent on `apikey`
--   3. `cron_secret`              Matches Edge Function secret `CRON_SECRET`
--   4. `payment_reconcile_secret` Matches Edge Function secret `PAYMENT_RECONCILE_SECRET`
--
-- Enable at cutover (owner-only):
--   SELECT cron.alter_job(jobid, active := true)
--   FROM cron.job
--   WHERE jobname IN (
--     'eatae-menu-purge',
--     'eatae-export-cleanup',
--     'expire-stale-pending-payments',
--     'retry-failed-payment-events',
--     'purge-payment-event-payloads',
--     'payment-reconcile-hourly',
--     'cleanup-draft-menus',
--     'reset-weekly-counters'
--   );
-- ============================================================================

SET check_function_bodies = false;

CREATE OR REPLACE FUNCTION public.cron_invoke_edge_function(
  p_function_slug text,
  p_body jsonb DEFAULT '{}'::jsonb,
  p_auth_mode text DEFAULT 'none'
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_project_url text;
  v_publishable_key text;
  v_secret text;
  v_cleanup_code text;
  v_headers jsonb;
  v_request_id bigint;
BEGIN
  -- Enforce strict allowlist of (function_slug, auth_mode) pairs to prevent SSRF or auth mix-ups.
  IF NOT (
    (p_function_slug = 'purge-menu-exports' AND p_auth_mode = 'cleanup_code') OR
    (p_function_slug = 'payment-reconcile' AND p_auth_mode = 'payment_reconcile_secret') OR
    (p_function_slug = 'cleanup-draft-menus' AND p_auth_mode = 'cron_secret') OR
    (p_function_slug = 'reset-weekly-counters' AND p_auth_mode = 'cron_secret')
  ) THEN
    RAISE EXCEPTION 'Unsupported cron Edge Function target or auth mode: %, %', p_function_slug, p_auth_mode;
  END IF;

  SELECT pg_catalog.btrim(decrypted_secret)
  INTO v_project_url
  FROM vault.decrypted_secrets
  WHERE name = 'cron_project_url'
  ORDER BY updated_at DESC
  LIMIT 1;

  v_project_url := pg_catalog.rtrim(COALESCE(v_project_url, ''), '/');
  IF v_project_url = '' OR v_project_url !~ '^https://[A-Za-z0-9._-]+(:[0-9]+)?$' THEN
    RAISE EXCEPTION 'Vault secret cron_project_url is missing or invalid (must be an https:// origin)';
  END IF;

  SELECT pg_catalog.btrim(decrypted_secret)
  INTO v_publishable_key
  FROM vault.decrypted_secrets
  WHERE name = 'cron_publishable_key'
  ORDER BY updated_at DESC
  LIMIT 1;

  IF COALESCE(v_publishable_key, '') = '' THEN
    RAISE EXCEPTION 'Vault secret cron_publishable_key is missing or empty';
  END IF;

  -- R8: always send the API key on `apikey`, never as a Bearer JWT.
  v_headers := pg_catalog.jsonb_build_object(
    'Content-Type', 'application/json',
    'apikey', v_publishable_key
  );

  IF p_auth_mode = 'cleanup_code' THEN
    v_cleanup_code := public.issue_export_cleanup_code();
    v_headers := v_headers || pg_catalog.jsonb_build_object('x-cleanup-code', v_cleanup_code);
  ELSIF p_auth_mode = 'cron_secret' THEN
    SELECT pg_catalog.btrim(decrypted_secret)
    INTO v_secret
    FROM vault.decrypted_secrets
    WHERE name = 'cron_secret'
    ORDER BY updated_at DESC
    LIMIT 1;

    IF COALESCE(v_secret, '') = '' THEN
      RAISE EXCEPTION 'Vault secret cron_secret is missing or empty';
    END IF;

    v_headers := v_headers || pg_catalog.jsonb_build_object('x-cron-secret', v_secret);
  ELSIF p_auth_mode = 'payment_reconcile_secret' THEN
    SELECT pg_catalog.btrim(decrypted_secret)
    INTO v_secret
    FROM vault.decrypted_secrets
    WHERE name = 'payment_reconcile_secret'
    ORDER BY updated_at DESC
    LIMIT 1;

    IF COALESCE(v_secret, '') = '' THEN
      RAISE EXCEPTION 'Vault secret payment_reconcile_secret is missing or empty';
    END IF;

    v_headers := v_headers || pg_catalog.jsonb_build_object('Authorization', 'Bearer ' || v_secret);
  END IF;

  SELECT net.http_post(
    url := v_project_url || '/functions/v1/' || p_function_slug,
    body := COALESCE(p_body, '{}'::jsonb),
    headers := v_headers
  )
  INTO v_request_id;

  RETURN v_request_id;
END;
$$;

COMMENT ON FUNCTION public.cron_invoke_edge_function(text, jsonb, text) IS
  'WP4 (R2/R3/R8): postgres/pg_cron-only helper that reads target URL and credentials from Supabase Vault and invokes allowlisted Edge Functions via net.http_post using the apikey header.';

REVOKE ALL ON FUNCTION public.cron_invoke_edge_function(text, jsonb, text)
  FROM PUBLIC, anon, authenticated, service_role;

-- Schedule all 8 pg_cron jobs idempotently and keep every job DISABLED (active = false)
-- until cutover. Guarded on pg_cron availability so plain disposable Postgres DB tests
-- without hosted extensions replay cleanly.
DO $$
DECLARE
  v_job_id bigint;
  v_job record;
BEGIN
  IF pg_catalog.to_regnamespace('cron') IS NULL
     OR pg_catalog.to_regprocedure('cron.schedule(text,text,text)') IS NULL
     OR pg_catalog.to_regprocedure('cron.alter_job(bigint,text,text,text,text,boolean)') IS NULL THEN
    RAISE NOTICE 'pg_cron extension not installed; skipping cron job registration';
    RETURN;
  END IF;

  FOR v_job IN
    SELECT *
    FROM (
      VALUES
        (
          'eatae-menu-purge',
          '10 1 * * *',
          'SELECT purged_count FROM public.purge_deleted_menus();'
        ),
        (
          'eatae-export-cleanup',
          '30 2 * * 0',
          'SELECT public.cron_invoke_edge_function(''purge-menu-exports'', ''{"dry_run": false}''::jsonb, ''cleanup_code'');'
        ),
        (
          'expire-stale-pending-payments',
          '0 * * * *',
          'SELECT public.expire_stale_pending_payments();'
        ),
        (
          'retry-failed-payment-events',
          '*/5 * * * *',
          'SELECT public.retry_failed_payment_events();'
        ),
        (
          'purge-payment-event-payloads',
          '15 3 * * *',
          'SELECT public.purge_payment_event_payloads();'
        ),
        (
          'payment-reconcile-hourly',
          '17 * * * *',
          'SELECT public.cron_invoke_edge_function(''payment-reconcile'', ''{"limit": 50}''::jsonb, ''payment_reconcile_secret'');'
        ),
        (
          'cleanup-draft-menus',
          '25 * * * *',
          'SELECT public.cron_invoke_edge_function(''cleanup-draft-menus'', ''{}''::jsonb, ''cron_secret'');'
        ),
        (
          'reset-weekly-counters',
          '0 0 * * 1',
          'SELECT public.cron_invoke_edge_function(''reset-weekly-counters'', ''{}''::jsonb, ''cron_secret'');'
        )
    ) AS jobs(jobname, schedule, command)
  LOOP
    PERFORM cron.unschedule(j.jobid)
    FROM cron.job j
    WHERE j.jobname = v_job.jobname;

    v_job_id := cron.schedule(v_job.jobname, v_job.schedule, v_job.command);
    PERFORM cron.alter_job(job_id := v_job_id, active := false);
  END LOOP;
END;
$$;

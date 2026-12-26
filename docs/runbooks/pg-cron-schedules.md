# `pg_cron` Scheduled Jobs Runbook

- **Updated:** 2026-12-26
- **Status:** Active on production (`ntaxnpipasthkvkffdru`, all 8 jobs `active = true`); disabled on staging (`ozvezgyihzpfzalzpyho`, all 8 jobs `active = false`).
- **Source Migrations:**
  - [`supabase/migrations/20261223010000_cron_jobs.sql`](../../supabase/migrations/20261223010000_cron_jobs.sql) — creates `public.cron_invoke_edge_function(...)` and idempotently registers all 8 `pg_cron` jobs (created disabled by default for safe provisioning).
  - [`supabase/migrations/20261224000000_cron_timeout_and_rls.sql`](../../supabase/migrations/20261224000000_cron_timeout_and_rls.sql) — sets `timeout_milliseconds := 60000` on `net.http_post` inside `public.cron_invoke_edge_function(...)`.

---

## 1. Vault-Backed Architecture

HTTP-invoked cron jobs **never** embed project URLs, API keys, or secrets directly in `cron.job.command`. Instead, they call the `postgres`/`pg_cron`-only `SECURITY DEFINER` helper:

```sql
public.cron_invoke_edge_function(p_function_slug text, p_body jsonb, p_auth_mode text)
```

- **Strict allowlist:** Only 4 `(slug, auth_mode)` pairs are permitted (`purge-menu-exports` / `cleanup_code`, `payment-reconcile` / `payment_reconcile_secret`, `cleanup-draft-menus` / `cron_secret`, `reset-weekly-counters` / `cron_secret`).
- **HTTP timeout:** Uses `timeout_milliseconds := 60000` (60s) on `net.http_post` (overriding `pg_net`'s 5s default).
- **Gateway auth:** Always sends `cron_publishable_key` on the `apikey` header (never as a Bearer JWT) and attaches the function-specific in-handler credential (`x-cleanup-code`, `x-cron-secret`, or `Authorization: Bearer <payment_reconcile_secret>`).
- **Vault secrets (4 required):** Populated idempotently via [`scripts/deploy/vault-cron-setup.sql`](../../scripts/deploy/vault-cron-setup.sql):
  1. `cron_project_url` — Target Supabase project HTTPS origin (no trailing slash).
  2. `cron_publishable_key` — Project publishable key (`sb_publishable_*`), sent on `apikey`.
  3. `cron_secret` — Matches Edge Function secret `CRON_SECRET`.
  4. `payment_reconcile_secret` — Matches Edge Function secret `PAYMENT_RECONCILE_SECRET`.

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -X \
  -v cron_project_url="https://<project-ref>.supabase.co" \
  -v cron_publishable_key="$SUPABASE_PUBLISHABLE_KEY" \
  -v cron_secret="$CRON_SECRET" \
  -v payment_reconcile_secret="$PAYMENT_RECONCILE_SECRET" \
  -f scripts/deploy/vault-cron-setup.sql
```

---

## 2. All 8 `pg_cron` Jobs

All 8 jobs are registered in `cron.job`. They are **active (`active = true`) on production** and **disabled (`active = false`) on staging**:

| #   | `jobname`                       | Schedule (UTC) | Command / Target                                                                                                    |
| --- | ------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------- |
| 1   | `eatae-menu-purge`              | `10 1 * * *`   | `SELECT purged_count FROM public.purge_deleted_menus();`                                                            |
| 2   | `eatae-export-cleanup`          | `30 2 * * 0`   | `SELECT public.cron_invoke_edge_function('purge-menu-exports', '{"dry_run": false}'::jsonb, 'cleanup_code');`       |
| 3   | `expire-stale-pending-payments` | `0 * * * *`    | `SELECT public.expire_stale_pending_payments();`                                                                    |
| 4   | `retry-failed-payment-events`   | `*/5 * * * *`  | `SELECT public.retry_failed_payment_events();`                                                                      |
| 5   | `purge-payment-event-payloads`  | `15 3 * * *`   | `SELECT public.purge_payment_event_payloads();`                                                                     |
| 6   | `payment-reconcile-hourly`      | `17 * * * *`   | `SELECT public.cron_invoke_edge_function('payment-reconcile', '{"limit": 50}'::jsonb, 'payment_reconcile_secret');` |
| 7   | `cleanup-draft-menus`           | `25 * * * *`   | `SELECT public.cron_invoke_edge_function('cleanup-draft-menus', '{}'::jsonb, 'cron_secret');`                       |
| 8   | `reset-weekly-counters`         | `0 0 * * 1`    | `SELECT public.cron_invoke_edge_function('reset-weekly-counters', '{}'::jsonb, 'cron_secret');`                     |

_(GitHub Actions `.github/workflows/ops-check.yml` separately runs `payment-health-check` daily at `42 1 * * *` UTC and checks `PADDLE_API_KEY_LIVE` expiry weekly at `23 8 * * 1` UTC.)_

---

## 3. Operations & Verification Queries

### Check Job Status (Read-Only)

```sql
SELECT jobid, jobname, schedule, active
  FROM cron.job
 ORDER BY jobname;
```

### Enable or Disable All 8 Jobs (Owner-Only)

```sql
-- Toggle active := true (production) or active := false (staging / rollback)
SELECT cron.alter_job(jobid, active := true)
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
 );
```

### Immediate Smoke Test of All 4 HTTP Cron Targets

Run once after populating Vault secrets or rotating credentials to confirm HTTP `200` in `net._http_response` without waiting for weekly schedules:

```sql
SELECT public.cron_invoke_edge_function('purge-menu-exports', '{"dry_run": true}'::jsonb, 'cleanup_code');
SELECT public.cron_invoke_edge_function('payment-reconcile', '{"limit": 50}'::jsonb, 'payment_reconcile_secret');
SELECT public.cron_invoke_edge_function('cleanup-draft-menus', '{}'::jsonb, 'cron_secret');
SELECT public.cron_invoke_edge_function('reset-weekly-counters', '{}'::jsonb, 'cron_secret');

SELECT id, status_code, error_msg, created
  FROM net._http_response
 ORDER BY created DESC
 LIMIT 10;
```

# `pg_cron` Schedules Reference (`NOT APPLIED`)

> **STATUS: NOT APPLIED — Reference & Idempotent Script Only.**
>
> Per `docs/architecture/migration-conventions.md` §3.3 (zero-data-statements rule), `cron.schedule` and
> `cron.unschedule` are **never** placed inside Drizzle migration files. They are applied manually
> via Lovable `run_sql` during approved ops maintenance windows. Do not commit live secret values
> or service keys to git.

---

## 1. Live `pg_cron` Jobs (from Lovable Read-Only Audit)

All 6 jobs below were observed active (`active = true`) in `cron.job` on project
`yityvtolpcpbmxqnddan`:

| #   | `jobname`                       | Schedule (UTC) | Command / Target                                                                                                                   |
| --- | ------------------------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `eatae-menu-purge`              | `10 1 * * *`   | `SELECT purged_count FROM public.purge_deleted_menus();`                                                                           |
| 2   | `eatae-export-cleanup`          | `30 2 * * 0`   | HTTP POST `/functions/v1/purge-menu-exports` (gateway JWT + single-use `x-cleanup-code` from `public.issue_export_cleanup_code()`) |
| 3   | `expire-stale-pending-payments` | `0 * * * *`    | `SELECT public.expire_stale_pending_payments();`                                                                                   |
| 4   | `retry-failed-payment-events`   | `*/5 * * * *`  | `SELECT public.retry_failed_payment_events();`                                                                                     |
| 5   | `purge-payment-event-payloads`  | `15 3 * * *`   | `SELECT public.purge_payment_event_payloads();`                                                                                    |
| 6   | `payment-reconcile-hourly`      | `17 * * * *`   | HTTP POST `/functions/v1/payment-reconcile` (`Authorization: Bearer <PAYMENT_RECONCILE_SECRET>`)                                   |

---

## 2. Unscheduled Cron Edge Functions (Audit Finding)

A full repository search (`supabase/`, `drizzle/`, `.github/workflows/`, `worker/`, `docs/`)
confirms that **neither** of the following deployed Edge Functions is currently scheduled in
`cron.job` or GitHub Actions:

- `reset-weekly-counters` (`supabase/functions/reset-weekly-counters/index.ts`) — declared with
  `verify_jwt = false` in `supabase/config.toml` so future `Authorization: Bearer <CRON_SECRET>`
  invocations are not rejected by the Supabase Edge Gateway.
- `cleanup-draft-menus` (`supabase/functions/cleanup-draft-menus/index.ts`) — declared with
  `verify_jwt = false` in `supabase/config.toml`; authenticates via
  `Authorization: Bearer <CRON_SECRET>`.

_(Note: `.github/workflows/ops-check.yml` schedules only `payment-health-check` daily at
`42 1 * * *` UTC and the weekly `PADDLE_API_KEY_LIVE` expiry check at `23 8 * * 1` UTC.)_

Scheduling `reset-weekly-counters` or `cleanup-draft-menus` is an explicit owner decision; neither
is included in the script below.

---

## 3. Idempotent Reference Script (`NOT APPLIED`)

Replace `<PROJECT_REF>`, `<ANON_OR_GATEWAY_JWT>`, and `<PAYMENT_RECONCILE_SECRET>` at execution
time in Lovable `run_sql`. Do **not** run blindly against production without reviewing existing
`cron.job` definitions first (especially jobs #2 and #6, which embed runtime headers).

```sql
-- =============================================================================
-- NOT APPLIED — Idempotent pg_cron schedule reference for project yityvtolpcpbmxqnddan
-- Pattern: unschedule if present, then schedule.
-- =============================================================================

-- 1. Daily menu purge (01:10 UTC)
SELECT cron.unschedule('eatae-menu-purge')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'eatae-menu-purge');

SELECT cron.schedule(
  'eatae-menu-purge',
  '10 1 * * *',
  $$SELECT purged_count FROM public.purge_deleted_menus();$$
);

-- 2. Weekly menu-export storage cleanup (Sunday 02:30 UTC)
-- Authenticates with gateway JWT (verify_jwt = true in supabase/config.toml)
-- plus a single-use code issued by public.issue_export_cleanup_code().
SELECT cron.unschedule('eatae-export-cleanup')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'eatae-export-cleanup');

SELECT cron.schedule(
  'eatae-export-cleanup',
  '30 2 * * 0',
  $$
  SELECT net.http_post(
    url := 'https://<PROJECT_REF>.supabase.co/functions/v1/purge-menu-exports',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer <ANON_OR_GATEWAY_JWT>',
      'x-cleanup-code', public.issue_export_cleanup_code()
    ),
    body := '{"dry_run": false}'::jsonb
  );
  $$
);

-- 3. Hourly stale pending payment expiry (minute 00)
SELECT cron.unschedule('expire-stale-pending-payments')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'expire-stale-pending-payments');

SELECT cron.schedule(
  'expire-stale-pending-payments',
  '0 * * * *',
  $$SELECT public.expire_stale_pending_payments();$$
);

-- 4. Failed payment event retry sweep (every 5 minutes)
SELECT cron.unschedule('retry-failed-payment-events')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'retry-failed-payment-events');

SELECT cron.schedule(
  'retry-failed-payment-events',
  '*/5 * * * *',
  $$SELECT public.retry_failed_payment_events();$$
);

-- 5. Daily payment event payload purge (03:15 UTC)
SELECT cron.unschedule('purge-payment-event-payloads')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'purge-payment-event-payloads');

SELECT cron.schedule(
  'purge-payment-event-payloads',
  '15 3 * * *',
  $$SELECT public.purge_payment_event_payloads();$$
);

-- 6. Hourly payment reconciliation (minute 17)
-- verify_jwt = false in supabase/config.toml; authenticates with PAYMENT_RECONCILE_SECRET in code.
SELECT cron.unschedule('payment-reconcile-hourly')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'payment-reconcile-hourly');

SELECT cron.schedule(
  'payment-reconcile-hourly',
  '17 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://<PROJECT_REF>.supabase.co/functions/v1/payment-reconcile',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer <PAYMENT_RECONCILE_SECRET>'
    ),
    body := '{"limit": 50}'::jsonb
  );
  $$
);
```

### Read-Only Verification Query

```sql
SELECT jobid, jobname, schedule, active
FROM cron.job
ORDER BY jobname;
```

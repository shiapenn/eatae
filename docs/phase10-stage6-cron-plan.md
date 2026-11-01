# Stage 6 — scheduling plan (executed 2026-11-01)

## Completion — 2026-11-01 (owner approved one-time-code design)

- Migration `0025_phase10_export_cleanup_one_time_codes`: `export_cleanup_codes` stores only SHA-256 hash + 5-minute expiry (RLS on, no client grants); `issue_export_cleanup_code()` (32 random bytes) and `consume_export_cleanup_code(text)` (atomic single use, purges expired codes) are SECURITY DEFINER, `search_path=''`, service-role only.
- `purge-menu-exports` phase10-v4: gateway JWT + `x-cleanup-code`; the former service-credential/CRON_SECRET and Vault paths were removed. `dry_run` (default true) returns counts only.
- Dry run via the same route: scanned 0, candidates 0 (retention 14 days). Real run once: removed 0.
- Scheduled `eatae-export-cleanup` `30 2 * * 0` (Sundays 02:30 UTC); each run issues its own code inside the database. cron.job = 3.
- Unused Vault secret `eatae_export_cron_secret` deleted.
- Rollback: `cron.unschedule('eatae-export-cleanup')`; the code table/functions are inert without the job.


## Execution — 2026-11-01 (GO STAGE 6)

- Dry runs (exact predicates, no dry-run parameter exists): purge 0 menus (0 soft-deleted); expiry 0 of 1 pending (22.6 h old, eligible at 48 h).
- Scheduled (pg_cron, runs as postgres): `eatae-pending-expiry` `0 * * * *` hourly; `eatae-menu-purge` `10 1 * * *` daily. Job count 2.
- Export cleanup NOT scheduled: the platform blocks agent SQL that reads `vault.decrypted_secrets` (migration and query both rejected), so neither the cron command nor a verifier RPC can read a Vault secret. One random secret `eatae_export_cron_secret` was created in Vault (value never printed) and is currently unused. Export dry run not run; bucket holds 0 objects.
- Rollback: `cron.unschedule('eatae-pending-expiry')`, `cron.unschedule('eatae-menu-purge')`.

## Original plan (reviewed before execution)

No extension, Vault secret or cron job was created. `cron.job` currently has **0 rows**. Legal review of pages does not itself authorize cleanup scheduling; exact `GO STAGE 6` and approval of retention/deletion operations remain required.

## Read-only eligibility

Live function definitions were inspected, not called: `purge_deleted_menus` physically deletes expired soft-deleted menus except those with pending purchases from the last 48 hours; `expire_stale_pending_purchases` updates at most 1,000 pending rows older than 48 hours to failed (`FOR UPDATE SKIP LOCKED`). They have **no dry-run parameter**, so only their exact SELECT predicates were used. Current counts are both **0**.

## Future schedule (proposal only)

1. Confirm `pg_cron`, `pg_net` and Vault support without widening client grants. Inventory and approve the exact predicates again. Run genuine Storage API dry-run with approved credentials and verify idempotency before scheduling.
2. A privileged operator stores the export endpoint URL, service credential and CRON_SECRET in Vault using the managed secret facility; no value is embedded in repository SQL or cron job commands. Names: `eatae_export_cleanup_url`, `eatae_export_service_credential`, `eatae_export_cron_secret`. Do not select decrypted values into reports/logs.
3. Proposed UTC schedules: stale pending at 01:00 daily; expired menus at 01:10; mapped orphan exports at 01:20. Menu function deletion cascades recipes/ratings and nulls purchase links, keeping receipt/title snapshots. Expiry before purge avoids stranded stale pending payments.
4. Review-only job shapes (not migration or execution): `SELECT cron.schedule('eatae-pending-expiry','0 1 * * *','SELECT public.expire_stale_pending_purchases();');`, equivalent purge job at `10 1 * * *`; the export job calls `net.http_post` with URL/Authorization/`x-cron-secret` resolved inside its command from named Vault entries and JSON `{"dryRun":false}`. The HTTP job must fail closed when any secret is absent. Never inline secrets in the schedule text.
5. Preserve gateway JWT verification; authorize exact service Bearer and CRON_SECRET. Monitor `cron.job_run_details` and sanitized HTTP outcomes, never header values. Overlapping/retried runs must remain bounded/idempotent and abort on existence/list failures. Alert on non-2xx.
6. Rollback: disable/unschedule the three named jobs, not unrelated jobs. Rotate Vault credentials through the managed facility; re-run authorized dry-run. Scheduling rollback cannot restore deleted data, so review/recovery approval precedes execution.

The real default `purge-menu-exports` request was attempted with `{}` and no usable service credential; gateway returned **401 Invalid JWT**. Service Bearer credential and **CRON_SECRET** are unavailable. Candidate count is **unverified**, not zero. No removal was attempted.

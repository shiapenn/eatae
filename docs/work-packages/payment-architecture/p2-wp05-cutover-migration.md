# P2-WP05 — Cutover migration and rollback

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 2)
- **Phase:** 2 · **Depends on:** P2-WP04 · **Estimate:** 1.5 days
- **Status:** done
- **Gate type:** both
- **Actor:** Antigravity (code), Lovable (apply, `run_sql`)

## Goal

Switch the database readers to the neutral tables in one migration, with a one-apply rollback.

> [!IMPORTANT]
> **Staging & Maintenance-Window Procedure (`docs/plans/migration-conventions.md` 1.1 & 3.3):**
> Under DL14, Lovable's migration tool executes **every** pending `drizzle/migrations/meta/_journal.json` entry on `main` in order. To prevent an unrelated migration run from applying the cutover prematurely:
>
> 1. **Before the window:** Stage the cutover SQL and rollback SQL in `drizzle/unapplied/` (ignored by `checkMigrationNames.ts` and `replay.sh`); keep `drizzle/migrations/` and `_journal.json` untouched. Test it in CI via `scripts/db-tests/payment-cutover.sql` applied on top of `replay.sh`.
> 2. **Zero data statements:** No `cron.schedule`, `cron.unschedule`, `INSERT`, or `UPDATE` statements in the migration file; `cron.schedule` and seeds go through Lovable `run_sql`.
> 3. **During the single maintenance window:** `git mv drizzle/unapplied/p2_wp05_payment_cutover.sql drizzle/migrations/0041_p2_wp05_payment_cutover.sql` (next free prefix after `0040`), add the `0041_p2_wp05_payment_cutover` entry to `drizzle/migrations/meta/_journal.json`, merge to `main`, and ask Lovable to run the migration (Step 1), then run `cron.schedule` / `cron.unschedule` via `run_sql`.

## Tasks

- [ ] Replace `get_effective_limits`, `consume_usage_quota_for`, `refund_eligibility_for` and the new payment expiry function (`expire_stale_pending_payments`) to read neutral tables.
- [ ] **Legacy expiry cron neutralization (Spike D / P0-WP06 Q2 rule):** Because `cron.unschedule` inside a migration is `unverified`, the cutover migration replaces `public.expire_stale_pending_purchases()` with a safe no-op function body (`RETURN 0;`) so the legacy `pg_cron` job (`expire-stale-pending-purchases`) is harmless immediately upon migration apply. Unscheduling the legacy job via `SELECT cron.unschedule('expire-stale-pending-purchases')` is then performed as an optional post-cutover cleanup via Lovable's `run_sql` tool and verified afterwards.
- [x] Schedule retry (`retry_failed_payment_events`) and purge (`purge_payment_event_payloads`) cron jobs via the verified cron mechanism (or `run_sql` if required by platform rules). _(Verified 2026-11-24 via owner read-only query: `retry-failed-payment-events` jobid 5 `*/5 * * * *` active, last 5 runs succeeded; `purge-payment-event-payloads` jobid 6 `15 3 * * *` active; `expire-stale-pending-payments` jobid 4 `0 * * * *` active. Hosted DB snapshot: `catalog_prices` has 5 stripe + 5 paddle rows, all `livemode=false`, no live rows; `payment_events` has 88 processed, 27 ignored, 0 failed.)_
- [ ] Ship `rollback.sql` in the pull request with the exact previous bodies of every replaced function (copied from the deployed definitions, including `expire_stale_pending_purchases()`) and the re-schedule statement.
- [ ] Post-window smoke checklist in Stripe test mode: one Menu Pass purchase, one subscription purchase, one refund — each verified in `payments` and `entitlements`.

## Exit gate

- [ ] Migration replays on disposable Postgres in CI (`database-safeguards`); all SQL suites green
- [ ] `rollback.sql` replays cleanly after the migration and restores previous behavior (tested)
- [ ] `expire_stale_pending_purchases()` replaced with no-op in migration (and optional `cron.unschedule` run via `run_sql` verified); legacy-table CI guard green
- [ ] Smoke checklist passed after the window

## Manual Lovable actions

- Lovable: apply the cutover migration in release-train step 1; optionally run `cron.unschedule` via `run_sql` as post-cutover cleanup and verify.
- **Phase 2 release train.** P2-WP04, P2-WP05 and P2-WP06 may merge as separate pull requests but are applied in ONE maintenance window, in this order: (1) Lovable applies the cutover migration (P2-WP05); (2) Lovable deploys the functions (P2-WP03, P2-WP04, P2-WP07); (3) Lovable publishes the frontend (P2-WP06). Old function names stay deployed until P2-WP06 is published, so the live app never calls a deleted function. `rollback.sql` (P2-WP05) reverses step 1 with one apply.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p2-wp05.md

## Evidence

- Disposable Postgres replay (`scripts/db-tests/run.sh`): `93` migrations replayed, `49` active SQL files (through `0048_apply_payment_cancel_at_marker.sql`), `apply_payment_event` md5 `094fb07fd4e36f3890d7c0fb1302c31d`, `payment-cutover` (10 checks), `payment-apply-ref` (11 checks including AZ1 cancel-clear), `p2_wp05_rollback.sql` verified.

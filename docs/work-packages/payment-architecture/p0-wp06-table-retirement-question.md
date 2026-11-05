# P0-WP06 — Spike D: schema reset question (non-blocking)

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 0)
- **Phase:** 0 · **Depends on:** none · **Estimate:** 0.5 (time-boxed) days
- **Status:** done
- **Gate type:** manual
- **Actor:** Antigravity (question), Lovable (answer)

## Goal

Ask the platform, read-only, whether deprecated tables may be dropped or the schema reset with explicit approval. Time-boxed to half a day. Nothing depends on the answer; DL4 is already additive clean-slate.

## Tasks

- [x] Ask Lovable (read-only, changing nothing) to answer each of the following four questions as `yes` / `no` / `unverified` with evidence, and record the answers verbatim:
  1. Can deprecated tables be dropped, or the schema reset, with explicit owner approval on this platform?
     - **Lovable answer:** `unverified`.
     - **Resolution:** DL4 additive clean-slate is final; no further research.
  2. Can `cron.unschedule` be run inside a migration (needed by P2-WP05)?
     - **Lovable answer:** `unverified`.
     - **Resolution:** Change P2-WP05 so the cutover migration replaces `expire_stale_pending_purchases()` with a no-op (making the legacy cron job do nothing), and `cron.unschedule` is an optional cleanup via the `run_sql` tool, verified afterwards.
  3. Can the `update_setting` RPC run inside a migration, or does it need an authenticated admin context (needed by P1-WP04)?
     - **Lovable answer:** `no`. It requires an authenticated admin (`has_role('admin')`, which needs `auth.uid()`).
     - **Repository verification:** Confirmed in [`drizzle/migrations/0004_phase1_contract_integrity.sql`](../../../drizzle/migrations/0004_phase1_contract_integrity.sql#L20-L23) (`IF NOT public.has_role('admin') THEN RAISE EXCEPTION 'admin_required' USING ERRCODE='42501'; END IF;`) and [`supabase/migrations/20260916073950_25dc26c6-ef48-453c-b163-16f2efc9a114.sql`](../../../supabase/migrations/20260916073950_25dc26c6-ef48-453c-b163-16f2efc9a114.sql#L14-L25) (`SELECT auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = check_role)`). Inside a migration or unauthenticated SQL session, `auth.uid()` is `NULL`, so `has_role('admin')` evaluates to `false` and `update_setting` raises `admin_required (42501)`.
  4. Does the migration runner accept data-only statements such as `UPDATE app_settings`?
     - **Lovable answer:** `no`. Platform rule: data updates in existing tables must use the `run_sql` tool (cannot be verified from the repo; treated as a strict platform rule and tested with the P1-WP01 pipeline probe).
- [x] If a safe reset exists, record it as an optional post-Phase-5 cleanup task; otherwise record 'not available' (`not available` — DL4 additive clean-slate is final).
- [x] Record consequences across P1-WP04, P1-WP05, P2-WP05, P4-WP00 and the decision log:
  - **No data in migration files** (DDL, functions, triggers, RLS and grants only).
  - **Seeds for new tables** (`payment_providers`, `payment_routes`, `catalog_prices`) live as SQL files outside migration folders (`supabase/seeds/`), applied on hosted via the `run_sql` tool; local and CI tests (`scripts/db-tests/run.sh`) apply them explicitly; `checkMigrationNames.ts` and `replay.sh` ignore `supabase/seeds/`.
  - **Changes to rows in existing tables** (`offers.menu_pass.price_cents` and Phase 4 `billing.*` settings): done by the Owner in the Admin UI (`update_setting`, admin context), or another verified route (`run_sql` as table owner).
  - **`app_settings` triggers, grants and write roles:**
    - Grants: `anon` and `authenticated` have `SELECT` only (`REVOKE INSERT, UPDATE, DELETE, TRUNCATE` in `0007_phase1_explicit_rpc_only_grants.sql:2`); `service_role` has `UPDATE, DELETE, TRUNCATE` revoked on `app_settings` and `INSERT, UPDATE, DELETE, TRUNCATE` revoked on `app_settings_history` (`0004_phase1_contract_integrity.sql:1-2`). Only table owner (`postgres` in `run_sql`) or `SECURITY DEFINER` RPCs owned by `postgres` (`public.update_setting`, `public.sync_subscription_price`) can update `app_settings`.
    - Triggers: `BEFORE INSERT OR UPDATE` trigger `settings_contract` (`public.validate_setting_mutation()` in `0034_allow_guided_price_sync.sql:1-21`) validates value/type/constraints, enforces `NEW.version = OLD.version + 1` on `UPDATE` (raising `PT409` on mismatch), and blocks `read_only: true` keys unless `eatae.guided_sync_keys` is set; `AFTER UPDATE` trigger `settings_audit` (`public.audit_setting_change()` in `0001_monetization_phase1_foundations.sql:126-133`, `SECURITY DEFINER`) automatically appends a row to `public.app_settings_history`.

## Exit gate

- [x] Answers recorded in the execution report and DL4 notes
- [x] Stopped at half a day regardless of outcome

## Manual Lovable actions

- None (read-only questions answered 5 Nov 2026).

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p0-wp06.md

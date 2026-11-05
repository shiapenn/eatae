# P1-WP04 — Seed providers, routes, catalog and Menu Pass price

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 1)
- **Phase:** 1 · **Depends on:** P1-WP01 · **Estimate:** 0.5 days
- **Status:** todo
- **Gate type:** both
- **Actor:** Antigravity (authoring), Lovable (data operation via `run_sql`), Owner (Admin UI settings & confirm amounts)

## Goal

Seed providers (disabled), routes and the Stripe catalog at the current price list, and ensure `offers.menu_pass.price_cents` is 499.

## Tasks

- [ ] **No data in migration files (Spike D / P0-WP06 rule).** Seeds for new tables (`payment_providers`, `payment_routes`, `catalog_prices`) live as SQL files outside migration folders in `supabase/seeds/01_payment_foundation.sql` (idempotent `INSERT … ON CONFLICT DO NOTHING`).
  - Hosted: applied by Lovable through the `run_sql` tool in P1-WP05 after the Phase 1 schema migrations.
  - Local / CI (`database-safeguards`): applied explicitly by `scripts/db-tests/run.sh` after `replay.sh` and `seed.ts`.
  - Guard compatibility: `scripts/monetization/checkMigrationNames.ts` (checks `drizzle/migrations/` against `_journal.json`) and `scripts/db-tests/replay.sh` (globs `supabase/migrations/*.sql` and `drizzle/migrations/*.sql`) both ignore `supabase/seeds/`.
- [ ] Providers `stripe` and `paddle` inserted with `enabled = false`, `retired = false`. Only the Owner flips `enabled`, in P3-WP05, through the admin setting.
- [ ] Catalog: Menu Pass 499; Home Chef 999 monthly / 9900 annual; Pro Host 1999 monthly / 19900 annual (USD cents), using the existing Stripe test price IDs read from `app_settings` at seed time (`(SELECT value #>> '{}' FROM public.app_settings WHERE key = ...)` — no provider price IDs hardcoded in SQL or code).
- [ ] `offers.menu_pass.price_cents` (existing `app_settings` row):
  - In repository code/seeds (`src/data/monetization/launch-defaults.json` and `src/__tests__/fixtures/monetization-seeds.json`), `offers.menu_pass.price_cents` is already `499` with `constraints: {"min": 1, "max": 100000}` (not `read_only`).
  - Per Spike D (P0-WP06 Q3 & Q4), `update_setting` cannot run inside a migration because `public.has_role('admin')` requires `auth.uid() IS NOT NULL` (`drizzle/migrations/0004_phase1_contract_integrity.sql:20-23`, `supabase/migrations/20260916073950_25dc26c6-ef48-453c-b163-16f2efc9a114.sql:14-25`), and migrations must not contain data statements.
  - Furthermore, `service_role`, `authenticated` and `anon` have `UPDATE, DELETE, TRUNCATE` revoked on `public.app_settings` (`0004:1-2`, `0007:2`); direct table updates are only permitted to the table owner (`postgres` in `run_sql`, which fires `BEFORE UPDATE` trigger `validate_setting_mutation()` requiring `version = OLD.version + 1` and `AFTER UPDATE` trigger `audit_setting_change()` appending to `app_settings_history`) or via `public.update_setting` in an authenticated Admin session.
  - **Hosted path:** Owner updates `offers.menu_pass.price_cents` to `499` in the Admin UI (`Admin → Monetization`, which calls `update_setting` with an authenticated admin JWT), or verifies it is already `499`.
- [ ] Confirm each Stripe test price amount matches its catalog row.

## Exit gate

- [ ] Seed script in `supabase/seeds/` is idempotent (runs twice with no change) and applied in `scripts/db-tests/run.sh`
- [ ] Providers disabled; amounts match the price list
- [ ] `offers.menu_pass.price_cents` = 499 verified on hosted; path used recorded

## Manual Lovable actions

- Lovable: apply `supabase/seeds/01_payment_foundation.sql` via the `run_sql` tool in P1-WP05 after the Phase 1 schema migrations (never as a migration).
- Owner: confirm or set `offers.menu_pass.price_cents` = `499` in the Admin UI (`update_setting`).

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p1-wp04.md

# P1-WP01 — Neutral payment tables and RLS

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 1)
- **Phase:** 1 · **Depends on:** P0-WP01 · **Estimate:** 1.5 days
- **Status:** in-progress
- **Gate type:** automated
- **Actor:** Antigravity (migrations & tests), Lovable (apply File 1 probe)

## Goal

Author the additive migrations creating the neutral payment schema beside the legacy tables, unused by the app, split into ordered files so File 1 (`payment_providers` only) serves as the hosted migration pipeline probe.

## Tasks

- [x] **File 1 (pipeline probe — `0035_payment_providers_probe.sql`):** Create **only** `payment_providers` (`provider` PK, `display_name`, `mode` (`sandbox`|`live`), `enabled boolean not null default false`, `retired boolean not null default false`, `capabilities text[]`, `public_config jsonb`, timestamps), check constraints, `ENABLE ROW LEVEL SECURITY`, grants (`service_role` all; no `anon` or `authenticated` direct table grants), and RLS policy. Contains zero data statements.
- [x] **File 2 (`0036_payment_neutral_tables.sql`):** Create `payment_routes`, `catalog_prices`, `payment_customers`, `billing_subscriptions`, `payments`, `entitlements`, `payment_events`. Include `livemode boolean not null` on `catalog_prices`, `payment_customers`, `billing_subscriptions`, `payments`, and `payment_events`, and include `livemode` in their unique constraints/indexes because sandbox and live share one database and use distinct provider IDs.
- [x] `payment_events` includes `livemode boolean not null`, `followups jsonb not null default '[]'`, status (`received|processed|ignored|failed|dead`), dedupe key unique per provider, raw payload with retention timestamp.
- [x] Foreign keys, partial unique indexes (one live subscription per user; one paid pass per menu), check constraints (integer cents, ISO currency).
- [x] For each table in the same file: CREATE, REVOKE/GRANT (`service_role` all; `authenticated` SELECT only where an owner-read policy exists: `payments`, `billing_subscriptions`, `entitlements`, `payment_customers`; no `anon`), ENABLE RLS, owner-read policies (`auth.uid() = user_id`).
- [x] Add deprecation `COMMENT ON TABLE` statements to `subscriptions`, `subscription_starts`, `subscription_refunds`, `menu_purchases`.
- [x] Register both migration files in `drizzle/migrations/meta/_journal.json` so `checkMigrationNames.ts` and `scripts/db-tests/replay.sh` replay them in order.

## Exit gate

- [x] Migrations replay cleanly on disposable Postgres in CI (`database-safeguards` job) after all existing migrations (no local Postgres on development machine)
- [x] RLS read-isolation tests written (`scripts/db-tests/payment-neutral-tables.sql`, wired into `scripts/db-tests/run.sh`)
- [x] No drops, renames, type changes, data statements, or NOT NULL without default on existing tables

## Manual Lovable actions

- **Pipeline probe amendment (5 Nov 2026):** File 1 (`0035_payment_providers_probe.sql`, containing **only** `payment_providers`) is applied **alone first** by Lovable as a pipeline probe. File 2 (`0036_payment_neutral_tables.sql`) and the remaining `P1-WP02`..`P1-WP03B` files are applied together later in `P1-WP05`.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p1-wp01.md

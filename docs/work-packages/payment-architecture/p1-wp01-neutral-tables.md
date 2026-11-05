# P1-WP01 — Neutral payment tables and RLS

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 1)
- **Phase:** 1 · **Depends on:** P0-WP01 · **Estimate:** 1.5 days
- **Status:** todo
- **Gate type:** automated
- **Actor:** Antigravity

## Goal

Author the additive migration creating the neutral payment schema beside the legacy tables, unused by the app.

## Tasks

- [ ] Create `payment_providers` (`id`, `mode` sandbox|live, `enabled boolean default false`, `retired boolean default false`, capabilities), `payment_routes`, `catalog_prices`, `payment_customers`, `billing_subscriptions`, `payments`, `entitlements`, `payment_events`.
- [ ] `payment_events` includes `livemode boolean not null`, `followups jsonb not null default '[]'`, status (`received|processed|ignored|failed|dead`), dedupe key unique per provider, raw payload with retention timestamp.
- [ ] Foreign keys, partial unique indexes (one live subscription per user; one paid pass per menu), check constraints (integer cents, ISO currency).
- [ ] For each table in the same file: CREATE, GRANT (service_role all; authenticated SELECT only where an owner-read policy exists; no anon), ENABLE RLS, policies.
- [ ] Add deprecation comments to `subscriptions`, `subscription_starts`, `subscription_refunds`, `menu_purchases`.
- [ ] Timestamp the file so it orders first in the Phase 1 set.

## Exit gate

- [ ] Migration replays cleanly on a disposable Postgres after all existing migrations
- [ ] RLS read-isolation tests written (run in P1-WP05)
- [ ] No drops, renames, type changes or NOT NULL without default on existing tables

## Manual Lovable actions

- **Phase 1 batch rule.** This WP authors migration files only. They stay as separate ordered files and are applied together in one Lovable run in P1-WP05. Do not ask Lovable to apply them individually.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p1-wp01.md

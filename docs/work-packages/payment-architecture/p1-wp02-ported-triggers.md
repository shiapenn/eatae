# P1-WP02 — Port safety triggers and legacy isolation test

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 1)
- **Phase:** 1 · **Depends on:** P1-WP01 · **Estimate:** 1 days
- **Status:** in-progress
- **Gate type:** automated
- **Actor:** Antigravity

## Goal

Port the existing safety triggers to the neutral tables and prove legacy triggers cannot affect them.

## Tasks

- [x] Port in `drizzle/migrations/0037_payment_safety_triggers.sql`:
  - Set-once subscription start (`preserve_billing_subscription_start` on `billing_subscriptions`)
  - Refunded-subscription regrant guard (`prevent_refunded_billing_subscription_regrant` on `billing_subscriptions`)
  - Refund-facts preservation & set-once Menu Pass purchase context (`preserve_payment_refund_and_context_facts` on `payments`)
  - Payment retention (`prevent_paid_or_refunded_payment_delete` — no hard delete of paid/partially_refunded/refunded/disputed rows) and deleted-menu retention shortening (`shorten_deleted_menu_retention_on_payment` on `payments`)
  - Revoked-entitlement guard (`guard_revoked_entitlement` on `entitlements`)
- [x] SQL test (`scripts/db-tests/payment-safety-triggers.sql`): writes to each dormant legacy table (`subscriptions`, `subscription_starts`, `subscription_refunds`, `menu_purchases`) fire legacy triggers without changing any neutral-table row.
- [x] SQL suite wired into `scripts/db-tests/run.sh` and tested against disposable Postgres in CI (`database-safeguards`).

## Exit gate

- [x] Each trigger has a passing SQL suite on the disposable Postgres in CI (`database-safeguards`; no local Postgres on development machine)
- [x] Legacy isolation test passes

## Manual Lovable actions

- **Phase 1 batch rule.** This WP authors migration files only (`0037_payment_safety_triggers.sql`). They stay as separate ordered files and are applied together in one Lovable run in P1-WP05 (after the `0035` pipeline probe). Do not ask Lovable to apply them individually.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p1-wp02.md

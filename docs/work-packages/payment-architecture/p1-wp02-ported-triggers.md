# P1-WP02 — Port safety triggers and legacy isolation test

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 1)
- **Phase:** 1 · **Depends on:** P1-WP01 · **Estimate:** 1 days
- **Status:** todo
- **Gate type:** automated
- **Actor:** Antigravity

## Goal

Port the existing safety triggers to the neutral tables and prove legacy triggers cannot affect them.

## Tasks

- [ ] Port: refunded-subscription regrant guard, refund-facts preservation, payment retention (no hard delete of paid/refunded rows), set-once subscription start, revoked-entitlement guard.
- [ ] SQL test: writes to each dormant legacy table fire legacy triggers without changing any neutral-table row.
- [ ] One SQL suite per trigger in `scripts/db-tests/`.

## Exit gate

- [ ] Each trigger has a passing SQL suite on the disposable Postgres
- [ ] Legacy isolation test passes

## Manual Lovable actions

- **Phase 1 batch rule.** This WP authors migration files only. They stay as separate ordered files and are applied together in one Lovable run in P1-WP05. Do not ask Lovable to apply them individually.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p1-wp02.md

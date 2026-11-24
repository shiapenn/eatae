# P3-WP02 — sync-catalog for Paddle

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 3)
- **Phase:** 3 · **Depends on:** P3-WP01 · **Estimate:** 1 days
- **Status:** staged (outline only)
- **Amended:** Split into `P3-WP02a` (neutral `sync-catalog` fix, Stripe path), `P3-WP02b` (Paddle validate-only + `PaddleApiClient.getPrice`), `P3-WP02c` (Paddle `create-checkout`), `P3-WP02d` (Paddle `manage`), `P3-WP02e` (refund accounting SQL), and `P3-WP02f` (Paddle `reconcile`). Refund capability for Paddle v1 is **omitted on purpose** (refunds are issued in the Paddle dashboard; the app hides self-service refund for Paddle).
- **Gate type:** both
- **Actor:** Antigravity, Lovable

## Goal

Validate Paddle product and price IDs and fill `catalog_prices`.

## Tasks

- [ ] Staged: the full spec is written after the Phase 2 gate passes, using the final `apply_payment_event` signature and Phase 0 fixtures.

## Exit gate

- [ ] IDs validated against the Paddle API; catalog rows filled

## Manual Lovable actions

- Lovable: add Paddle sandbox API secret; deploy.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p3-wp02.md

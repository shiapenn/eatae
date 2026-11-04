# P1-WP01 — Neutral payment tables and RLS

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 1)
- **Phase:** 1 · **Depends on:** p0-wp01, p0-wp06 · **Estimate:** 1.5 days
- **Status:** todo
- **Gate type:** both

## Goal

Migrations for payment_providers, payment_routes, catalog_prices, payment_customers, billing_subscriptions, payments, entitlements, payment_events with FKs, partial unique indexes, checks and RLS.

## Acceptance criteria

- [ ] Additive-only migration applies cleanly
- [ ] RLS read isolation tested

## Manual Lovable steps

Apply migrations through Lovable.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p1-wp01.md

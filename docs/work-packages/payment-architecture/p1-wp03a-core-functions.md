# P1-WP03A — Core transactional functions

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 1)
- **Phase:** 1 · **Depends on:** P1-WP01 · **Estimate:** 1.5 days
- **Status:** in-progress
- **Gate type:** automated
- **Actor:** Antigravity

## Goal

Author `apply_payment_event` and `resolve_checkout_route` under new names, leaving existing resolvers untouched.

## Tasks

- [x] `apply_payment_event(event_id)`: SECURITY DEFINER, fixed search_path, service-only grant; per-subject advisory lock (`pg_advisory_xact_lock`) so concurrent applications serialize; applies the event matrix to payments, subscriptions and entitlements; marks the event processed; records follow-ups.
- [x] `resolve_checkout_route(user, offer, region, currency, livemode)`: returns provider and catalog price from enabled providers and routes only.
- [x] Do not replace `get_effective_limits`, `consume_usage_quota_for` or `refund_eligibility_for` (P2-WP05 does).

## Exit gate

- [x] Event-matrix, duplicate, out-of-order (refund before checkout) and concurrency suites pass in CI (`database-safeguards`)
- [x] Execute revoked from public, anon and authenticated

## Manual Lovable actions

- **Phase 1 batch rule.** This WP authors migration files only (`0038_payment_core_functions.sql`). They stay as separate ordered files and are applied together in one Lovable run in P1-WP05 (after the `0035` pipeline probe). Do not ask Lovable to apply them individually.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p1-wp03a.md

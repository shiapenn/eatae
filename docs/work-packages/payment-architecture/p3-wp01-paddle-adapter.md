# P3-WP01 — Paddle adapter

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 3)
- **Phase:** 3 · **Depends on:** P2-WP08, P0-WP05 · **Estimate:** 2 days
- **Status:** done
- **Gate type:** automated
- **Actor:** Antigravity

## Goal

Paddle `PaymentAdapter` built from the Phase 0 fixtures. Must pass the same contract suite as Stripe.

## Tasks

- [ ] Staged: the full spec is written after the Phase 2 gate passes, using the final `apply_payment_event` signature and Phase 0 fixtures.

## Exit gate

- [x] Contract suite (the same shared contract suite passed by Stripe) passes for Paddle BEFORE any sandbox testing
- [x] All Paddle fixtures map correctly

## Manual Lovable actions

- None.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p3-wp01.md

## Evidence

- Merged in PR #91 (`5216fd1f`): `supabase/functions/_shared/payments/paddle/adapter.ts` and `supabase/functions/_shared/payments/paddle/__tests__/adapter.test.ts`.
- `40 passed | 0 failed` in `paddle/__tests__/adapter.test.ts` (10 shared adapter contract tests, 1 registry/capability test, 18 Phase 0 fixtures, 1 unmodified menu-pass `ValidationError` assertion, 10 synthetic status/adjustment tests).
- All 18 Phase 0 fixtures mapped; the 5 fixtures that map to `unknown` are:
  - `transaction-payment-failed-01.json` (`transaction.payment_failed`)
  - `transaction-updated-01.json` (`transaction.updated`)
  - `customer-created-01.json` (`customer.created`)
  - `adjustment-refund-menu-pass-01.json` (`adjustment.created`, `pending_approval`)
  - `adjustment-refund-subscription-01.json` (`adjustment.created`, `pending_approval`)

# P3-WP03 — Paddle.js overlay and management links

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 3)
- **Phase:** 3 · **Depends on:** P3-WP02c · **Estimate:** 1 days
- **Status:** staged (outline only)
- **Gate type:** both
- **Actor:** Antigravity, Lovable

## Goal

Overlay checkout in `useCheckout` and Paddle management links on the billing page.

## Tasks

- [ ] Staged: the full spec is written after the Phase 2 gate passes, using the final `apply_payment_event` signature and Phase 0 fixtures.

## Exit gate

- [ ] Browser tests for overlay states pass

## Manual Lovable actions

- Lovable: add client token; publish.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p3-wp03.md

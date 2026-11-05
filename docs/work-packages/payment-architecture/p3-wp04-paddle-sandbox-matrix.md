# P3-WP04 — Paddle sandbox scenario matrix

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 3)
- **Phase:** 3 · **Depends on:** P3-WP02, P3-WP03 · **Estimate:** 1 days
- **Status:** staged (outline only)
- **Gate type:** both
- **Actor:** Antigravity, Owner

## Goal

Run the 23-scenario matrix in Paddle sandbox.

## Tasks

- [ ] Staged: the full spec is written after the Phase 2 gate passes, using the final `apply_payment_event` signature and Phase 0 fixtures.

## Exit gate

- [ ] All simulable scenarios pass and are recorded

## Manual Lovable actions

- None.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p3-wp04.md

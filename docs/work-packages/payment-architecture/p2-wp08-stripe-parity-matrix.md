# P2-WP08 — Stripe parity scenario matrix

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 2)
- **Phase:** 2 · **Depends on:** P2-WP06 · **Estimate:** 1 days
- **Status:** todo
- **Gate type:** both
- **Actor:** Antigravity, Owner (Stripe test dashboard)

## Goal

Run the 23-scenario matrix against Stripe test mode. The contract suite already passed in P2-WP02.

## Tasks

- [ ] Run every scenario; record outcome per row.
- [ ] The hosted Stripe test webhook is allowed for this gate (before Paddle go-live only, DL13).

## Exit gate

- [ ] All 23 scenarios pass and are recorded
- [ ] `bun run verify`, DB suites and Deno tests green in CI

## Manual Lovable actions

- None beyond the release train already applied.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p2-wp08.md

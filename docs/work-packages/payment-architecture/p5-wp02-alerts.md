# P5-WP02 — Operational alerts

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 5)
- **Phase:** 5 · **Depends on:** P5-WP01 · **Estimate:** 1 days
- **Status:** staged (outline only)
- **Gate type:** both
- **Actor:** Antigravity, Lovable

## Goal

Email alerts: dead events, signature-failure spike, reconcile drift, webhook silence.

## Tasks

- [ ] Staged: the full spec is written after Paddle go-live.

## Exit gate

- [ ] Alert test events received by the operator

## Manual Lovable actions

- Lovable: deploy; add alert secrets.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p5-wp02.md

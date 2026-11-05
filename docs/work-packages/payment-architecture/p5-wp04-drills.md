# P5-WP04 — Operational drills

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 5)
- **Phase:** 5 · **Depends on:** P5-WP02, P5-WP03 · **Estimate:** 1 days
- **Status:** staged (outline only)
- **Gate type:** manual
- **Actor:** Owner, Antigravity

## Goal

Rotate a webhook secret; replay a day into a scratch database; recover a bad deploy; revoke a fraudulent entitlement; delete an account with an active Paddle customer.

## Tasks

- [ ] Staged: the full spec is written after Paddle go-live.

## Exit gate

- [ ] Every drill completed once with notes

## Manual Lovable actions

- Lovable: as each runbook requires.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p5-wp04.md

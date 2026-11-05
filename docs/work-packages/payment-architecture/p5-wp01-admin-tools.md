# P5-WP01 — Admin payment tools

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 5)
- **Phase:** 5 · **Depends on:** P3-WP05 · **Estimate:** 1.5 days
- **Status:** staged (outline only)
- **Gate type:** both
- **Actor:** Antigravity, Lovable

## Goal

Event list and filter, replay, mark dead; stuck pending payments; audited grant and revoke; payments CSV export.

## Tasks

- [ ] Staged: the full spec is written after Paddle go-live.

## Exit gate

- [ ] Admin-only access tested
- [ ] Replay and grant/revoke audited

## Manual Lovable actions

- Lovable: publish.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p5-wp01.md

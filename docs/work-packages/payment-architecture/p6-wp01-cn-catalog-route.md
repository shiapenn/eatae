# P6-WP01 — CNY catalog and CN route

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 6)
- **Phase:** 6 · **Depends on:** P3-WP05 · **Estimate:** 1 days
- **Status:** staged (outline only)
- **Gate type:** both
- **Actor:** Antigravity, Lovable, Owner

## Goal

Separate CNY Menu Pass catalog row (no dynamic conversion); `CN` route; subscription UI hidden for that route.

## Tasks

- [ ] Optional, skeleton only (DL9). Build only after Phase 3 is live and a China-capable merchant account exists.

## Exit gate

- [ ] CN route offers Menu Pass only

## Manual Lovable actions

- Lovable: apply migration; publish.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p6-wp01.md

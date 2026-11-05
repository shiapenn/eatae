# P5-WP03 — Write the ten runbooks

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 5)
- **Phase:** 5 · **Depends on:** P3-WP05 · **Estimate:** 1 days
- **Status:** staged (outline only)
- **Gate type:** manual
- **Actor:** Antigravity (draft), Owner (review)

## Goal

Runbooks: go-live and provider switch; secret rotation; replay; dead event; provider outage; refund and chargeback; manual grant and revoke; backup and restore; account deletion with an active subscription; entity transition.

## Tasks

- [ ] Staged: the full spec is written after Paddle go-live.

## Exit gate

- [ ] All ten runbooks committed under docs/guides/

## Manual Lovable actions

- None.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p5-wp03.md

# P6-WP02 — WeChat Pay and Alipay adapters

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 6)
- **Phase:** 6 · **Depends on:** P6-WP01 · **Estimate:** 6 days
- **Status:** staged (outline only)
- **Gate type:** automated
- **Actor:** Antigravity, Lovable

## Goal

Adapters with checkout, webhook, optional refund and the optional `ack()` hook; QR modal; certificate rotation.

## Tasks

- [ ] Optional, skeleton only (DL9). Build only after Phase 3 is live and a China-capable merchant account exists.

## Exit gate

- [ ] Contract suite passes for both

## Manual Lovable actions

- Lovable: deploy; add secrets.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p6-wp02.md

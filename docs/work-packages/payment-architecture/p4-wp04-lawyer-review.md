# P4-WP04 — Lawyer review and decision-log sign-off

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 4)
- **Phase:** 4 · **Depends on:** P4-WP01, P4-WP02, P4-WP03 · **Estimate:** external days
- **Status:** todo
- **Gate type:** manual
- **Actor:** Owner

## Goal

A qualified lawyer reviews the Phase 4 legal and Merchant of Record copy, ensures consistency with the public site already approved by Paddle Live on `2026-11-12` (`P0-WP02`), and checks whether any material update to Terms, Refund Policy, or seller entity requires notifying Paddle (_unverified — confirm against Paddle Seller Terms_). Results are recorded in the decision log and gate `P3-WP05`.

## Tasks

- [ ] Owner engages the reviewer; records date, scope and outcome in the plan's decision log.
- [ ] Verify consistency between the Phase 4 legal updates and the site reviewed/approved by Paddle on `2026-11-12` (`https://eatae.xyz`), so updates clarify Merchant of Record / tax / cookie facts without changing approved product scope or pricing model.
- [ ] Confirm with counsel / Paddle Seller Terms whether a material change to Terms of Service, Refund Policy, or legal entity status (`individual` -> `company`) requires notifying Paddle Support / Account Compliance (_unverified_).
- [ ] Required changes become a new dated legal version via the P4-WP00 templates.

## Exit gate

- [ ] Review recorded in the decision log
- [ ] Required changes published

## Manual Lovable actions

- Lovable: publish any revised version.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p4-wp04.md

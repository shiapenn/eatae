# P4-WP01 — Seller disclosure and governing law

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 4)
- **Phase:** 4 · **Depends on:** P4-WP00 · **Estimate:** 1 days
- **Status:** todo
- **Gate type:** both
- **Actor:** Antigravity, Lovable

## Goal

Show the correct seller and Merchant of Record disclosure in EN/ZH, and move the interim governing-law clause behind `billing.entity_status`.

## Tasks

- [ ] Footer, pricing and checkout disclosure read from the profile.
- [ ] Governing-law clause renders only for the matching `entity_status` and changes when the status becomes `company`.
- [ ] Guard: no provider name appears as literal text in legal or marketing content.

## Exit gate

- [ ] Provider-name literal guard green
- [ ] Clause switches with `entity_status` (test both values, EN/ZH)

## Manual Lovable actions

- Lovable: publish (before the Paddle live submission).

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p4-wp01.md

# P0-WP02 — Paddle sandbox and live application

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 0)
- **Phase:** 0 · **Depends on:** none · **Estimate:** 0.5 (+ external wait) days
- **Status:** todo
- **Gate type:** manual
- **Actor:** Owner

## Goal

Have a working Paddle sandbox and a submitted live application, timed so Paddle's reviewers see the final public pages.

Phase 1 does not wait for this WP. Phase 3 go-live depends on approval.

## Tasks

- [ ] Owner confirms the Paddle sandbox account works and records the seller type (individual).
- [ ] Submit the live application once P4-WP00 to P4-WP03 drafts are published (pricing, terms, refund, privacy and cookie pages name the correct seller).
- [ ] Record every Paddle review request (documents, website comments, legal-page comments) with date in the execution report; open follow-up items where changes are needed.
- [ ] Record the approval date (gates P3-WP05).

## Exit gate

- [ ] Paddle sandbox account working
- [ ] Live application submitted after Phase 4 drafts were published
- [ ] All Paddle review feedback logged; approval date recorded when received

## Manual Lovable actions

- None in Lovable. Owner works in the Paddle dashboard.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p0-wp02.md

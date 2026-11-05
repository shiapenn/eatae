# P4-WP03 — Checkout branding, receipts and cookie notice

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 4)
- **Phase:** 4 · **Depends on:** P4-WP01, P4-WP02, P2-WP06 · **Estimate:** 0.5 days
- **Status:** todo
- **Gate type:** both
- **Actor:** Antigravity, Owner, Lovable

## Goal

Align checkout branding, receipt display and the cookie notice with the renamed portal marker, ready for Paddle review.

## Tasks

- [ ] Cookie notice EN/ZH names the marker renamed in P2-WP06 (no `stripe_portal_active`).
- [ ] Owner sets Paddle checkout branding (logo, name) in the Paddle dashboard.
- [ ] Receipt display localized from provider-neutral fields.

## Exit gate

- [ ] Cookie notice matches the actual marker name (test)
- [ ] Pages ready for Paddle review

## Manual Lovable actions

- Lovable: publish (before the Paddle live submission).
- Owner: Paddle checkout branding.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p4-wp03.md

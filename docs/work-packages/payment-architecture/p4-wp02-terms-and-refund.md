# P4-WP02 — Terms of sale and refund guarantee alongside Paddle

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 4)
- **Phase:** 4 · **Depends on:** P4-WP00 · **Estimate:** 1 days
- **Status:** todo
- **Gate type:** both
- **Actor:** Antigravity (draft), Owner (approval)

## Goal

Rewrite the refund and terms copy so Eatae's 30-day guarantee coexists with Paddle's own buyer terms, without restating them.

## Tasks

- [ ] Refund text: state Eatae's guarantee and eligibility; refer to the seller's buyer terms through the `{sellerName}` placeholder; do not copy Paddle's terms.
- [ ] Keep the email-only refund request route.
- [ ] Mark all copy as engineering output pending lawyer review (P4-WP04); it is not legal advice.

## Exit gate

- [ ] EN/ZH parity tests pass
- [ ] No restatement of provider terms; no provider literal
- [ ] Owner approves the draft for publication

## Manual Lovable actions

- Lovable: publish (before the Paddle live submission).

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p4-wp02.md

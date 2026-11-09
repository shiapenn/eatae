# P2-WP04 — Rewrite billing edge functions

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 2)
- **Phase:** 2 · **Depends on:** P2-WP02, P2-WP03 · **Estimate:** 2.5 days
- **Status:** todo
- **Gate type:** both
- **Actor:** Antigravity (code), Lovable (deploy)

## Goal

Rewrite user-facing billing functions on the neutral router.

> [!IMPORTANT]
> **Missing Amount Guardrail:** The 15 baseline price literals include silent amount fallbacks `?? 499` in legacy payment paths (`fulfillment.ts:239` and `288`, `stripe-adapter.ts:46`, `check-subscription:207`, `verify-menu-purchase:176` and `232`, `create-checkout:185`). **Rule:** Adapters and handlers must raise a typed error when an amount is missing; never default to a price.

## Tasks

- [ ] `create-checkout`, `manage-subscription`, `get-billing-status` (replaces `check-subscription`), `get-payment-status`, `get-purchase-receipt`, `sync-catalog` (Stripe), `delete-account` update.
- [ ] Replace silent `?? 499` amount fallbacks with explicit typed error validation.
- [ ] Keep old function names deployed until P2-WP06 is published; delete them in a follow-up after the window.
- [ ] Preserve existing rate limits, opaque error references and the origin allowlist.

## Exit gate

- [ ] Deno tests for validation, authorization and error shapes pass
- [ ] Old function names still respond during the window

## Manual Lovable actions

- Lovable: deploy all listed functions in release-train step 2.
- **Phase 2 release train.** P2-WP04, P2-WP05 and P2-WP06 may merge as separate pull requests but are applied in ONE maintenance window, in this order: (1) Lovable applies the cutover migration (P2-WP05); (2) Lovable deploys the functions (P2-WP03, P2-WP04, P2-WP07); (3) Lovable publishes the frontend (P2-WP06). Old function names stay deployed until P2-WP06 is published, so the live app never calls a deleted function. `rollback.sql` (P2-WP05) reverses step 1 with one apply.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p2-wp04.md

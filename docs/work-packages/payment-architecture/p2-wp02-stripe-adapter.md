# P2-WP02 — Stripe adapter with parity

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 2)
- **Phase:** 2 · **Depends on:** P2-WP01 · **Estimate:** 2 days
- **Status:** done
- **Gate type:** automated
- **Actor:** Antigravity

## Goal

Re-express existing Stripe behavior as a `PaymentAdapter` and pass the contract suite before any cutover.

Contract names are fixed: `PaymentAdapter` and `NormalizedPaymentEvent`, exported with `PAYMENT_CONTRACT_VERSION` (see P1-WP06 and docs/contracts/payment-adapter.md).

> [!IMPORTANT]
> **Notes for adapter authors:** See [Adapter mapping rules in docs/contracts/payment-adapter.md](../../contracts/payment-adapter.md#adapter-mapping-rules-provisional-until-the-p1-wp06-freeze) for database-aligned mapping requirements (including `payment.amountCents` carrying the refunded amount on `payment.refunded`, customer linkage rules, and period date conditions).
>
> **Missing Amount Guardrail:** The 15 baseline price literals include silent amount fallbacks `?? 499` in legacy payment paths (`fulfillment.ts:239` and `288`, `stripe-adapter.ts:46`, `check-subscription:207`, `verify-menu-purchase:176` and `232`, `create-checkout:185`). **Rule:** Adapters and handlers must raise a typed error when an amount is missing; never default to a price.

## Tasks

- [ ] Webhook mapping (plus subscription dispute), checkout, upgrade/downgrade with existing proration rules, cancel, resume, portal links, receipts, reconcile.
- [ ] Replace email-based customer lookup with `payment_customers`.
- [ ] Eliminate silent `?? 499` amount fallbacks by raising typed errors when amount is missing.
- [ ] Convert the Stripe-shaped suites into recorded-fixture adapter tests (no network, no secrets).

## Exit gate

- [ ] Contract suite passes for Stripe
- [ ] Fixture tests pass with no network access

## Manual Lovable actions

- None.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p2-wp02.md

## Evidence

- `StripeRestClient + StripePaymentAdapter (AX1 & AX4)` unit tests in `supabase/functions/manage-subscription/__tests__/manage-subscription.test.ts` pass; Deno suite `202 passed` (PR #88 `02fd2689` / CI `44472650797`).
- Live Stripe sandbox parity verified across Accounts B, C, and D (see `p2-wp03-unified-webhook.md`, `p2-wp04-edge-functions.md`, `p2-wp06-frontend-cutover.md`, and `p2-wp08-stripe-parity-matrix.md`).

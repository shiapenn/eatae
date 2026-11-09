# P2-WP02 — Stripe adapter with parity

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 2)
- **Phase:** 2 · **Depends on:** P2-WP01 · **Estimate:** 2 days
- **Status:** todo
- **Gate type:** automated
- **Actor:** Antigravity

## Goal

Re-express existing Stripe behavior as a `PaymentAdapter` and pass the contract suite before any cutover.

Contract names are fixed: `PaymentAdapter` and `NormalizedPaymentEvent`, exported with `PAYMENT_CONTRACT_VERSION` (see P1-WP06 and docs/contracts/payment-adapter.md).

> [!IMPORTANT]
> **Notes for adapter authors:** See [Adapter mapping rules in docs/contracts/payment-adapter.md](../../contracts/payment-adapter.md#adapter-mapping-rules-provisional-until-the-p1-wp06-freeze) for database-aligned mapping requirements (including `payment.amountCents` carrying the refunded amount on `payment.refunded`, customer linkage rules, and period date conditions).

## Tasks

- [ ] Webhook mapping (plus subscription dispute), checkout, upgrade/downgrade with existing proration rules, cancel, resume, portal links, receipts, reconcile.
- [ ] Replace email-based customer lookup with `payment_customers`.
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

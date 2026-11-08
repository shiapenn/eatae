# P1-WP06 — Frozen contract: PaymentAdapter and NormalizedPaymentEvent

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 1)
- **Phase:** 1 · **Depends on:** P0-WP04, P0-WP05, P1-WP03A · **Estimate:** 0.5 days
- **Status:** moved to Phase 2
- **Gate type:** automated
- **Actor:** Antigravity

## Goal

Freeze the adapter interface and normalized event types after validating them against real Paddle payloads, so Phase 2 specs can rely on them.

> [!NOTE]
> **Re-homed to Phase 2:** `contract.ts` v1 is written provisionally by P2-WP01 PR 2 (Stripe re-expression) using the shape defined here; the formal freezing of the contract remains gated on the P0-WP05 Paddle fixtures before P2-WP03 (unified webhook) deploys. It is NOT deleted or superseded; it is deferred alongside the fixtures it needs.

## Tasks

- [ ] Write `supabase/functions/_shared/payments/core/contract.ts` with `PAYMENT_CONTRACT_VERSION = 1`, `PaymentAdapter` (capabilities: checkout, webhook, refund, manage, reconcile; optional `ack()` reserved for Phase 6) and `NormalizedPaymentEvent` (type union incl. `unknown`, dedupe key, integer cents, currency, `livemode`, `user_id`, provider IDs, occurred_at).
- [ ] Update `docs/contracts/payment-adapter.md` to match and mark it frozen.
- [ ] Unit test: every P0-WP05 fixture maps to a valid `NormalizedPaymentEvent` shape.

## Exit gate

- [ ] Contract file and doc committed with version 1
- [ ] All Paddle fixtures validate against the shape
- [ ] Change rule documented: additive-only after Phase 1; new event types and optional methods allowed; removals or type changes require a version bump and owner approval

## Manual Lovable actions

- None.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p1-wp06.md

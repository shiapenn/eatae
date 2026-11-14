# P1-WP06 — Frozen contract: PaymentAdapter and NormalizedPaymentEvent

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 1)
- **Phase:** 1 · **Depends on:** P0-WP04, P0-WP05, P1-WP03A · **Estimate:** 0.5 days
- **Status:** done
- **Gate type:** automated
- **Actor:** Antigravity

## Goal

Freeze the adapter interface and normalized event types after validating them against real Paddle and Stripe payloads, so Phase 2 specs can rely on them.

> [!NOTE]
> **Closed in Phase 2 (14 Nov 2026):** `contract.ts` and `types.ts` v1 were written provisionally in P2-WP01 (PR #38), validated against the 10 real Paddle sandbox fixtures (`p0-wp05-paddle-fixtures.md`) and 13 Stripe `2025-12-15.clover` fixtures (PR #46, PR #47, PR #48), and formally frozen with SHA-256 checksum enforcement in `scripts/monetization/checkFrozenContracts.ts` (PR #41).

## Tasks

- [x] Write `supabase/functions/_shared/payments/core/contract.ts` with `PAYMENT_CONTRACT_VERSION = 1`, `PaymentAdapter` (capabilities: checkout, webhook, refund, manage, reconcile; optional `ack()` reserved for Phase 6) and `NormalizedPaymentEvent` (type union incl. `unknown`, dedupe key, integer cents, currency, `livemode`, `user_id`, provider IDs, occurred_at).
- [x] Update `docs/contracts/payment-adapter.md` to match and mark it frozen (`FROZEN v1 (PAYMENT_CONTRACT_VERSION = 1)`).
- [x] Unit test: every P0-WP05 fixture (Paddle + Stripe `2025-12-15.clover`) maps to a valid `NormalizedPaymentEvent` shape (`fixtures-contract.test.ts`).

## Exit gate

- [x] Contract file and doc committed with version 1 and enforced by `scripts/monetization/checkFrozenContracts.ts` (PR #41)
- [x] All Paddle and Stripe fixtures validate against the shape (PR #38, PR #48)
- [x] Change rule documented: additive-only after Phase 1; new event types and optional methods allowed; removals or type changes require a version bump and owner approval

## Manual Lovable actions

- None.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p1-wp06.md

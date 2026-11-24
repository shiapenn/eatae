# P3-WP04 — Paddle sandbox scenario matrix

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 3)
- **Phase:** 3 · **Depends on:** P3-WP02f, P3-WP03 · **Estimate:** 1 days
- **Status:** staged (outline only)
- **Gate type:** both
- **Actor:** Antigravity, Owner

## Goal

Run the 23-scenario matrix in Paddle sandbox.

## Tasks

- [x] **First End-to-End Paddle Sandbox Menu Pass Purchase (2026-11-24):** `create-checkout` deployed (source SHA-256 `f2d90275...`) and frontend published. Real sandbox purchase succeeded: `txn_01m86hw093jrr2x32qta5esf58`, `payments.status = 'paid'` (`provider = 'paddle'`), `payment_customers` `ctm_01m86hvzz1wk7j68fjvcc20ba8` stored at checkout time, Paddle webhook events `customer.created` -> `200 ignored_unknown` and `transaction.completed` -> `200 processed`. Verified tax added in overlay: `$4.99 + $0.44 = $5.43`. Owner decision: the Paddle overlay stays for v1.
- [ ] New matrix scenarios added after first purchase:
  - [ ] Buyer tries `quantity > 1` in overlay -> must be impossible (`allowQuantity: false` in `Paddle.Initialize` / `Checkout.open` AND Paddle price `quantity.minimum === 1, quantity.maximum === 1` enforced by `sync-catalog` and `checkPaddleCatalog.ts`).
  - [ ] Buyer tries to change email in overlay ("Not you? Change") -> must be impossible (`allowLogout: false` in `Paddle.Initialize` / `Checkout.open`).
  - [ ] Home Chef sandbox purchase events observed end-to-end: `transaction.completed`, `subscription.created`, `subscription.activated` all `200 processed`, `billing_subscriptions` active, entitlement granted.
- [ ] **P4 Copy Item (Tax Disclosure):** Pricing copy must state `"plus tax where applicable"` because the Paddle overlay adds tax on top of catalog price (verified on first sandbox purchase: `$4.99 + $0.44 = $5.43`).
- [ ] Prerequisite (`PD4` `custom_data` capture round): runs after `P3-WP02c` and `P3-WP03` (before the sandbox matrix), capturing Menu Pass and Subscription flows through our own checkout so `custom_data.user_id` and `menu_id` are verified on `transaction.*`, `subscription.*`, and `adjustment.*` events (plus simulator-generated chargeback fixture clearly labelled `simulator-generated`).
- [ ] Retry timestamp observation (`P3-WP01d`): during the sandbox matrix, observe the `Paddle-Signature` `ts` timestamp on a real Paddle retry delivery against `DEFAULT_PADDLE_SIGNATURE_TOLERANCE_SECONDS` (`30` seconds) to confirm whether Paddle re-signs retries with a fresh `ts` or reuses the original timestamp.

## Exit gate

- [ ] All simulable scenarios pass and are recorded

## Manual Lovable actions

- None.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p3-wp04.md

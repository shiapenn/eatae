# P3-WP01c — Paddle sandbox allowlist customer lookup

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 3)
- **Phase:** 3 · **Depends on:** P3-WP01b · **Estimate:** 0.5 days
- **Status:** merged, not deployed
- **Gate type:** automated
- **Actor:** Antigravity (code), Owner (hot-file approval), Lovable (deploy)

## Goal

Resolve missing `event.userId` via `public.payment_customers` (`resolveUserIdByCustomer(provider, livemode, providerCustomerId)`) before the Paddle sandbox allowlist check in `payment-webhook/handler.ts` so Paddle sandbox lifecycle events without `custom_data` (such as `adjustment.*` and `subscription.canceled`) are not silently dropped as `ignored_disabled`.

## Tasks

- [x] Inject `resolveUserIdByCustomer` into `WebhookHandlerDeps` (`handler.ts` + `index.ts`).
- [x] Call it in step 9 only when `provider === "paddle" && environment === "sandbox" && event.type !== "unknown"` and `event.userId` is null with a non-null `providerCustomerId`.
- [x] Return HTTP `500` on lookup error (provider retries; never ignore silently); never log raw user ID or customer ID; leave Stripe sandbox unchanged.
- [x] Add 5 unit tests covering mapped allowlisted, mapped non-allowlisted, unmapped, lookup error (`500`), and Stripe sandbox unchanged.

## Exit gate

- [x] Owner approves raw diff of hot files (`payment-webhook/handler.ts`, `payment-webhook/index.ts`)
- [x] All Deno, Vitest, DB, and browser CI jobs green

## Evidence

- Merged in PR #98 (`1a05bc7b`, pre-merge head `3c9c071f` CI `45328745989` 8/8; `main` CI `45341908899` 8/8).
- Deployed state (2026-11-24): `payment-webhook` is deployed from the PR #94 build only; PR #98 is merged to `main` and NOT yet deployed.

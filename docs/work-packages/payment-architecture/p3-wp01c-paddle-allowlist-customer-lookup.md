# P3-WP01c — Paddle sandbox allowlist customer lookup

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 3)
- **Phase:** 3 · **Depends on:** P3-WP01b · **Estimate:** 0.5 days
- **Status:** staged (outline only)
- **Gate type:** automated
- **Actor:** Antigravity (code), Owner (hot-file approval), Lovable (deploy)

## Goal

Resolve missing `event.userId` via `public.payment_customers` (`resolveUserIdByCustomer(provider, livemode, providerCustomerId)`) before the Paddle sandbox allowlist check in `payment-webhook/handler.ts` so Paddle sandbox lifecycle events without `custom_data` (such as `adjustment.*` and `subscription.canceled`) are not silently dropped as `ignored_disabled`.

## Tasks

- [ ] Inject `resolveUserIdByCustomer` into `WebhookHandlerDeps` (`handler.ts` + `index.ts`).
- [ ] Call it in step 9 only when `provider === "paddle" && environment === "sandbox" && event.type !== "unknown"` and `event.userId` is null with a non-null `providerCustomerId`.
- [ ] Return HTTP `500` on lookup error (provider retries; never ignore silently); never log raw user ID or customer ID; leave Stripe sandbox unchanged.
- [ ] Add 5 unit tests covering mapped allowlisted, mapped non-allowlisted, unmapped, lookup error (`500`), and Stripe sandbox unchanged.

## Exit gate

- [ ] Owner approves raw diff of hot files (`payment-webhook/handler.ts`, `payment-webhook/index.ts`)
- [ ] All Deno, Vitest, DB, and browser CI jobs green

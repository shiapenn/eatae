# P3-WP02c — Paddle create-checkout capability

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 3)
- **Phase:** 3 · **Depends on:** P3-WP02b · **Estimate:** 1 days
- **Status:** merged, not deployed (PR #106, `ad5182f8`, `main` CI `45363973645` 8/8)
- **Gate type:** automated
- **Actor:** Antigravity

## Goal

Implement Paddle server-side transaction creation (`POST /transactions`) in `PaddlePaymentAdapter.checkout` with server-only `custom_data` (`user_id`, `payment_id`, `kind`, plus `menu_id` for `menu_pass`), customer lookup/creation with `409` re-query and `payment_customers` upsert, sandbox-only allowlist routing bypass, and a 60 s idempotency window.

## Tasks

- [x] `PaddleApiClient` (`paddle/client.ts`): `findCustomerByEmail`, `createCustomer` (re-query on `409`), `createTransaction`, `getTransaction` (reusing 8 s `AbortSignal` timeout; mocked HTTP only in CI).
- [x] `PaddlePaymentAdapter` (`paddle/adapter.ts`): optional `checkout` capability when `apiClient` is injected (`payment-webhook/index.ts` untouched); server-only `custom_data` (`user_id`, `payment_id`, `kind`, and `menu_id` for `menu_pass`); fails closed if `checkout.url` is null.
- [x] Upsert `payment_customers` (`ON CONFLICT (user_id, provider, livemode) DO NOTHING`) right after customer resolution.
- [x] Sandbox-only routing bypass (`shouldUsePaddleSandboxCheckout`): active only when `livemode === false`, `ENABLED_PAYMENT_ROUTES` contains `paddle:sandbox`, and `userId` is in `PAYMENT_SANDBOX_USER_IDS` (never active in live). Allowlisted sandbox users resolve active Paddle `catalog_prices`; everyone else routes via `resolve_checkout_route` (Stripe).
- [x] 60 s idempotency window: checks recent pending Paddle payment for `(user_id, provider, livemode, kind, menu_id)` with `provider_session_id IS NOT NULL`, re-fetches its checkout URL via `getTransaction`, and returns it without creating a duplicate transaction.
- [x] Zero contract changes (`core/contract.ts` and `core/types.ts` frozen).

## Exit gate

- [x] Deno unit tests (first payment, returning customer, `409` conflict, non-allowlisted user -> Stripe, live never bypasses, null `checkout.url`, double click) pass
- [x] Owner approved hot-file raw diff (`create-checkout/*`) and merged PR #106 (`ad5182f8`, `main` CI `45363973645` 8/8)
- [ ] Lovable deploys `create-checkout` edge function

# Payment adapter contract

Status: draft until P1-WP06 freezes it against the Phase 0 Paddle fixtures.

## Names

- `PaymentAdapter` — the interface every provider adapter implements.
- `NormalizedPaymentEvent` — the provider-independent event every webhook maps to.
- `PAYMENT_CONTRACT_VERSION` — integer constant, starts at `1`.

Source of truth once frozen: `supabase/functions/_shared/payments/core/contract.ts`.

## Capabilities

`checkout`, `webhook`, `refund`, `manage`, `reconcile`. An adapter declares the subset it supports; calling an unsupported capability throws a typed error. An optional `ack()` hook is reserved for Phase 6 wallets (WeChat Pay, Alipay) that require a provider-specific acknowledgement body.

## NormalizedPaymentEvent fields

Type (union including `unknown`), provider, dedupe key, `livemode`, `user_id`, provider IDs (customer, subscription, payment, session), amount in integer cents, ISO currency, occurred-at timestamp.

## Change rules

1. After the Phase 1 gate the contract is additive-only: new event types, new optional fields and new optional methods are allowed without a version bump.
2. Removing or renaming anything, or changing a field type, requires bumping `PAYMENT_CONTRACT_VERSION` and owner approval recorded in the plan's decision log.
3. Every adapter must pass the shared contract suite before any sandbox testing.

## Fixtures

Scrubbed provider payloads live in `docs/contracts/fixtures/<provider>/` (personal data and secrets removed).

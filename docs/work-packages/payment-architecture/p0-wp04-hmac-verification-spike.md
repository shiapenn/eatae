# P0-WP04 — Spike B: Web Crypto HMAC verification

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 0)
- **Phase:** 0 · **Depends on:** P0-WP03 · **Estimate:** 0.5 days
- **Status:** done
- **Gate type:** automated
- **Actor:** Antigravity

> [!NOTE]
> Local implementation and test suite executed ahead of P0-WP03 deployment as authorized. Depends on P0-WP03 in table is preserved. Code is purely local in `supabase/functions/_shared/payments/paddle/`; no deployment was performed.

## Goal

Implement Paddle-format HMAC-SHA256 signature verification with the Web Crypto API in Deno, using a constant-time comparison.

## Tasks

- [x] Parse the `Paddle-Signature` header (`ts=…;h1=…`).
- [x] Compute HMAC-SHA256 over `ts:rawBody`; compare in constant time.
- [x] Reject timestamps outside a configurable tolerance.
- [x] Deno tests: valid, tampered body, wrong secret, stale timestamp, malformed header.

## Exit gate

- [x] Deno test suite passes for all five cases (`supabase/functions/_shared/payments/paddle/__tests__/signature.test.ts`)
- [x] No dependency outside Web Crypto

## Manual Lovable actions

- None.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p0-wp04.md

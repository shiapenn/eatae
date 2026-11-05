# P0-WP04 — Spike B: Web Crypto HMAC verification

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 0)
- **Phase:** 0 · **Depends on:** P0-WP03 · **Estimate:** 0.5 days
- **Status:** todo
- **Gate type:** automated
- **Actor:** Antigravity

## Goal

Implement Paddle-format HMAC-SHA256 signature verification with the Web Crypto API in Deno, using a constant-time comparison.

## Tasks

- [ ] Parse the `Paddle-Signature` header (`ts=…;h1=…`).
- [ ] Compute HMAC-SHA256 over `ts:rawBody`; compare in constant time.
- [ ] Reject timestamps outside a configurable tolerance.
- [ ] Deno tests: valid, tampered body, wrong secret, stale timestamp, malformed header.

## Exit gate

- [ ] Deno test suite passes for all five cases
- [ ] No dependency outside Web Crypto

## Manual Lovable actions

- None.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p0-wp04.md

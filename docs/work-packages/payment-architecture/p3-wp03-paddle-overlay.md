# P3-WP03 — Paddle.js overlay and management links

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 3)
- **Phase:** 3 · **Depends on:** P3-WP02c · **Estimate:** 1 days
- **Status:** merged, not deployed (PR #107, `6f666d4e`, `main` CI `45363226589` 8/8)
- **Gate type:** both
- **Actor:** Antigravity, Lovable

## Goal

Dedicated `/checkout/paddle` overlay checkout route and safe redirect allowlist; Paddle management links follow in `P3-WP02d`.

## Tasks

- [x] Public client token and environment committed in `src/config/paddle.ts` (no `VITE_` env vars); tests use an obviously fake token.
- [x] Dedicated route `/checkout/paddle` (`src/pages/PaddleCheckout.tsx`, registered in `src/App.tsx`) with single-promise dynamic loader `src/lib/paddleSdk.ts` (`https://cdn.paddle.com/paddle/v2/paddle.js`; `index.html` untouched).
- [x] Default payment link configured as `https://eatae.xyz/checkout/paddle`; `useCheckout.ts` `isSafeCheckoutRedirectUrl` allows `/checkout/paddle` on `eatae.xyz` and same-origin.
- [x] On `checkout.completed`, navigates to `/checkout/return?session_id=<_ptxn>` (existing `get-payment-status` already resolves `(user, provider_session_id = txn id)`; zero backend/hot-file edits required). On `checkout.closed`, navigates to `/pricing`.

- [x] Single-init `Paddle.Initialize` per page load and 1500 ms `checkout.loaded` auto-open fallback (`Paddle.Checkout.open` called once only if `checkout.loaded` does not fire within 1500 ms).

## Exit gate

- [x] Vitest tests for `/checkout/paddle`, single-promise SDK loader, auto-open + 1500 ms fallback, and `isSafeCheckoutRedirectUrl` pass (fake token only)
- [x] PR #107 merged (`6f666d4e`, `main` CI `45363226589` 8/8)
- [ ] Frontend published on `https://eatae.xyz` via Lovable

## Manual Lovable actions

- Lovable: publish frontend (client token is committed in `src/config/paddle.ts`; no `VITE_` env var needed).

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p3-wp03.md

# P3-WP05 — Paddle go-live and rollback check

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 3)
- **Phase:** 3 · **Depends on:** P3-WP04, P4-WP00, P4-WP01, P4-WP02, P4-WP03, P4-WP04; external: Paddle live application approved (DL1) · **Estimate:** 1 days
- **Status:** staged (outline only)
- **Gate type:** both
- **Actor:** Owner, Lovable, Antigravity

## Goal

Go live on Paddle. External dependency: Paddle live application approved (DL1).

## Tasks

- [ ] Staged: the full spec is written after the Phase 2 gate passes, using the final `apply_payment_event` signature and Phase 0 fixtures.
- [ ] Owner sets the Paddle provider `mode` to live and flips `payment_providers.enabled` for Paddle through the admin setting; enables the Paddle route and disables the Stripe route.
- [ ] Remove the Stripe test endpoint from the hosted URL (DL13).
- [ ] Phase 3 execution order: `P3-WP01b` → `P3-WP01c` → `P3-WP01d` → `P3-WP02a` → `P3-WP02a2` → `P3-WP02a3` → `P3-WP02b` → `P3-WP02c` → `P3-WP03` → `P3-WP02d` → `P3-WP02e` → `custom_data` capture round → `P3-WP02f` → `P3-WP04` → `P4-WP00..04` → `P3-WP05`.
- [x] **Paddle Sandbox Verification & Deployed State (2026-11-24):** Paddle sandbox simulation `customer.created` returned `200 ignored_unknown` (`payment_events` shows `paddle/false/ignored=1`). Deployed state: `payment-webhook` deployed (source SHA-256 `d762a9b4...`), `sync-catalog` deployed (source SHA-256 `30ab9431...`), frontend published on `https://eatae.xyz`. Owner steps completed: `PADDLE_API_KEY_SANDBOX` stored in Lovable secrets, test buyer account created, Paddle default payment link configured as `https://eatae.xyz/checkout/paddle`, public Paddle sandbox client-side token committed in `src/config/paddle.ts` (no `VITE_` env vars). Lesson: secret values are write-only in Lovable; a wrong or stray-character value causes `400 invalid_signature`.
- [ ] **Paddle v1 Refund Decision:** Owner decision — Paddle refunds are dashboard-only in v1, same as Stripe (self-service `refund` capability is omitted on purpose). Neither Stripe nor Paddle has a self-service refund button in the app; both render backend refund eligibility (`CancellationModal.tsx`) and `<RefundRequestNote />` (email `info@eatae.xyz` with subject `"Refund Request"` plus link to `/legal/refund`, per Refund Policy §5; hardcoded Stripe wording in §5 is replaced in `P4-WP00`/`P4-WP02`).

## Exit gate

- [ ] Paddle live approval recorded (P0-WP02)
- [ ] Fresh Lovable security scan completed and reviewed before go-live
- [ ] One real purchase and one real refund observed end to end
- [ ] Legal pages name the correct seller; lawyer review recorded (P4-WP04)
- [ ] Rollback verified: Paddle route and offer toggles off stop new sales without touching entitlements
- [ ] `ValidationError` policy (Option B — keep HTTP `500` on `ValidationError`, rely on `create-checkout` setting `custom_data` + provider retries + reconcile) go-live gates satisfied:
  - [ ] Paddle `reconcile` capability exists before go-live
  - [ ] Paddle `create-checkout` always sets `custom_data` (`user_id`, plus `menu_id` for Menu Pass)

## Manual Lovable actions

- Lovable: add live secrets (API key, webhook secret, client token); publish.
- Owner: register the live webhook in Paddle; flip provider enabled.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p3-wp05.md

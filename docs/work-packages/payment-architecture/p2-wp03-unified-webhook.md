# P2-WP03 — Unified payment-webhook

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 2)
- **Phase:** 2 · **Depends on:** P2-WP01, P1-WP06 (frozen contract, gated on P0-WP05 fixtures), P0-WP05 (Paddle fixtures deferral deadline) · **Estimate:** 1.5 days
- **Status:** todo
- **Gate type:** both
- **Actor:** Antigravity (code), Lovable (deploy), Owner (Stripe dashboard)

## Goal

Ship the unified webhook: raw body, verify, ingest, apply, fast acknowledge, follow-ups after the response, and the livemode mismatch guard.

> [!IMPORTANT]
> **Paddle Fixtures Prerequisite:** Paddle sandbox fixtures (P0-WP05, at least 10 stored) were deferred at the Phase 0 gate sign-off (8 Nov 2026). They must exist before P2-WP03 deploys the unified `payment-webhook` function. They are not needed for P2-WP01, P2-WP02, or P2-WP04 through P2-WP06 (Stripe re-expression, no Paddle code).
>
> **Notes for adapter authors:** See [Adapter mapping rules in docs/contracts/payment-adapter.md](../../contracts/payment-adapter.md#adapter-mapping-rules-provisional-until-the-p1-wp06-freeze) for database-aligned event ingest, customer linkage, and status requirements.

## Tasks

- [ ] Read raw body; route by provider (path or query per DL5); verify signature; `ingest_payment_event`; `apply_payment_event`; return 2xx; run provider follow-up calls after the response and store them in `payment_events.followups`.
- [ ] Livemode guard: if the event's livemode differs from the provider's `mode`, store status `ignored`, send an email alert, never fulfil. Scenario 23 is the acceptance test.
- [ ] Webhook re-pointing (no double delivery): in the release window, after functions deploy, the Owner edits the existing Stripe test-mode endpoint's URL to the new `payment-webhook` URL (same endpoint, so only one is ever live) and Lovable updates the signing secret if Stripe rotates it. Never add a second endpoint alongside the old one.
- [ ] After Paddle go-live the Stripe test endpoint is removed from the hosted URL (DL13).

## Exit gate

- [ ] Scenario 23 test passes (ignored, alerted, not fulfilled)
- [ ] Duplicate and bad-signature tests pass
- [ ] Response returned before follow-ups run (timing test)
- [ ] Exactly one Stripe test endpoint exists after re-pointing

## Manual Lovable actions

- Lovable: deploy `payment-webhook` in release-train step 2.
- Owner: re-point the existing Stripe test endpoint URL after step 2.
- **Phase 2 release train.** P2-WP04, P2-WP05 and P2-WP06 may merge as separate pull requests but are applied in ONE maintenance window, in this order: (1) Lovable applies the cutover migration (P2-WP05); (2) Lovable deploys the functions (P2-WP03, P2-WP04, P2-WP07); (3) Lovable publishes the frontend (P2-WP06). Old function names stay deployed until P2-WP06 is published, so the live app never calls a deleted function. `rollback.sql` (P2-WP05) reverses step 1 with one apply.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p2-wp03.md

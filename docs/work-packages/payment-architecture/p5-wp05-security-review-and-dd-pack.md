# P5-WP05 — Security review and due-diligence pack

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 5)
- **Phase:** 5 · **Depends on:** P5-WP04 · **Estimate:** 1 days
- **Status:** staged (outline only)
- **Gate type:** both
- **Actor:** Antigravity, Owner

## Goal

Security review (RLS, webhook fuzzing, replay attack) and the due-diligence pack including the data inventory.

## Tasks

- [ ] Staged: the full spec is written after Paddle go-live.

## Exit gate

- [ ] Security findings closed or accepted
- [ ] Due-diligence pack assembled, including the data inventory

## Manual Lovable actions

- None.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p5-wp05.md

## Carried over from Phase 2

- Switch from standard Stripe secret key (used in sandbox) to restricted Stripe keys before live mode.
- `AO1` real-database CI harness moves to Phase 5.
- Lovable cannot read `auth.users`.
- `STRIPE_SECRET_KEY` is platform-managed and unused (kept on Lovable platform; runtime uses `STRIPE_SECRET_KEY_SANDBOX` / `STRIPE_WEBHOOK_SECRET_SANDBOX`).

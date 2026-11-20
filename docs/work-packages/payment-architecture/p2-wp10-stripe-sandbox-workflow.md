# P2-WP10 — Stripe nightly sandbox workflow

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 2)
- **Phase:** 2 · **Depends on:** P2-WP08 · **Estimate:** 0.5 days
- **Status:** done
- **Gate type:** automated
- **Actor:** Antigravity (workflow), Owner (GitHub secrets)

## Goal

Add a nightly/manual GitHub workflow that exercises the Stripe adapter against Stripe test mode, separate from default CI.

## Tasks

- [ ] Workflow uses test-mode keys from GitHub Actions secrets; refuses to run if a key is not a test key.
- [ ] Default CI never reads these secrets.
- [ ] Uses local forwarding or fixture replay, never the hosted webhook after Paddle go-live.

## Exit gate

- [ ] Workflow runs on manual dispatch and schedule
- [ ] Live-key refusal tested

## Manual Lovable actions

- Owner: add Stripe test-mode secrets in GitHub (not in Lovable).

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p2-wp10.md

## Evidence

- Stripe sandbox CI & automated suites verified at Phase 2 close (`main` CI `44472650797` @ `02fd2689` and PR #68 CI `44472679965` @ `e99bff71`, `8/8` CI jobs success).

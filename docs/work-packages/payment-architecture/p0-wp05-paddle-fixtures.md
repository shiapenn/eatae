# P0-WP05 — Spike C: Paddle sandbox fixtures

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 0)
- **Phase:** 0 · **Depends on:** P0-WP02, P0-WP03 · **Estimate:** 1 days
- **Status:** todo
- **Gate type:** both
- **Actor:** Owner (Paddle dashboard), Lovable (deploy, secret), Antigravity (scrub and commit)

## Goal

Capture at least 10 real Paddle sandbox webhook payloads covering purchase, subscription, cancel and refund, and store them scrubbed as contract fixtures.

## Tasks

- [ ] Lovable deploys a capture build of the P0-WP03 function (writes the raw body to a temporary, service-only location for the capture window).
- [ ] Lovable adds the Paddle sandbox webhook secret.
- [ ] Owner registers the sandbox notification destination in Paddle pointing at the P0-WP03 URL.
- [ ] Owner runs: one-off purchase, subscription start, renewal (simulated), plan change, cancel, resume, refund, and chargeback where the sandbox allows.
- [ ] Antigravity removes personal data and secrets (emails, names, addresses, IPs, tokens), keeps IDs consistent, and commits to `docs/contracts/fixtures/paddle/<event-type>-NN.json` with a README listing the source scenario.
- [ ] Verify each fixture still passes P0-WP04 verification with a re-signed test secret.
- [ ] Delete the temporary capture data and redeploy the non-capturing build.

## Exit gate

- [ ] At least 10 scrubbed fixtures committed under docs/contracts/fixtures/paddle/
- [ ] Scrub check (no emails, names, addresses, IPs or secrets) passes
- [ ] Temporary capture storage removed

## Manual Lovable actions

- Lovable: deploy capture build; add sandbox webhook secret; redeploy non-capturing build after capture.
- Owner: register the sandbox destination in the Paddle dashboard.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p0-wp05.md

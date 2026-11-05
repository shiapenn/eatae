# P0-WP03 — Spike A: path-style webhook URL and raw body

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 0)
- **Phase:** 0 · **Depends on:** none · **Estimate:** 0.5 days
- **Status:** done
- **Gate type:** both
- **Actor:** Antigravity (function and test), Lovable (deploy)

## Goal

Prove that `/functions/v1/payment-webhook/<provider>` reaches one function on the hosted backend and that the handler can read the exact raw request body. This also provides the public endpoint that P0-WP05 needs.

## Tasks

- [x] Write a minimal `payment-webhook` spike function that logs provider segment, body length and SHA-256 of the raw body (never the body). Body logging was deliberately excluded and must never be added.
- [x] Ask Lovable to deploy it; call it with path and query forms; compare body hash to the sent bytes (`printf '%s' '{"event_id":"test_probe_001","status":"ok"}' | wc -c` = `43`; `printf '%s' '{"event_id":"test_probe_001","status":"ok"}' | shasum -a 256` = `64df6f3865cba1f257907f751c53676d43f2e7152cf4438dc81ba4d331e85ec0`).
- [x] Confirm path routing (`/functions/v1/payment-webhook/paddle`) works and query routing (`?provider=paddle`) works as fallback; update DL5.
- [x] Leave the function deployed (no database writes) for P0-WP05 capture.

## Exit gate

- [x] Path form (or fallback query form) confirmed and DL5 updated (`path form confirmed; query form is the fallback`)
- [x] Raw body hash matches the sent payload byte-for-byte (`43` bytes `{"event_id":"test_probe_001","status":"ok"}` -> local `printf '%s' ... | shasum -a 256` = `64df6f3865cba1f257907f751c53676d43f2e7152cf4438dc81ba4d331e85ec0`, matching probe `bodySha256` on both path and query forms, HTTP 200, `version: "spike-a-v1"`; signed off by owner 5 Nov 2026)
- [x] No payload content written to logs (body logging was deliberately excluded; only `provider`, `source`, `pathname`, `bodyLength`, and `bodySha256` are logged)

## Manual Lovable actions

- Lovable: deploy the spike function `payment-webhook`. Pushing code does not deploy it. The function files and config.toml block must be merged onto `main` before Lovable can deploy it; Lovable's prompt must first confirm the file is present after the repository sync before deploying.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p0-wp03.md

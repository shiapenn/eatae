# P0-WP03 — Spike A: path-style webhook URL and raw body

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 0)
- **Phase:** 0 · **Depends on:** none · **Estimate:** 0.5 days
- **Status:** todo
- **Gate type:** both
- **Actor:** Antigravity (function and test), Lovable (deploy)

## Goal

Prove that `/functions/v1/payment-webhook/<provider>` reaches one function on the hosted backend and that the handler can read the exact raw request body. This also provides the public endpoint that P0-WP05 needs.

## Tasks

- [ ] Write a minimal `payment-webhook` spike function that logs provider segment, body length and SHA-256 of the raw body (never the body).
- [ ] Ask Lovable to deploy it; call it with path and query forms; compare body hash to the sent bytes.
- [ ] If path routing fails, record `?provider=` as the form and update DL5.
- [ ] Leave the function deployed (no database writes) for P0-WP05 capture.

## Exit gate

- [ ] Path form (or fallback query form) confirmed and DL5 updated
- [ ] Raw body hash matches the sent payload byte-for-byte
- [ ] No payload content written to logs

## Manual Lovable actions

- Lovable: deploy the spike function `payment-webhook`. Pushing code does not deploy it. The function files and config.toml block must be merged onto `main` before Lovable can deploy it; Lovable's prompt must first confirm the file is present after the repository sync before deploying.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p0-wp03.md

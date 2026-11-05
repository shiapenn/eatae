# P1-WP03B — Operational and admin functions

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 1)
- **Phase:** 1 · **Depends on:** P1-WP01 · **Estimate:** 1 days
- **Status:** in-progress
- **Gate type:** automated
- **Actor:** Antigravity

## Goal

Author the remaining database functions the adapters and operations need.

## Tasks

- [x] `ingest_payment_event` (dedupe insert, returns existing row on duplicate; concurrency test with advisory lock).
- [x] `get_public_catalog` (public prices from `catalog_prices` for enabled routes; anon-readable, no internal IDs).
- [x] `expire_stale_pending_payments`, `retry_failed_payment_events`, `purge_payment_event_payloads` (90-day retention, DL6).
- [x] `admin_grant_entitlement`, `admin_revoke_entitlement` (admin-role checked, audited).
- [x] `delete_payment_records_for` (anonymize, keep ledger; blocked while paid time is live).
- [x] All SECURITY DEFINER with fixed search_path and least-privilege grants.

## Exit gate

- [x] One SQL suite per function including grant checks
- [x] Admin functions refuse non-admin callers
- [x] Concurrent ingest of the same event yields one row

## Manual Lovable actions

- **Phase 1 batch rule.** This WP authors migration files only. They stay as separate ordered files and are applied together in one Lovable run in P1-WP05. Do not ask Lovable to apply them individually.

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p1-wp03b.md

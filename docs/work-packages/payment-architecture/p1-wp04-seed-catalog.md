# P1-WP04 — Seed providers, routes, catalog and Menu Pass price

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 1)
- **Phase:** 1 · **Depends on:** P1-WP01 · **Estimate:** 0.5 days
- **Status:** todo
- **Gate type:** both
- **Actor:** Antigravity (authoring), Lovable (data operation), Owner (confirm amounts)

## Goal

Seed providers (disabled), routes and the Stripe catalog at the current price list, and set `offers.menu_pass.price_cents` to 499.

## Tasks

- [ ] Seeds are **data operations, not schema migrations**: the platform migration tool accepts DDL only. Author `scripts/payments/seed-phase1.sql` (idempotent `INSERT … ON CONFLICT DO NOTHING`), executed by Lovable as a data operation in the P1-WP05 run, after the schema files.
- [ ] Providers `stripe` and `paddle` inserted with `enabled = false`, `retired = false`. Only the Owner flips `enabled`, in P3-WP05, through the admin setting.
- [ ] Catalog: Menu Pass 499; Home Chef 999 monthly / 9900 annual; Pro Host 1999 monthly / 19900 annual (USD cents), using the existing Stripe test price IDs read from settings at seed time (no IDs in code).
- [ ] `offers.menu_pass.price_cents`: first verify on the disposable Postgres whether `update_setting` can run without an authenticated admin JWT. Expected: it cannot (it checks the caller's admin role and its optimistic version). Then use a plain `UPDATE app_settings SET value = '499', version = version + 1, updated_at = now() WHERE key = 'offers.menu_pass.price_cents'` plus a matching history row, mirroring how earlier seeds wrote settings. If the history table rejects non-RPC writes, the fallback is an explicit Owner action in Admin → Settings. Record which path was used.
- [ ] Confirm each Stripe test price amount matches its catalog row.

## Exit gate

- [ ] Seed script idempotent (runs twice with no change)
- [ ] Providers disabled; amounts match the price list
- [ ] `offers.menu_pass.price_cents` = 499 with version incremented and history recorded; path used recorded

## Manual Lovable actions

- Lovable: run the seed as a data operation in the P1-WP05 run (not as a migration).

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p1-wp04.md

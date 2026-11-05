# P4-WP00 — Billing profile settings and legal templates

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 4)
- **Phase:** 4 · **Depends on:** P0-WP01 · **Estimate:** 1.5 days
- **Status:** todo
- **Gate type:** both
- **Actor:** Antigravity (code), Lovable (apply, `run_sql`, publish), Owner (Admin UI values)

## Goal

Make seller identity and processor names come from settings, so the legal and marketing pages change without a code deploy.

## Tasks

- [ ] **No data in migration files (Spike D / P0-WP06 Q3 & Q4 rule):**
  - Additive migration (numbered/timestamped after every Phase 1 file, so batches never interleave) contains **only** schema/function DDL (`get_public_billing_profile()`).
  - Initial `app_settings` rows for new keys (`billing.seller_mode` (`merchant_of_record`|`direct`), `billing.seller_name`, `billing.support_email`, `billing.entity_status` (`individual`|`company`), `billing.entity_legal_name`, `billing.entity_jurisdiction`, `billing.processors`) live in `supabase/seeds/` (`INSERT ... ON CONFLICT (key) DO NOTHING`), applied on hosted via Lovable's `run_sql` tool (and in `src/data/monetization/launch-defaults.json` + regenerated `monetization-seeds.json` for local/CI seed parity).
  - Subsequent value changes to existing `app_settings` rows are performed by the Owner in the Admin UI (`update_setting`, authenticated admin context), which increments `version` and writes `app_settings_history` atomically.
- [ ] `get_public_billing_profile()` returning only public keys; anon-readable.
- [ ] Convert EN/ZH legal JSON (terms, privacy, refund, cookies) into templates with placeholders (`{sellerName}`, `{processors}`, `{supportEmail}`, …) rendered from the profile. Ship as a new dated version under the existing legal versioning convention; keep old versions.
- [ ] Fallback: if the profile cannot load, show a neutral notice, never a stale provider name.

## Exit gate

- [ ] Changing a profile setting changes the rendered pages in both languages with no code deploy (tested with a fixture and once on preview)
- [ ] Templates render with no unresolved placeholder (test)
- [ ] Migration contains DDL only and is ordered after Phase 1 files

## Manual Lovable actions

- Lovable: apply the DDL migration; run the new `billing.*` settings seed from `supabase/seeds/` via `run_sql`; publish.
- Owner: review or update `billing.*` values in the Admin UI (`update_setting`). Publish before the Paddle live application is submitted (P0-WP02).

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p4-wp00.md

# P4-WP00 — Billing profile settings and legal templates

- **Plan:** docs/plans/payment-architecture.md (section 7, Phase 4)
- **Phase:** 4 · **Depends on:** P0-WP01 · **Estimate:** 1.5 days
- **Status:** todo
- **Gate type:** both
- **Actor:** Antigravity (code), Lovable (apply, publish), Owner (values)

## Goal

Make seller identity and processor names come from settings, so the legal and marketing pages change without a code deploy.

## Tasks

- [ ] Additive migration (timestamp after every Phase 1 file, so the batches never interleave) for anything schema-level; `app_settings` keys seeded as a data operation: `billing.seller_mode` (`merchant_of_record`|`direct`), `billing.seller_name`, `billing.support_email`, `billing.entity_status` (`individual`|`company`), `billing.entity_legal_name`, `billing.entity_jurisdiction`, `billing.processors` (list).
- [ ] `get_public_billing_profile()` returning only public keys; anon-readable.
- [ ] Convert EN/ZH legal JSON (terms, privacy, refund, cookies) into templates with placeholders (`{sellerName}`, `{processors}`, `{supportEmail}`, …) rendered from the profile. Ship as a new dated version under the existing legal versioning convention; keep old versions.
- [ ] Fallback: if the profile cannot load, show a neutral notice, never a stale provider name.

## Exit gate

- [ ] Changing a profile setting changes the rendered pages in both languages with no code deploy (tested with a fixture and once on preview)
- [ ] Templates render with no unresolved placeholder (test)
- [ ] Migration ordered after Phase 1 files

## Manual Lovable actions

- Lovable: apply the migration; run the settings seed as a data operation; publish. Publish before the Paddle live application is submitted (P0-WP02).

## Actors

- **Antigravity** — code, tests, local runs (external IDE, merged through GitHub pull requests).
- **Lovable** — apply migration, deploy functions, add secrets, publish. Pushing to GitHub does none of these.
- **Owner** — provider dashboards, accounts, legal decisions and sign-offs.

## Completion

Execution report: docs/execution-reports/YYYY-MM-DD-payment-architecture-p4-wp00.md

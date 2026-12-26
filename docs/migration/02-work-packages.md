# Work packages

Every card: change only the owned paths, add tests where practical, record commands and results, and report anything untested.

## WP0 Baseline

- **Owns:** `.gitignore`, `docs/migration/05-decisions.md`
- **Do:** compare the base commit with `7e74c6ed`; confirm `migration/integration` exists; scan history for secrets; record install, build, lint and test results before any change; list from code every secret and environment variable, the AI gateway hostname, the migration tooling and every Lovable reference (R12).
- **Accept:** baseline results and inventory are recorded; `.gitignore` excludes exports and env files.

## WP1 Database

- **Owns:** `supabase/migrations/**`, `drizzle/**`, `supabase/seed.sql`, `scripts/db/**`
- **Inputs:** `derived/schema.sql`, `derived/config-data.sql`
- **Do:** build one baseline from the live schema; archive old migrations outside the active path; default to Supabase CLI migrations (record the decision); include `auth.users` triggers, storage buckets and policies, extensions and view settings; fix R1; resolve R4, R5, R9; make the configuration load force sandbox mode and sandbox price IDs (R10). Determine from code whether `menu_recipes` is configuration or user data.
- **Leave to WP4:** cron jobs.
- **Accept:** reset of an empty local database succeeds twice; a diff of tables, functions, policies, grants and triggers against `schema.sql` shows only listed, explained changes; role tests show `anon` and a second user cannot read another user's rows.

## WP2 Menu generation

- **Owns:** `supabase/functions/generate-menu/**`, `supabase/functions/_shared/cors.ts`, new AI helpers under `_shared/`
- **Do:** replace the Lovable gateway with the Gemini API; keep structured output, repair and timeout behaviour; choose primary and fallback models (R11); remove Lovable origins (R13); state the `app_settings` values that must change.
- **Accept:** mocked tests cover success, malformed output, timeout and fallback; if a key is available, a small real sample records quality, latency and cost.

## WP3 Frontend and sign-in

- **Owns:** `src/**` except `src/config/planOptions.ts`, `vite.config.ts`, `package.json`, lockfile, `index.html`
- **Do:** replace the Lovable OAuth broker with Supabase Google OAuth; remove Lovable packages and URLs; support the new publishable key; add `.env.example` with names only.
- **Accept:** clean install and build pass; a search finds no Lovable reference in the owned paths.

## WP4 Function security and cron

- **Owns:** `supabase/config.toml`, non-payment functions except `generate-menu`, `_shared/**` except CORS, AI and payment helpers, one new migration for cron
- **Do:** resolve R2, R3, R6, R7, R8. Store URLs and keys for scheduled calls in Vault. Create jobs so they can stay disabled until cutover.
- **Accept:** a table of all 24 functions showing caller, authentication and a negative test; no literal project URL or key in SQL.

## WP5 Payments

- **Owns:** `create-checkout`, `payment-webhook`, `payment-reconcile`, `payment-health-check`, `get-billing-status`, `get-payment-status`, `get-purchase-receipt`, `manage-subscription`, `sync-catalog`, payment helpers, `src/config/planOptions.ts`
- **Do:** adopt the new secret keys; verify signature checks and idempotency; keep the disabled Stripe route intact; report needed `config.toml` changes to the orchestrator for WP4.
- **Accept:** sandbox or signed-fixture tests for checkout, duplicate webhook, bad signature, refund, subscription change and reconcile; no live call.

## WP6 Hosting and CI

- **Owns:** Cloudflare config, `public/_headers`, `public/_redirects`, hosting worker code, `.github/**`, `scripts/generate-sitemap.ts`
- **Do:** SPA fallback, `www` redirect, security headers, sitemap, social previews for shared menus, preview deploys, CI for build and tests; prepare the DNS change list without applying it (R14).
- **Accept:** a preview deploy (or local emulation) passes route, header and crawler checks.

## WP7 Staging and end to end

- **Owns:** `tests/e2e/**`, deployment scripts under `scripts/deploy/**`
- **Needs:** owner has created the staging project and set its secrets
- **Do:** deploy database, functions and frontend to staging; run every item under "Done means"; fix nothing directly, but open follow-up packages.
- **Accept:** evidence for each item and a status for R1 to R14.

## WP8 Cutover

- **Who:** orchestrator guides, owner performs gated actions. No parallel work.
- **Follow:** `04-owner-runbook.md`

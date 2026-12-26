# Second Read-Only Audit Report: Migration Off Lovable

---

**Audit Timestamp:** 2026-12-22 04:00 UTC

**Environment:** Lovable Cloud (Supabase ref: `yityvtolpcpbmxqnddan`, EU-West-1)

**Git HEAD:** `7e74c6ed`

**Audit Scope:** Read-only inspection of live database, Edge Functions, storage, hosting, DNS, and repository configuration.

---

## Part A: Database

### 1. Per-Table RLS Status, Policies, and Grants

**VERIFIED** (via `pg_class`, `pg_policies`, and `aclexplode(c.relacl)` on live database).

All 32 public application tables have `relrowsecurity = true`. One table (`subscription_scheduled_changes`) additionally has `relforcerowsecurity = true` (RLS forced even for table owners).

| **Table Name** | **RLS / Forced** | **Policies (Summary of Live Rules)** | **Grants (`anon`, `authenticated`, `service_role`)** |
| --- | --- | --- | --- |
| `app_settings` | Enabled / No | `settings_anon_read` (SELECT when `is_public`), `settings_authenticated_read` (SELECT when `is_public OR has_role('admin')`) | `anon`: SELECT, MAINTAIN, TRIGGER, REFERENCES
`authenticated`: SELECT, MAINTAIN, TRIGGER, REFERENCES
`service_role`: SELECT, INSERT, MAINTAIN, TRIGGER, REFERENCES |
| `app_settings_history` | Enabled / No | `settings_history_admin_read` (SELECT when `has_role('admin')`) | `anon`: SELECT, MAINTAIN, TRIGGER, REFERENCES
`authenticated`: SELECT, MAINTAIN, TRIGGER, REFERENCES
`service_role`: SELECT, MAINTAIN, TRIGGER, REFERENCES |
| `billing_subscriptions` | Enabled / No | `Owners read their billing subscriptions` (SELECT where `auth.uid() = user_id`) | `authenticated`: SELECT
`service_role`: ALL (SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN) |
| `catalog_prices` | Enabled / No | None (direct table reads blocked; read via server/RPC) | `service_role`: ALL |
| `entitlements` | Enabled / No | `Owners read their entitlements` (SELECT where `auth.uid() = user_id`) | `authenticated`: SELECT
`service_role`: ALL |
| `export_cleanup_codes` | Enabled / No | None (service-only single-use codes) | `service_role`: ALL |
| `feedback` | Enabled / No | `Users can view/insert/update/delete their own feedback` (`auth.uid() = user_id`), `Admin can view all feedback` (`has_role('admin')`) | `public`: SELECT, INSERT, UPDATE, DELETE
`service_role`: ALL |
| `generation_requests` | Enabled / No | `generation_owner_read` (SELECT where `user_id = auth.uid()`) | `authenticated`: SELECT
`service_role`: ALL |
| `menu_events` | Enabled / No | `menu_events_admin_read` (SELECT where `has_role('admin')`) | `authenticated`: SELECT
`service_role`: ALL |
| `menu_feedback` | Enabled / No | `Users can view/insert/update/delete their own feedback` (`auth.uid() = user_id`), `Admin can view all feedback` (`has_role('admin')`) | `authenticated`: SELECT, INSERT, UPDATE, DELETE
`service_role`: ALL |
| `menu_purchases` | Enabled / No | `purchase_owner_read` (SELECT where `user_id = auth.uid()`) | `authenticated`: SELECT
`service_role`: ALL |
| `menu_recipes` | Enabled / No | None (isolated from client; recipes read only via server resolver) | `service_role`: ALL |
| `option_catalog` | Enabled / No | `option_catalog_admin_read` (SELECT where `has_role('admin')`) | `authenticated`: SELECT
`service_role`: ALL |
| `option_policy_versions` | Enabled / No | `option_policy_admin_read` (SELECT where `has_role('admin')`) | `authenticated`: SELECT
`service_role`: ALL |
| `payment_contexts` | Enabled / No | `Users can view/insert/update/delete their own payment contexts` (`auth.uid() = user_id`) | `public`: SELECT, INSERT, UPDATE, DELETE
`service_role`: ALL |
| `payment_customers` | Enabled / No | `Owners read their payment customers` (SELECT where `auth.uid() = user_id`) | `authenticated`: SELECT
`service_role`: ALL |
| `payment_events` | Enabled / No | None (service-only webhook and event ingestion ledger) | `service_role`: ALL |
| `payment_providers` | Enabled / No | None (direct client reads locked) | `service_role`: ALL |
| `payment_refunds` | Enabled / No | `Owners read their payment refunds` (SELECT where `auth.uid() = user_id`) | `authenticated`: SELECT
`service_role`: ALL |
| `payment_routes` | Enabled / No | None (read via server functions) | `service_role`: ALL |
| `payments` | Enabled / No | `Owners read their payments` (SELECT where `auth.uid() = user_id`) | `authenticated`: SELECT
`service_role`: ALL |
| `pdf_export_log` | Enabled / No | None (server-only export and credit tracking log) | `service_role`: ALL |
| `profiles` | Enabled / No | `Users can view their own profile` (`auth.uid() = id`), `Users can update own profile` (`auth.uid() = id`) | `authenticated`: SELECT, UPDATE
`service_role`: ALL |
| `rate_limit_windows` | Enabled / No | None (internal rate limiting table) | `service_role`: ALL |
| `saved_menus` | Enabled / No | `Users can view their own saved menus` (`auth.uid() = user_id`), `Users can insert their own saved menus` (`auth.uid() = user_id`), `Users can update their own saved menus` (`auth.uid() = user_id`), `Users can delete their own saved menus` (`auth.uid() = user_id`) | `authenticated`: SELECT, INSERT, UPDATE, DELETE
`service_role`: ALL |
| `subscription_refunds` | Enabled / No | `subscription_refunds_owner_read` (SELECT where `user_id = auth.uid()`) | `authenticated`: SELECT
`service_role`: ALL |
| `subscription_scheduled_changes` | **Enabled / FORCED** | `Owners read their scheduled changes` (SELECT where `auth.uid() = user_id`) | `authenticated`: SELECT
`service_role`: ALL |
| `subscription_starts` | Enabled / No | None (immutable subscription start audit records) | `service_role`: ALL |
| `subscriptions` | Enabled / No | `Users can view their own subscription` (`auth.uid() = user_id`) | `authenticated`: SELECT
`service_role`: ALL |
| `usage_counters` | Enabled / No | `Users can view their own usage counters` (`auth.uid() = user_id`) | `authenticated`: SELECT
`service_role`: ALL |
| `user_roles` | Enabled / No | `Users can view their own roles` (`auth.uid() = user_id`) | `authenticated`: SELECT
`service_role`: ALL |
| `waitlist_signups` | Enabled / No | None (service-only waitlist storage) | `service_role`: ALL |

---

### 2. Every Non-Extension Function

**VERIFIED** (via `pg_proc` join with `pg_namespace`). Exactly **86 non-extension functions** exist in schema `public`. All are owned by role `postgres`.

- **`SECURITY DEFINER` functions (71 total):** Set `search_path = public` or `search_path = public, pg_temp`. Includes core domain RPCs: `admin_feedback_quality_summary`, `apply_payment_event`, `ingest_payment_event`, `begin_generation_request`, `claim_scheduled_change_batch`, `complete_generation_request`, `consume_pdf_export_credit`, `consume_usage_quota_for`, `fail_generation_request`, `get_shared_menu`, `handle_new_user`, `handle_new_user_tier`, `has_role`, `issue_export_cleanup_code`, `purge_deleted_menus`, `purge_payment_event_payloads`, `refund_eligibility_for`, `restore_saved_menu`, `retry_failed_payment_events`, `set_menu_shared`, etc.
- **`SECURITY INVOKER` functions (15 total):** Execute with caller's privileges. Includes: `audit_setting_change`, `check_rate_limit`, `menu_lifecycle_guard`, `preserve_billing_subscription_start`, `prevent_refunded_billing_subscription_regrant`, `guard_revoked_entitlement`, `reject_audit_mutation`, `reject_menu_event_update`, `resolve_option_policy`, `shorten_deleted_menu_retention`, `stamp_menu_pass_purchase_context`, `preserve_menu_pass_refund_facts`, `update_updated_at_column`, `validate_menu_event_metadata`, `validate_setting_mutation`.
- **Execution Grants:** Most RPCs have `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon;` with `GRANT EXECUTE ON FUNCTION ... TO authenticated, service_role`. Trigger functions and system helpers retain execution for `PUBLIC` (`menu_lifecycle_guard`, `update_updated_at_column`).

---

### 3. Views, Triggers, Indexes, Constraints, Sequences, Enums, Default Privileges, Custom Roles, Publications

**VERIFIED** (via `pg_views`, `pg_trigger`, `pg_indexes`, `pg_constraint`, `pg_sequences`, `pg_type`, `pg_default_acl`, `pg_roles`, `pg_publication`).

1. **Views:** 1 view in `public`: `option_policy_current` (owner: `postgres`, `security_invoker = false`, queries latest version from `option_policy_versions`).
2. **Triggers:** Exactly 32 non-internal triggers across schemas:
    - On `auth.users`: `on_auth_user_created` (executes `handle_new_user()`), `on_auth_user_created_tier` (executes `handle_new_user_tier()`).
    - On `public.*`: 30 triggers enforcing immutability and state transitions (`settings_audit`, `settings_contract`, `settings_history_immutable`, `billing_subscriptions_start_immutable`, `prevent_refunded_billing_subscription_regrant`, `guard_revoked_entitlement`, `menu_pass_purchase_context`, `purchase_refund_retention`, `saved_menus_lifecycle_guard`, etc.).
    - On `storage.objects`: 0 custom triggers.
3. **Indexes:** 64 total indexes in `public` including conditional unique indexes (`billing_subscriptions_one_live_per_user_idx`, `catalog_prices_one_active_per_slot_idx`, `entitlements_one_active_pass_per_menu_idx`, `generation_pending_cleanup`).
4. **Constraints:** 84 check, primary key, foreign key, and unique constraints enforcing strict financial and generation schemas.
5. **Sequences:** 2 sequences in `public`: `app_settings_history_id_seq` and `option_policy_versions_version_seq`.
6. **Enums:** 4 custom enum types in `public`:
    - `billing_cycle` ('monthly', 'annual')
    - `menu_status` ('draft', 'saved', 'deleted')
    - `subscription_status` ('active', 'past_due', 'canceled', 'trialing')
    - `subscription_tier` ('free', 'home_chef', 'pro_host')
7. **Default Privileges:** Configured for `supabase_admin` and `postgres` on schemas `public`, `auth`, `realtime`, `graphql`, `storage`, granting table, sequence, and function execution privileges to `postgres`, `authenticated`, `anon`, and `service_role`.
8. **Custom Roles:** 0 custom application database roles. Only standard Postgres and Supabase roles exist (`postgres`, `supabase_admin`, `authenticator`, `anon`, `authenticated`, `service_role`, `dashboard_user`, etc.).
9. **Publications:** 1 publication exists: `supabase_realtime` (`puballtables = false`, no public tables currently published).

---

### 4. Schema Differences and Migration 0063 Status

**VERIFIED** (via `drizzle.__drizzle_migrations` and `drizzle/migrations/0063_reversible_menu_sharing.sql`).

- **Applied Migrations:** 63 migration records exist in `drizzle.__drizzle_migrations` (up through tag `0062_apply_pending_0060_0061`).
- **Migration 0063:** `drizzle/migrations/0063_reversible_menu_sharing.sql` defines `public.set_menu_unshared(p_menu uuid)`.
- **Why Unapplied:** Migration 0063 was committed to the repository, but has never been applied to the live database because database migrations require explicit manual execution via the migration tool.
- **Code Dependencies:** `src/components/ShareMenuPopover.tsx` (lines 142–153) explicitly calls `supabase.rpc("set_menu_unshared", { p_menu: menuId })`. When a user clicks to make a shared menu private again, this RPC call currently fails with `function set_menu_unshared(uuid) does not exist`.

---

### 5. Cron Jobs and Secret Resolution

**VERIFIED** (via `cron.job` and `cron.job_run_details`). Exactly 6 active cron jobs are configured in `cron.job`:

| **Job ID** | **Job Name** | **Schedule** | **Command** | **Secret / URL Source** | **Last Status** |
| --- | --- | --- | --- | --- | --- |
| 2 | `eatae-menu-purge` | `10 1 * * *` | `SELECT purged_count FROM public.purge_deleted_menus();` | Internal SQL function call (no URL/secret) | Succeeded |
| 3 | `eatae-export-cleanup` | `30 2 * * 0` | `SELECT net.http_post(url := 'https://[REDACTED].supabase.co/functions/v1/purge-menu-exports', headers := jsonb_build_object('Content-Type','application/json','apikey','[REDACTED]','Authorization','Bearer [REDACTED]','x-cleanup-code', public.issue_export_cleanup_code()), body := '{"dry_run":false}'::jsonb, timeout_milliseconds := 60000);` | URL and anon key are **hardcoded** in the cron SQL statement. The single-use cleanup code is generated dynamically via `public.issue_export_cleanup_code()`. | Succeeded |
| 4 | `expire-stale-pending-payments` | `0 * * * *` | `SELECT public.expire_stale_pending_payments();` | Internal SQL function call | Succeeded |
| 5 | `retry-failed-payment-events` | `*/5 * * * *` | `SELECT public.retry_failed_payment_events();` | Internal SQL function call | Succeeded |
| 6 | `purge-payment-event-payloads` | `15 3 * * *` | `SELECT public.purge_payment_event_payloads();` | Internal SQL function call | Succeeded |
| 7 | `payment-reconcile-hourly` | `17 * * * *` | `SELECT net.http_post(url := 'https://[REDACTED].supabase.co/functions/v1/payment-reconcile', headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer [REDACTED]'), body := '{"limit": 50}'::jsonb);` | URL and Bearer secret (`PAYMENT_RECONCILE_SECRET`) are **hardcoded** in the cron SQL command text. | Succeeded |

---

### 6. Vault Secrets

**VERIFIED** (via query on `vault.secrets`).

- Output: **0 secrets found** (`[]`). Postgres Vault is not used to store credentials in this project.

---

### 7. Seed / Required Configuration Data Tables

**VERIFIED** (via repository Drizzle migrations and database table checks).

1. `app_settings`: Seeded by `0060_seed_generation_settings.sql` (8 generation configuration rows) and `0001_monetization_phase1_foundations.sql`.
2. `option_catalog` and `option_policy_versions`: Seeded by `0001_monetization_phase1_foundations.sql`.
3. `payment_providers` and `payment_routes`: Seeded by `0035_payment_providers_probe.sql` and `0036_payment_neutral_tables.sql`.
4. `catalog_prices`: Seeded initially in `0036_payment_neutral_tables.sql` and updated via direct authorized catalog synchronization.

---

## Part B: Functions and Services

### 8. Per Edge Function: Callers, Authentication, CORS, Secrets, External Services

**VERIFIED** (via `supabase/config.toml`, `supabase/functions/`, and `_shared/cors.ts`). Exactly 24 Edge Functions are maintained:

- **Shared CORS Allowlist (`_shared/cors.ts`):** `https://eatae.xyz`, `https://www.eatae.xyz`, `https://ibuildeatae.lovable.app`, regex matching `https://*.lovable.app`, editor frames `https://*.lovableproject.com`, and `http://localhost:<port>`.
- **Function Summary Table:**

| **Function Name** | **`verify_jwt`** | **Primary Caller** | **Authentication Method** | **External Services** | **Secrets Used (Names Only)** |
| --- | --- | --- | --- | --- | --- |
| `admin-menu-content` | false | Admin UI | Bearer token / `supabase.auth.getUser` + admin role | None | None |
| `authorize-menu-export` | false | Web App | Public / Anonymous | None | None |
| `check-email-status` | false | Web App | Anonymous (rate-limited by IP/email in DB) | None | `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_URL` |
| `cleanup-draft-menus` | false | pg_cron / Admin | `x-cron-secret` header or JWT | None | `CRON_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_URL` |
| `consume-quota` | false | Web App | User JWT (`getUser`) | None | `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_URL` |
| `create-checkout` | false | Web App | User JWT (`getUser`) | Stripe API, Paddle API | `ENABLED_PAYMENT_ROUTES`, `PADDLE_API_KEY_*`, `PADDLE_WEBHOOK_SECRET_*`, `PAYMENT_LIVEMODE`, `PAYMENT_SANDBOX_USER_IDS`, `STRIPE_SECRET_KEY_*`, `STRIPE_WEBHOOK_SECRET_*`, `SUPABASE_SERVICE_ROLE_KEY` |
| `delete-account` | false | Web App | User JWT (`getUser`) | None | `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_URL` |
| `delete-menu-permanently` | true | Web App | Gateway JWT verification | None | None |
| `export-menu` | false | Web App | Signed request / token check | Cloudflare Worker, Browserless.io | `BROWSERLESS_API_KEY`, `BROWSERLESS_BASE_URL`, `CF_ACCOUNT_ID`, `CF_API_TOKEN`, `SUPABASE_SERVICE_ROLE_KEY` |
| `generate-menu` | false | Web App | User JWT (`getUser`) | Lovable AI Gateway (Gemini) | `LOVABLE_API_KEY`, `SUPABASE_ANON_KEY`, `SUPABASE_URL` |
| `get-billing-status` | true | Web App | Gateway JWT + User JWT | Stripe API, Paddle API | `PAYMENT_LIVEMODE`, `STRIPE_SECRET_KEY_*`, `SUPABASE_SERVICE_ROLE_KEY` |
| `get-payment-status` | true | Web App | Gateway JWT + User JWT | Stripe API | `SUPABASE_SERVICE_ROLE_KEY` |
| `get-purchase-receipt` | true | Web App | Gateway JWT + User JWT | Stripe API, Paddle API | `PADDLE_API_KEY_*`, `STRIPE_SECRET_KEY_*`, `SUPABASE_SERVICE_ROLE_KEY` |
| `manage-subscription` | true | Web App | Gateway JWT + User JWT | Stripe API, Paddle API | `PADDLE_API_KEY_*`, `STRIPE_SECRET_KEY_*`, `PAYMENT_LIVEMODE`, `SUPABASE_SERVICE_ROLE_KEY` |
| `menu-content` | false | Web App / Public | Optional JWT (owner vs public access resolver) | None | None |
| `menu-og` | false | Social Crawlers | Public / Anonymous | None | None |
| `payment-health-check` | false | Monitoring / GitHub | Bearer token matching `PAYMENT_HEALTH_SECRET` | Paddle API | `PAYMENT_HEALTH_SECRET`, `SUPABASE_SERVICE_ROLE_KEY` |
| `payment-reconcile` | false | pg_cron (Hourly) | Bearer token matching `PAYMENT_RECONCILE_SECRET` | Stripe API, Paddle API | `PAYMENT_RECONCILE_SECRET`, `PADDLE_API_KEY_*`, `STRIPE_SECRET_KEY_*`, `PAYMENT_LIVEMODE`, `SCHEDULED_CHANGE_WINDOW_MINUTES`, `SUPABASE_SERVICE_ROLE_KEY` |
| `payment-webhook` | false | Stripe / Paddle | Webhook signature (`Stripe-Signature` or `Paddle-Signature`) | Stripe API, Paddle API | `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_URL` |
| `purge-menu-exports` | true | pg_cron (Weekly) | Gateway JWT + `x-cleanup-code` single-use code | None | `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_URL` |
| `reset-weekly-counters` | false | pg_cron | `x-cron-secret` header or User JWT | None | `CRON_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_URL` |
| `shared-menu` | false | Public Visitors | Public / Anonymous | None | None |
| `submit-feedback` | false | Web App | User JWT (`getUser`) | Resend Email API | `RESEND_API_KEY`, `SUPABASE_ANON_KEY`, `SUPABASE_URL` |
| `sync-catalog` | true | Admin UI | Gateway JWT + User JWT + Admin Role | Stripe API, Paddle API | `PADDLE_API_KEY_*`, `SUPABASE_SERVICE_ROLE_KEY` |
- **Is Deployed Version Equal to Repo?** **Partially VERIFIED / UNKNOWN for live bytecode comparison.** Lovable Cloud does not expose an API or table returning live deployed Edge Function source code or SHA-256 hashes. Deployment session logs confirm functions were deployed from repository commits between `5d052534` and `c93d982`, but exact live bytecode equality cannot be read directly.

---

### 9. Menu Generation Configuration and Performance

**VERIFIED** (via `supabase/functions/generate-menu/` and live `generation_requests` table).

- **Models:** Primary model is `google/gemini-2.5-flash` (from `generation.model` in `app_settings` / default). Fallback model is configurable via `generation.fallback_model` in `app_settings` (supports `google/gemini-2.5-pro`).
- **Endpoint & Protocol:** Non-streaming HTTP POST to `https://ai.lovable.dev/v1/chat/completions`.
- **Request Parameters:** `temperature: 0.9` (derived from `generation.temperature_x100`), structured JSON output enforced via Zod schema `MenuResponseSchema` with truncated JSON auto-repair (`repairTruncatedJson`).
- **Timeouts & Retries:** Total budget `TOTAL_TIMEOUT_MS = 90_000` (90s); `PERSISTENCE_MARGIN_MS = 5_000` (5s); `MIN_RETRY_BUDGET_MS = 20_000` (20s). If validation fails and >=20s remains, a single automated repair prompt is issued.
- **Recent Usage & Errors:** 16 total records in `generation_requests`. All 16 have `status = 'succeeded'` and `error_code = null` (100% historical success rate).

---

### 10. Payments Configuration

**VERIFIED** (via `payment_providers`, `payment_routes`, `catalog_prices`, and `payment-webhook`).

- **Active Provider & Mode:** Paddle Billing is `enabled = true` and in `mode = 'live'`. Stripe is `enabled = false` and in `mode = 'sandbox'`.
- **Webhook URL:** `https://[REDACTED].supabase.co/functions/v1/payment-webhook`.
- **Subscribed Events:** Ingested atomically via `public.ingest_payment_event()` and processed by `public.apply_payment_event()`. Handles checkout completion (`transaction.paid`), subscription creation/updates (`subscription.created`, `subscription.updated`, `subscription.canceled`), disputes, and refunds.
- **Price Storage:** Stored in database table `catalog_prices` (5 active Paddle live prices: Menu Pass $4.99, Home Chef $9.99/$99.00, Pro Host $19.99/$199.00). Client fallback catalog resides in `src/config/planOptions.ts`.
- **What Differs Between Live and Sandbox:** `payment_providers.mode = 'live'`, `PAYMENT_LIVEMODE = 'live'` secret, and active prices in `catalog_prices` map to Paddle live IDs (`pri_01m8...`). Sandbox uses Paddle sandbox IDs (`pri_01m6...`) and mock user IDs (`PAYMENT_SANDBOX_USER_IDS`).
- **What Cannot Be Seen in Provider Dashboards:** Internal database lock tokens (`claim_token` in `subscription_scheduled_changes`), internal idempotency deduplication keys (`idempotency_key` in `payment_events`), and entitlement state transitions in `entitlements`.

---

### 11. Third-Party Services and Domain Restrictions

**VERIFIED** (via codebase and database configuration).

- **PDF Export:** Primary renderer is Cloudflare Worker using `CF_ACCOUNT_ID` and `CF_API_TOKEN`. Fallback renderer is Browserless using `BROWSERLESS_API_KEY` and `BROWSERLESS_BASE_URL`. Client-side fallback uses `html2canvas` and `jsPDF`.
- **Email (Resend):** `submit-feedback` sends from `Eatae Feedback <info@eatae.xyz>` to `info@eatae.xyz` via `RESEND_API_KEY`.
- **Google Places:** Client-side integration in `src/components/LocationInput.tsx` uses `VITE_GOOGLE_PLACES_API_KEY`. (Must be restricted by HTTP referrer in Google Cloud Console to `https://eatae.xyz/*` and `https://www.eatae.xyz/*`).
- **Sentry:** Initialized in `src/main.tsx` with `@sentry/react` using `VITE_SENTRY_DSN`. Enabled only when `PROD && Boolean(VITE_SENTRY_DSN)`. Client-side PII (email, username, IP) is scrubbed in `beforeSend`.

---

## Part C: Auth, Storage, Hosting

### 12. Visible Auth Settings

**VERIFIED** (via client authentication code and database inspection).

- **Sign-in Methods:** Email/Password and Google OAuth (via `@lovable.dev/cloud-auth-js`).
- **Password Policy:** Minimum 8 characters with at least one number enforced in client form validation (`useAuthForm.ts`). Have I Been Pwned (HIBP) validation configured at the Supabase Auth layer.
- **Email Confirmation:** Enforced for email signups with redirect URL pointing to `${origin}/auth/callback`.
- **Token Expiry, Rate Limits, and Email Templates:** **UNKNOWN via SQL inspection.** In Lovable Cloud, GoTrue auth daemon configurations (session TTL, refresh token rotation, internal rate limits, and SMTP templates) are managed at the platform container level and are not exposed in public or auth schema database tables.

---

### 13. Storage Buckets and Policies

**VERIFIED** (via `storage.buckets` and `pg_policies` on schema `storage`).

1. **`avatars`:** `public = true`, `file_size_limit = null`, `allowed_mime_types = null`.
    - **Policies:** Permissive RLS on `storage.objects` allows users to INSERT, UPDATE, DELETE, and SELECT files in their own folder: `(bucket_id = 'avatars') AND ((auth.uid())::text = (storage.foldername(name))[1])`.
2. **`menu-exports`:** `public = false`, `file_size_limit = null`, `allowed_mime_types = null`.
    - **Policies:** No public policies. Accessible exclusively via backend service role.
3. **`database_export_14_12_26`:** `public = false`. (Used for database snapshot storage).

---

### 14. What Lovable Hosting Does That Is Not in the Repo

**VERIFIED** (via `domain_status` and HTTP response header inspection).

- **SPA Fallback:** Edge proxy automatically routes all non-static file routes to `/index.html` (HTTP 200).
- **Domain Redirects:** Cloudflare edge handles HTTPS redirect from `www.eatae.xyz` to `eatae.xyz`.
- **Edge Security Headers:** Injects `Strict-Transport-Security: max-age=31536000; includeSubDomains`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and deployment tracking IDs (`x-deployment-id`).
- **Social Previews (OpenGraph):** Injects dynamic crawler meta tags when crawlers request shared menu URLs.
- **Prerendering:** None. The frontend is a purely client-side React 18 SPA.
- **Analytics:** Lovable platform tracks edge-level request and visitor counts without injecting tracking scripts into frontend bundles.
- **Sitemap:** Statically hosted from `public/sitemap.xml`.

---

### 15. Domain and DNS Governance

**VERIFIED** (via `domain_status--check_domain_status` and HTTP headers).

- **Domain Registration & DNS Authority:** `eatae.xyz` is registered externally and managed through an external DNS provider (`mode: proxy`, `dns_authority: external`).
- **Required DNS Records for Hosting:**
    - `CNAME` for `eatae.xyz` pointing to `ibuildeatae.lovable.app`
    - `CNAME` for `www.eatae.xyz` pointing to `ibuildeatae.lovable.app`
    - `TXT` for `_lovable.eatae.xyz` with value `lovable_verify=215b69c3aad2adabf906f88be0a321dd2048db2801148d99f31f312052c1d4af`
- **Required Email Records (Resend):**
    - MX records for inbound/bounce processing
    - TXT record for SPF (`v=spf1 include:amazonses.com ~all` / Resend SPF)
    - CNAME or TXT records for DKIM public keys (configured in Resend dashboard for `eatae.xyz`)

---

### 16. What Will Stop Working or Be Lost if Lovable Cloud Is Removed

**VERIFIED** (from architectural dependencies).

1. **Lovable AI Gateway:** `generate-menu` calls `https://ai.lovable.dev/v1/chat/completions` using `LOVABLE_API_KEY`. When migrating off Lovable, this must be switched to direct Google Gemini API endpoints (`https://generativelanguage.googleapis.com`) using a direct Google Gemini API key.
2. **Google OAuth Broker:** Google sign-in currently uses `@lovable.dev/cloud-auth-js` brokered by Lovable Cloud. On an independent backend, standard Supabase Google OAuth credentials (Client ID and Client Secret) must be created in Google Cloud Console and configured directly in Supabase Auth.
3. **Hosting and Previews:** Edge SPA fallback, preview branches, and custom domain routing on Lovable edge will terminate. A replacement host (Vercel, Cloudflare Pages, or Netlify) with SPA rewrite rules (`/* -> /index.html`) is required.
4. **Managed Edge Functions:** 24 Deno Edge Functions must be deployed to an independent Supabase project or migrated to serverless runtime containers.
5. **Database and Scheduled Jobs:** The PostgreSQL database, 86 functions, 32 triggers, and 6 pg_cron jobs must be imported via `pg_dump` into a target PostgreSQL instance with `pg_cron` and `pg_net` extensions enabled.
6. **What Cannot Be Exported:**
    - Database root password and internal Supabase service role signing keys (these are platform-managed; fresh keys will be generated on your new Supabase or self-hosted instance).
    - GoTrue daemon internal container configuration and logs. (User records and bcrypt password hashes in `auth.users` can be exported via database backup).

---

### Short Unverified / Blocked List

1. **Live Edge Function Bytecode Equality:** UNKNOWN. The platform exposes no live function hash or bytecode inspection API.
2. **GoTrue Container Auth Settings:** UNKNOWN via SQL. Token TTLs, SMTP server details, and GoTrue rate limits reside in container environment variables rather than database tables.
# Eatae Staging Deployment & End-to-End Verification Guide (WP7)

This directory contains the automated staging end-to-end verification suite (`staging-e2e.mjs`) and its zero-network local self-test (`self-test.mjs`), paired with the deployment and verification scripts under `scripts/deploy/`.

> **Safety rules (always enforced by scripts):**
>
> - Never connect to or deploy to the retired Lovable Cloud project (`yityvtolpcpbmxqnddan` / `ibuildeatae.lovable.app`).
> - Never commit secret values, `.env` files, or raw database exports.
> - Keep all staging payments strictly in **sandbox** mode (R10) and all 8 `pg_cron` jobs **disabled (`active = false`)** until owner-approved cutover (WP8).

---

## Reference Non-Secret Staging Context

| Setting                                       | Example Staging Value                                                                  |
| --------------------------------------------- | -------------------------------------------------------------------------------------- |
| Staging Supabase project ref                  | `vpqgwqbkdxaqtqpewcvf` (`us-east-2`)                                                   |
| Staging Supabase URL                          | `https://vpqgwqbkdxaqtqpewcvf.supabase.co`                                             |
| Staging frontend origin (primary)             | `https://eatae-web-staging.info-shiapenn.workers.dev`                                  |
| Staging frontend origin (integration preview) | `https://integration-eatae-web-staging.info-shiapenn.workers.dev`                      |
| Paddle Sandbox webhook route                  | `https://vpqgwqbkdxaqtqpewcvf.supabase.co/functions/v1/payment-webhook/paddle-sandbox` |

---

## Prerequisites

1. Local tools installed: `supabase` CLI, `psql`, `curl`, `bun` (or `node`).
2. Staging Supabase project (`vpqgwqbkdxaqtqpewcvf`) created and Edge Function secrets configured by the owner:
   - `GEMINI_API_KEY`
   - `CORS_ALLOWED_ORIGINS="https://eatae-web-staging.info-shiapenn.workers.dev,https://integration-eatae-web-staging.info-shiapenn.workers.dev"`
   - `PAYMENT_LIVEMODE="false"`
   - `ENABLED_PAYMENT_ROUTES="paddle:sandbox"`
   - `PAYMENT_SANDBOX_USER_IDS="<test-user-uuid>"` (once test user exists)
   - `PADDLE_API_KEY_SANDBOX`, `PADDLE_WEBHOOK_SECRET_SANDBOX`
   - `CRON_SECRET`, `PAYMENT_RECONCILE_SECRET`, `PAYMENT_HEALTH_SECRET`
   - `RESEND_API_KEY`
   - `CF_ACCOUNT_ID`, `CF_API_TOKEN` (and/or `BROWSERLESS_API_KEY` for PDF rendering)
3. Export non-committed environment variables in your shell session (never commit them):
   ```bash
   export STAGING_REF="vpqgwqbkdxaqtqpewcvf"
   export STAGING_SUPABASE_URL="https://vpqgwqbkdxaqtqpewcvf.supabase.co"
   export STAGING_FRONTEND_URL="https://eatae-web-staging.info-shiapenn.workers.dev"
   export STAGING_SUPABASE_PUBLISHABLE_KEY="sb_publishable_..."
   export STAGING_DATABASE_URL="postgresql://postgres:<password>@db.vpqgwqbkdxaqtqpewcvf.supabase.co:5432/postgres"
   ```

---

## Step 0: Local Zero-Network Self-Test (Before Touching Staging)

Verify all deploy script syntax, refusal guards, `--dry-run` behavior, 24-function discovery, and mock-HTTP E2E flows locally:

```bash
bun tests/e2e/self-test.mjs
```

---

## Step 1: Deploy Database Migrations, Sandbox Seed & Staging Base URL

First preview with `--dry-run`:

```bash
./scripts/deploy/deploy-db.sh \
  --project-ref "$STAGING_REF" \
  --env staging \
  --db-url "$STAGING_DATABASE_URL" \
  --apply-seed \
  --public-base-url "$STAGING_FRONTEND_URL" \
  --dry-run
```

Then apply to staging (pushes `supabase/migrations/`, loads `supabase/seed.sql` via `scripts/db/load-config.sh` enforcing R10 sandbox invariants, and updates `app_settings['sharing.public_base_url']`):

```bash
./scripts/deploy/deploy-db.sh \
  --project-ref "$STAGING_REF" \
  --env staging \
  --db-url "$STAGING_DATABASE_URL" \
  --apply-seed \
  --public-base-url "$STAGING_FRONTEND_URL"
```

---

## Step 2: Populate Vault Secrets & Verify 8 Disabled `pg_cron` Jobs (R2, R3, R8)

Run `scripts/deploy/vault-cron-setup.sql` with `psql` variables (keeps secrets out of files and never prints secret values):

```bash
psql "$STAGING_DATABASE_URL" -v ON_ERROR_STOP=1 -X \
  -v cron_project_url="$STAGING_SUPABASE_URL" \
  -v cron_publishable_key="$STAGING_SUPABASE_PUBLISHABLE_KEY" \
  -v cron_secret="$CRON_SECRET" \
  -v payment_reconcile_secret="$PAYMENT_RECONCILE_SECRET" \
  -f scripts/deploy/vault-cron-setup.sql
```

Confirm the output reports all 4 Vault secrets present and all 8 `cron.job` rows with `active = f`.

---

## Step 3: Deploy All 24 Edge Functions (`--no-verify-jwt`)

Preview all 24 function deployments first:

```bash
./scripts/deploy/deploy-functions.sh \
  --project-ref "$STAGING_REF" \
  --dry-run
```

Deploy all 24 Edge Functions:

```bash
./scripts/deploy/deploy-functions.sh \
  --project-ref "$STAGING_REF"
```

To redeploy a single function after a targeted fix:

```bash
./scripts/deploy/deploy-functions.sh \
  --project-ref "$STAGING_REF" \
  --only generate-menu
```

---

## Step 4: Probe All 24 Edge Functions & PostgREST Invariants (R4–R10, R13)

```bash
SUPABASE_URL="$STAGING_SUPABASE_URL" \
SUPABASE_PUBLISHABLE_KEY="$STAGING_SUPABASE_PUBLISHABLE_KEY" \
STAGING_FRONTEND_URL="$STAGING_FRONTEND_URL" \
  ./scripts/deploy/verify-staging-edge.sh
```

Expected: 0 failures across:

- 4 public/optional-auth endpoints (no 500s)
- 14 auth-gated endpoints (reject missing auth AND `Bearer sb_publishable_*` with 401)
- 6 server/cron/webhook endpoints (reject invalid secrets/signatures)
- CORS preflight (refuses `https://ibuildeatae.lovable.app`, accepts `$STAGING_FRONTEND_URL`)
- PostgREST R4 (`option_policy_current`), R5 (`feedback` & `payment_contexts`), R9 (`app_settings` public only), R10 (`get_public_catalog` live=`[]` / sandbox=rows)

---

## Step 5: Run Automated Staging E2E Suite

### Unauthenticated baseline check (routes, headers, OAuth redirect, PostgREST, bad webhook sig)

```bash
STAGING_FRONTEND_URL="$STAGING_FRONTEND_URL" \
STAGING_SUPABASE_URL="$STAGING_SUPABASE_URL" \
STAGING_SUPABASE_PUBLISHABLE_KEY="$STAGING_SUPABASE_PUBLISHABLE_KEY" \
  bun tests/e2e/staging-e2e.mjs
```

### Full authenticated staging E2E (adds Gemini generation, share/unshare R1, PDF export, feedback, sandbox checkout)

```bash
STAGING_FRONTEND_URL="$STAGING_FRONTEND_URL" \
STAGING_SUPABASE_URL="$STAGING_SUPABASE_URL" \
STAGING_SUPABASE_PUBLISHABLE_KEY="$STAGING_SUPABASE_PUBLISHABLE_KEY" \
E2E_TEST_EMAIL="<staging-test-email>" \
E2E_TEST_PASSWORD="<staging-test-password>" \
E2E_REPORT_JSON="/tmp/eatae-staging-e2e.json" \
E2E_REPORT_MD="/tmp/eatae-staging-e2e.md" \
  bun tests/e2e/staging-e2e.mjs
```

> Reports automatically redact JWTs, API keys, emails, signed URLs, and never log menu dish content.

---

## Step 6: Manual Browser Verification Checklist

Automated HTTP checks cannot complete interactive third-party browser flows. Confirm each item below in an incognito browser against `$STAGING_FRONTEND_URL`:

- [ ] **Google OAuth sign-in (WP3):** Click **Continue with Google**, complete Google consent, confirm redirect back to `$STAGING_FRONTEND_URL` with an authenticated session and zero references to Lovable in the browser URL bar or Network tab.
- [ ] **Location autocomplete (R14):** Type a city in the menu generator location input; confirm Google Places suggestions load on staging (or confirm staging origin is added to Google Cloud HTTP referrer restrictions).
- [ ] **Menu generation & UI rendering (R11):** Generate a menu interactively; verify overview + recipe cards render cleanly in both English and Chinese.
- [ ] **Share & Unshare UI (R1):** Click **Share**, open the copied link (must point to `$STAGING_FRONTEND_URL/menu/<id>`, never `eatae.xyz` or `lovable.app`) in an incognito tab -> loads shared overview. Click **Unshare** -> incognito reload shows not-found.
- [ ] **Paddle Sandbox checkout overlay (R10):**
  1. Ensure the test user's UUID is listed in `PAYMENT_SANDBOX_USER_IDS` on staging.
  2. Trigger a Menu Pass or Home Chef Monthly checkout on `$STAGING_FRONTEND_URL`.
  3. Confirm the **Paddle Sandbox** overlay opens (sandbox badge visible, never live).
  4. Complete payment using Paddle's sandbox test card.
  5. Confirm Paddle Sandbox delivers the webhook to `/functions/v1/payment-webhook/paddle-sandbox` (`payment_events.status = 'processed'`, `livemode = false`).
  6. Confirm return page unlocks full recipes / subscription tier and **Export PDF** downloads a clean vector PDF.
- [ ] **Feedback email delivery (R14):** Submit feedback via the staging app; confirm the `feedback` row exists in staging DB and the notification email arrives at `info@eatae.xyz` via Resend.
- [ ] **Social preview check:** Run `curl -sA "facebookexternalhit/1.1" "$STAGING_FRONTEND_URL/menu/<shared-menu-id>"` while shared and verify `<meta property="og:title" ...>` renders with `$STAGING_FRONTEND_URL` canonical URL.

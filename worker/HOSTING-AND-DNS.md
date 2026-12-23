# Eatae Hosting, Preview Deploys & DNS Cutover Plan (WP6)

> **Status:** Prepared for staging verification (WP7) and owner-gated cutover (WP8).
> **Owner Gate Warning:** Do **NOT** modify production DNS records (`eatae.xyz`, `www.eatae.xyz`) or attach live production Worker routes until WP7 staging sign-off is complete and the owner explicitly approves cutover (WP8).

---

## 1. Hosting Architecture (Cloudflare — Decision D2)

### Primary: Cloudflare Workers with Static Assets (`wrangler.jsonc` + `worker/hosting/`)

A single Cloudflare Worker (`eatae-web` in root `wrangler.jsonc`) serves the Vite SPA (`dist/`) and handles edge behavior previously provided by Lovable hosting:

| Capability                         | Implementation                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Static assets**                  | Vite build output (`dist/`) served via Cloudflare Workers Static Assets (`assets.directory = "./dist"`). Hashed `/assets/*`, `/fonts/*`, icons, `robots.txt`, and `sitemap.xml` bypass the Worker (`run_worker_first` exclusions) and serve directly from Cloudflare's free asset edge with `public/_headers` applied.                                                                                                                                               |
| **SPA fallback**                   | `assets.not_found_handling = "single-page-application"` serves `/index.html` (HTTP 200) for client-side routes (`/pricing`, `/support`, `/legal/*`, `/menu`, `/menu/:id`, `/account/*`, `/admin/*`, etc.) while returning HTTP 404 for missing static asset files.                                                                                                                                                                                                   |
| **`www` -> apex & HTTPS redirect** | `worker/hosting/src/redirects.ts` returns `301` from `www.eatae.xyz` and `http://eatae.xyz` to `https://eatae.xyz`, preserving path and query string (and folding `/user/menus` -> `/menu` in one hop). Staging/preview deployments leave `CANONICAL_HOST` empty so `*.workers.dev` preview URLs are never redirected.                                                                                                                                               |
| **Edge security headers**          | Enforced identically by `public/_headers` (for bypassed static assets) and `worker/hosting/src/headers.ts` (for Worker-handled routes): `Strict-Transport-Security: max-age=31536000; includeSubDomains`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(), microphone=(), geolocation=(self)` (preserves `useGeolocation.ts`).                                        |
| **Private route noindex**          | `X-Robots-Tag: noindex, nofollow` applied on `/menu`, `/menu/*`, `/account`, `/account/*`, `/admin`, `/admin/*`, `/checkout`, `/checkout/*` (matching `public/robots.txt` and `src/config/seo.ts`).                                                                                                                                                                                                                                                                  |
| **Social previews (`/menu/:id`)**  | `worker/hosting/src/index.ts` reuses `worker/social-preview/src/*` (`crawlers.ts`, `registry.ts`, `html.ts`). Allowlisted preview bots on `/menu/<uuid>` receive real `text/html; charset=utf-8` OpenGraph tags fetched from the public `shared-menu` Edge Function using `apikey` (`SUPABASE_PUBLISHABLE_KEY`, never sent as a Bearer JWT for `sb_publishable_*` keys per R8). Humans, non-UUIDs, unshared menus, and backend errors degrade gracefully to the SPA. |
| **Sitemap**                        | Generated at `predev`/`prebuild` by `scripts/generate-sitemap.ts` into `public/sitemap.xml` (copied to `dist/sitemap.xml`). Contains only public routes (`/`, `/pricing`, `/support`, `/legal/*`).                                                                                                                                                                                                                                                                   |

### Alternative Fallback: Cloudflare Pages + Standalone `worker/social-preview`

If the owner elects to host `dist/` on Cloudflare Pages instead of Workers Static Assets:

- `public/_headers` and `public/_redirects` are already Cloudflare Pages-compatible.
- `worker/social-preview/` can be deployed standalone via `cd worker/social-preview && bun run check && bunx wrangler deploy -c wrangler.toml` (pass `-c wrangler.toml` explicitly so Wrangler does not load root `wrangler.jsonc`; configure `SUPABASE_FUNCTIONS_URL` and `SUPABASE_PUBLISHABLE_KEY` in Worker Variables; see `worker/social-preview/README.md`).
- Configure a Cloudflare Zone Redirect Rule for `www.eatae.xyz` -> `https://eatae.xyz`.

---

## 2. CI, Preview Deploys & Required GitHub Configuration

### Workflows (`.github/workflows/`)

- **`ci.yml`**: Runs on `push` and `pull_request` to `main` and `migration/integration`. The `quality` job builds `dist/` (`bun run verify:quality`) and runs Worker bundling (`bun build`), hosting emulation tests (`bun worker/hosting/test/hosting.test.mjs`), and standalone social-preview smoke tests (`cd worker/social-preview && bun run check`).
- **`preview-deploy.yml`**: Builds and uploads a Cloudflare Workers **staging preview version** (`wrangler versions upload --env staging --preview-alias pr-<N>` / `integration`) on same-repo PRs and pushes to `migration/integration`, then runs automated HTTP route + security header smoke checks against the live preview URL. Never touches production `eatae.xyz`. Skips gracefully if Cloudflare/staging variables are not yet configured.
- **`ops-check.yml`**: Runs daily `payment-health-check` against `${{ vars.SUPABASE_URL }}/functions/v1/payment-health-check` (no hardcoded project ref; explicitly refuses retired `yityvtolpcpbmxqnddan`) and weekly Paddle key expiry checks.

### Configuration Names Only (never commit values)

| Scope             | Kind     | Name                               | Purpose                                                                                               |
| ----------------- | -------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------- |
| GitHub Actions    | Secret   | `CLOUDFLARE_API_TOKEN`             | Cloudflare API token scoped to Workers Scripts Edit + Account Settings Read (staging/preview deploys) |
| GitHub Actions    | Secret   | `CLOUDFLARE_ACCOUNT_ID`            | Cloudflare account ID                                                                                 |
| GitHub Actions    | Secret   | `PAYMENT_HEALTH_SECRET`            | Authenticates `ops-check.yml` (`x-health-secret`)                                                     |
| GitHub Actions    | Variable | `STAGING_SUPABASE_URL`             | Staging Supabase project URL (`https://<staging-ref>.supabase.co`)                                    |
| GitHub Actions    | Variable | `STAGING_SUPABASE_PUBLISHABLE_KEY` | Staging Supabase publishable key (`sb_publishable_*`)                                                 |
| GitHub Actions    | Variable | `STAGING_GOOGLE_PLACES_API_KEY`    | Browser Google Places key restricted to staging + production origins                                  |
| GitHub Actions    | Variable | `STAGING_SENTRY_DSN`               | Optional staging Sentry DSN                                                                           |
| GitHub Actions    | Variable | `SUPABASE_URL`                     | Production Supabase project URL for `ops-check.yml` (set at WP8 cutover)                              |
| GitHub Actions    | Variable | `SUPABASE_PUBLISHABLE_KEY`         | Optional production publishable key sent on `apikey` by `ops-check.yml`                               |
| Cloudflare Worker | Variable | `SUPABASE_FUNCTIONS_URL`           | `https://<project-ref>.supabase.co/functions/v1` (per environment)                                    |
| Cloudflare Worker | Variable | `SUPABASE_PUBLISHABLE_KEY`         | Supabase publishable key (`sb_publishable_*`) for `shared-menu` OG previews                           |

---

## 3. DNS Change List & R14 Checklist (DO NOT APPLY UNTIL WP8)

### Pre-cutover preparation (before touching any DNS record)

1. Export/screenshot **every** existing DNS record in the `eatae.xyz` zone (type, name, value, TTL, proxy status) and save in the owner's private migration folder for exact rollback.
2. Confirm the `eatae.xyz` zone is **Active** in the owner's Cloudflare account with SSL/TLS mode set to **Full (strict)** and **Always Use HTTPS** enabled.
3. Confirm Supabase Auth (`Site URL` = `https://eatae.xyz`, `Redirect URLs` include `https://eatae.xyz/**`) and Edge Function `CORS_ALLOWED_ORIGINS` (staging/preview origins only; `https://eatae.xyz` and `https://www.eatae.xyz` are already built into `_shared/cors.ts`).

### Records to CHANGE (WP8 Cutover Only)

| Action              | Type          | Name                    | Before (Lovable)          | After (Cloudflare Hosting)                                                                                                                                                                                                                               | Proxy                  |
| ------------------- | ------------- | ----------------------- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| **Replace**         | `CNAME`       | `@` (`eatae.xyz`)       | `ibuildeatae.lovable.app` | Managed by Cloudflare Workers Custom Domain `eatae.xyz` attached to `eatae-web` Worker (uncomment `routes` and set `"workers_dev": false` in root `wrangler.jsonc` at WP8) — _or_ `CNAME` to `<project>.pages.dev` if using Pages                        | Proxied (orange cloud) |
| **Replace**         | `CNAME`       | `www` (`www.eatae.xyz`) | `ibuildeatae.lovable.app` | Managed by Cloudflare Workers Custom Domain `www.eatae.xyz` attached to `eatae-web` Worker — _or_ `CNAME` to `<project>.pages.dev` if using Pages                                                                                                        | Proxied (orange cloud) |
| **Add (Zone Rule)** | Redirect Rule | `www.eatae.xyz`         | Cloudflare edge rule      | **Single Redirect Rule:** when `http.host eq "www.eatae.xyz"`, dynamic `301` to `concat("https://eatae.xyz", http.request.uri.path)` with **Preserve query string = On** (ensures even Worker-bypassed static asset requests on `www` redirect cleanly). | N/A                    |

### Records to PRESERVE UNTOUCHED (R14 — Resend Email)

> **CRITICAL (R14):** Do **NOT** delete, alter, or proxy any email authentication or routing records used by Resend (`submit-feedback` sends from `info@eatae.xyz` to `info@eatae.xyz`).

| Action             | Record Category                                                          | Purpose                            | Verification after cutover                                                                           |
| ------------------ | ------------------------------------------------------------------------ | ---------------------------------- | ---------------------------------------------------------------------------------------------------- |
| **KEEP UNCHANGED** | `MX` records (`eatae.xyz` / bounce subdomain)                            | Resend bounce/inbound routing      | Confirm `dig MX eatae.xyz` matches pre-cutover snapshot; Resend dashboard shows domain **Verified**. |
| **KEEP UNCHANGED** | `TXT` SPF record (e.g. `v=spf1 include:amazonses.com ~all` / Resend SPF) | Outbound sender authorization      | Confirm `dig TXT eatae.xyz` still contains the exact SPF record.                                     |
| **KEEP UNCHANGED** | `CNAME` / `TXT` DKIM records (`*_domainkey.eatae.xyz`)                   | Resend cryptographic email signing | Confirm `dig` for each DKIM host matches snapshot; send a live feedback email smoke test in WP8.     |

### Records to RETAIN During Fallback Period (R14 — Rollback Safety)

| Action               | Type  | Name                 | Value                                             | When to Remove                                                                                                                                                      |
| -------------------- | ----- | -------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **RETAIN (≥7 days)** | `TXT` | `_lovable.eatae.xyz` | Existing `lovable_verify=...` value (do not edit) | Delete **only after** WP8 cutover has been stable for ≥7 days, final old-project backups are archived, and Lovable Cloud is retired (Owner Runbook Steps D7 & D10). |

### Google Places API Key Domain Restriction (R14)

In **Google Cloud Console → APIs & Services → Credentials → Browser key (`VITE_GOOGLE_PLACES_API_KEY`)**:

1. **Application restrictions:** Select **Websites (HTTP referrers)**.
2. **Website restrictions (staging + production):**
   - `https://eatae.xyz/*`
   - `https://www.eatae.xyz/*`
   - Staging/preview origin while running WP7 (e.g., `https://*.eatae-web-staging.workers.dev/*` or the exact staging hostname; remove wildcard preview entry after cutover if not needed).
   - Remove any legacy `https://*.lovable.app/*` and `https://*.lovableproject.com/*` referrers **only after** cutover and fallback period complete.
3. **API restrictions:** Restrict the key strictly to:
   - **Maps JavaScript API**
   - **Places API** (and **Places API (New)** if enabled for the project)

---

## 4. Local Emulation & Verification Commands

```bash
# 1. Build frontend + regenerate sitemap + copy public/_headers & public/_redirects to dist/
bun run build

# 2. Bundle hosting worker (verifies Workers ESM compatibility, zero Node-only runtime imports)
bun build worker/hosting/src/index.ts --target=browser --format=esm --outdir=/tmp/eatae-hosting-worker-check

# 3. Run full local emulation & config checks against the real dist/ build output
bun worker/hosting/test/hosting.test.mjs

# 4. Run standalone social-preview bundle & smoke checks
(cd worker/social-preview && bun run check)
```

---

## 5. Rollback Procedure (DNS & Hosting)

If an issue is discovered after WP8 cutover (before Lovable Cloud is retired):

1. Remove the `eatae.xyz` and `www.eatae.xyz` custom domains from the Cloudflare `eatae-web` Worker (and disable the `www` zone redirect rule if it conflicts).
2. Restore the pre-cutover `CNAME @ -> ibuildeatae.lovable.app` (proxied) and `CNAME www -> ibuildeatae.lovable.app` (proxied) records; confirm `_lovable.eatae.xyz` TXT is still intact.
3. Restore the Paddle webhook URL and cron jobs per `docs/migration/04-owner-runbook.md` Section E.

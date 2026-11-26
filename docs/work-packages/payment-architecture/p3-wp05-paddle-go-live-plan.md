# P3-WP05 — Paddle Go-Live Plan v2

- **Plan:** `docs/plans/payment-architecture.md` (Phase 3 / Phase 4 launch cutover)
- **Version:** v2 (2026-11-26; supersedes PZ5 v1 with R2 corrections)
- **Processor at launch:** Paddle Billing only (Stripe stays disabled / sandbox-only per DL13)
- **Actors:** **Owner** (Paddle Live dashboard, Lovable Secrets, real card smoke test, legal sign-off), **Lovable** (Edge Function deploys, `run_sql`, frontend publish, security scan), **Antigravity** (GitHub PRs, tests, code review).
- **Convention:** Every unverified Paddle Live dashboard/API assumption is marked **`[UNVERIFIED]`**.

---

## 0. Canonical Five-Price Verification (Raw Repository Sources)

Go-live plan v1 mistakenly listed `$95.88` / `$191.88` for annual plans. Every authoritative repository source confirms the **five USD prices are `499`, `999`, `9900`, `1999`, and `19900` cents** (Menu Pass `$4.99`, Home Chef `$9.99/mo` and `$99/yr`, Pro Host `$19.99/mo` and `$199/yr`):

### Source 1: `src/data/monetization/launch-defaults.json`

```json
  "offers.menu_pass.price_cents": {
    "type": "money_cents",
    "value": 499,
    "constraints": {
      "min": 1,
      "max": 100000
    },
    "public": true,
    "affects": [
      "pricing",
      "checkout"
    ],
    "auditOnly": false
  },
  "offers.menu_pass.currency": {
    "type": "enum",
    "value": "USD",
    "constraints": {
      "enum": [
        "USD"
      ]
    },
    "public": true,
    "affects": [
      "pricing",
      "checkout"
    ],
    "auditOnly": false
  },
```

### Source 2: `supabase/seeds/01_payment_foundation.sql` (`catalog_prices` seed, lines 33–91)

```sql
INSERT INTO public.catalog_prices (
  product_key, cycle, provider, livemode, currency, amount_cents, provider_price_id, provider_product_id, active
)
VALUES
  (
    'menu_pass',
    'one_time',
    'paddle',
    false,
    'USD',
    499,
    'pri_01m6jmyx4dzt8jm95ddzf49ete',
    'pro_01m6jj4090tzjcb8f367qyrxzg',
    true
  ),
  (
    'subscription.home_chef',
    'monthly',
    'paddle',
    false,
    'USD',
    999,
    'pri_01m6jn1q648sj4h0r3shh82ywz',
    'pro_01m6jmvmbrdjwpdwf9vc1nzye1',
    true
  ),
  (
    'subscription.home_chef',
    'annual',
    'paddle',
    false,
    'USD',
    9900,
    'pri_01m6jn43je4f4tdzgxwcyrq6rd',
    'pro_01m6jmvmbrdjwpdwf9vc1nzye1',
    true
  ),
  (
    'subscription.pro_host',
    'monthly',
    'paddle',
    false,
    'USD',
    1999,
    'pri_01m6jn6rfrr23dv49zhf8nhvb0',
    'pro_01m6jmwrzqca9ex0qdwz5b1wx6',
    true
  ),
  (
    'subscription.pro_host',
    'annual',
    'paddle',
    false,
    'USD',
    19900,
    'pri_01m6jn84ajzmm2ags5vsrzve52',
    'pro_01m6jmwrzqca9ex0qdwz5b1wx6',
    true
  )
```

### Source 3: UI Pricing Source (`src/types/subscription.ts` lines 67–108, interpolated into `en.json` / `zh.json` via `src/i18n/planCopy.ts`)

```ts
  {
    id: "home_chef",
    name: "Home Chef",
    nameKey: "pricing.tiers.homeChef",
    monthlyPrice: 9.99,
    annualPrice: 99,
    annualSavingsPercent: 17,
    popular: true,
    limits: USAGE_LIMITS.home_chef,
```

```ts
  {
    id: "pro_host",
    name: "Pro Host",
    nameKey: "pricing.tiers.proHost",
    monthlyPrice: 19.99,
    annualPrice: 199,
    annualSavingsPercent: 17,
    limits: USAGE_LIMITS.pro_host,
```

UI strings in `src/i18n/locales/en.json` use placeholders filled from `TIER_CONFIGS` via `src/i18n/planCopy.ts` (for example `tipsHomeChefAnnualToProAnnual`: `"Billed **{proHostAnnual} on {date}**."` -> `$199`, `tipsHomeChefMonthlyToAnnual`: `"{homeChefAnnualMonthly}/month"` -> `$8.25/month`, `tipsProHostMonthlyToAnnual`: `"{proHostAnnualMonthly}/month"` -> `$16.58/month`, `homeChefSavingsPercent` / `proHostSavingsPercent` -> `17%`).

---

## 1. Window Governance: Code Freeze & Deploy Discipline

- **Code Freeze:** Once the go-live window starts (Step 7), `main` is **frozen**. No unrelated PRs may be merged or cherry-picked during the window.
- **Checklist-Only Deploy Rule:** **Nothing deploys during the go-live window except explicitly by the numbered steps in this checklist** (Edge Functions at Step 9, Frontend at Step 12, or an emergency 1-line `PADDLE_LIVE_INVOICE_BUCKETS` hotfix at Step 14 if the real live invoice bucket differs).
- **Commit-SHA Verification Rule:** Every Lovable deploy prompt MUST begin with:
  > `Sync with the latest main first and report the exact commit SHA; stop if it is older than <expected SHA>.`
- **Public Announcement Gate:** **Public announcement happens ONLY AFTER Phase C live smoke test passes completely** (live purchase, live receipt PDF download, and live full refund verified in DB and UI) **and** offers are re-enabled at Step 16.

---

## 2. Phase A — Pre-Window Preparation (All Live Flags Stay Untouched)

1. **[Owner — Paddle Live Dashboard] Create 3 live products and 5 live prices:**
   - Products: **Menu Pass** (one-time, tax category `saas`), **Home Chef** (subscription, tax category `saas`), **Pro Host** (subscription, tax category `saas`).
   - 5 Prices (all USD, `tax_mode: location` / exclusive of tax, **`quantity.minimum = 1` and `quantity.maximum = 1`**):
     1. `menu_pass` / `one_time` — `$4.99` (`499` cents)
     2. `subscription.home_chef` / `monthly` — `$9.99` (`999` cents)
     3. `subscription.home_chef` / `annual` — `$99.00` (`9900` cents)
     4. `subscription.pro_host` / `monthly` — `$19.99` (`1999` cents)
     5. `subscription.pro_host` / `annual` — `$199.00` (`19900` cents)
   - Confirm customer-facing names & descriptions contain no `"Stripe"` and no `"Sandbox"`.
2. **[Owner — Paddle Live Dashboard] Configure live checkout & domain settings:**
   - Approved domain: `eatae.xyz` (verify approval status in Paddle Live).
   - Default payment link: `https://eatae.xyz/checkout/paddle`.
3. **[Owner — Paddle Live Dashboard] Create live API key & live client-side token:**
   - Live API key (`pdl_live_apikey_...` `[UNVERIFIED prefix — confirm in Paddle Live Developer Tools -> Authentication]`): grant permissions **Customers (read/write)**, **Transactions (read/write)**, **Subscriptions (read/write)**, **Prices (read)**, **Products (read)**, **Adjustments (read)** `[UNVERIFIED exact permission toggle labels in Paddle Live UI]`.
   - Live client-side token (`live_...` `[UNVERIFIED prefix — confirm in Paddle Live Developer Tools -> Authentication -> Client-side tokens]`): public token safe to commit in `src/config/paddle.ts`.
4. **[Owner — Paddle Live Dashboard] Create live webhook notification destination:**
   - URL: `https://yityvtolpcpbmxqnddan.supabase.co/functions/v1/payment-webhook/paddle` (NO `-sandbox` suffix).
   - Subscribed events (exact 9 events):
     1. `transaction.completed`
     2. `transaction.payment_failed`
     3. `subscription.created`
     4. `subscription.activated`
     5. `subscription.updated`
     6. `subscription.past_due`
     7. `subscription.canceled`
     8. `adjustment.created`
     9. `adjustment.updated`
   - Copy the live webhook signing secret (`pdl_ntfset_...`).
5. **[Owner — Lovable Secrets UI] Set live secret VALUES himself (never via chat or git):**
   - `PADDLE_API_KEY_LIVE` = live API key from Step 3 (trimmed, no trailing newline).
   - `PADDLE_WEBHOOK_SECRET_LIVE` = live webhook signing secret from Step 4 (trimmed).
   - `PAYMENT_RECONCILE_SECRET` = already set by owner in Lovable Secrets.
   - **Leave ALL live flags untouched** (`PAYMENT_LIVEMODE=false`, `ENABLED_PAYMENT_ROUTES` without `paddle:live`) until Step 11.
6. **[Owner + Antigravity — Pre-Go-Live Code & Legal PRs (Kept DRAFT Until Window Opens)]**
   - **Step 6 live-switch PR (`R3`, DRAFT until go-live):**
     - `src/config/paddle.ts`: single `PADDLE_CLIENT_ENV` switch (`"sandbox" | "production"`) + `PADDLE_LIVEMODE = PADDLE_CLIENT_ENV === "production"`, with clearly marked placeholder for the owner's public live client token (`PADDLE_LIVE_CLIENT_TOKEN`).
     - `src/hooks/useMonetizationSettings.ts`: reads `p_livemode: PADDLE_LIVEMODE` from `src/config/paddle.ts` so client constants and `get_public_catalog` cannot disagree.
     - `src/pages/admin/toolkits/components/OffersAndPricesTab.tsx`: adds a **Provider** (`paddle` / `stripe`) and **Environment** (`sandbox` / `live`) selector so the owner can register the 5 live Paddle prices via `sync-catalog` (which validates each `pri_...` against the Paddle Live API using `PADDLE_API_KEY_LIVE`).
   - **Phase 4 copy & legal PRs (`#139` + `#140`, DRAFT until go-live):**
     - Owner completes `P4-WP04` lawyer review and signs off the 7 decisions in `docs/work-packages/payment-architecture/p4-review-sheet.md` (updating the `2026-11-25` effective date in `#140` to the actual launch date if different).
     - Before Step 9, update the Step 6 PR with the owner's real public live client token and flip `PADDLE_CLIENT_ENV = "production"`, then merge `#139`, `#140`, and the Step 6 PR together into `main` (green 8/8 CI) right before entering the freeze window.

---

## 3. Phase B — Go-Live Window (Code Freeze Active; Checklist-Only Deploys)

7. **[Owner — Admin Settings] Disable both public offers at the start of the window (prevents user checkouts mid-cutover):**
   - Set `offers.menu_pass.enabled = false` and `offers.subscription.enabled = false` via Admin Monetization -> Offers & Prices (or `update_setting` RPC with `p_override_subscribers = true` if any test subscription is active; reason `"P3-WP05 go-live cutover window"`).
   - Confirm the Pricing page / paywalls hide checkout CTAs for regular users while the window is open.
8. **[Owner + Antigravity] Preflight check & merge frozen release commit:**
   - Run the R4 Preflight Kit read-only SQL, secret-names prompt, and pre-flip curl probes (`payment-reconcile` unauthenticated `401`; `/payment-webhook/paddle` disabled `200 ignored_disabled`).
   - Merge `#139`, `#140`, and the `R3` live-switch PR (with real live client token and `PADDLE_CLIENT_ENV = "production"`) into `main`. Record the exact frozen `main` SHA (`<RELEASE_SHA>`). **No other PRs merge until Phase C finishes.**
9. **[Lovable] Deploy Edge Functions from `<RELEASE_SHA>`:**
   - Prompt begins with: `"Sync with the latest main first and report the exact commit SHA; stop if it is older than <RELEASE_SHA>."`
   - Deploy: `payment-webhook`, `create-checkout`, `get-payment-status`, `get-purchase-receipt`, `manage-subscription`, `get-billing-status`, `sync-catalog`, `payment-reconcile`, `delete-account`.
   - Confirm each deployed function's commit SHA and `verify_jwt` against `supabase/config.toml`.
10. **[Owner — Admin UI (`OffersAndPricesTab`) -> `sync-catalog`] Register the 5 live Paddle prices (`provider='paddle', livemode=true`):**
    - Select **Provider: Paddle** and **Environment: Live** in Admin Monetization -> Offers & Prices, and register all 5 live `pri_...` IDs (`499`, `999`, `9900`, `1999`, `19900` cents). `sync-catalog` validates every price against Paddle Live API (`currency === 'USD'`, `amount_cents`, `quantity 1..1`).
    - Verify via read-only `run_sql`:
      ```sql
      SELECT product_key, cycle, currency, amount_cents, provider_price_id, active
      FROM public.catalog_prices
      WHERE provider = 'paddle' AND livemode = true AND active = true
      ORDER BY product_key, cycle;
      ```
      Expect **exactly 5 active rows** (`499`, `999`, `9900`, `1999`, `19900`).
11. **[Owner — Lovable Secrets UI] Flip server live environment flags:**
    - Set `PAYMENT_LIVEMODE=true`.
    - Set `ENABLED_PAYMENT_ROUTES=paddle:live` (disables `paddle:sandbox` and `stripe:sandbox`; no live Stripe endpoint enabled per DL13).
12. **[Owner — Lovable `run_sql`] Flip `public.payment_providers` and `public.payment_routes` (Template — Finalise After Owner Preflight Dump):**
    - Run inside a single transaction ONLY after reviewing the owner's preflight dump of `public.payment_providers` and `public.payment_routes` (exact route `id` / `priority` values to be confirmed from the dump):
      ```sql
      BEGIN;

      -- 1. Enable Paddle in live mode; disable Stripe (stays sandbox / disabled per DL13)
      UPDATE public.payment_providers
      SET mode = 'live',
          enabled = true,
          updated_at = now()
      WHERE provider = 'paddle';

      UPDATE public.payment_providers
      SET enabled = false,
          updated_at = now()
      WHERE provider = 'stripe';

      -- 2. Keep Paddle USD route enabled; disable Stripe route(s)
      --    (Finalise WHERE clause / route IDs from the owner's preflight dump)
      UPDATE public.payment_routes
      SET enabled = true,
          updated_at = now()
      WHERE provider = 'paddle'
        AND kind = 'any'
        AND region = 'any'
        AND currency = 'USD';

      UPDATE public.payment_routes
      SET enabled = false,
          updated_at = now()
      WHERE provider = 'stripe';

      -- Read-only verification before COMMIT
      SELECT provider, display_name, mode, enabled, retired, capabilities, updated_at
      FROM public.payment_providers
      ORDER BY provider;

      SELECT id, priority, kind, region, currency, provider, enabled, updated_at
      FROM public.payment_routes
      ORDER BY priority ASC, id ASC;

      COMMIT;
      ```
13. **[Lovable] Publish Frontend from `<RELEASE_SHA>`:**
    - Prompt begins with: `"Sync with the latest main first and report the exact commit SHA; stop if it is older than <RELEASE_SHA>."`
    - Publish frontend and verify `<meta name="build">` matches `<RELEASE_SHA>`.
    - Confirm `/pricing` and legal pages render cleanly with no console errors.

---

## 4. Phase C — Live Smoke Test, Invoice Bucket Capture, Offer Re-Enable & Launch

> **Note on offers during smoke test:** Keep `offers.menu_pass.enabled` and `offers.subscription.enabled` **disabled** until Step 16, OR temporarily enable `offers.menu_pass.enabled = true` only for the 2-minute live Menu Pass smoke test (Step 14) and re-enable both offers at Step 16 once the full smoke test (purchase + receipt + refund) passes.

14. **[Owner — Real Live Card] First live Menu Pass purchase (`$4.99 + tax`) & live invoice bucket capture:**
    - Buy one live Menu Pass on the owner's real account.
    - Confirm:
      - Paddle overlay opens in production mode (no sandbox banner).
      - Payment settles, `/checkout/return` unlocks the menu, and `payment_events` records `transaction.completed` (`provider = 'paddle'`, `livemode = true`, `status = 'processed'`).
      - Click **Receipt** on `/account/purchased-menus`: confirm PDF downloads and capture the real **live** Paddle S3 invoice host/bucket (`[UNVERIFIED exact live bucket name — sandbox uses paddle-sandbox-invoice-service-pdfs; confirm whether live uses paddle-invoice-service-pdfs or another bucket in PADDLE_LIVE_INVOICE_BUCKETS in supabase/functions/get-purchase-receipt/handler.ts]`).
      - If the live bucket differs from `PADDLE_LIVE_INVOICE_BUCKETS`, ship an immediate 1-line PR + redeploy `get-purchase-receipt` (sole allowed checklist exception during freeze) and retest **Receipt**.
15. **[Owner — Paddle Live Dashboard] First live refund test:**
    - Issue a full refund of the Step 14 test Menu Pass in Paddle Live Dashboard.
    - Confirm `adjustment.updated` (`livemode = true`) -> `200 processed`, `payments.status = 'refunded'`, `payment_refunds` row recorded, and `menu_pass` entitlement revoked (`revoked_reason = 'refund'`).
16. **[Owner + Lovable] Verify `payment-reconcile`, `pg_cron`, Fresh Security Scan, & Re-Enable Offers:**
    - Run manual `POST /functions/v1/payment-reconcile` with `Authorization: Bearer <PAYMENT_RECONCILE_SECRET>` and `{"limit": 10}` -> confirm `errors: 0` against `livemode = true`.
    - Confirm `cron.job` has `payment-reconcile-hourly`, `expire-stale-pending-payments`, `retry-failed-payment-events`, and `purge-payment-event-payloads` all `active = true`.
    - Run a **fresh Lovable security scan** and resolve any critical/high findings.
    - **Re-enable both offers** in Admin Monetization -> Offers & Prices: `offers.menu_pass.enabled = true` and `offers.subscription.enabled = true` (reason `"P3-WP05 live smoke test passed"`).
17. **[Owner] Public Launch Announcement (ONLY AFTER Steps 14–16 Pass):**
    - Lift the code freeze and publish the launch announcement **only after** live purchase, live receipt PDF download, live refund, reconcile check, security scan, and offer re-enable have all passed.
    - Daily ops check (first 7 days): run the R4 failed/dead Paddle events SQL and `cron.job_run_details` check via Lovable `run_sql`.

---

## 5. Phase D — Rollback Procedure (Zero-Entitlement-Loss Stop-Sales)

- **Immediate stop-sales (< 1 min, no code deploy):**
  1. Toggle `offers.menu_pass.enabled = false` and `offers.subscription.enabled = false` in Admin Settings (and optionally set `public.payment_providers.enabled = false` for `'paddle'` and remove `paddle:live` from `ENABLED_PAYMENT_ROUTES`).
  2. Stops all new checkouts immediately without revoking or mutating any existing paid entitlements or billing records.
- **Code rollback (if frontend/function regression):**
  - Revert the Step 6 live-config commit on `main` and redeploy via Lovable using the commit-SHA sync check.

---

## 6. Post-Go-Live Staging & Sandbox Testing Proposal

Because sandbox and live currently **share one Supabase project (`yityvtolpcpbmxqnddan`)** and one global `PAYMENT_LIVEMODE` secret + frontend `PADDLE_CLIENT_ENV` constant:

- **What sandbox testing remains possible on the single production project after go-live:**
  - **Local & CI automated tests (free, $0/mo):** All Deno Edge Function tests (including scrubbed real Paddle fixtures), Vitest frontend tests, and disposable-Postgres DB safeguard tests continue running on every PR without touching production.
  - **Live-only end-to-end tests on production (transaction fee only):** No sandbox checkout can run on `eatae.xyz` once `PAYMENT_LIVEMODE=true` and `PADDLE_CLIENT_ENV="production"` are flipped, because `create-checkout`, `manage-subscription`, `get-purchase-receipt`, `payment-reconcile`, and `Paddle.Initialize` all read the single environment switch. Re-enabling `paddle:sandbox` on the production project risks mixing sandbox and live operator state and is **not recommended** after launch.
- **Recommended Staging Environment Proposal (Second Environment):**
  - **Option A — Dedicated Supabase Free/Pro Staging Project + Preview Branch (Recommended once post-launch payment changes resume):**
    - Provision a second Supabase project (`eatae-staging`) running the exact same Drizzle migrations + `01_payment_foundation.sql` seed, pointed at Paddle Sandbox (`PAYMENT_LIVEMODE=false`, `ENABLED_PAYMENT_ROUTES=paddle:sandbox`, `PADDLE_API_KEY_SANDBOX`, `PADDLE_WEBHOOK_SECRET_SANDBOX`) and a staging frontend URL (e.g., `staging.eatae.xyz` or preview host approved in Paddle Sandbox).
    - **Cost estimate:**
      - Supabase Free tier: **$0/mo** (sufficient for sporadic sandbox testing; pauses after 7 days of inactivity, 500 MB DB, 500k Edge Function invocations/mo).
      - Supabase Pro tier (always-on, no auto-pause, `pg_cron` reliability): **$25/mo** (`[UNVERIFIED current Supabase pricing — confirm at supabase.com/pricing]`).
      - Paddle Sandbox account: **$0/mo** (already provisioned).
      - Hosting / preview deployment: **$0/mo** if using existing frontend host preview / subdomain.
  - **Option B — Defer staging project until Phase 5 (Recommended for immediate launch):**
    - Launch on the single project now with zero extra monthly cost; rely on CI fixtures + disposable Postgres for routine PRs; spin up the **$0/mo** Supabase Free staging project only when starting a major new payment feature (e.g., `P3-WP02h` missed-renewal sync or a second payment processor).

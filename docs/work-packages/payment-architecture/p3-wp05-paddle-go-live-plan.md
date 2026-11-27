# P3-WP05 — Paddle Go-Live Plan v2.2 (Go-Live Date: TBD)

- **Plan:** `docs/plans/payment-architecture.md` (Phase 3 / Phase 4 launch cutover)
- **Version:** v2.2 (2026-11-27; go-live postponed to **TBD** pending `P3-WP06` scheduled downgrades, `P3-WP07` payment-method update & recovery, `checkPaddleCatalog.ts --live` HTTP 403 resolution, `payment-reconcile-hourly` cron verification, and aligned legal text)
- **Go-Live Date:** **TBD** (blocked until all pre-window gates below pass the sandbox matrix)
- **Processor at launch:** Paddle Billing only (Stripe stays disabled / sandbox-only per DL13)
- **Actors:** **Owner** (Paddle Live dashboard, Lovable Secrets, real card smoke test, legal sign-off), **Lovable** (Edge Function deploys, `run_sql`, frontend publish, security scan), **Antigravity** (GitHub PRs, tests, code review).
- **Convention:** Every unverified Paddle Live dashboard/API assumption is marked **`[UNVERIFIED]`**.

### Pre-Go-Live Gates & Execution Order (Updated 2026-11-27)

Go-live is **postponed (date TBD)** until all 5 gates below pass in order:

1. **Gate 1 — Live Price Check (`checkPaddleCatalog.ts --live`) Working Live Key (Under Investigation):**
   - `checkPaddleCatalog.ts --live` returned `HTTP_403` for all 5 live prices (`pri_01m8bpqadg2y72j29y7zde6pfs`, `pri_01m8bps3w61ca6q1f2mvcg5rzs`, `pri_01m8bptf94qepje6mb3gpgrtta`, `pri_01m8bpvppgqyt2gdbc086x77z0`, `pri_01m8bpwmydwg6s0f09sz28gtv1`). Diagnostics PR (`#153`, preflight `GET /prices?per_page=1` + sanitized Paddle error code/detail) is merged; owner re-runs `--live` and fixes key/permissions until 5/5 `PASS`.
2. **Gate 2 — Reconcile Cron Scheduled & Verified:**
   - `payment-reconcile` is deployed (`1efa4c67`) and `supabase/config.toml` `verify_jwt = false` is merged (`#151`). Owner schedules `payment-reconcile-hourly` in `pg_cron` and verifies manual run `errors: 0` + first cron execution `succeeded`.
3. **Gate 3 — `P3-WP06` Paddle Scheduled Downgrades (Sandbox Matrix Pass):**
   - Approve & merge in order: Migration `#155` (`0051_subscription_scheduled_changes.sql`) -> `manage-subscription` / `get-billing-status` `#156` -> `payment-reconcile` executor `#157` -> UI `#158`. Deploy to sandbox and pass the `paddleSandboxRenewal.ts` (31-min renewal) downgrade test.
4. **Gate 4 — `P3-WP07` Update Payment Method Without Email Sign-In & `past_due` Recovery Test:**
   - Approve & merge `#160`, deploy to sandbox, update payment method via overlay (`GET /subscriptions/{id}/update-payment-method-transaction`) or pre-authenticated portal session fallback (`POST /customers/{id}/portal-sessions`), verify failed renewal retries cleanly (`transaction.completed` `subscription_recurring` + `subscription.updated` `active`), and confirm the **"Payment past due"** banner disappears.
5. **Gate 5 — Legal Text Consistent With Downgrades:**
   - Review & merge `#159` into `#140` (restoring downgrade wording in Terms §5.2, §5.3 and Refund §2) and merge `#139` + `#140` + `#150` together at go-live window Step 8.

- **Checkout Recovery Decision (Recorded 2026-11-27):** Paddle Checkout recovery (abandoned-checkout emails) stays **OFF**. If ever switched ON in the future, the Privacy Policy MUST be updated first to disclose Paddle abandoned-checkout emails (recorded as Decision #8 in `p4-review-sheet.md`).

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

## 2. Phase A — Pre-Window Preparation (Done in Paddle Live Dashboard; All Live Flags Stay Untouched)

1. **[Owner — Paddle Live Dashboard — DONE] Create 3 live products and 5 live prices (public identifiers only):**
   - **Live Products (3):**
     - **Menu Pass** (`menu_pass`, one-time, tax category `saas`): `pro_01m8bpknhf4gywttzw6j0sbxem`
     - **Home Chef** (`subscription.home_chef`, subscription, tax category `saas`): `pro_01m8bpmp33r3e0k856ppafy6q0`
     - **Pro Host** (`subscription.pro_host`, subscription, tax category `saas`): `pro_01m8bpn5e1w2mf43b0vqapetjr`
   - **Live Prices (5 — all USD, `tax_mode: location` / exclusive of tax, `quantity.minimum = 1` and `quantity.maximum = 1`):**
     1. `menu_pass` / `one_time` — `$4.99` (`499` cents) -> `pri_01m8bpqadg2y72j29y7zde6pfs` (product `pro_01m8bpknhf4gywttzw6j0sbxem`)
     2. `subscription.home_chef` / `monthly` — `$9.99` (`999` cents) -> `pri_01m8bps3w61ca6q1f2mvcg5rzs` (product `pro_01m8bpmp33r3e0k856ppafy6q0`)
     3. `subscription.home_chef` / `annual` — `$99.00` (`9900` cents) -> `pri_01m8bptf94qepje6mb3gpgrtta` (product `pro_01m8bpmp33r3e0k856ppafy6q0`)
     4. `subscription.pro_host` / `monthly` — `$19.99` (`1999` cents) -> `pri_01m8bpvppgqyt2gdbc086x77z0` (product `pro_01m8bpn5e1w2mf43b0vqapetjr`)
     5. `subscription.pro_host` / `annual` — `$199.00` (`19900` cents) -> `pri_01m8bpwmydwg6s0f09sz28gtv1` (product `pro_01m8bpn5e1w2mf43b0vqapetjr`)
   - Confirm customer-facing names & descriptions contain no `"Stripe"` and no `"Sandbox"`.
   - **Pre-Window Go-Live Gate (Owner-Run, Required Before Step 7):** Verify the five live prices with `checkPaddleCatalog.ts --live` before opening the go-live window:
     ```bash
     PADDLE_API_KEY_LIVE="<owner-live-api-key>" bun run scripts/monetization/checkPaddleCatalog.ts --live \
       --ids pri_01m8bpqadg2y72j29y7zde6pfs,pri_01m8bps3w61ca6q1f2mvcg5rzs,pri_01m8bptf94qepje6mb3gpgrtta,pri_01m8bpvppgqyt2gdbc086x77z0,pri_01m8bpwmydwg6s0f09sz28gtv1
     ```
     Expect 5/5 lines ending in `PASS` with `active`, `USD`, amounts `499`/`999`/`9900`/`1999`/`19900`, `qty=1..1`, `location`, and matching `pro_...` IDs.
2. **[Owner — Paddle Live Dashboard — DONE] Configure live checkout, domain & payment-method settings:**
   - Approved domain: `eatae.xyz` (verify approval status in Paddle Live).
   - Default payment link: `https://eatae.xyz/checkout/paddle`.
   - **Paddle Checkout Settings Decisions (Recorded 2026-11-27):**
     - **Payment methods ON:** Cards, PayPal, Apple Pay, Google Pay.
     - **Regional payment methods:** OFF.
     - **Discount codes:** **OFF.**
     - **Operational Rule — Discount Codes Stay OFF Until Zero-Total Orders Are Supported:** A 100% discount code produces a zero-total Paddle transaction (`details.totals.total = "0"`), which `PaddlePaymentAdapter` intentionally maps to `type: "unknown"` (`reason: "zero_total"` in `supabase/functions/_shared/payments/paddle/adapter.ts`) so non-charge transactions never trigger HTTP 500 or false payments — meaning a 100%-discounted buyer would receive **no access**. Discount codes MUST remain disabled in Paddle Live until zero-total order handling is explicitly implemented and tested.
3. **[Owner — Paddle Live Dashboard — DONE] Create live API key & live client-side token:**
   - Live API key: created and stored in Lovable Secrets as `PADDLE_API_KEY_LIVE` (value never committed or shared in chat).
   - Live client-side token (public, safe to commit in `src/config/paddle.ts`): `live_9d0e3faef99297d6f398ff330b5`.
4. **[Owner — Paddle Live Dashboard — DONE] Create live webhook notification destination:**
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
   - Signing secret stored in Lovable Secrets as `PADDLE_WEBHOOK_SECRET_LIVE` (value never committed or shared in chat).
5. **[Owner — Lovable Secrets UI — DONE] Set live secret VALUES himself (never via chat or git):**
   - `PADDLE_API_KEY_LIVE` = set in Lovable Secrets.
   - `PADDLE_WEBHOOK_SECRET_LIVE` = set in Lovable Secrets.
   - `PAYMENT_RECONCILE_SECRET` = set by owner in Lovable Secrets.
   - **Leave ALL live flags untouched** (`PAYMENT_LIVEMODE=false`, `ENABLED_PAYMENT_ROUTES` without `paddle:live`) until Step 11.
6. **[Owner + Antigravity — Pre-Go-Live Code, Config & Legal PRs]**
   - **Step 6a single-switch scaffolding (`#149` — MERGED `d972e5c1`):** `src/config/paddle.ts` single `PADDLE_CLIENT_ENV` switch (still `"sandbox"` on `main`), `useMonetizationSettings.ts` reading `PADDLE_LIVEMODE`, and `OffersAndPricesTab.tsx` Provider/Environment selector.
   - **Step 6b go-live client flip PR (`#150` — DRAFT until window Step 8):** Flips `PADDLE_CLIENT_ENV = "production"` and sets `PADDLE_LIVE_CLIENT_TOKEN = "live_9d0e3faef99297d6f398ff330b5"` in `src/config/paddle.ts` with token/environment mismatch rejection tests.
   - **Step 6c `supabase/config.toml` HOT PR (`#151` — DRAFT awaiting owner approval):** Adds `verify_jwt = false` for `payment-reconcile` (and `reset-weekly-counters`) so `pg_cron` / manual curl bearer-secret calls pass the Edge Gateway and Lovable deploys `payment-reconcile`.
   - **Phase 4 copy & legal PRs (`#139` + `#140`, DRAFT until go-live):**
     - Owner reviewed and accepted `docs/work-packages/payment-architecture/p4-review-sheet.md` (recorded 2026-11-27: `"downgrade"` stays removed from legal text because v1 blocks downgrades).
     - Before Step 9, merge `#151` (after owner approval), `#139`, `#140`, and `#150` into `main` (green 8/8 CI) right before entering the freeze window.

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
10. **[Owner — Admin UI (`OffersAndPricesTab`, PR `#149`) -> `sync-catalog`] Register the 5 live Paddle prices (`provider='paddle', livemode=true`):**
    - **Verified Public Live Catalog Entries (5/5 passed `checkPaddleCatalog.ts --live`, `quantity 1..1`):**

      | `product_key`            | `cycle`    | `currency` | `amount_cents` | `provider_price_id`              | `provider_product_id`            |
      | :----------------------- | :--------- | :--------- | -------------: | :------------------------------- | :------------------------------- |
      | `menu_pass`              | `one_time` | `USD`      |          `499` | `pri_01m8bpqadg2y72j29y7zde6pfs` | `pro_01m8bpknhf4gywttzw6j0sbxem` |
      | `subscription.home_chef` | `monthly`  | `USD`      |          `999` | `pri_01m8bps3w61ca6q1f2mvcg5rzs` | `pro_01m8bpmp33r3e0k856ppafy6q0` |
      | `subscription.home_chef` | `annual`   | `USD`      |         `9900` | `pri_01m8bptf94qepje6mb3gpgrtta` | `pro_01m8bpmp33r3e0k856ppafy6q0` |
      | `subscription.pro_host`  | `monthly`  | `USD`      |         `1999` | `pri_01m8bpvppgqyt2gdbc086x77z0` | `pro_01m8bpn5e1w2mf43b0vqapetjr` |
      | `subscription.pro_host`  | `annual`   | `USD`      |        `19900` | `pri_01m8bpwmydwg6s0f09sz28gtv1` | `pro_01m8bpn5e1w2mf43b0vqapetjr` |

    - **Registration Procedure (Admin UI `#149` -> `sync-catalog` Paddle Live Validation):**
      1. Sign in as an admin and open **Admin -> Monetization -> Offers & Prices** (`OffersAndPricesTab`).
      2. In the **Catalog Provider & Environment** selector card (`#149`), select **Provider = `Paddle`** and **Environment = `Live`** (confirm the badge displays **`Paddle · Live`**; the tab calls `sync-catalog` with `{ action: "list", provider: "paddle", livemode: true }`).
      3. For each of the 5 rows in the table above (Menu Pass card -> **Change Price**; then each of the 4 subscription rows -> **Change Price** or **Register catalog price**):
         - Confirm the modal badge displays **`Paddle · Live`**.
         - Enter the exact USD price (`4.99`, `9.99`, `99.00`, `19.99`, `199.00`), paste the exact `provider_price_id` from the table above, enter reason `"P3-WP05 register Paddle live catalog price"`, and click **Confirm**.
         - `sync-catalog` calls Paddle Live `GET /prices/{provider_price_id}` using `PADDLE_API_KEY_LIVE` and refuses the write unless the live price exists, is active, has `currency_code === "USD"`, matches `amount_cents`, matches the billing cycle (`one_time` / `monthly` / `annual`), and enforces `quantity.minimum === 1` and `quantity.maximum === 1`.
    - **Expected Result:**
      - Each submission shows toast `"Catalog price registered successfully"` and populates the `Paddle · Live` table with the registered `pri_...` ID.
      - Verify via read-only `run_sql`:
        ```sql
        SELECT product_key, cycle, currency, amount_cents, provider_price_id, provider_product_id, active
        FROM public.catalog_prices
        WHERE provider = 'paddle' AND livemode = true AND active = true
        ORDER BY product_key, cycle;
        ```
        Expect **exactly 5 active rows** matching the table above (`499`, `999`, `9900`, `1999`, `19900`).
    - **Rollback (Zero Impact While `PAYMENT_LIVEMODE=false` / Offers Disabled):**
      - To replace a mistyped or rotated live price ID: simply re-register the corrected `pri_...` for that `(product_key, cycle)` in `OffersAndPricesTab` (`Paddle · Live`) — `sync-catalog` atomically deactivates the old row and activates the new row.
      - To clear all live rows before flipping `PAYMENT_LIVEMODE=true` (if aborting go-live):
        ```sql
        UPDATE public.catalog_prices
        SET active = false, updated_at = now()
        WHERE provider = 'paddle' AND livemode = true AND active = true;
        ```
        Sandbox rows (`livemode = false`) remain completely untouched.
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
    - Daily ops check (first 7 days): run the R4 failed/dead Paddle events SQL, `cron.job_run_details`, and the two scheduled-change monitoring queries below via Lovable `run_sql`:
      ```sql
      -- 1. Failed scheduled plan changes (P3-WP06)
      SELECT id, user_id, provider, livemode, provider_subscription_id, from_price_id, to_price_id, to_tier, to_cycle, effective_at, last_error, created_at
      FROM public.subscription_scheduled_changes
      WHERE status = 'failed'
      ORDER BY effective_at ASC
      LIMIT 50;

      -- 2. Overdue pending scheduled plan changes (effective_at already past)
      SELECT id, user_id, provider, livemode, provider_subscription_id, from_price_id, to_price_id, to_tier, to_cycle, effective_at, created_at
      FROM public.subscription_scheduled_changes
      WHERE status = 'pending'
        AND effective_at <= now()
      ORDER BY effective_at ASC
      LIMIT 50;
      ```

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

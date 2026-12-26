# Post-Lovable Migration Decision Record (2026-12-26)

- **Date:** 2026-12-26
- **Status:** Production cutover complete; live checkouts paused pending the Before Opening Public Sales gate
- **Scope:** Permanent infrastructure, service, and risk decisions following the full migration of Eatae (`eatae.xyz`) off Lovable Cloud onto owner-controlled infrastructure.

---

## 1. Cutover Summary & Active Architecture

Production cutover completed on **2026-12-26** with zero remaining build or runtime dependency on Lovable Cloud:

| Layer               | Production Configuration                                                                                                                                                                                                                                    |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Frontend & Edge** | Cloudflare Workers Static Assets (`eatae-web` in `wrangler.jsonc` + `worker/hosting/`), Custom Domain `eatae.xyz`, `workers_dev: false`. `www.eatae.xyz` redirects `301` to `https://eatae.xyz` via a Cloudflare Zone Redirect Rule at the edge.            |
| **Backend & DB**    | Two separate Supabase Free-plan projects in **`us-east-2`**: staging (`ozvezgyihzpfzalzpyho`) and production (`ntaxnpipasthkvkffdru`), managed via Supabase CLI SQL migrations (`supabase/migrations/`), `scripts/deploy/`, and `scripts/db/`.              |
| **AI Generation**   | Direct Google Gemini API (`GEMINI_API_KEY`): `gemini-3.5-flash-lite` primary, `gemini-helium` with `thinkingLevel: "MINIMAL"` fallback.                                                                                                                     |
| **Email**           | Resend Custom SMTP (`smtp.resend.com:465`, sender `info@eatae.xyz`) for Supabase Auth emails + Resend API (`RESEND_API_KEY`) for feedback notifications (`submit-feedback`).                                                                                |
| **Payments**        | Paddle Billing with strict `parsePaymentLivemode()` (`"true"` / `"false"` only), live webhook `/functions/v1/payment-webhook/paddle`, and sandbox webhook `/functions/v1/payment-webhook/paddle-sandbox`. Live checkouts are paused (`pause-checkout.sql`). |
| **Location Search** | HTTP-referrer-restricted Google Places (`VITE_GOOGLE_PLACES_API_KEY`) as primary + OSMF-compliant explicit-search Nominatim fallback (offline bilingual city filtering while typing; network lookup on Enter/Search button only).                           |
| **Admin Access**    | `info@eatae.xyz` granted `admin` role in `public.user_roles` via `scripts/db/grant-admin.sql` (not an environment variable).                                                                                                                                |

---

## 2. D3 Accepted Risk (NOT Resolved)

- **Status:** Accepted Risk — **NOT resolved**.
- **Issue:** Unpaid Google Gemini API usage on a publicly accessible site conflicts with Google's Gemini API Terms for users in the EEA, Switzerland, and the UK.
- **Owner Decision:** Accepted during the current non-sales testing phase while live checkouts remain closed (`scripts/db/pause-checkout.sql`). This risk remains open until Google Gemini API Paid Services is enabled before opening public sales (Gate Item 5 below).

---

## 3. Mandatory Gate — Before Opening Public Sales

Production currently runs on the Supabase Free plan and unpaid Google Gemini API with live checkouts paused (`scripts/db/pause-checkout.sql` verified returning HTTP `503` / `no_payment_route_available`). Before opening public paid sales on `eatae.xyz`, all **7 items** below MUST be completed:

1. **Upgrade production Supabase to Pro:** Provides automated daily backups. Point-in-Time Recovery (PITR) is a separate paid add-on on top of Pro.
2. **Complete a full restore drill:** Verify full database restore including `auth.users` and grants using `scripts/db/backup-pg-dump.sh`.
3. **Complete a Paddle scheduled downgrade test:** Verify scheduled subscription downgrade transitions cleanly end-to-end across billing period boundaries.
4. **Enable Supabase leaked-password protection:** Enable HaveIBeenPwned password screening in production Supabase Auth settings.
5. **Switch Google Gemini API to Paid Services:** Required before commercial launch or EEA/UK/CH user traffic; closes the D3 accepted risk above.
6. **Complete M4 live Menu Pass purchase smoke test:**
   - Temporarily resume checkout (`scripts/db/resume-checkout.sql`), purchase 1 real Menu Pass on `https://eatae.xyz`, and confirm `payment_events.status = 'processed'` (`livemode = true`), unlocked entitlement, and clean vector PDF download.
   - Run `scripts/db/pause-checkout.sql` **before** requesting the refund in Paddle Live Dashboard.
   - Confirm the refund is approved and recorded in the database and the entitlement is revoked.
7. **Open live checkouts:** Run `scripts/db/resume-checkout.sql` against production only after items 1–6 all pass.

---

## 4. Rollback Retention Window (Through at Least 2027-01-02)

- Retain the retired pre-cutover project (with checkout paused and background jobs stopped) and the `_lovable.eatae.xyz` DNS `TXT` verification record through at least **2027-01-02** (minimum 7-day rollback window from the `2026-12-26` cutover).
- If an urgent rollback is required during the retention window, follow the exact inverse procedure in [`worker/HOSTING-AND-DNS.md`](../../worker/HOSTING-AND-DNS.md) Section 5 (pausing checkout first via `scripts/db/pause-checkout.sql`).

# Eatae Monetization Modernization — Task Checklist

**Current Status:** Phases 8 and 9 complete; Phase 10 staged launch is current. Earlier sections are historical; the Phase 10 checklist supersedes retired-ledger/scheduling claims.  
**October 31 legal delta:** corrected bilingual Terms/Refund October r1 and Privacy r2 published once; historical entries preserved, Privacy r1 superseded/selectable, Cookie/AI February versions unchanged. Strict legal sections/lists/locks, legal:new tooling, shared contact rendering and live desktop/mobile language/persistence checks pass. Legal/product gaps are documented in `docs/legal-gap-checklist.md`; four-account wipe plan updated but not executed. No migrations, functions, live data changes or scheduled jobs. Hosted main/three fresh CI results unavailable, not inferred from local verification.
**Reference Documents:**

- Primary Plan: [`doc/eatae-monetization-modernization-plan.md`](doc/eatae-monetization-modernization-plan.md)
- Operational Handover: [`doc/eatae-monetization-modernization-handover.md`](doc/eatae-monetization-modernization-handover.md)
- Phase 2 Verification: [`doc/eatae-phase2-verification.md`](doc/eatae-phase2-verification.md)
- Phase 3 Verification: [`doc/eatae-phase3-verification.md`](doc/eatae-phase3-verification.md)

---

## Phase Overview & Progress Summary

| Phase  | Description                                            | Status          | Exit Gate / Acceptance                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------ | ------------------------------------------------------ | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **P0** | Preparation & Harnesses                                | **In Progress** | Benchmark selected Cloudflare primary / Browserless fallback; test keys & secrets, funnel snapshot, and export edge tier remaining.                                                                                                                                                                                                                                                                                                                                                                |
| **P1** | Foundations (Settings, Catalog, Events, Console shell) | **ACCEPTED**    | Verified on live schema (`3cd4629` / `4072c6f`): 143 settings keys, 97 catalog options, append-only history, RPC validation & rollback.                                                                                                                                                                                                                                                                                                                                                            |
| **P2** | Entitlements & Content Protection                      | **ACCEPTED**    | Verified (`8f318d4`): protected `menu_recipes` table, resolver-backed `menu-content`, bounded teaser, legacy recipe purge, RLS lockdown.                                                                                                                                                                                                                                                                                                                                                           |
| **P3** | Menu Lifecycle & Guest Retirement                      | **ACCEPTED**    | Verified (owner live tests on published site 2026-10-25 & 2026-10-28): auto-save on generate, clone on shared save, real-inbox email confirmation.                                                                                                                                                                                                                                                                                                                                                 |
| **P4** | Payments (Stripe Adapter, Webhooks, Ledger)            | **ACCEPTED**    | Verified by owner on published site 2026-10-28 (`25a0a99` / `0c5cc63`): webhook deduplication, Menu Pass checkout, subscription sync, no flicker.                                                                                                                                                                                                                                                                                                                                                  |
| **P5** | Unified Export Platform                                | **ACCEPTED**    | Verified in CI and approved by owner on published site (`63ec806`, stamp `Eatae · 20261028-phase5-retention-v3`): unified export pipeline, Cloudflare/Browserless fallback, pure HTML builders, vector SVG, A4 density tiers, retention cleanup.                                                                                                                                                                                                                                                   |
| **P6** | Paywall & Surfaces                                     | **ACCEPTED**    | Owner walkthrough verified on published site 2026-10-28 (`bab962f`, stamp `Eatae · 20261028-phase6-paywall-v1`): Billing "USAGE THIS WEEK" and "PURCHASED MENUS" validated for Free and Home Chef; Pricing page partitioned into Section 1 ("Get Your Permanent Menu Pass", unboxed vertical À la Carte with `$2.99/menu` matching `$79/year` text styling) and Section 2 ("Choose Your Plan", 3 cards); "Create a Menu First" routes to "Begin Your Journey" form; `/user/menus` 404 resolved.    |
| **P7** | Operations Console Completion                          | **ACCEPTED**    | Verified in CI (`Eatae · 20261028-phase7-console-v1`): Offers & Prices (offer toggles with subscriber override, Menu Pass price, guided Stripe Price sync), Entitlements & Limits (weekly menus, weekly PDFs, teaser bounds, clone caps), Triggers & Copy (6 triggers, live `PaywallModal` preview, placeholder validation), Health Checks (automated diagnostic suite), independent toolkits (`/admin/toolkits/options`, `/admin/toolkits/purchases`, `/admin/toolkits/exports`), migration 0021. |
| **P8** | Cleanup & Launch Readiness                             | **Pending P7**  | Dead code/hardcode deletion, retention jobs, data anonymization, final subscription regression, live smoke test with real low-value charge.                                                                                                                                                                                                                                                                                                                                                        |

---

## Detailed Task Breakdown

### Phase 0: Preparation & Harnesses

- [x] Flaw characterization test reproducing the subscription downgrade bug (`src/__tests__/subscriptionWebhook.flaw.test.ts`, `it.fails`).
- [x] Reference fixture set & benchmark harness (`scripts/pdf-benchmark/`): 3, 5, 6, 8, 12 dishes; EN, ZH, mixed.
- [x] Local Chromium baseline captured (all 11 renders pass A4/page/font assertions).
- [x] Hosted rendering vendor benchmark evaluated & reviewed: Cloudflare Browser Run primary, Browserless interface-compatible fallback (decision recorded in plan Appendix A).
- [x] Seed extraction script (`scripts/monetization/extract.ts`) and CI drift check (`checkSeeds.ts`).
- [ ] Confirm Supabase Edge Function execution limits (CPU / memory ceiling) for export workloads.
- [ ] Snapshot current generation & conversion funnel baseline.
- [ ] Stripe test mode prerequisites: verify key mode, prepare test webhook endpoint.

---

### Phase 1: Foundations (Closed)

- [x] Schema & tables: `app_settings`, `app_settings_history`, `option_catalog`, `option_policy_versions`, `option_policy_current` view, `menu_events`.
- [x] RPCs: `update_setting`, `rollback_setting`, `update_option`, `rollback_option_policy` with role check, type validation, constraints, and optimistic locking.
- [x] CI seed parity checks and catalog option ID parity tests against `src/data`.
- [x] Admin console shell: Overview map and History views under `/admin/toolkits/monetization`.

---

### Phase 2: Entitlement & Content Protection (Closed)

- [x] Separate recipe storage: `menu_recipes` table with service-only RLS; `saved_menus.menu_data` restricted to overview fields.
- [x] Purge test data containing embedded recipes.
- [x] Shared runtime-independent resolver (`_shared/resolver.ts`): owner purchase > active/trialing subscription > free teaser > non-owner deny.
- [x] Endpoints updated: `generate-menu` (stores recipes separately), `menu-content` (resolver-backed teaser/full recipes), `shared-menu` (whitelisted overview only, no private inputs).
- [x] Server-side premium option and preference cap enforcement (`premium_option_restricted`, 403).
- [x] Settings-driven quota consumption via `consume_usage_quota_for`.

---

### Phase 3: Menu Lifecycle & Guest Retirement (Closed)

- [x] `saved_menus.user_id` NOT NULL; retired draft state; server auto-save on generate.
- [x] Idempotent generation request claims (`generation_requests` table and transaction).
- [x] Login gate at Generate with form state and request ID preserved; automatic resume into generating animation.
- [x] Explicit sharing: `saved_menus.is_shared` flag, public location/date disclosure.
- [x] Clone on save for shared links (`clone_shared_menu` RPC): creates new owned clone with public inputs only, does not transfer purchases; rate limit 10/10m, daily cap 20.
- [x] Retired guest components, constants, localStorage keys, and translations.
- [x] Replay & failure quota refund: service/model failure refunds quota unit and allows same-ID retry; pending request expiry setting (10 min).
- [x] Published site verification:
  - [x] Shared link save as second user verified on published site (`f56e29fe` shared → `693be929` cloned; `ebc9741d` unshared read unchanged).
  - [x] Automatic save after login confirmed as intended behavior.
  - [x] Real-inbox email confirmation on published site verified (build `Eatae · 20261025-phase3-finish-v4`, 2026-10-28).

---

### Phase 4: Payments (Accepted)

- [x] **Provider Abstraction**:
  - [x] Implement `PaymentProvider` interface (`createCheckout`, `parseWebhook`, `refund`) in `_shared/payments/types.ts`.
  - [x] Implement Stripe adapter (`_shared/payments/stripe-adapter.ts`).
- [x] **Database & Ledger**:
  - [x] Complete `menu_purchases` ledger schema (provider session ID unique, status enum, amount, currency, settings version).
  - [x] Production uses convergent menu_purchases records; unapplied payment_events source is archived (Stage 3).
  - [x] Partial unique index: at most one `paid` purchase per menu.
  - [x] Service-only RLS and access enforcement verified in DB test suite.
- [x] **Menu Pass Checkout Flow**:
  - [x] Add `payment` mode to `create-checkout` edge function (accepts `menuId`, verifies ownership, verifies Menu Pass enabled, generates inline `price_data` from settings).
  - [x] Enable dynamic payment methods in checkout session.
  - [x] Reuse existing pending checkout session if requested again to prevent double-charging.
- [x] **Webhook Endpoint (`stripe-webhook`)**:
  - [x] Create `stripe-webhook` edge function with signature verification using `STRIPE_WEBHOOK_SECRET`.
  - [x] Converge replayed events on menu_purchases in `_shared/payments/fulfillment.ts`, retaining terminal refund/dispute status.
  - [x] Handle `checkout.session.completed` / `checkout.session.async_payment_succeeded` → idempotent `fulfill()`.
  - [x] Handle `checkout.session.async_payment_failed` / `expired` → mark failed.
  - [x] Handle `charge.refunded` and dispute events → revoke unlock, update ledger.
  - [x] Handle subscription events (`customer.subscription.created/updated/deleted`, `invoice.paid`, `invoice.payment_failed`) → update `subscriptions` table.
- [x] **Return & Fulfillment Verification**:
  - [x] Flip downgrade flaw test (`subscriptionWebhook.flaw.test.ts` flips from `it.fails` to pass).
  - [x] Add webhook replay test suite (`src/__tests__/paymentWebhook.test.ts`): same webhook 3× → 1 paid ledger row.
  - [x] Resolve post-checkout return & navigation issues: active in-memory subscription caching in `useSubscription`, `PricingCard` loading state, auto-refresh on window focus/visibility, post-checkout polling in `Pricing` and `AccountBilling`.
- [x] **Phase 4 Exit Verification (Live)**:
  - [x] Deploy `stripe-webhook` function to Lovable Cloud / Supabase.
  - [x] Owner sets `STRIPE_WEBHOOK_SECRET` in backend Secrets.
  - [x] Test webhook delivery with Stripe sandbox payments (Menu Pass and Subscription verified by owner).
  - [x] Owner verified post-checkout auto-refresh, button updates, zero flicker on published site (`Eatae · 20261028-phase4-checkout-v1`). Phase 4 accepted.

---

### Phase 5: Unified Export Platform (Accepted)

- [ ] **Data Model & Storage**:
  - [x] Fresh exports render without absent export_jobs; unapplied ledger source archived (Stage 3).
  - [x] Private Supabase storage bucket `menu-exports` storage and signed URL generation in `export-menu`.
  - [x] No cleanup is scheduled; privileged dry-run and owner legal gate required (Phase 10 Stage 6).
- [ ] **Renderer Engine & Resilience**:
  - [x] Implement `PdfRenderer` interface in `_shared/export/types.ts`.
  - [x] Cloudflare Browser Run primary adapter with request pacing (queueing) and `Retry-After` handling in `_shared/export/renderers.ts`.
  - [x] Browserless fallback adapter on Cloudflare 429 / timeout in `_shared/export/renderers.ts`.
  - [x] Outbound network request isolation (`rejectRequestPattern`) enforcing font-only policy.
  - [x] Fail-safe error handling: failed render consumes zero quota and returns recoverable reference.
- [ ] **Templates & Typography (Vector PDF)**:
  - [x] Refactor templates into pure HTML builders (`buildMenuCardPageHtml`, `buildRecipePageHtml`, `buildCompletePdfDocument`).
  - [x] Exact A4 sizing (210 × 297 mm / 595.2756 × 841.8898 pt).
  - [x] Replace raster assets with inline vector SVG; remove emoji.
  - [x] Content fit logic: density tiers (standard 1–6, compact 7–9, dense 10–12 dishes); recipe continuation page splitting (> 8 steps) without clipping.
  - [x] Font declarations with `@font-face` block display, CJK fallbacks, and font readiness gate.
- [ ] **Export Authorization & Endpoint**:
  - [x] Deploy `export-menu` edge function (evaluates resolver on every request including cache hits).
  - [x] Cache by `(menuId, type, format, contentHash, templateVersion, language)`.
  - [x] Quota charging: Menu Pass bypasses quota; subscribers charged once per distinct unchanged file per week; free tier blocked.
  - [x] Deliver via short-lived (30-minute) signed URLs (`Content-Disposition: attachment`).
  - [x] Wire user-facing `ExportPdfDialog` and admin `useAdminExport` to unified `export-menu` endpoint with client fallback.
- [x] **Phase 5 Exit Verification**:
  - [x] Unit & fixture verification: all 5 reference fixtures (3, 5, 6, 8, 12 dishes; EN, ZH, mixed) verified in `unifiedExport.test.ts` (strictly 1-page cards, zero emoji).
  - [x] Owner approval of golden files on published site.
  - [x] Download verified on iOS Safari, Android Chrome, and in-app browser copy fallback.
  - [x] Menu card strictly 1 page; recipes 1 page per dish for all standard fixtures.
  - [x] Text extractable and selectable; file size budgets met (<400 KB card, <1.5 MB 6-dish pack).

---

### Phase 6: Paywall & Surfaces (Accepted)

- [x] **Unified Paywall Component**:
  - [x] Implement `PaywallModal` consuming central trigger registry and offer toggles (`menu_pass.enabled`, `subscription.enabled`).
  - [x] Support all 6 triggers: `premium_equipment`, `complex_preferences`, `menu_generation_limit`, `recipe_access`, `pdf_export`, `pdf_limit`.
  - [x] Dynamic offer cards: both enabled, Menu Pass only, subscription only.
- [x] **UI Updates**:
  - [x] Pricing page: add "À la Carte" (Menu Pass) card next to subscription tiers; remove saved-menu limit references; subscription toggle gating.
  - [x] Billing & Subscription page: add compact "Purchased menus" list (date, amount, menu link); remove Storage Limits card; show plain downgrade notice when past-due.
  - [x] Owner menu page: display "Purchased" badge on paid menus; set Export PDF as primary action.
  - [x] Remove `WatermarkedPdfPreview` and all watermark preview code.
- [x] **Phase 6 Exit Verification**:
  - [x] All 6 triggers tested across all 3 offer toggle permutations (`src/__tests__/paywallModal.test.tsx`).
  - [x] Premium options never offer Menu Pass as substitute for subscription.

---

### Phase 7: Operations Console Completion (Accepted)

- [x] **Offers & Prices Section**:
  - [x] Offer toggles with audit-only logging and active-subscriber guard (`OffersAndPricesTab.tsx`).
  - [x] Menu Pass price editor (`offers.menu_pass.price_cents`).
  - [x] Guided Stripe price sync edge function: atomic creation of new Stripe Price on existing Product, archive old Price, update setting and history (`supabase/functions/sync-stripe-price/` and migration `0021_phase7_operations_console.sql`).
- [x] **Entitlements & Limits Section**:
  - [x] Tier limits editor: weekly menus, weekly PDFs, teaser bounds, clone caps (`EntitlementsAndLimitsTab.tsx`).
- [x] **Triggers & Copy Section**:
  - [x] Trigger registry editor with live `PaywallModal` preview and placeholder validation (`{price}`, `{limit}`, `{tier}`) (`TriggersAndCopyTab.tsx`).
- [x] **Independent Modules & Toolkits**:
  - [x] Premium Options toolkit (`/admin/toolkits/options`): manage methods/preferences, policy versioning, usage signals (`Options.tsx`).
  - [x] Purchases toolkit: read-only ledger table for support (`Purchases.tsx`).
  - [x] Exports toolkit: unified admin export telemetry and test export trigger (`Exports.tsx`).
- [x] **Health Checks & History**:
  - [x] Automated consistency checks (missing translations, invalid placeholders, both offers disabled, price drift) in `src/lib/monetization/health.ts` and `HealthChecksTab.tsx`.
  - [x] History table with one-click rollback per key (`Monetization.tsx`).
- [x] **Phase 7 Exit Verification**:
  - [x] Non-builder operator successfully modifies price, limit, and copy end-to-end, and rolls each back without engineering assistance; test suite green at 315 passing tests.

---

### Future Backlog Items

- [ ] **"Get Permanent Pass" Menu Actions**:
  - Add secondary "Get Permanent Pass" button next to primary "Detail" button in `/menu` library list.
  - On `/menu/{menu-id}` detail page, add secondary "Get Permanent Pass" button below primary "Export PDF" button.
  - Convert "Share menu" button on `/menu/{menu-id}` into an icon next to like/dislike icons.

---

### Phase 8: Checkout and purchase polish (Complete)

- [x] Owner accepted settings-driven sandbox checkout: Home Chef monthly $7.99, Pro Host annual $169, Menu Pass $2.99 (2026-10-30).
- [x] Title snapshot applied; paid joins and receipt preservation implemented.
- [x] Production migration drift reconciled in Phase 10 Stage 3; no payment_events dependency.

### Phase 9: PDF and menu restoration (Complete)

- [x] Server PDF templates and embedded Chinese font subsets; authorization/quota unchanged.
- [x] Soft-deleted menus, paid-only 30-day restore and unpaid seven-day retention.
- [x] Purchased Menus owns purchase management; receipts preserved by permanent deletion.

### Phase 10: Staged launch (Current)

- [x] Stage 1 UI accepted on main 4223a51, all three jobs green (owner evidence).
- [x] Stages 2–3/settings readers accepted on c60fb35, all three jobs green (owner evidence).
- [x] Stage 4 runtime Stripe IDs removed; settings-only checkout/reconciliation/portal, CI guard and fail-closed tests. docs/stripe-go-live.md prepared only; sandbox stays active.
- [x] Receipt no-load request; click opens tab synchronously, single expanded Stripe read, memory cache, spinner, close/toast on failure; unit verification passed.
- [x] Stage 5 removes temporary menu-content benchmark timing logs, preserves short failure references and phase10-v1 markers. Historical benchmark evidence retained.
- [x] Retired guest/draft code/keys scanned: no GUEST_LIMITS or draft claiming path remains; form.guests means diners and admin guest means signed-out access state, both referenced and retained.
- [x] Preserve jsPDF/html2canvas/pdfExporter/usageLimits/payment_contexts and total_saved_menus/saved_menu_limit/pdf_watermarked; none removed.
- [x] Stage 5 final tests, one publish requested; real eatae.xyz EN/ZH 1440x900/375x667 stamp/layout/library hover/focus/touch and no-load receipt requests checked.
- [x] Paid-row/receipt/deleted/permanent-delete live acceptance completed by owner; main dca8c07 three green jobs accepted on 2026-10-30.
- [x] Stage 6/7 read-only inventory and Stage 9 unapplied patch prepared; privileged Storage dry-run skipped as unavailable.
- [x] Legal immutable dated versions/contact renderer and language round-trip/persistence/race fixes; only Privacy October 30 added. Chinese changed sections 1/2/4/6/8 pending legal review; uploaded legal inconsistencies reported, not rewritten.
- [x] Current Stage 6/7 inventories and reviewed SQL/Storage/Vault/cron plans prepared only; export default dry-run rejected without service credential/CRON_SECRET. No execution or scheduling.
- [ ] Stage 6 cleanup scheduling only after legal approval and GO STAGE 6.
- [ ] Stage 7 wipe only after exact GO STAGE 7 KEEP=info@eatae.xyz and separate CONFIRM WIPE; keep info.shiapenn@gmail.com and kr.shiapenn@gmail.com too.
- [ ] Stage 8 live switch only after GO STAGE 8 and owner live secret setup; owner performs purchase/refund. Do not execute prepared guide.
- [ ] Stage 9 apply stamp patch last after GO STAGE 9; current stamp remains visible.

Main push and three new hosted jobs must be verified or reported unavailable; no stateful Git operations are available here. Full CI verify owns build/typecheck; local quality/unit/browser/database checks do not fabricate hosted CI success.

# Eatae Monetization Modernization — Task Checklist

**Current Status:** Phases 1, 2, 3, and 4 are **ACCEPTED**. P0 preparation is partially complete (vendor benchmark done and Cloudflare selected). Phase 5 (Unified Export Platform) is **IN PROGRESS** with owner authorization.  
**Reference Documents:**

- Primary Plan: [`doc/eatae-monetization-modernization-plan.md`](doc/eatae-monetization-modernization-plan.md)
- Operational Handover: [`doc/eatae-monetization-modernization-handover.md`](doc/eatae-monetization-modernization-handover.md)
- Phase 2 Verification: [`doc/eatae-phase2-verification.md`](doc/eatae-phase2-verification.md)
- Phase 3 Verification: [`doc/eatae-phase3-verification.md`](doc/eatae-phase3-verification.md)

---

## Phase Overview & Progress Summary

| Phase  | Description                                            | Status          | Exit Gate / Acceptance                                                                                                                             |
| ------ | ------------------------------------------------------ | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| **P0** | Preparation & Harnesses                                | **In Progress** | Benchmark selected Cloudflare primary / Browserless fallback; test keys & secrets, funnel snapshot, and export edge tier remaining.                |
| **P1** | Foundations (Settings, Catalog, Events, Console shell) | **ACCEPTED**    | Verified on live schema (`3cd4629` / `4072c6f`): 143 settings keys, 97 catalog options, append-only history, RPC validation & rollback.            |
| **P2** | Entitlements & Content Protection                      | **ACCEPTED**    | Verified (`8f318d4`): protected `menu_recipes` table, resolver-backed `menu-content`, bounded teaser, legacy recipe purge, RLS lockdown.           |
| **P3** | Menu Lifecycle & Guest Retirement                      | **ACCEPTED**    | Verified (owner live tests on published site 2026-10-25 & 2026-10-28): auto-save on generate, clone on shared save, real-inbox email confirmation. |
| **P4** | Payments (Stripe Adapter, Webhooks, Ledger)            | **ACCEPTED**    | Verified by owner on published site 2026-10-28 (`25a0a99` / `0c5cc63`): webhook deduplication, Menu Pass checkout, subscription sync, no flicker.  |
| **P5** | Unified Export Platform                                | **In Progress** | Server-side vector A4 PDF via Cloudflare Browser Run + Browserless fallback, signed URLs, template fit logic, golden files, font embedding.        |
| **P6** | Paywall & Surfaces                                     | **Pending P5**  | Unified `PaywallModal` (6 triggers), "À la Carte" Menu Pass card on Pricing, Billing page updates, primary Export action.                          |
| **P7** | Operations Console Completion                          | **Pending P6**  | Guided Stripe price sync, trigger & copy editor with live preview, health checks, catalog policy manager, Purchases & Exports views.               |
| **P8** | Cleanup & Launch Readiness                             | **Pending P7**  | Dead code/hardcode deletion, retention jobs, data anonymization, final subscription regression, live smoke test with real low-value charge.        |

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
  - [x] Create `payment_events` table for webhook deduplication via migration `0018_phase4_payment_events_ledger.sql`.
  - [x] Partial unique index: at most one `paid` purchase per menu.
  - [x] Service-only RLS and access enforcement verified in DB test suite.
- [x] **Menu Pass Checkout Flow**:
  - [x] Add `payment` mode to `create-checkout` edge function (accepts `menuId`, verifies ownership, verifies Menu Pass enabled, generates inline `price_data` from settings).
  - [x] Enable dynamic payment methods in checkout session.
  - [x] Reuse existing pending checkout session if requested again to prevent double-charging.
- [x] **Webhook Endpoint (`stripe-webhook`)**:
  - [x] Create `stripe-webhook` edge function with signature verification using `STRIPE_WEBHOOK_SECRET`.
  - [x] Deduplicate incoming events using `payment_events` table in `_shared/payments/fulfillment.ts`.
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

### Phase 5: Unified Export Platform (In Progress)

- [ ] **Data Model & Storage**:
  - [x] Create `export_jobs` table (idempotency by request ID, content hash, duration, status, storage path) via migration `0019_phase5_export_jobs_ledger.sql`.
  - [x] Private Supabase storage bucket `menu-exports` storage and signed URL generation in `export-menu`.
  - [x] Scheduled cleanup for export files (14-day retention): `cleanup_expired_export_jobs()` and `export_retention_days()` RPC via migration `0020_phase5_export_retention_cleanup.sql`.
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
- [ ] **Phase 5 Exit Verification**:
  - [x] Unit & fixture verification: all 5 reference fixtures (3, 5, 6, 8, 12 dishes; EN, ZH, mixed) verified in `unifiedExport.test.ts` (strictly 1-page cards, zero emoji).
  - [ ] Owner approval of golden files on published site.
  - [ ] Download verified on iOS Safari, Android Chrome, and in-app browser copy fallback.
  - [ ] Owner approval of golden files for all fixtures (3, 5, 6, 8, 12 dishes; EN, ZH, mixed).
  - [ ] Menu card strictly 1 page; recipes 1 page per dish for all standard fixtures.
  - [ ] Text extractable and selectable; file size budgets met (<400 KB card, <1.5 MB 6-dish pack).
  - [ ] Download verified on iOS Safari, Android Chrome, and in-app browser copy fallback.

---

### Phase 6: Paywall & Surfaces

- [ ] **Unified Paywall Component**:
  - [ ] Implement `PaywallModal` consuming central trigger registry and offer toggles (`menu_pass.enabled`, `subscription.enabled`).
  - [ ] Support all 6 triggers: `premium_equipment`, `complex_preferences`, `menu_generation_limit`, `recipe_access`, `pdf_export`, `pdf_limit`.
  - [ ] Dynamic offer cards: both enabled, Menu Pass only, subscription only.
- [ ] **UI Updates**:
  - [ ] Pricing page: add "À la Carte" (Menu Pass) card next to subscription tiers; remove saved-menu limit references.
  - [ ] Billing & Subscription page: add compact "Purchased menus" table (date, amount, receipt link); remove Storage Limits card; show plain downgrade notice when past-due.
  - [ ] Owner menu page: display "Purchased" badge on paid menus; set Export PDF as primary action.
  - [ ] Remove `WatermarkedPdfPreview` and all watermark preview code.
- [ ] **Phase 6 Exit Verification**:
  - [ ] All 6 triggers tested across all 3 offer toggle permutations.
  - [ ] Premium options never offer Menu Pass as substitute for subscription.

---

### Phase 7: Operations Console Completion

- [ ] **Offers & Prices Section**:
  - [ ] Offer toggles with audit-only logging and active-subscriber guard.
  - [ ] Menu Pass price editor (`offers.menu_pass.price_cents`).
  - [ ] Guided Stripe price sync edge function: atomic creation of new Stripe Price on existing Product, archive old Price, update setting and history.
- [ ] **Entitlements & Limits Section**:
  - [ ] Tier limits editor (weekly menus, weekly PDFs, teaser bounds, clone caps).
- [ ] **Triggers & Copy Section**:
  - [ ] Trigger registry editor with live `PaywallModal` preview and placeholder validation (`{price}`, `{limit}`, `{tier}`).
- [ ] **Independent Modules & Toolkits**:
  - [ ] Premium Options toolkit (`/admin/toolkits/options`): manage methods/preferences, policy versioning, usage signals.
  - [ ] Purchases toolkit: read-only ledger table for support.
  - [ ] Exports toolkit: unified admin export dialog for troubleshooting (card, pack, JSON).
- [ ] **Health Checks & History**:
  - [ ] Automated consistency checks (missing translations, invalid placeholders, both offers disabled, price drift).
  - [ ] History table with one-click rollback per key.
- [ ] **Phase 7 Exit Verification**:
  - [ ] Non-builder operator successfully modifies price, limit, and copy end-to-end, and rolls each back without engineering assistance.

---

### Phase 8: Cleanup & Launch

- [ ] **Dead Code & Legacy Hardcode Removal**:
  - [ ] Delete legacy guest paths, `GUEST_LIMITS`, guest translation keys.
  - [ ] Remove client-side PDF generation dependencies (`html2canvas`, `jsPDF`, `pdfExporter.ts`).
  - [ ] Delete legacy hardcoded limits (`usageLimits.ts`, SQL `get_tier_limits` branches).
  - [ ] Retire `payment_contexts` table and unused columns (`total_saved_menus`, `saved_menu_limit`, `pdf_watermarked`).
- [ ] **Data Retention & Privacy**:
  - [ ] Implement scheduled job for 24-month event retention and export file expiry.
  - [ ] Complete account deletion data anonymization (preserve ledger rows with nullified user IDs).
  - [ ] Finalize privacy policy and event stream consent wording.
- [ ] **Final Regression & Launch Smoke Test**:
  - [ ] Full regression of subscription, generation, and sharing flows.
  - [ ] Live smoke test: low-value real purchase ($2.99 Menu Pass), vector PDF download, and refund via Stripe Dashboard.

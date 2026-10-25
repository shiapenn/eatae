# Monetization Modernization (doc/eatae-monetization-modernization-plan.md)

## Phase 0: Preparation (in progress)

- [x] Plan saved to `doc/eatae-monetization-modernization-plan.md` with the three confirmations applied (clone cap 20/day, 24-month event retention, vendor selected in Phase 0).
- [x] Failing-test characterization of the downgrade flaw (`src/__tests__/subscriptionWebhook.flaw.test.ts`, `it.fails` — flips when Phase 4 lands the webhook).
- [x] Reference fixture set + benchmark harness (`scripts/pdf-benchmark/`): 3/5/6/8/12 dishes, en/zh/mixed, card + recipe pack + fidelity probe per fixture.
- [x] Local Chromium baseline captured: all 11 renders pass A4/page/font/text assertions; ~0.8–1.0 s per render; 152–488 KB per PDF.
- [ ] Renderer benchmark: Cloudflare Browser Rendering vs Browserless, full en/zh/mixed fixtures; Api2Pdf only if both fail. Await benchmark-only credentials; does not block Phase 1. Deliver vendor menu-card PDFs, latency/concurrency/429 observations and fidelity-first decision.
- [ ] Funnel baseline snapshot (test data).
- [ ] Stripe test env: keys, test webhook endpoint + secret, dynamic payment methods (needs owner action in Stripe Dashboard).
- [x] Seed-extraction script (from current code constants); idempotent, preserves operator values, CI seed diff and premium-ID parity tests.
- [ ] Confirm edge plan tier (CPU/memory) for the export function.

### Findings to carry into Phase 5

- Recipe pages overflow one A4 page today (pack page counts exceed dish counts, e.g. 12 dishes → 16 pages). The recipe-page redesign and measured fit logic must fix this.
- Headless-shell Chromium embeds fonts as Type3 (vector glyph procedures); full Chrome uses subsetted FontFile streams. `analyze.py` handles both.

## Later phases (per plan section 8)

- [x] P1 Settings implementation: 141 typed settings, public subset, admin-only RPCs, validation, append-only history/rollback, source-derived seeds and consistency tests. Public access, denied ordinary-user writes and real admin update/history/UI rollback verified.
- [x] P1 Options: 97 catalog IDs, versioned resolved policy, premium-ID consistency and immutable history; incompatible snapshot rollback rejects atomically.
- [x] P1 Events foundation: service-only validated emitter and immutable additive persistence stamp. Actual generation-boundary model/latency/versions remain null until P3 orchestration (not fabricated).
- [x] P1 Console implementation: read-only configured launch state/surface map, settings table and History/rollback; lazy admin EN/ZH.
- [x] P1 admin flow verification: injected admin session confirmed; all 141 settings readable, temporary export-link TTL changed 1800→1799, audit actor/old/new values verified, History rollback restored 1800 and retained linked audit entries. Current six-state/seven-surface map renders; no uncaught errors in the successful rollback flow. No roles changed.
- [x] P1 exit safeguards: all seven PASS. Two independent browser contexts verified HTTP 409/no overwrite/clear conflict/reload; deployed RPC tests covered both-off, active tagged subscriber/override, validation, audit-only toggles and four rollbacks; isolated current-body database tests covered non-admin writes. Seed gate passes and regression deliberately proves drift rejection. Values restored; temporary subscriber removed.
- [x] P2 resolver-first implementation and complete access test matrix before modifying generate-menu: shared server resolver and 93 tests pass; no generation changes made yet.
- [x] P1 follow-up: four deployed RPC body hashes match latest repo migrations; security-definer/search path/execute grants verified. Real selected ordinary-user session now exercised all four deployed RPCs: HTTP 403/admin_required, no writes. Repeatable scripts retained; standard CI seed drift passes.
- [x] P2.1 Server repository and menu_recipes with no client reads; no client grants/policies. Minimal purchase ledger supports resolver facts; payment fulfillment remains Phase 4.
- [x] P2.2 Resolver-backed menu-content with server-built, labeled teaser; free-owner UI and raw response verified.
- [x] P2.3 Overview-only generate-menu/owner reads and matching client update; real generation captured HTTP 200, four protected recipes stored. Admin review uses separate authorized server reader.
- [x] P2.4 Whitelisted shared-menu, explicit is_shared/Share and shared-only menu-og; shared/private preview captures return 200/404. Clone privacy correction applied in 0013 and verified through deployed RPC; only public inputs inherited, no purchase transfer.
- [x] P2.5 Premium-option enforcement using option_policy_current before quota consumption; canonical/legacy aliases covered.
- [x] P2.6 Settings-driven quota consolidation and effective-limits RPC; free weekly PDFs activated to 0 with one audit entry, no static runtime quota fallback.
- [x] Approved test-data purge: inventory 112 menus/4 ratings/3 counters/0 contexts/0 events; all affected tables verified empty. Menu deletion recreated zeroed counters, removed separately. Settings/history/catalog/roles/subscriptions were not deleted. Verification subsequently generated one menu plus one unshared test clone (8 protected recipe rows); no synthetic purchases remain.
- [x] P2 export safeguard: current access and atomic tier quota before supported download; Menu Pass skips weekly quota. Browser paid download completed after HTTP 200 unlimited authorization; free export HTTP 403; eight outage/order/quota tests pass. Raster renderer remains Phase 5 work.
- [x] P2 current verification: 219 passing tests, one expected-failure Phase 4 characterization, six opt-in live tests skipped; formatting, lint, standard seed check and preview build pass. Free-owner teaser, anonymous page and admin reader/export dialog visually verified; no runtime errors in paid-download/admin flows.
- [x] P2 exit other-user capture: injected real selected ordinary-user identity verified non-admin and different from owner. Shared-menu/content HTTP 200, mode none/empty recipes; admin reader and direct recipe REST HTTP 403. Browser shared page renders all overview dishes without recipe/export controls and no runtime errors. Raw captures added to version 2 evidence.
- [x] P2 implementation and exit verification complete: all required raw captures supplied, 219 tests pass, seed/format/lint and automatic preview build green. Submitted for product-owner acceptance; no role, subscription or purchase changes in ordinary-user verification.
- [x] P2 acceptance follow-ups: phase2OtherUser.ts + nonAdminRpc.ts re-run with signed-in ordinary user (all pass); raw captures refreshed in evidence v3; no non-owner path returns input_data (all captures scanned clean); clone verified built from public whitelist only (source budget 100 + private fields vs clone budget 0, none carried); verification file + plan status updated; Eatae-Phase-2-Evidence_v3.zip delivered.
- [x] Worker menu-og 404 handling: old bundle served a branded 404 "Menu Not Found" preview; changed index.ts to passthrough on null data, removed registry fallback, added smoke test. 21/21 pass. Live: shared menu 200 with OG tags; unshared menu still shows old 404 preview until owner redeploys eatae-social-preview-worker_v2.js via Quick Edit.
- [x] Hosted PDF benchmark: Cloudflare Browser Run (new /browser-run/pdf endpoint, lowercase a4) vs Browserless, full fixture set, one run each. Browserless 11/11 @ 2.2–4.6s; Cloudflare 11/11 @ 0.5–2.4s with 21s pacing, one 429 (Retry-After 10) unpaced. Both pass A4/fonts/subset/text/CJK/isolation. zh + mixed card PDFs from both vendors delivered; results in plan decision log; vendor selection pending owner visual review.
- [x] Pre-P4 Stripe check: STRIPE_SECRET_KEY is a TEST key; STRIPE_WEBHOOK_SECRET is absent. No checkout sessions until owner confirms test webhook secret in place.
- [ ] P3 Lifecycle & guest retirement (plan 5.6): user_id NOT NULL, login gate + localStorage resume, idempotent generation_requests (user_id, request_id), auto-save/retire draft, owner menu page (Export primary, Share secondary, Purchased badge, no Save/Regenerate), shared view (overview + Save=login-then-clone), guest removal (components, GUEST_LIMITS, localStorage keys, i18n keys). Survey done: generate-menu already requires auth (401) but has no idempotency; login gate exists in Index.tsx without requestId; saved_menus has no status CHECK and all rows are 'saved'; resolver access.reason='paid_menu' is the Purchased-badge signal; guest code lives in useSubscription (eatae_guest_usage), useAuthGate, pendingMenuSave, RecipeAuthGate/FeatureGateModal/WatermarkedPdfPreview, Hero trust3 copy.
- [ ] P3 exit evidence: double submit / second tab / double OAuth return → one menu + one quota unit; guest generation rejected server-side; generate-login-resume with email confirmation in another tab; clone rate limit applies; reference check shows no guest code paths.
- [ ] Pre-P4: report whether existing STRIPE_SECRET_KEY is test or live; no checkout sessions until test key + test STRIPE_WEBHOOK_SECRET confirmed.
- [ ] P4 Payments: ledger, webhooks, fulfill, subscription sync.
- [ ] P5 Export platform: export-menu, renderer adapter, private bucket, templates, visual regression.
- [ ] P6 Paywall & surfaces.
- [ ] P7 Operations Console completion.
- [ ] P8 Cleanup & launch.

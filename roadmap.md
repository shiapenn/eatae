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
- [x] P1 follow-up: four deployed RPC body hashes match latest repo migrations; security-definer/search path/execute grants verified. Repeatable deployed-definition query and real-session HTTP script added; standard CI seed drift retained and passes.
- [x] P2.1 Server repository and menu_recipes with no client reads; no client grants/policies. Minimal purchase ledger supports resolver facts; payment fulfillment remains Phase 4.
- [x] P2.2 Resolver-backed menu-content with server-built, labeled teaser; free-owner UI and raw response verified.
- [x] P2.3 Overview-only generate-menu/owner reads and matching client update; real generation captured HTTP 200, four protected recipes stored. Admin review uses separate authorized server reader.
- [x] P2.4 Whitelisted shared-menu, explicit is_shared/Share and shared-only menu-og; shared/private preview captures return 200/404. Clone privacy correction applied in 0013 and verified through deployed RPC; only public inputs inherited, no purchase transfer.
- [x] P2.5 Premium-option enforcement using option_policy_current before quota consumption; canonical/legacy aliases covered.
- [x] P2.6 Settings-driven quota consolidation and effective-limits RPC; free weekly PDFs activated to 0 with one audit entry, no static runtime quota fallback.
- [x] Approved test-data purge: inventory 112 menus/4 ratings/3 counters/0 contexts/0 events; all affected tables verified empty. Menu deletion recreated zeroed counters, removed separately. Settings/history/catalog/roles/subscriptions were not deleted. Verification subsequently generated one menu plus one unshared test clone (8 protected recipe rows); no synthetic purchases remain.
- [x] P2 export safeguard: current access and atomic tier quota before supported download; Menu Pass skips weekly quota. Browser paid download completed after HTTP 200 unlimited authorization; free export HTTP 403; eight outage/order/quota tests pass. Raster renderer remains Phase 5 work.
- [x] P2 current verification: 219 passing tests, one expected-failure Phase 4 characterization, six opt-in live tests skipped; formatting, lint, standard seed check and preview build pass. Free-owner teaser, anonymous page and admin reader/export dialog visually verified; no runtime errors in paid-download/admin flows.
- [ ] P2 exit other-user capture: user selected info.shiapenn@gmail.com; workspace lacks permission to mint that session. Await account sign-in via preview. Other raw captures completed: generation, owner direct table/recipe denial, anon share, free teaser, synthetic Menu Pass full recipe, anon REST denial. Synthetic purchase removed. Phase 2 not accepted/closed.
- [ ] P2 acceptance: pending the real other-user raw capture above; repeatable read-only capture script added, no borrowed or fabricated identity.
- [ ] P3 Lifecycle & guest retirement: login gate, idempotent generation, auto-save, clone-on-save.
- [ ] P4 Payments: ledger, webhooks, fulfill, subscription sync.
- [ ] P5 Export platform: export-menu, renderer adapter, private bucket, templates, visual regression.
- [ ] P6 Paywall & surfaces.
- [ ] P7 Operations Console completion.
- [ ] P8 Cleanup & launch.

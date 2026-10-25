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
- [ ] P1 follow-up: repeatable deployed RPC non-admin verification (real session or deployed definition parity); retain standard CI seed drift step.
- [ ] P2.1 Server repository and menu_recipes with no client reads.
- [ ] P2.2 Resolver-backed menu-content with server-built, labeled teaser.
- [ ] P2.3 Overview-only generate-menu/owner reads and matching client update.
- [ ] P2.4 Whitelisted shared-menu, explicit is_shared/Share and shared-only menu-og.
- [ ] P2.5 Premium-option enforcement using option_policy_current.
- [ ] P2.6 Settings-driven quota consolidation.
- [ ] Approved test-data purge: exact table/count inventory first; exclude settings/history/catalog/roles/subscriptions; report post-purge counts.
- [ ] P2 exit: raw sanitized captures for generation, owner direct table reads, anon/other-user share, free-owner teaser, paid-owner full content and anon/token direct recipe REST denial. Do not close before all pass.
- [ ] P2 Entitlement & content protection: resolver, menu_recipes, RLS lockdown.
- [ ] P3 Lifecycle & guest retirement: login gate, idempotent generation, auto-save, clone-on-save.
- [ ] P4 Payments: ledger, webhooks, fulfill, subscription sync.
- [ ] P5 Export platform: export-menu, renderer adapter, private bucket, templates, visual regression.
- [ ] P6 Paywall & surfaces.
- [ ] P7 Operations Console completion.
- [ ] P8 Cleanup & launch.

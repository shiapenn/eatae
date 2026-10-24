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

- [x] P1 Settings implementation: 141 typed settings, public subset, admin-only RPCs, validation, append-only history/rollback, source-derived seeds and consistency tests. Public access and denied ordinary-user writes verified; admin write/rollback verification remains below.
- [x] P1 Options: 97 catalog IDs, versioned resolved policy, premium-ID consistency and immutable history; incompatible snapshot rollback rejects atomically.
- [x] P1 Events foundation: service-only validated emitter and immutable additive persistence stamp. Actual generation-boundary model/latency/versions remain null until P3 orchestration (not fabricated).
- [x] P1 Console implementation: read-only configured launch state/surface map, settings table and History/rollback; lazy admin EN/ZH.
- [ ] P1 exit verification: actual administrator must sign into preview to verify settings changes, history and rollback through UI; session mint was denied. Do not grant test permissions. Phase 1 is not declared complete until this passes.
- [ ] P2 Entitlement & content protection: resolver, menu_recipes, RLS lockdown.
- [ ] P3 Lifecycle & guest retirement: login gate, idempotent generation, auto-save, clone-on-save.
- [ ] P4 Payments: ledger, webhooks, fulfill, subscription sync.
- [ ] P5 Export platform: export-menu, renderer adapter, private bucket, templates, visual regression.
- [ ] P6 Paywall & surfaces.
- [ ] P7 Operations Console completion.
- [ ] P8 Cleanup & launch.

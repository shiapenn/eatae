# Monetization Modernization (doc/eatae-monetization-modernization-plan.md)

## Phase 0: Preparation (in progress)

- [ ] Failing test reproducing the downgrade flaw (stale subscription state).
- [ ] Funnel baseline snapshot (test data).
- [ ] Stripe test env: keys, test webhook endpoint + secret, dynamic payment methods (needs owner action in Stripe Dashboard).
- [ ] Renderer vendor benchmark: Browserless.io vs Cloudflare Browser Rendering vs Api2Pdf. Fixtures 3/5/6/8/12 dishes (zh/en/mixed). Score: CJK font embedding/subsetting, print-background fidelity, outbound request blocking, latency/concurrency, cost per render, secret handling. Fidelity first, cost second. PdfRenderer interface stays swappable. (Needs vendor API keys — Browserless/Api2Pdf secrets from owner; Cloudflare via connected account.)
- [ ] Reference fixture set + capture of today's raster outputs as comparison material.
- [ ] Seed-extraction script (from current code constants).
- [ ] Confirm edge plan tier (CPU/memory) for the export function.

## Later phases (per plan section 8)

- [ ] P1 Foundations: app_settings + history + RPCs, option_catalog, menu_events, console shell.
- [ ] P2 Entitlement & content protection: resolver, menu_recipes, RLS lockdown.
- [ ] P3 Lifecycle & guest retirement: login gate, idempotent generation, auto-save, clone-on-save.
- [ ] P4 Payments: ledger, webhooks, fulfill, subscription sync.
- [ ] P5 Export platform: export-menu, renderer adapter, private bucket, templates, visual regression.
- [ ] P6 Paywall & surfaces.
- [ ] P7 Operations Console completion.
- [ ] P8 Cleanup & launch.

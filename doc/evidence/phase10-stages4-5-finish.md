# Phase 10 — Stage 4/5 finish

2026-10-30 UTC. Owner's settings-only checkout check accepted as PASSED; no session minted, checkout created, purchase paid or service billing reader probed.

## Purchase cleanup

At 05:36 UTC, read-only pending-purchase query for the last hour returned **0 rows**; all purchases in the last two hours also returned 0. Latest row was already paid at 01:59 UTC. **No rows marked failed**, no older pending purchases or Frost on Bough touched.

## Stage 4

- Removed hardcoded Stripe constants from checkout/reconciliation and deleted unreferenced src/config/stripe.ts. Client Pricing/Billing portal requests now send tier/cycle; authenticated server resolves settings and checks subscription customer ownership, with no arbitrary client Price ID.
- Reviewed sandbox settings seed moved to src/**tests**/fixtures/monetization-seeds.json, not imported by product modules. Extraction preserves reviewed billing IDs and seed drift still rejects changed quotas. CI rejects quoted/object-key billing IDs (including short IDs), excludes tests, permits Stripe schema field price_data and diagnostic price_sanity rather than false positives.
- Missing settings, invalid selection, key conflicts and checkout failure are covered by real adapter/handler tests with synthetic Stripe only. No fake guided-sync ID fallback remains; missing configured Stripe secret fails closed.
- docs/stripe-go-live.md contains setting/secret pairing, sandbox subscriber risk, event setup and rollback. No live switch/settings/secret changes.
- Environment scan: no literal secret/webhook/customer/subscription ID patterns in runtime. Retained provider URLs, allowlisted Eatae origins, pinned SDK/API versions, locale/seed prices and renderer/font endpoints documented, not silently changed.

## Receipt

Instant button on active/deleted paid rows; no network on mount. Click synchronously opens about:blank, severs opener, invokes owner-paid function once, validates Stripe HTTPS URL, navigates tab, caches URL only in mounted memory. Busy button during wait; popup failure does not fetch; null/error closes tab and toasts. Runtime adapter performs exactly one checkout-session retrieval with expand payment_intent.latest_charge, maxNetworkRetries=0, sanitized duration/outcome log (no receipt URL). 404 verified for a nonexistent purchase from the real injected session, proving no Stripe call for a non-owned/missing paid row.

Live paid receipt click/duration remains **UNVERIFIED**: injected authenticated account has zero paid rows. No other identity selected/minted, no synthetic purchase created and no menu restored to manufacture evidence. UI tests exercise exact no-load/one-click/cached/failure/spinner behavior.

## Stage 5

menu-content temporary auth/content/total timing logs removed; phase10-v1 startup/response marker and sanitized failure reference retained. Historical timing evidence kept. No retired draft claiming/GUEST_LIMITS remains. Referenced form.guests (diners) and admin guest (signed-out state) retained. jsPDF/html2canvas/pdfExporter/usageLimits/payment_contexts/usage columns preserved. Phases 8/9 marked complete and Phase 10 checklist current.

## Checks and deployment

Final local gates: **443 unit tests passed, 7 opt-in skipped; 1 browser regression passed; 107 rollback-only database assertions** (44 launch-path, 43 lifecycle, 16 retention, 4 billing), 66 migration replay; format, zero-warning ESLint, high dependency audit, seed parity, 22-name journal parity and runtime ID guard pass. Temporary Postgres relocation issue resolved by invoking its store executable, not changing project migrations/grants. Automatic build OK 05:49:35 UTC; full manual build/typecheck not run (harness-managed). Basic security rescan found no issues; deep code scan not run, so no overall clean-security claim.

Functions deployed: create-checkout, check-subscription, customer-portal, get-purchase-receipt, sync-stripe-price; Stage 5 latest customer-portal/menu-content source deployed. Receipt retains verify_jwt=true plus in-code auth. No new migration this turn; recorded names remain **0020_phase10_pending_expiry_and_refund_retention.sql** and **0021_phase10_settings_only_stripe_billing.sql**. No scheduling, cleanup, live-mode switch or Stages 6–9 execution.

## Browser evidence

Real localhost preview, injected session, EN/ZH at 1440x900 and 375x667: correct visible phase10-v1 stamp, Pricing Create absent, Billing purchased card absent, no overflow/page errors, Purchased Menus empty, zero load-time receipt calls. Library trash opacity 1 after focus/hover and on touch; no delete clicked. Screenshots under /tmp/browser/phase10. Paid-row formatting and recently-deleted/permanent-delete state are verified by unit flows, **not** live browser in this empty-purchase session. Existing menu mutation prohibited; no throwaway created/deleted under the current no-live-data rule.

Prework: doc/evidence/phase10-dry-runs.md and doc/patches/stage9-build-stamp.patch. Patch dry-check passes using temporary source; not applied, branched, merged or published.

## Main and publication

Stage 4/5 main push/three new GitHub Actions jobs **UNAVAILABLE/UNVERIFIED**. Stateful Git operations prohibited; platform sync manages saved revisions. CLI check results empty and still reference b54abf2, not proof current changes reached GitHub. Owner's accepted green c60fb35 is previous-stage evidence only. **One publication requested for https://eatae.xyz**; subsequent real published-site EN/ZH checks at both sizes show phase10-v1/no overflow/no page errors, library hover/focus/touch opacity 1 and zero receipt load requests. Paid rows remain zero in injected account; paid receipt/row/deleted/destructive acceptance remains unverified. Published screenshots/results: /tmp/browser/phase10-published. Receipt live startup marker confirmed 05:49:47/48 UTC. Later documentation updates are not included in that one publication; product code unchanged afterwards. Handover updated at commit **UNVERIFIED** until sync.

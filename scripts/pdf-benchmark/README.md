# PDF Renderer Benchmark (Phase 0)

Selects the hosted headless-browser rendering vendor for the unified export
platform (plan §5.9.3, §8 Phase 0). Fidelity first, cost second. The
`PdfRenderer` interface in `renderers.ts` is the same seam the production
`export-menu` function will use, so the winning adapter drops straight in.

## Candidates

| Renderer                       | Env secrets                     | Notes                                                                                       |
| ------------------------------ | ------------------------------- | ------------------------------------------------------------------------------------------- |
| `local-chromium`               | none                            | Playwright baseline. Fidelity reference, **not a candidate**.                               |
| `browserless`                  | `BROWSERLESS_API_KEY`           | Hosted Chrome `/pdf` endpoint.                                                              |
| `cloudflare-browser-rendering` | `CF_ACCOUNT_ID`, `CF_API_TOKEN` | Dedicated account-scoped Browser Rendering Write token only. No DNS or Workers permissions. |
| `api2pdf`                      | `API2PDF_API_KEY`               | Fallback only after both preferred vendors fail; never selected by default.                 |

## Run

```bash
# Baseline only (no secrets needed; preserve before-baseline.json):
bun run scripts/pdf-benchmark/run.ts --renderers=local-chromium --runs=1

# Preferred hosted comparison (credentials already supplied securely):
bun run scripts/pdf-benchmark/run.ts --runs=2 --concurrency=1

# Separate bounded concurrency observation (2 simultaneous requests):
bun run scripts/pdf-benchmark/run.ts --runs=1 --concurrency=2
```

Output: `out/<renderer>/<fixture>-<artifact>-runN.pdf`, `out/report.json`,
`out/observations.json`, `out/report.md`. Archive each run before the next
invocation (reports are overwritten). The `out/` directory is git-ignored.

Use Project Settings → Secrets for server credentials; do not put private
keys in a committed `.env` or use a `VITE_` prefix. Local scripts need the
same variables securely available in their environment. Required names:
`BROWSERLESS_API_KEY`, `CF_ACCOUNT_ID`, `CF_API_TOKEN`. Optional non-secret
`BROWSERLESS_BASE_URL` selects an official regional `.browserless.io` endpoint.
The broad existing Cloudflare connector is not reused for this benchmark.
Credential values and provider URLs/errors containing them are never logged.

## Fixtures

`fixtures.ts` builds deterministic menus: 3, 5, 6, 8 and 12 dishes; English,
Chinese and mixed; long names; long and short recipes. Per fixture the
harness renders the menu **card** (1 page) and the recipe **pack** (one page
per dish intended; current templates overflow), plus a **probe** page that scores print-background fidelity
(gradient, layered opacity, inline SVG pattern), CJK font embedding, and
outbound-request blocking.

## Scoring rubric (fidelity first, cost second)

1. **CJK font embedding and subsetting** — `fonts_embedded`, `fonts_subsetted`,
   `cjk_found` must all pass on every fixture.
2. **Print-background fidelity** — open the probe PDF: gradient, translucent
   overlays and the SVG dot pattern must all be visible.
3. **Outbound request blocking** — probe attempts a real external image and
   fetch, reports loaded/failed/unknown outcomes, and records intercepted
   requests locally. Hosted FAILED markers alone do not prove blocking:
   verify provider request logs or instrumented control evidence. Temporary
   font-CDN exceptions use exact hostnames; Phase 5 inlines fonts and denies
   all network. Embedded textures/images remain allowed.
4. **Latency and concurrency** — `latency_ms` per artifact; run the suite
   twice back-to-back for a warm/cold comparison.
5. **Cost per render** — vendor pricing × measured renders per menu
   (1 card + 1 pack per export).
6. **Secret handling** — key in env/header only, never in URL or payload
   (Browserless puts the token in the query string; note it in the report).

The harness records HTTP status and Retry-After, stops scheduling after a
4xx, and never automatically retries a 429. Missing credentials and
unattempted jobs are not passes. Do not intentionally exhaust account limits.

## Published limits versus observations

At 2026-10-24, official Cloudflare Browser Rendering/Browser Run docs publish
10 browser minutes/day and 3 concurrent browsers on Free; Workers Paid
includes 10 browser-hours/month, then $0.09/additional browser hour, with
10 averaged concurrent browsers included and $2/additional browser.
These published Browser Run figures are not proof of the PDF REST endpoint's
account-specific limits. Browserless advertises 1,000 units/month and two
concurrent sessions on Free; one unit is up to 30 seconds, rounded up.
Hosted run completed 2026-10-25: Browserless 11/11 at 2167–4563 ms;
Cloudflare Browser Run 11/11 at 494–2353 ms with 21-second pacing, plus one
unpaced HTTP 429 with Retry-After 10. These are single-concurrency observations,
not a measured concurrency ceiling or proof of all advertised account limits.

Sources:

- https://developers.cloudflare.com/browser-rendering/platform/limits/
- https://developers.cloudflare.com/browser-rendering/platform/pricing/
- https://www.browserless.io/pricing.md
- https://docs.browserless.io/rest-apis/request-configuration.md
- https://developers.cloudflare.com/api/resources/browser_rendering/subresources/pdf/methods/create/

## Phase 5 before baseline

`before-baseline.json` is immutable historical evidence: recipe packs at
3/5/6/8/12 dishes had 4/7/8/11/16 pages. The mixed recipe fixture now contains
Chinese in its rendered English-name field; this corrects the test input,
not the old baseline. Do not mistake these page counts for successful fit.
Before sharing vendor PDFs, rasterize and inspect every page, deliver all
five menu cards per vendor, and record the fidelity-first selection in the
plan decision log. Owner selected Cloudflare primary and Browserless fallback;
production queuing/pacing, Retry-After and 429/timeout fallback are Phase 5 work.

## Decision record

When the benchmark is complete, record the chosen vendor and measured
numbers in `docs/eatae-monetization-modernization-plan.md` (Appendix A,
"Rendering vendor" row) and mark the Phase 0 roadmap item done.

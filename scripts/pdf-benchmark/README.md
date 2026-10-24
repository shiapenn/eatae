# PDF Renderer Benchmark (Phase 0)

Selects the hosted headless-browser rendering vendor for the unified export
platform (plan §5.9.3, §8 Phase 0). Fidelity first, cost second. The
`PdfRenderer` interface in `renderers.ts` is the same seam the production
`export-menu` function will use, so the winning adapter drops straight in.

## Candidates

| Renderer | Env secrets | Notes |
|---|---|---|
| `local-chromium` | none | Playwright baseline. Fidelity reference, **not a candidate**. |
| `browserless` | `BROWSERLESS_API_KEY` | Hosted Chrome `/pdf` endpoint. |
| `cloudflare-browser-rendering` | `CF_ACCOUNT_ID`, `CF_API_TOKEN` | Token needs Browser Rendering: PDF on the eatae.xyz account. |
| `api2pdf` | `API2PDF_API_KEY` | Chrome-based, returns a download URL. |

## Run

```bash
# Baseline only (no secrets needed):
bun run scripts/pdf-benchmark/run.ts

# Full comparison (set the secrets first):
BROWSERLESS_API_KEY=... CF_ACCOUNT_ID=... CF_API_TOKEN=... API2PDF_API_KEY=... \
  bun run scripts/pdf-benchmark/run.ts \
  --renderers=local-chromium,browserless,cloudflare-browser-rendering,api2pdf
```

Output: `out/<renderer>/<fixture>-<artifact>.pdf`, `out/report.json`,
`out/report.md`. The `out/` directory is git-ignored.

## Fixtures

`fixtures.ts` builds deterministic menus: 3, 5, 6, 8 and 12 dishes; English,
Chinese and mixed; long names; long and short recipes. Per fixture the
harness renders the menu **card** (1 page) and the recipe **pack** (one page
per dish), plus a **probe** page that scores print-background fidelity
(gradient, layered opacity, inline SVG pattern), CJK font embedding, and
outbound-request blocking.

## Scoring rubric (fidelity first, cost second)

1. **CJK font embedding and subsetting** — `fonts_embedded`, `fonts_subsetted`,
   `cjk_found` must all pass on every fixture.
2. **Print-background fidelity** — open the probe PDF: gradient, translucent
   overlays and the SVG dot pattern must all be visible.
3. **Outbound request blocking** — probe page attempts an external image and
   a fetch; both must be blocked (vendor request logs / missing image).
4. **Latency and concurrency** — `latency_ms` per artifact; run the suite
   twice back-to-back for a warm/cold comparison.
5. **Cost per render** — vendor pricing × measured renders per menu
   (1 card + 1 pack per export).
6. **Secret handling** — key in env/header only, never in URL or payload
   (Browserless puts the token in the query string; note it in the report).

## Decision record

When the benchmark is complete, record the chosen vendor and measured
numbers in `doc/eatae-monetization-modernization-plan.md` (Appendix A,
"Rendering vendor" row) and mark the Phase 0 roadmap item done.

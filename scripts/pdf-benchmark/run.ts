/**
 * PDF Benchmark — Orchestrator (plan §8, Phase 0)
 *
 * Renders every fixture through each selected renderer, saves the PDFs,
 * runs the assertion script, and writes a scored report.
 *
 * Usage:
 *   bun run scripts/pdf-benchmark/run.ts                      # local baseline only
 *   bun run scripts/pdf-benchmark/run.ts --renderers=local-chromium,browserless
 *
 * Vendor secrets come from the environment (see README.md). Output lands in
 * scripts/pdf-benchmark/out/ (git-ignored).
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { FIXTURES } from "./fixtures";
import { menuCardHtml, dishPackHtml, probeHtml } from "./renderHtml";
import { ALL_RENDERERS } from "./renderers";
import type { PdfRenderer } from "./renderers";
import { RendererFailure } from "./requestPolicy";

const OUT_DIR = new URL("./out", import.meta.url).pathname;
const argNumber = (name: string, fallback: number, max = 3, min = 1) => {
  const raw = process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
  const number = raw === undefined ? fallback : Number(raw);
  if (!Number.isInteger(number) || number < min || number > max)
    throw new Error(`Invalid ${name}: use ${min}–${max}`);
  return number;
};

interface Row {
  renderer: string;
  fixture: string;
  artifact: string;
  latency_ms: number;
  size_bytes: number;
  pages: number;
  a4: boolean;
  fonts_embedded: boolean;
  fonts_subsetted: boolean;
  text_chars: number;
  expect_found?: boolean;
  cjk_found?: boolean;
  error?: string;
  http_status?: number | null;
  retry_after?: string | null;
  blocked_requests?: number;
  isolation_image?: string;
  isolation_fetch?: string;
  run?: number;
  concurrency?: number;
}

function selectedRenderers(): PdfRenderer[] {
  const arg = process.argv.find((a) => a.startsWith("--renderers="));
  const names = arg
    ? arg.slice("--renderers=".length).split(",")
    : ["browserless", "cloudflare-browser-rendering"];
  if (names.includes("api2pdf") && !process.argv.includes("--both-preferred-failed"))
    throw new Error(
      "Api2Pdf requires documented failure of both preferred vendors and --both-preferred-failed"
    );
  if (names.some((name) => !ALL_RENDERERS.some((r) => r.name === name)))
    throw new Error("Unknown renderer");
  return ALL_RENDERERS.filter((r) => names.includes(r.name));
}

function analyze(pdfPath: string, expect: string, cjk: boolean): Partial<Row> {
  const args = [new URL("./analyze.py", import.meta.url).pathname, pdfPath, "--expect", expect];
  if (cjk) args.push("--expect-cjk");
  try {
    const out = execFileSync("python3", args, { encoding: "utf-8" }).trim();
    return JSON.parse(out) as Partial<Row>;
  } catch (err) {
    return { error: `analyze failed: ${String(err)}` };
  }
}

async function main(): Promise<void> {
  mkdirSync(OUT_DIR, { recursive: true });
  const renderers = selectedRenderers();
  const rows: Row[] = [];
  const runs = argNumber("runs", 2);
  const concurrency = argNumber("concurrency", 1);
  // Pacing between jobs (ms) to respect observed per-minute rate limits.
  // This is not a retry loop: every job still runs at most once per run.
  const delayMs = argNumber("delay-ms", 0, 60000, 0);
  const observations: {
    renderer: string;
    state: string;
    run?: number;
    concurrency?: number;
    wall_ms?: number;
    errors?: number;
    http_429s?: number;
  }[] = [];

  for (const renderer of renderers) {
    if (!renderer.available()) {
      console.log(`[skip] ${renderer.name}: credentials not set`);
      observations.push({ renderer: renderer.name, state: "credentials_missing" });
      continue;
    }
    const rendererDir = join(OUT_DIR, renderer.name);
    mkdirSync(rendererDir, { recursive: true });

    const jobs: {
      fixture: string;
      artifact: string;
      html: string;
      expect: string;
      cjk: boolean;
    }[] = [];
    for (const f of FIXTURES) {
      const isCn = f.language === "cn";
      const isMixed = f.id.includes("mixed");
      const phrase =
        (isCn ? f.menu.carteBlanche.phraseCn : f.menu.carteBlanche.phrase) ??
        f.menu.carteBlanche.phrase;
      jobs.push({
        fixture: f.id,
        artifact: "card",
        html: menuCardHtml(f),
        expect: phrase.slice(0, 6),
        cjk: true,
      });
      // English packs render no CJK (dish template hides nameCn in en), so
      // only cn and mixed packs are checked for CJK text.
      jobs.push({
        fixture: f.id,
        artifact: "pack",
        html: dishPackHtml(f),
        expect: "Ingredients",
        cjk: isCn || isMixed,
      });
    }
    jobs.push({
      fixture: "probe",
      artifact: "probe",
      html: probeHtml(),
      expect: "Renderer Probe",
      cjk: true,
    });

    for (let run = 1; run <= runs; run++) {
      const wallStart = performance.now();
      const rowStart = rows.length;
      let nextJob = 0;
      let stop = false;
      const worker = async () => {
        while (nextJob < jobs.length && !stop) {
          const job = jobs[nextJob++];
          if (delayMs > 0 && nextJob > 1)
            await new Promise((resolve) => setTimeout(resolve, delayMs));
          const base = `${job.fixture}-${job.artifact}`;
          try {
            const { pdf, latencyMs, blockedRequests } = await renderer.render(job.html);
            const pdfPath = join(rendererDir, `${base}-run${run}.pdf`);
            writeFileSync(pdfPath, pdf);
            const analysis = analyze(pdfPath, job.expect, job.cjk);
            rows.push({
              renderer: renderer.name,
              fixture: job.fixture,
              artifact: job.artifact,
              latency_ms: latencyMs,
              size_bytes: analysis.size_bytes ?? pdf.length,
              pages: analysis.pages ?? 0,
              a4: analysis.a4 ?? false,
              fonts_embedded: analysis.fonts_embedded ?? false,
              fonts_subsetted: analysis.fonts_subsetted ?? false,
              text_chars: analysis.text_chars ?? 0,
              expect_found: analysis.expect_found,
              cjk_found: analysis.cjk_found,
              error: analysis.error,
              run,
              concurrency,
              blocked_requests: blockedRequests,
              isolation_image: analysis.isolation_image,
              isolation_fetch: analysis.isolation_fetch,
            });
            console.log(`[ok] ${renderer.name}/${base}: ${latencyMs} ms, ${pdf.length} B`);
          } catch (err) {
            rows.push({
              renderer: renderer.name,
              fixture: job.fixture,
              artifact: job.artifact,
              latency_ms: 0,
              size_bytes: 0,
              pages: 0,
              a4: false,
              fonts_embedded: false,
              fonts_subsetted: false,
              text_chars: 0,
              error:
                err instanceof RendererFailure
                  ? err.message
                  : "Render or analysis failed (details withheld to protect credentials)",
              http_status: err instanceof RendererFailure ? err.status : null,
              retry_after: err instanceof RendererFailure ? err.retryAfter : null,
              run,
              concurrency,
            });
            console.log(
              `[fail] ${renderer.name}/${base}: ${err instanceof RendererFailure ? err.message : "render failed"}`
            );
            // No retry loops or rate-limit exhaustion tests. Preserve first 4xx and stop.
            if (
              err instanceof RendererFailure &&
              err.status !== null &&
              err.status >= 400 &&
              err.status < 500
            )
              stop = true;
          }
        }
      };
      await Promise.all(Array.from({ length: concurrency }, worker));
      const batch = rows.slice(rowStart);
      observations.push({
        renderer: renderer.name,
        state: stop ? "stopped_after_4xx" : "completed",
        run,
        concurrency,
        wall_ms: Math.round(performance.now() - wallStart),
        errors: batch.filter((r) => r.error).length,
        http_429s: batch.filter((r) => r.http_status === 429).length,
      });
      if (stop) break;
    }
  }

  writeFileSync(join(OUT_DIR, "report.json"), JSON.stringify(rows, null, 2));
  writeFileSync(join(OUT_DIR, "observations.json"), JSON.stringify(observations, null, 2));

  const header =
    "| renderer | fixture | artifact | ms | KB | pages | A4 | fonts | subset | text | expect | cjk |";
  const sep = "|---|---|---|---|---|---|---|---|---|---|---|---|";
  const lines = rows.map((r) =>
    r.error
      ? `| ${r.renderer} | ${r.fixture} | ${r.artifact} | — | — | — | — | — | — | — | ERROR: ${r.error.slice(0, 60)} | |`
      : `| ${r.renderer} | ${r.fixture} | ${r.artifact} | ${r.latency_ms} | ${(r.size_bytes / 1024).toFixed(0)} | ${r.pages} | ${r.a4 ? "✓" : "✗"} | ${r.fonts_embedded ? "✓" : "✗"} | ${r.fonts_subsetted ? "✓" : "✗"} | ${r.text_chars} | ${r.expect_found ? "✓" : "✗"} | ${r.cjk_found ? "✓" : "✗"} |`
  );
  const md = [
    "# PDF Renderer Benchmark Report",
    "",
    `Date: ${new Date().toISOString()}`,
    "",
    "Observed batches (not advertised quota limits):",
    "```json",
    JSON.stringify(observations, null, 2),
    "```",
    "",
    "429s are recorded without automatic retries. Unattempted jobs are not passes. Probe FAILED markers alone are not proof of blocked egress: confirm provider request logs or instrumented-control evidence. Inspect every rendered page for textures, opacity, font fallback and clipping before selecting a vendor.",
    "",
    header,
    sep,
    ...lines,
    "",
  ].join("\n");
  writeFileSync(join(OUT_DIR, "report.md"), md);
  console.log(`\nReport written to ${join(OUT_DIR, "report.md")}`);
}

await main();

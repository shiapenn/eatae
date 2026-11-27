/**
 * ## Modification Guide: Owner-run local read-only Paddle catalog verification CLI (P3-WP02b / T4).
 * Reads PADDLE_API_KEY_SANDBOX (or --live -> PADDLE_API_KEY_LIVE) from process.env; never prints keys; never writes DB or Paddle.
 * Runs a preflight GET /prices?per_page=1 and prints Paddle error code/detail for non-200 responses.
 * Usage:
 *   bun run scripts/monetization/checkPaddleCatalog.ts --ids pri_01...,pri_02...
 *   bun run scripts/monetization/checkPaddleCatalog.ts --manifest path/to/manifest.json [--live]
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export const PADDLE_SANDBOX_BASE_URL = "https://sandbox-api.paddle.com";
export const PADDLE_LIVE_BASE_URL = "https://api.paddle.com";

export interface ManifestEntry {
  product_key?: string;
  cycle?: "one_time" | "monthly" | "annual";
  currency?: string;
  amount_cents?: number;
  provider_price_id: string;
  provider_product_id?: string | null;
}

interface RemotePrice {
  id: string;
  product_id: string;
  status: string;
  unit_price: { amount: string; currency_code: string };
  billing_cycle: { interval: string; frequency: number } | null;
  quantity?: { minimum?: number; maximum?: number } | null;
  tax_mode?: string | null;
}

export function mapBillingCycle(bc: RemotePrice["billing_cycle"]): string {
  if (!bc) return "one_time";
  if (bc.interval === "month" && bc.frequency === 1) return "monthly";
  if (bc.interval === "year" && bc.frequency === 1) return "annual";
  return `${bc.interval}/${bc.frequency}`;
}

export function extractPaddleErrorSummary(rawBody: string, apiKey?: string): string {
  const scrub = (s: string) => {
    let out = s.replace(/\s+/g, " ").trim();
    if (apiKey && apiKey.length >= 6) {
      out = out.split(apiKey).join("[REDACTED]");
    }
    return out.slice(0, 240);
  };
  try {
    const parsed = JSON.parse(rawBody) as {
      error?: { code?: unknown; detail?: unknown; type?: unknown };
    };
    const code = typeof parsed?.error?.code === "string" ? parsed.error.code.trim() : "";
    const detail = typeof parsed?.error?.detail === "string" ? parsed.error.detail.trim() : "";
    if (code || detail) {
      return scrub(`code=${code || "unknown"} detail=${detail || "none"}`);
    }
  } catch {
    // Non-JSON response body
  }
  const fallback = scrub(rawBody);
  return fallback ? `detail=${fallback}` : "code=unknown detail=empty_body";
}

export function parseArgs(argv: string[]): { live: boolean; entries: ManifestEntry[] } {
  let live = false;
  let manifestPath: string | null = null;
  let idsRaw: string | null = null;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--live") {
      live = true;
    } else if (arg === "--manifest" && argv[i + 1]) {
      manifestPath = argv[++i];
    } else if (arg === "--ids" && argv[i + 1]) {
      idsRaw = argv[++i];
    }
  }

  if (manifestPath) {
    const parsed = JSON.parse(readFileSync(resolve(manifestPath), "utf8")) as ManifestEntry[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      throw new Error("Manifest must be a non-empty JSON array of catalog entries");
    }
    return { live, entries: parsed };
  }

  if (idsRaw) {
    const entries = idsRaw
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length > 0)
      .map((provider_price_id) => ({ provider_price_id }));
    if (entries.length === 0) {
      throw new Error("--ids must contain at least one Paddle price ID");
    }
    return { live, entries };
  }

  throw new Error("Specify --ids pri_1,pri_2 or --manifest path/to/manifest.json [--live]");
}

export async function runCheckPaddleCatalog(options: {
  live: boolean;
  entries: ManifestEntry[];
  apiKey: string;
  fetchImpl?: typeof fetch;
  log?: (line: string) => void;
}): Promise<{ failures: number; preflightOk: boolean }> {
  const { live, entries, apiKey } = options;
  const fetchImpl = options.fetchImpl ?? fetch;
  const log = options.log ?? ((line: string) => console.log(line));
  const envVarName = live ? "PADDLE_API_KEY_LIVE" : "PADDLE_API_KEY_SANDBOX";
  const baseUrl = live ? PADDLE_LIVE_BASE_URL : PADDLE_SANDBOX_BASE_URL;

  log(`CONFIG | env_var=${envVarName} | base_url=${baseUrl} | mode=${live ? "live" : "sandbox"}`);

  const preflightUrl = `${baseUrl}/prices?per_page=1`;
  const preflightRes = await fetchImpl(preflightUrl, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: "application/json",
    },
  });

  if (!preflightRes.ok) {
    const errText = await preflightRes.text().catch(() => "");
    const summary = extractPaddleErrorSummary(errText, apiKey);
    log(`PREFLIGHT | GET /prices?per_page=1 | HTTP_${preflightRes.status} | ${summary} | FAIL`);
    return { failures: entries.length + 1, preflightOk: false };
  }
  log(`PREFLIGHT | GET /prices?per_page=1 | HTTP_${preflightRes.status} | PASS`);

  let failures = 0;

  for (const entry of entries) {
    const url = `${baseUrl}/prices/${encodeURIComponent(entry.provider_price_id)}`;
    const res = await fetchImpl(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
      },
    });

    if (!res.ok) {
      failures++;
      const errText = await res.text().catch(() => "");
      const summary = extractPaddleErrorSummary(errText, apiKey);
      log(`${entry.provider_price_id} | HTTP_${res.status} | ${summary} | - | - | - | - | FAIL`);
      continue;
    }

    const body = (await res.json()) as { data?: RemotePrice };
    const price = body.data;
    if (!price) {
      failures++;
      log(`${entry.provider_price_id} | NO_DATA | - | - | - | - | - | FAIL`);
      continue;
    }

    const mappedCycle = mapBillingCycle(price.billing_cycle);
    const issues: string[] = [];
    if (price.status !== "active") issues.push(`status=${price.status}`);
    if (
      entry.currency &&
      price.unit_price.currency_code.toUpperCase() !== entry.currency.toUpperCase()
    ) {
      issues.push(`currency=${price.unit_price.currency_code}!=${entry.currency}`);
    }
    if (
      typeof entry.amount_cents === "number" &&
      (!/^\d+$/.test(price.unit_price.amount) ||
        Number(price.unit_price.amount) !== entry.amount_cents)
    ) {
      issues.push(`amount=${price.unit_price.amount}!=${entry.amount_cents}`);
    }
    if (entry.cycle && mappedCycle !== entry.cycle) {
      issues.push(`cycle=${mappedCycle}!=${entry.cycle}`);
    }
    if (entry.provider_product_id && price.product_id !== entry.provider_product_id) {
      issues.push(`product_id=${price.product_id}!=${entry.provider_product_id}`);
    }
    const qtyLabel =
      price.quantity &&
      typeof price.quantity.minimum === "number" &&
      typeof price.quantity.maximum === "number"
        ? `${price.quantity.minimum}..${price.quantity.maximum}`
        : "null";
    if (price.quantity?.minimum !== 1 || price.quantity?.maximum !== 1) {
      issues.push(`quantity=${qtyLabel}!=1..1`);
    }

    const verdict = issues.length === 0 ? "PASS" : `MISMATCH(${issues.join(",")})`;
    if (issues.length > 0) failures++;
    log(
      `${price.id} | ${price.status} | ${price.unit_price.amount} | ${price.unit_price.currency_code} | ${mappedCycle} | ${price.product_id} | qty=${qtyLabel} | ${price.tax_mode ?? "null"} | ${verdict}`
    );
  }

  return { failures, preflightOk: true };
}

async function main() {
  const { live, entries } = parseArgs(process.argv.slice(2));
  const envVarName = live ? "PADDLE_API_KEY_LIVE" : "PADDLE_API_KEY_SANDBOX";
  const apiKey = process.env[envVarName]?.trim();
  if (!apiKey) {
    console.error(`Missing required environment variable: ${envVarName}`);
    process.exit(1);
  }

  const { failures } = await runCheckPaddleCatalog({ live, entries, apiKey });
  if (failures > 0) {
    process.exit(1);
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve("scripts/monetization/checkPaddleCatalog.ts")
) {
  await main();
}

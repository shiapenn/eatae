/**
 * ## Modification Guide: Owner-run local read-only Paddle GET /transactions shape verifier (Task AJ).
 * Reads PADDLE_API_KEY_LIVE (--live) or PADDLE_API_KEY_SANDBOX from process.env (filled via `read -rs`).
 * Enforces key prefix + minimum length, sends GET requests only, and prints ONLY HTTP statuses,
 * key names, value TYPES, and boolean field presence (never any field values, IDs, amounts, or keys).
 *
 * Usage:
 *   read -rs PADDLE_API_KEY_LIVE && export PADDLE_API_KEY_LIVE
 *   bun run scripts/monetization/checkPaddleTransactionsShape.ts --live [--sub sub_01...]
 */
import { resolve } from "node:path";

export const PADDLE_SANDBOX_BASE_URL = "https://sandbox-api.paddle.com";
export const PADDLE_LIVE_BASE_URL = "https://api.paddle.com";
export const MIN_PADDLE_API_KEY_LENGTH = 20;

const SAFE_KEY_NAME_RE = /^[A-Za-z0-9_]+$/;
const SAFE_SUB_ID_RE = /^sub_[A-Za-z0-9]+$/;

export interface ParsedArgs {
  live: boolean;
  subscriptionId: string | null;
}

export function parseArgs(argv: string[]): ParsedArgs {
  let live = false;
  let subscriptionId: string | null = null;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--live") {
      live = true;
    } else if (arg === "--sub" && argv[i + 1]) {
      const candidate = argv[++i].trim();
      if (!SAFE_SUB_ID_RE.test(candidate)) {
        throw new Error("Invalid --sub format (expected sub_<alphanumeric>)");
      }
      subscriptionId = candidate;
    }
  }

  return { live, subscriptionId };
}

export function validatePaddleApiKey(apiKey: string, live: boolean): void {
  const trimmed = apiKey.trim();
  if (trimmed.length < MIN_PADDLE_API_KEY_LENGTH) {
    throw new Error(`Paddle API key is shorter than ${MIN_PADDLE_API_KEY_LENGTH} characters`);
  }
  const expectedPrefix = live ? "pdl_live_" : "pdl_sdbx_";
  if (!trimmed.startsWith(expectedPrefix)) {
    throw new Error(
      live
        ? "Live mode (--live) requires a pdl_live_ API key"
        : "Sandbox mode requires a pdl_sdbx_ API key (pass --live for pdl_live_ keys)"
    );
  }
}

export type ValueTypeLabel =
  "null" | "undefined" | "array" | "string" | "number" | "boolean" | "object";

export function describeValueType(value: unknown): ValueTypeLabel {
  if (value === null) return "null";
  if (value === undefined) return "undefined";
  if (Array.isArray(value)) return "array";
  switch (typeof value) {
    case "string":
      return "string";
    case "number":
      return "number";
    case "boolean":
      return "boolean";
    default:
      return "object";
  }
}

export interface TransactionShapeSummary {
  topLevelTypes: Record<string, ValueTypeLabel>;
  totalsTypes: {
    grand_total: ValueTypeLabel;
    grand_total_tax: ValueTypeLabel;
    total: ValueTypeLabel;
  };
  presence: {
    origin: boolean;
    status: boolean;
    billed_at: boolean;
    subscription_id: boolean;
  };
}

export function extractTransactionShape(firstTxn: unknown): TransactionShapeSummary | null {
  if (!firstTxn || typeof firstTxn !== "object" || Array.isArray(firstTxn)) {
    return null;
  }
  const record = firstTxn as Record<string, unknown>;
  const topLevelTypes: Record<string, ValueTypeLabel> = {};
  for (const key of Object.keys(record).sort()) {
    if (!SAFE_KEY_NAME_RE.test(key)) continue;
    topLevelTypes[key] = describeValueType(record[key]);
  }

  const details =
    record.details && typeof record.details === "object" && !Array.isArray(record.details)
      ? (record.details as Record<string, unknown>)
      : null;
  const totals =
    details?.totals && typeof details.totals === "object" && !Array.isArray(details.totals)
      ? (details.totals as Record<string, unknown>)
      : null;

  return {
    topLevelTypes,
    totalsTypes: {
      grand_total: describeValueType(totals?.grand_total),
      grand_total_tax: describeValueType(totals?.grand_total_tax),
      total: describeValueType(totals?.total),
    },
    presence: {
      origin: Object.prototype.hasOwnProperty.call(record, "origin") && record.origin !== undefined,
      status: Object.prototype.hasOwnProperty.call(record, "status") && record.status !== undefined,
      billed_at:
        Object.prototype.hasOwnProperty.call(record, "billed_at") && record.billed_at !== undefined,
      subscription_id:
        Object.prototype.hasOwnProperty.call(record, "subscription_id") &&
        record.subscription_id !== undefined,
    },
  };
}

export interface ProbeResult {
  id: number;
  label: string;
  skipped: boolean;
  httpStatus: number | null;
  firstPresent: boolean;
  shape: TransactionShapeSummary | null;
}

export async function runCheckPaddleTransactionsShape(options: {
  live: boolean;
  apiKey: string;
  subscriptionId?: string | null;
  fetchImpl?: typeof fetch;
  log?: (line: string) => void;
}): Promise<ProbeResult[]> {
  const { live, apiKey, subscriptionId = null } = options;
  validatePaddleApiKey(apiKey, live);

  const fetchImpl = options.fetchImpl ?? fetch;
  const log = options.log ?? ((line: string) => console.log(line));
  const envVarName = live ? "PADDLE_API_KEY_LIVE" : "PADDLE_API_KEY_SANDBOX";
  const baseUrl = live ? PADDLE_LIVE_BASE_URL : PADDLE_SANDBOX_BASE_URL;

  log(`CONFIG | env_var=${envVarName} | mode=${live ? "live" : "sandbox"} | method=GET`);

  const probes: Array<{ id: number; label: string; query: string | null }> = [
    { id: 1, label: "base", query: "status=completed&per_page=3" },
    {
      id: 2,
      label: "origin_subscription_recurring",
      query: "status=completed&per_page=3&origin=subscription_recurring",
    },
    {
      id: 3,
      label: "order_by_billed_at_desc",
      query: "status=completed&per_page=3&order_by=billed_at[DESC]",
    },
    {
      id: 4,
      label: "subscription_id",
      query: subscriptionId
        ? `status=completed&per_page=3&subscription_id=${encodeURIComponent(subscriptionId)}`
        : null,
    },
  ];

  const results: ProbeResult[] = [];

  for (const probe of probes) {
    if (!probe.query) {
      log(`PROBE_${probe.id} | ${probe.label} | SKIPPED`);
      results.push({
        id: probe.id,
        label: probe.label,
        skipped: true,
        httpStatus: null,
        firstPresent: false,
        shape: null,
      });
      continue;
    }

    const url = `${baseUrl}/transactions?${probe.query}`;
    const res = await fetchImpl(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiKey.trim()}`,
        Accept: "application/json",
      },
    });

    if (!res.ok) {
      log(`PROBE_${probe.id} | ${probe.label} | HTTP_${res.status} | first_present=false`);
      results.push({
        id: probe.id,
        label: probe.label,
        skipped: false,
        httpStatus: res.status,
        firstPresent: false,
        shape: null,
      });
      continue;
    }

    let firstTxn: unknown = null;
    try {
      const parsed = (await res.json()) as { data?: unknown };
      if (Array.isArray(parsed?.data) && parsed.data.length > 0) {
        firstTxn = parsed.data[0];
      }
    } catch {
      firstTxn = null;
    }

    const shape = extractTransactionShape(firstTxn);
    const firstPresent = shape !== null;
    log(`PROBE_${probe.id} | ${probe.label} | HTTP_${res.status} | first_present=${firstPresent}`);

    if (shape) {
      const topPairs = Object.entries(shape.topLevelTypes)
        .map(([k, t]) => `${k}:${t}`)
        .join(", ");
      log(`  top_level_types: ${topPairs}`);
      log(
        `  totals_types: details.totals.grand_total=${shape.totalsTypes.grand_total} details.totals.grand_total_tax=${shape.totalsTypes.grand_total_tax} details.totals.total=${shape.totalsTypes.total}`
      );
      log(
        `  presence: origin=${shape.presence.origin} status=${shape.presence.status} billed_at=${shape.presence.billed_at} subscription_id=${shape.presence.subscription_id}`
      );
    }

    results.push({
      id: probe.id,
      label: probe.label,
      skipped: false,
      httpStatus: res.status,
      firstPresent,
      shape,
    });
  }

  return results;
}

async function main() {
  const { live, subscriptionId } = parseArgs(process.argv.slice(2));
  const envVarName = live ? "PADDLE_API_KEY_LIVE" : "PADDLE_API_KEY_SANDBOX";
  const apiKey = process.env[envVarName]?.trim() ?? "";
  if (!apiKey) {
    console.error(`Missing required environment variable: ${envVarName}`);
    process.exit(1);
  }
  validatePaddleApiKey(apiKey, live);

  await runCheckPaddleTransactionsShape({
    live,
    apiKey,
    subscriptionId,
  });
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve("scripts/monetization/checkPaddleTransactionsShape.ts")
) {
  await main();
}

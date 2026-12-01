/**
 * ## Modification Guide: Owner-run Paddle SANDBOX-ONLY, READ-ONLY preview probe for
 * PATCH /subscriptions/{id}/preview (never calls PATCH /subscriptions/{id}).
 *
 * Reads ONLY PADDLE_API_KEY_SANDBOX from process.env; refuses live keys and non-sandbox URLs;
 * defaults to dry run (prints requests without sending); requires --yes to execute GET + PATCH /preview.
 * Prints ONLY allowlisted billing summary fields (never raw JSON, customer, address, email, or payment-method data).
 */
import { resolve } from "node:path";

export const PADDLE_SANDBOX_API_BASE_URL = "https://sandbox-api.paddle.com";

const SUB_ID_RE = /^sub_[a-z0-9]{10,40}$/i;
const PRICE_ID_RE = /^pri_[a-z0-9]{10,40}$/i;

export type PreviewVariantId = "a" | "b" | "c" | "d";
export type PreviewVariantSelection = PreviewVariantId | "all";

export const ALL_VARIANTS: readonly PreviewVariantId[] = ["a", "b", "c", "d"] as const;

export const USAGE_TEXT = `Usage:
  read -rs PADDLE_API_KEY_SANDBOX && export PADDLE_API_KEY_SANDBOX
  bun run scripts/monetization/paddleSandboxPreviewUpdate.ts --sub <sub_id> --price <price_id> [--variant a|b|c|d|all] [--yes]

Options:
  --sub <sub_id>           Required. Paddle sandbox subscription ID (sub_...).
  --price <price_id>       Required. Target Paddle sandbox price ID (pri_...).
  --variant <a|b|c|d|all>  Preview variant to run (default: all).
                             a: items + current next_billed_at + proration_billing_mode=do_not_bill
                             b: items + proration_billing_mode=do_not_bill
                             c: items + proration_billing_mode=prorated_immediately + on_payment_failure=prevent_change
                             d: items + proration_billing_mode=full_immediately + on_payment_failure=prevent_change
  --base-url <url>         Must be https://sandbox-api.paddle.com (any other host is refused).
  --yes                    Send read-only GET /subscriptions/{id} and PATCH /subscriptions/{id}/preview.
                           Without --yes, dry run prints requests and sends zero HTTP requests.
  --help, -h               Print this usage help and exit.`;

export interface SandboxPreviewArgs {
  help: boolean;
  subscriptionId: string;
  priceId: string;
  variant: PreviewVariantSelection;
  baseUrl: string;
  confirmYes: boolean;
}

export interface PreviewRequestSpec {
  variant: PreviewVariantId;
  method: "PATCH";
  url: string;
  body: {
    items: Array<{ price_id: string; quantity: 1 }>;
    next_billed_at?: string;
    proration_billing_mode: "do_not_bill" | "prorated_immediately" | "full_immediately";
    on_payment_failure?: "prevent_change";
  };
}

export interface PreviewVariantSummary {
  variant: PreviewVariantId;
  httpStatus: number;
  errorCode: string | null;
  errorDetail: string | null;
  next_billed_at: string | null;
  current_billing_period: {
    starts_at: string | null;
    ends_at: string | null;
  };
  billing_cycle: {
    frequency: number | null;
    interval: string | null;
  };
  immediate_transaction: {
    present: boolean;
    totals: {
      subtotal: string | null;
      tax: string | null;
      credit: string | null;
      credit_to_balance: string | null;
      grand_total: string | null;
      currency: string | null;
    } | null;
  };
  next_transaction: {
    grand_total: string | null;
    currency: string | null;
  };
  update_summary: {
    credit: { amount: string | null; currency: string | null } | null;
    charge: { amount: string | null; currency: string | null } | null;
    result: { amount: string | null; action: string | null; currency: string | null } | null;
  };
}

export function validateSandboxEnvironment(
  apiKey: string | undefined,
  baseUrl: string
): {
  apiKey: string;
  normalizedBaseUrl: string;
} {
  const trimmedKey = apiKey?.trim() ?? "";
  if (!trimmedKey) {
    throw new Error("Refusing to run: PADDLE_API_KEY_SANDBOX is missing or empty.");
  }
  if (!trimmedKey.startsWith("pdl_sdbx_") || /\s/.test(trimmedKey)) {
    throw new Error(
      "Refusing to run: PADDLE_API_KEY_SANDBOX must be a Paddle sandbox key starting with 'pdl_sdbx_' with no whitespace (never pass a live or malformed key)."
    );
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(baseUrl);
  } catch {
    throw new Error(`Refusing to run: invalid base URL '${baseUrl}'.`);
  }
  if (
    parsedUrl.protocol !== "https:" ||
    parsedUrl.username ||
    parsedUrl.password ||
    parsedUrl.hostname.toLowerCase() !== "sandbox-api.paddle.com" ||
    (parsedUrl.pathname !== "/" && parsedUrl.pathname !== "")
  ) {
    throw new Error(
      `Refusing to run: base URL must be exactly ${PADDLE_SANDBOX_API_BASE_URL} (got '${baseUrl}').`
    );
  }

  return {
    apiKey: trimmedKey,
    normalizedBaseUrl: PADDLE_SANDBOX_API_BASE_URL,
  };
}

export function parsePreviewArgs(argv: readonly string[]): SandboxPreviewArgs {
  let help = false;
  let subscriptionId = "";
  let priceId = "";
  let variant: PreviewVariantSelection = "all";
  let baseUrl = PADDLE_SANDBOX_API_BASE_URL;
  let confirmYes = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--help" || arg === "-h") {
      help = true;
    } else if (arg === "--yes") {
      confirmYes = true;
    } else if (arg === "--sub" && argv[i + 1]) {
      subscriptionId = argv[++i].trim();
    } else if (arg === "--price" && argv[i + 1]) {
      priceId = argv[++i].trim();
    } else if (arg === "--variant" && argv[i + 1]) {
      const raw = argv[++i].trim().toLowerCase();
      if (raw !== "a" && raw !== "b" && raw !== "c" && raw !== "d" && raw !== "all") {
        throw new Error(`Invalid --variant '${raw}': must be one of a, b, c, d, or all.`);
      }
      variant = raw;
    } else if (arg === "--base-url" && argv[i + 1]) {
      baseUrl = argv[++i].trim();
    } else {
      throw new Error(`Unknown or incomplete flag: ${arg}`);
    }
  }

  if (help) {
    return { help: true, subscriptionId, priceId, variant, baseUrl, confirmYes };
  }

  if (!SUB_ID_RE.test(subscriptionId)) {
    throw new Error("Required --sub must be a valid Paddle subscription ID (sub_...).");
  }
  if (!PRICE_ID_RE.test(priceId)) {
    throw new Error("Required --price must be a valid Paddle price ID (pri_...).");
  }

  return {
    help: false,
    subscriptionId,
    priceId,
    variant,
    baseUrl,
    confirmYes,
  };
}

export function selectedVariants(selection: PreviewVariantSelection): readonly PreviewVariantId[] {
  return selection === "all" ? ALL_VARIANTS : [selection];
}

export function buildPreviewRequest(params: {
  baseUrl: string;
  subscriptionId: string;
  priceId: string;
  variant: PreviewVariantId;
  currentNextBilledAt?: string | null;
}): PreviewRequestSpec {
  const url = `${params.baseUrl}/subscriptions/${encodeURIComponent(params.subscriptionId)}/preview`;
  const items: Array<{ price_id: string; quantity: 1 }> = [
    { price_id: params.priceId, quantity: 1 },
  ];

  switch (params.variant) {
    case "a":
      return {
        variant: "a",
        method: "PATCH",
        url,
        body: {
          items,
          next_billed_at: params.currentNextBilledAt ?? "<CURRENT_NEXT_BILLED_AT_FROM_GET>",
          proration_billing_mode: "do_not_bill",
        },
      };
    case "b":
      return {
        variant: "b",
        method: "PATCH",
        url,
        body: {
          items,
          proration_billing_mode: "do_not_bill",
        },
      };
    case "c":
      return {
        variant: "c",
        method: "PATCH",
        url,
        body: {
          items,
          proration_billing_mode: "prorated_immediately",
          on_payment_failure: "prevent_change",
        },
      };
    case "d":
      return {
        variant: "d",
        method: "PATCH",
        url,
        body: {
          items,
          proration_billing_mode: "full_immediately",
          on_payment_failure: "prevent_change",
        },
      };
  }
}

export function formatTimeRemaining(
  currentNextBilledAt: string | null | undefined,
  nowMs: number = Date.now()
): { remainingSeconds: number | null; formatted: string } {
  if (!currentNextBilledAt) {
    return { remainingSeconds: null, formatted: "unknown" };
  }
  const targetMs = Date.parse(currentNextBilledAt);
  if (!Number.isFinite(targetMs)) {
    return { remainingSeconds: null, formatted: "unknown" };
  }
  const diffSec = Math.round((targetMs - nowMs) / 1000);
  const sign = diffSec < 0 ? "-" : "";
  const abs = Math.abs(diffSec);
  const days = Math.floor(abs / 86400);
  const hours = Math.floor((abs % 86400) / 3600);
  const minutes = Math.floor((abs % 3600) / 60);
  const seconds = abs % 60;
  return {
    remainingSeconds: diffSec,
    formatted: `${sign}${days}d ${hours}h ${minutes}m ${seconds}s`,
  };
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function sanitizeShortDetail(value: unknown): string | null {
  const s = asString(value);
  if (!s) return null;
  return s
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\S+@\S+/g, "[redacted]")
    .slice(0, 160);
}

/**
 * Extracts strictly allowlisted billing fields from a Paddle PATCH /subscriptions/{id}/preview response.
 * Never copies or prints customer, address, email, payment-method, or raw JSON data.
 *
 * [UNVERIFIED] Paddle field location note: `credit_to_balance` is read from
 * `immediate_transaction.details.totals.credit_to_balance` (falling back to
 * `update_summary.credit_to_balance` if Paddle places it on `update_summary`).
 */
export function summarizePreviewResponse(
  variant: PreviewVariantId,
  httpStatus: number,
  payload: unknown
): PreviewVariantSummary {
  const root = asRecord(payload);
  const errObj = asRecord(root?.error);
  const data = asRecord(root?.data);

  if (httpStatus < 200 || httpStatus >= 300 || !data) {
    return {
      variant,
      httpStatus,
      errorCode: asString(errObj?.code) ?? asString(errObj?.type) ?? "unknown_error",
      errorDetail: sanitizeShortDetail(errObj?.detail),
      next_billed_at: null,
      current_billing_period: { starts_at: null, ends_at: null },
      billing_cycle: { frequency: null, interval: null },
      immediate_transaction: { present: false, totals: null },
      next_transaction: { grand_total: null, currency: null },
      update_summary: { credit: null, charge: null, result: null },
    };
  }

  const period = asRecord(data.current_billing_period);
  const cycle = asRecord(data.billing_cycle);
  const topCurrency = asString(data.currency_code);

  const immTxn = asRecord(data.immediate_transaction);
  const immDetails = asRecord(immTxn?.details);
  const immTotals = asRecord(immDetails?.totals);

  const nextTxn = asRecord(data.next_transaction);
  const nextDetails = asRecord(nextTxn?.details);
  const nextTotals = asRecord(nextDetails?.totals);

  const summary = asRecord(data.update_summary);
  const sumCredit = asRecord(summary?.credit);
  const sumCharge = asRecord(summary?.charge);
  const sumResult = asRecord(summary?.result);

  const creditToBalance =
    asString(immTotals?.credit_to_balance) ?? asString(summary?.credit_to_balance);

  return {
    variant,
    httpStatus,
    errorCode: null,
    errorDetail: null,
    next_billed_at: asString(data.next_billed_at),
    current_billing_period: {
      starts_at: asString(period?.starts_at),
      ends_at: asString(period?.ends_at),
    },
    billing_cycle: {
      frequency: asNumber(cycle?.frequency),
      interval: asString(cycle?.interval),
    },
    immediate_transaction: {
      present: immTxn !== null,
      totals: immTxn
        ? {
            subtotal: asString(immTotals?.subtotal),
            tax: asString(immTotals?.tax),
            credit: asString(immTotals?.credit),
            credit_to_balance: creditToBalance,
            grand_total: asString(immTotals?.grand_total),
            currency:
              asString(immTotals?.currency_code) ?? asString(immTxn.currency_code) ?? topCurrency,
          }
        : null,
    },
    next_transaction: {
      grand_total: asString(nextTotals?.grand_total),
      currency:
        asString(nextTotals?.currency_code) ?? asString(nextTxn?.currency_code) ?? topCurrency,
    },
    update_summary: {
      credit: sumCredit
        ? {
            amount: asString(sumCredit.amount),
            currency: asString(sumCredit.currency_code) ?? topCurrency,
          }
        : null,
      charge: sumCharge
        ? {
            amount: asString(sumCharge.amount),
            currency: asString(sumCharge.currency_code) ?? topCurrency,
          }
        : null,
      result: sumResult
        ? {
            amount: asString(sumResult.amount),
            action: asString(sumResult.action),
            currency: asString(sumResult.currency_code) ?? topCurrency,
          }
        : null,
    },
  };
}

export function formatVariantSummaryLines(summary: PreviewVariantSummary): string {
  const lines = [`--- Variant ${summary.variant} ---`, `  httpStatus: ${summary.httpStatus}`];
  if (summary.errorCode) {
    lines.push(`  errorCode: ${summary.errorCode}`);
    lines.push(`  errorDetail: ${summary.errorDetail ?? "none"}`);
    return lines.join("\n");
  }
  lines.push(`  next_billed_at: ${summary.next_billed_at ?? "null"}`);
  lines.push(
    `  current_billing_period: starts_at=${summary.current_billing_period.starts_at ?? "null"}, ends_at=${summary.current_billing_period.ends_at ?? "null"}`
  );
  lines.push(
    `  billing_cycle: frequency=${summary.billing_cycle.frequency ?? "null"}, interval=${summary.billing_cycle.interval ?? "null"}`
  );
  if (summary.immediate_transaction.present && summary.immediate_transaction.totals) {
    const t = summary.immediate_transaction.totals;
    lines.push(
      `  immediate_transaction: present=true subtotal=${t.subtotal ?? "null"} tax=${t.tax ?? "null"} credit=${t.credit ?? "null"} credit_to_balance=${t.credit_to_balance ?? "null"} grand_total=${t.grand_total ?? "null"} currency=${t.currency ?? "null"}`
    );
  } else {
    lines.push("  immediate_transaction: present=false");
  }
  lines.push(
    `  next_transaction: grand_total=${summary.next_transaction.grand_total ?? "null"} currency=${summary.next_transaction.currency ?? "null"}`
  );
  lines.push(
    `  update_summary: credit=${summary.update_summary.credit ? `${summary.update_summary.credit.amount ?? "null"} ${summary.update_summary.credit.currency ?? ""}`.trim() : "null"}, charge=${summary.update_summary.charge ? `${summary.update_summary.charge.amount ?? "null"} ${summary.update_summary.charge.currency ?? ""}`.trim() : "null"}, result=${summary.update_summary.result ? `${summary.update_summary.result.action ?? "null"} ${summary.update_summary.result.amount ?? "null"} ${summary.update_summary.result.currency ?? ""}`.trim() : "null"}`
  );
  return lines.join("\n");
}

export async function runSandboxPreviewCli(
  argv: readonly string[],
  env: Record<string, string | undefined>,
  deps?: {
    fetchFn?: typeof fetch;
    nowMs?: number;
    log?: (line: string) => void;
  }
): Promise<{ executed: boolean; summaries: PreviewVariantSummary[] }> {
  const log = deps?.log ?? ((line: string) => console.log(line));
  const args = parsePreviewArgs(argv);
  if (args.help) {
    log(USAGE_TEXT);
    return { executed: false, summaries: [] };
  }

  const { apiKey, normalizedBaseUrl } = validateSandboxEnvironment(
    env.PADDLE_API_KEY_SANDBOX,
    args.baseUrl
  );
  const variants = selectedVariants(args.variant);
  const subGetUrl = `${normalizedBaseUrl}/subscriptions/${encodeURIComponent(args.subscriptionId)}`;

  if (!args.confirmYes) {
    log("=== Paddle Sandbox Subscription Update Preview (DRY RUN) ===");
    log(`Preflight: GET ${subGetUrl}`);
    log("Headers:");
    log("  Authorization: Bearer <REDACTED:PADDLE_API_KEY_SANDBOX>");
    log("  Content-Type: application/json");
    log("  Accept: application/json");
    for (const v of variants) {
      const spec = buildPreviewRequest({
        baseUrl: normalizedBaseUrl,
        subscriptionId: args.subscriptionId,
        priceId: args.priceId,
        variant: v,
      });
      log(`Variant ${v}: ${spec.method} ${spec.url}`);
      log(`Body: ${JSON.stringify(spec.body)}`);
    }
    log(
      "Dry run complete: pass --yes to send read-only GET + PATCH /preview requests against Paddle sandbox."
    );
    return { executed: false, summaries: [] };
  }

  const fetchImpl = deps?.fetchFn ?? fetch;
  const nowMs = deps?.nowMs ?? Date.now();

  // 1. Read-only GET /subscriptions/{id} for current next_billed_at
  const getRes = await fetchImpl(subGetUrl, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(8000),
  });
  const getPayload = (await getRes.json().catch(() => null)) as Record<string, unknown> | null;
  if (!getRes.ok) {
    const errObj = asRecord(getPayload?.error);
    const code = asString(errObj?.code) ?? asString(errObj?.type) ?? "unknown_error";
    const detail = sanitizeShortDetail(errObj?.detail);
    throw new Error(
      `Paddle sandbox GET /subscriptions/{id} failed with HTTP ${getRes.status} (${code}${detail ? `: ${detail}` : ""}).`
    );
  }

  const subData = asRecord(getPayload?.data);
  const currentNextBilledAt = asString(subData?.next_billed_at);
  const remaining = formatTimeRemaining(currentNextBilledAt, nowMs);

  log("=== Paddle Sandbox Subscription Update Preview ===");
  log(`Subscription: ${args.subscriptionId}`);
  log(`Target Price: ${args.priceId}`);
  log(`Current next_billed_at: ${currentNextBilledAt ?? "null"}`);
  log(
    `Time remaining until current next_billed_at: ${remaining.formatted} (${remaining.remainingSeconds ?? "null"}s)`
  );

  const summaries: PreviewVariantSummary[] = [];
  for (const v of variants) {
    const spec = buildPreviewRequest({
      baseUrl: normalizedBaseUrl,
      subscriptionId: args.subscriptionId,
      priceId: args.priceId,
      variant: v,
      currentNextBilledAt,
    });
    if (!spec.url.endsWith("/preview")) {
      throw new Error("Safety invariant violated: refusing non-preview endpoint.");
    }
    const res = await fetchImpl(spec.url, {
      method: spec.method,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(spec.body),
      signal: AbortSignal.timeout(8000),
    });
    const payload = await res.json().catch(() => null);
    const summary = summarizePreviewResponse(v, res.status, payload);
    summaries.push(summary);
    log(formatVariantSummaryLines(summary));
  }

  return { executed: true, summaries };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve("scripts/monetization/paddleSandboxPreviewUpdate.ts")
) {
  try {
    await runSandboxPreviewCli(process.argv.slice(2), process.env);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}

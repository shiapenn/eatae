/**
 * ## Modification Guide: Owner-run Paddle SANDBOX-ONLY helper to advance a subscription's
 * next_billed_at (default now + 31 minutes / 1860s; Paddle requires at least 30 minutes / 1800s)
 * without creating a proration credit line (PX5 / R1).
 *
 * Reads ONLY PADDLE_API_KEY_SANDBOX from process.env; refuses live keys and non-sandbox URLs;
 * runs preflight GET /subscriptions/{id} before PATCH; prints the exact request (redacting the key)
 * and requires --yes before sending any HTTP request.
 *
 * UNVERIFIED Paddle API note (owner to confirm in Paddle Billing PATCH /subscriptions/{id} docs):
 *   proration_billing_mode defaults to "do_not_bill" so shortening the billing period to now + 31m
 *   does not issue a negative-quantity proration credit transaction before the recurring charge runs.
 */
import { resolve } from "node:path";

export const PADDLE_SANDBOX_API_BASE_URL = "https://sandbox-api.paddle.com";
export const DEFAULT_OFFSET_SECONDS = 1860;
export const MIN_OFFSET_SECONDS = 1800;
export const MAX_OFFSET_SECONDS = 86400;
// UNVERIFIED: verify in Paddle Billing API docs that "do_not_bill" is accepted with next_billed_at.
export const DEFAULT_PRORATION_MODE = "do_not_bill";

const SUB_ID_RE = /^sub_[a-z0-9]{10,40}$/i;
const FORBIDDEN_CREDIT_MODES = new Set(["prorated_immediately", "prorated_next_billing_period"]);

export const USAGE_TEXT = `Usage:
  PADDLE_API_KEY_SANDBOX=pdl_sdbx_apikey_... bun run scripts/monetization/paddleSandboxRenewal.ts --sub sub_01... [--offset-seconds 1860] [--proration-mode do_not_bill] [--yes]

Options:
  --sub <sub_id>             Required. Paddle sandbox subscription ID (sub_...).
  --offset-seconds <seconds> Seconds from now for next_billed_at (default: 1860, min: 1800 [Paddle requires >= 30 min], max: 86400).
  --proration-mode <mode>    Paddle proration_billing_mode (default: do_not_bill [UNVERIFIED — check Paddle docs];
                             refuses prorated_immediately / prorated_next_billing_period to avoid credit lines).
  --base-url <url>           Must be https://sandbox-api.paddle.com (any other host is refused).
  --yes                      Actually run preflight GET and send PATCH. Without --yes, prints the exact request and exits.
  --help, -h                 Print this usage help and exit.

Expected Paddle sandbox webhook events:
  1. Immediately on PATCH: subscription.updated (billing date updated).
  2. ~31 minutes later at next_billed_at (or your --offset-seconds value):
     - Succeeding card: transaction.completed (origin="subscription_recurring") + subscription.updated.
     - Renewal-decline test card (4000 0027 6000 3184): transaction.payment_failed (origin="subscription_recurring"),
       subscription.past_due, and subscription.updated (status="past_due").`;

export interface SandboxRenewalArgs {
  help: boolean;
  subscriptionId: string;
  offsetSeconds: number;
  prorationMode: string;
  baseUrl: string;
  confirmYes: boolean;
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

export function parseRenewalArgs(argv: readonly string[]): SandboxRenewalArgs {
  let help = false;
  let subscriptionId = "";
  let offsetSeconds = DEFAULT_OFFSET_SECONDS;
  let prorationMode = DEFAULT_PRORATION_MODE;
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
    } else if (arg === "--offset-seconds" && argv[i + 1]) {
      const parsed = Number(argv[++i]);
      if (!Number.isInteger(parsed) || parsed < MIN_OFFSET_SECONDS || parsed > MAX_OFFSET_SECONDS) {
        throw new Error(
          `--offset-seconds must be an integer between ${MIN_OFFSET_SECONDS} and ${MAX_OFFSET_SECONDS} (Paddle requires next_billed_at at least 30 minutes from now).`
        );
      }
      offsetSeconds = parsed;
    } else if (arg === "--proration-mode" && argv[i + 1]) {
      prorationMode = argv[++i].trim();
    } else if (arg === "--base-url" && argv[i + 1]) {
      baseUrl = argv[++i].trim();
    } else {
      throw new Error(`Unknown or incomplete flag: ${arg}`);
    }
  }

  if (help) {
    return { help: true, subscriptionId, offsetSeconds, prorationMode, baseUrl, confirmYes };
  }

  if (!SUB_ID_RE.test(subscriptionId)) {
    throw new Error("Required --sub must be a valid Paddle subscription ID (sub_...).");
  }
  if (!prorationMode || FORBIDDEN_CREDIT_MODES.has(prorationMode)) {
    throw new Error(
      `Refusing proration mode '${prorationMode}': prorated modes create negative-quantity credit lines.`
    );
  }

  return {
    help: false,
    subscriptionId,
    offsetSeconds,
    prorationMode,
    baseUrl,
    confirmYes,
  };
}

export function buildRenewalPatchRequest(params: {
  baseUrl: string;
  subscriptionId: string;
  offsetSeconds: number;
  prorationMode: string;
  nowMs?: number;
}): {
  method: "PATCH";
  url: string;
  body: { next_billed_at: string; proration_billing_mode: string };
} {
  const targetMs = (params.nowMs ?? Date.now()) + params.offsetSeconds * 1000;
  const nextBilledAt = new Date(targetMs).toISOString();
  return {
    method: "PATCH",
    url: `${params.baseUrl}/subscriptions/${encodeURIComponent(params.subscriptionId)}`,
    body: {
      next_billed_at: nextBilledAt,
      proration_billing_mode: params.prorationMode,
    },
  };
}

function formatPaddleHttpError(
  method: "GET" | "PATCH",
  status: number,
  errorBody: { type?: string; code?: string; detail?: string } | undefined
): string {
  const code = errorBody?.code ?? errorBody?.type ?? "unknown_error";
  if (status === 401 || status === 403) {
    const perm = method === "GET" ? "Subscriptions read" : "Subscriptions write";
    return `Paddle sandbox ${method} failed with HTTP ${status} (${code}): PADDLE_API_KEY_SANDBOX is invalid, malformed, or missing ${perm} permission. Verify the key in Paddle Sandbox -> Developer Tools -> Authentication.`;
  }
  return `Paddle sandbox ${method} failed with HTTP ${status}: ${JSON.stringify(errorBody ?? {})}`;
}

export async function runSandboxRenewalCli(
  argv: readonly string[],
  env: Record<string, string | undefined>,
  deps?: {
    fetchFn?: typeof fetch;
    nowMs?: number;
    log?: (line: string) => void;
  }
): Promise<{ executed: boolean; status?: number }> {
  const log = deps?.log ?? ((line: string) => console.log(line));
  const args = parseRenewalArgs(argv);
  if (args.help) {
    log(USAGE_TEXT);
    return { executed: false };
  }

  const { apiKey, normalizedBaseUrl } = validateSandboxEnvironment(
    env.PADDLE_API_KEY_SANDBOX,
    args.baseUrl
  );
  const reqSpec = buildRenewalPatchRequest({
    baseUrl: normalizedBaseUrl,
    subscriptionId: args.subscriptionId,
    offsetSeconds: args.offsetSeconds,
    prorationMode: args.prorationMode,
    nowMs: deps?.nowMs,
  });

  log(
    [
      "=== Paddle Sandbox Renewal Request ===",
      `Preflight: GET ${reqSpec.url}`,
      `Mutation:  ${reqSpec.method} ${reqSpec.url}`,
      "Headers:",
      "  Authorization: Bearer <REDACTED:PADDLE_API_KEY_SANDBOX>",
      "  Content-Type: application/json",
      "  Accept: application/json",
      "Body:",
      JSON.stringify(reqSpec.body, null, 2),
      "Note: proration_billing_mode='do_not_bill' is UNVERIFIED — check Paddle PATCH /subscriptions docs before running.",
    ].join("\n")
  );

  if (!args.confirmYes) {
    log(
      "Dry run complete: pass --yes to run preflight GET and execute this PATCH request against Paddle sandbox."
    );
    return { executed: false };
  }

  const fetchImpl = deps?.fetchFn ?? fetch;

  // 1. Preflight GET /subscriptions/{id}
  const preflightRes = await fetchImpl(reqSpec.url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(8000),
  });
  const preflightPayload = (await preflightRes.json().catch(() => null)) as {
    data?: {
      id?: string;
      status?: string;
      next_billed_at?: string | null;
      items?: unknown[];
    };
    error?: { type?: string; code?: string; detail?: string };
  } | null;

  if (!preflightRes.ok) {
    throw new Error(formatPaddleHttpError("GET", preflightRes.status, preflightPayload?.error));
  }

  log(
    [
      "=== Preflight GET /subscriptions/{id} ===",
      JSON.stringify(
        {
          httpStatus: preflightRes.status,
          id: preflightPayload?.data?.id ?? args.subscriptionId,
          status: preflightPayload?.data?.status ?? null,
          next_billed_at: preflightPayload?.data?.next_billed_at ?? null,
          items_count: Array.isArray(preflightPayload?.data?.items)
            ? preflightPayload.data.items.length
            : 0,
        },
        null,
        2
      ),
    ].join("\n")
  );

  // 2. PATCH /subscriptions/{id}
  const res = await fetchImpl(reqSpec.url, {
    method: reqSpec.method,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(reqSpec.body),
    signal: AbortSignal.timeout(8000),
  });

  const payload = (await res.json().catch(() => null)) as {
    data?: {
      id?: string;
      status?: string;
      next_billed_at?: string | null;
      current_billing_period?: unknown;
      scheduled_change?: unknown;
    };
    error?: { type?: string; code?: string; detail?: string };
  } | null;

  if (!res.ok) {
    throw new Error(formatPaddleHttpError("PATCH", res.status, payload?.error));
  }

  log(
    JSON.stringify(
      {
        httpStatus: res.status,
        id: payload?.data?.id ?? null,
        status: payload?.data?.status ?? null,
        next_billed_at: payload?.data?.next_billed_at ?? null,
        current_billing_period: payload?.data?.current_billing_period ?? null,
        scheduled_change: payload?.data?.scheduled_change ?? null,
      },
      null,
      2
    )
  );
  return { executed: true, status: res.status };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve("scripts/monetization/paddleSandboxRenewal.ts")
) {
  try {
    await runSandboxRenewalCli(process.argv.slice(2), process.env);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}

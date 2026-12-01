/**
 * ## Modification Guide: shared safety helpers for the owner-run Paddle SANDBOX toolkit
 * (paddleSandboxSnapshot.ts, paddleSandboxRefund.ts, paddleSandboxCredit.ts).
 *
 * Safety contract (same as paddleSandboxPreviewUpdate.ts):
 * - The key is read ONLY from PADDLE_API_KEY_SANDBOX, must start with pdl_sdbx_, and the base URL is
 *   pinned to https://sandbox-api.paddle.com (validateSandboxEnvironment is reused, not copied).
 * - Dry run by default: without --yes zero HTTP requests are sent.
 * - Output is built only from allowlisted fields; raw JSON, customer, address, email and
 *   payment-method data are never printed.
 * - Every script ends with a compact "PASTE THIS" block of at most 30 lines.
 */
import { validateSandboxEnvironment } from "./paddleSandboxPreviewUpdate";

export {
  PADDLE_SANDBOX_API_BASE_URL,
  validateSandboxEnvironment,
} from "./paddleSandboxPreviewUpdate";

export const SUB_ID_RE = /^sub_[a-z0-9]{10,40}$/i;
export const TXN_ID_RE = /^txn_[a-z0-9]{10,40}$/i;
export const TXN_ITEM_ID_RE = /^txnitm_[a-z0-9]{10,40}$/i;
export const MAX_PASTE_LINES = 30;
export const REQUEST_TIMEOUT_MS = 8000;

export type Env = Record<string, string | undefined>;

export function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function sanitizeShortDetail(value: unknown): string | null {
  const s = asString(value);
  if (!s) return null;
  return s
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\S+@\S+/g, "[redacted]")
    .slice(0, 160);
}

/** Last 6 characters of an id, so pasted output never needs the full transaction id. */
export function idSuffix(id: string | null | undefined): string {
  const s = asString(id);
  return s ? s.slice(-6) : "null";
}

/** Formats an ISO timestamp as a UTC string (YYYY-MM-DDTHH:MM:SSZ) or "null". */
export function formatUtc(value: unknown): string {
  const s = asString(value);
  if (!s) return "null";
  const ms = Date.parse(s);
  if (!Number.isFinite(ms)) return "null";
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
}

export interface SandboxError {
  httpStatus: number;
  code: string;
  detail: string | null;
}

export function summarizeError(httpStatus: number, payload: unknown): SandboxError {
  const err = asRecord(asRecord(payload)?.error);
  return {
    httpStatus,
    code: asString(err?.code) ?? asString(err?.type) ?? "unknown_error",
    detail: sanitizeShortDetail(err?.detail),
  };
}

export function formatError(e: SandboxError): string {
  return `HTTP ${e.httpStatus} ${e.code}${e.detail ? ` (${e.detail})` : ""}`;
}

export interface SandboxResponse {
  ok: boolean;
  httpStatus: number;
  payload: unknown;
}

export async function sandboxRequest(
  fetchFn: typeof fetch,
  apiKey: string,
  method: "GET" | "POST",
  url: string,
  body?: unknown
): Promise<SandboxResponse> {
  const res = await fetchFn(url, {
    method,
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: "application/json",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const payload = await res.json().catch(() => null);
  return { ok: res.ok, httpStatus: res.status, payload };
}

/** Builds the compact PASTE THIS block; always at most MAX_PASTE_LINES lines including markers. */
export function buildPasteBlock(title: string, lines: readonly string[]): string[] {
  const header = `===== PASTE THIS: ${title} =====`;
  const footer = "===== END PASTE =====";
  const budget = MAX_PASTE_LINES - 2;
  const body = lines.length > budget ? [...lines.slice(0, budget - 1), "(truncated)"] : [...lines];
  return [header, ...body, footer];
}

/** Parses "--flag value" and boolean flags; unknown or incomplete flags throw. */
export function parseFlags(
  argv: readonly string[],
  valueFlags: readonly string[],
  boolFlags: readonly string[]
): { values: Record<string, string>; bools: Record<string, boolean> } {
  const values: Record<string, string> = {};
  const bools: Record<string, boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (boolFlags.includes(arg)) {
      bools[arg] = true;
    } else if (valueFlags.includes(arg) && argv[i + 1] !== undefined) {
      values[arg] = argv[++i].trim();
    } else {
      throw new Error(`Unknown or incomplete flag: ${arg}`);
    }
  }
  return { values, bools };
}

export function resolveSandboxEnv(env: Env, baseUrl: string) {
  return validateSandboxEnvironment(env.PADDLE_API_KEY_SANDBOX, baseUrl);
}

export interface RunDeps {
  fetchFn?: typeof fetch;
  log?: (line: string) => void;
}

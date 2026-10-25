/**
 * Service failure classification shared by menu view, generation and export.
 *
 * ## Modification Guide
 * - Design: screens map `kind` to localized copy; `reference` is shown verbatim.
 * - Logic: `classifyServiceFailure` is pure and unit-tested; it is the single place that
 *   decides Not Found vs Limit Reached vs Temporarily Unavailable. Transport failures
 *   (no HTTP status, e.g. a browser-blocked request) are "unavailable" with a client-side
 *   reference prefixed `C-` because no server log exists for them.
 * - Data: reads only the error body fields `error`, `code` and `reference`.
 */
export type ServiceFailureKind =
  | "not_found"
  | "limit_reached"
  | "rate_limited"
  | "restricted"
  | "invalid"
  | "unavailable";

export interface ServiceFailure {
  kind: ServiceFailureKind;
  status: number | null;
  code: string;
  reference: string;
  transport: boolean;
}

const LIMIT_CODES = new Set(["quota_exceeded", "clone_daily_limit"]);
const RATE_CODES = new Set(["rate_limit_exceeded", "clone_rate_limit"]);
const NOT_FOUND_CODES = new Set(["not_found", "shared_menu_not_found", "menu_not_found"]);
// Service/model failures whose weekly unit is refunded and whose request ID may be retried.
const RETRYABLE_GENERATION_CODES = new Set([
  "generation_failed",
  "generation_abandoned",
  "MENU_SCHEMA_INVALID",
]);

export function classifyServiceFailure(status: number | null, code: string): ServiceFailureKind {
  if (status === 404 || NOT_FOUND_CODES.has(code)) return "not_found";
  if (LIMIT_CODES.has(code)) return "limit_reached";
  if (RATE_CODES.has(code)) return "rate_limited";
  if (status === null || status >= 500 || RETRYABLE_GENERATION_CODES.has(code))
    return "unavailable";
  if (status === 403) return "restricted";
  if (status === 429) return "rate_limited";
  return "invalid";
}

/** Whether a failed generation should keep its request ID for an explicit same-ID retry. */
export function shouldRetainGenerationRequest(status: number | null, code: string): boolean {
  return status === null || status >= 500 || RETRYABLE_GENERATION_CODES.has(code);
}

export function clientReference(): string {
  const id =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : Math.random().toString(16).slice(2);
  return `C-${id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
}

/** Reads a function-call error (or a 2xx body carrying `error`) into a ServiceFailure. */
export async function readServiceFailure(error: unknown, data?: unknown): Promise<ServiceFailure> {
  const ctx = (error as { context?: Response } | null)?.context;
  const status = ctx && typeof ctx.status === "number" ? ctx.status : null;
  let body: Record<string, unknown> | null =
    data && typeof data === "object" ? (data as Record<string, unknown>) : null;
  if (ctx && typeof ctx.clone === "function") {
    try {
      body = (await ctx.clone().json()) as Record<string, unknown>;
    } catch {
      /* non-JSON body */
    }
  }
  const code =
    (typeof body?.error === "string" && body.error) ||
    (typeof body?.code === "string" && body.code) ||
    "";
  const transport = status === null;
  const reference =
    typeof body?.reference === "string" && body.reference ? body.reference : clientReference();
  return { kind: classifyServiceFailure(status, code), status, code, reference, transport };
}

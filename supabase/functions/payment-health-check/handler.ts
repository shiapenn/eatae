/** ## Modification Guide: Read-only operational health check handler for LIVE payment tables (Task AE). Zero writes, zero Paddle calls, zero PII in output. */

export interface HealthCheckRawRow {
  id: string;
  lastError?: string | null;
}

export interface HealthCheckRawResult {
  count: number;
  rows: HealthCheckRawRow[];
}

export interface HealthCheckSample {
  id: string;
  last_error?: string;
}

export interface HealthCheckOutput {
  count: number;
  samples?: HealthCheckSample[];
}

export interface PaymentHealthCheckResponse {
  ok: boolean;
  generated_at: string;
  checks: {
    failed_or_dead_events: HealthCheckOutput;
    stuck_pending_payments: HealthCheckOutput;
    failed_scheduled_changes: HealthCheckOutput;
    overdue_active_subscriptions: HealthCheckOutput;
  };
}

export interface PaymentHealthCheckDeps {
  expectedSecret: string;
  now?: () => Date;
  checkFailedOrDeadEvents: (sinceIso: string) => Promise<HealthCheckRawResult>;
  checkStuckPendingPayments: (
    olderThanIso: string,
    newerThanIso: string
  ) => Promise<HealthCheckRawResult>;
  checkFailedScheduledChanges: (processingBeforeIso: string) => Promise<HealthCheckRawResult>;
  checkOverdueActiveSubscriptions: (periodEndedBeforeIso: string) => Promise<HealthCheckRawResult>;
}

export const FAILED_OR_DEAD_EVENTS_WINDOW_HOURS = 26;
export const STUCK_PENDING_PAYMENT_MIN_AGE_MINUTES = 180;
export const STUCK_PENDING_PAYMENT_LOOKBACK_HOURS = 29;
const MAX_SAMPLES = 5;
const MAX_ERROR_LENGTH = 160;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

export function constantTimeEquals(a: string, b: string): boolean {
  if (a.length === 0 || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function sanitizeErrorSnippet(raw: string | null | undefined): string | undefined {
  if (typeof raw !== "string") return undefined;
  const cleaned = raw.replace(EMAIL_RE, "[redacted-email]").replace(/\s+/g, " ").trim();
  if (!cleaned) return undefined;
  return cleaned.slice(0, MAX_ERROR_LENGTH);
}

function formatCheck(result: HealthCheckRawResult): HealthCheckOutput {
  const count = Math.max(0, Math.floor(result.count));
  if (count === 0) {
    return { count: 0 };
  }
  const samples: HealthCheckSample[] = result.rows.slice(0, MAX_SAMPLES).map((row) => {
    const snippet = sanitizeErrorSnippet(row.lastError);
    return snippet !== undefined ? { id: row.id, last_error: snippet } : { id: row.id };
  });
  return { count, samples };
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

export async function handlePaymentHealthCheck(
  req: Request,
  deps: PaymentHealthCheckDeps
): Promise<Response> {
  if (req.method !== "GET" && req.method !== "POST") {
    return jsonResponse({ error: "method_not_allowed" }, 405);
  }

  const providedSecret = (req.headers.get("x-health-secret") ?? "").trim();
  const expectedSecret = deps.expectedSecret.trim();
  if (!expectedSecret || !constantTimeEquals(providedSecret, expectedSecret)) {
    return jsonResponse({ error: "unauthorized" }, 401);
  }

  const now = deps.now ? deps.now() : new Date();
  const nowMs = now.getTime();

  const failedEventsSinceIso = new Date(
    nowMs - FAILED_OR_DEAD_EVENTS_WINDOW_HOURS * 60 * 60 * 1000
  ).toISOString();
  const stuckPendingMinAgeIso = new Date(
    nowMs - STUCK_PENDING_PAYMENT_MIN_AGE_MINUTES * 60 * 1000
  ).toISOString();
  const stuckPendingLookbackIso = new Date(
    nowMs - STUCK_PENDING_PAYMENT_LOOKBACK_HOURS * 60 * 60 * 1000
  ).toISOString();
  const twentyFourHoursAgoIso = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();
  const oneHourAgoIso = new Date(nowMs - 60 * 60 * 1000).toISOString();

  const [
    failedOrDeadEventsRaw,
    stuckPendingPaymentsRaw,
    failedScheduledChangesRaw,
    overdueActiveSubscriptionsRaw,
  ] = await Promise.all([
    deps.checkFailedOrDeadEvents(failedEventsSinceIso),
    deps.checkStuckPendingPayments(stuckPendingMinAgeIso, stuckPendingLookbackIso),
    deps.checkFailedScheduledChanges(oneHourAgoIso),
    deps.checkOverdueActiveSubscriptions(twentyFourHoursAgoIso),
  ]);

  const checks = {
    failed_or_dead_events: formatCheck(failedOrDeadEventsRaw),
    stuck_pending_payments: formatCheck(stuckPendingPaymentsRaw),
    failed_scheduled_changes: formatCheck(failedScheduledChangesRaw),
    overdue_active_subscriptions: formatCheck(overdueActiveSubscriptionsRaw),
  };

  const ok =
    checks.failed_or_dead_events.count === 0 &&
    checks.stuck_pending_payments.count === 0 &&
    checks.failed_scheduled_changes.count === 0 &&
    checks.overdue_active_subscriptions.count === 0;

  const payload: PaymentHealthCheckResponse = {
    ok,
    generated_at: now.toISOString(),
    checks,
  };

  return jsonResponse(payload, 200);
}

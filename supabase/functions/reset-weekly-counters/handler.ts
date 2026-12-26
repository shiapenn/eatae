/**
 * ## Modification Guide
 * Weekly usage counter reset cron handler (Mondays 00:00 UTC).
 * Auth: constant-time CRON_SECRET via `x-cron-secret` (R8) or `Authorization: Bearer`.
 */
import { buildCorsHeaders } from "../_shared/cors.ts";
import { verifyCronSecret } from "../_shared/constant-time.ts";
import { failureReference } from "../_shared/failure.ts";

export interface ResetWeeklyCountersDeps {
  cronSecret: string | undefined;
  resetCountersBefore: (weekStartDate: string) => Promise<{ count: number; error: unknown }>;
  now?: () => Date;
}

function normalizeErrorForLog(error: unknown): {
  error: unknown;
  context: Record<string, string | number | boolean | null>;
} {
  if (error instanceof Error) {
    return { error, context: {} };
  }
  if (typeof error === "object" && error !== null) {
    const rec = error as Record<string, unknown>;
    const message = typeof rec.message === "string" && rec.message ? rec.message : null;
    const details = typeof rec.details === "string" && rec.details ? rec.details : null;
    const hint = typeof rec.hint === "string" && rec.hint ? rec.hint : null;
    const code = typeof rec.code === "string" && rec.code ? rec.code : null;
    const parts = [message, details, hint].filter((v): v is string => Boolean(v));
    const summary = parts.length > 0 ? parts.join(" | ") : code;
    const context: Record<string, string | number | boolean | null> = {};
    if (code) context.error_code = code;
    if (summary) {
      const wrapped = new Error(summary);
      if (typeof rec.name === "string" && rec.name) {
        wrapped.name = rec.name;
      }
      return { error: wrapped, context };
    }
  }
  return { error, context: {} };
}

export function computeUtcMondayDate(now: Date): string {
  const copy = new Date(now.getTime());
  const day = copy.getUTCDay();
  const diff = copy.getUTCDate() - day + (day === 0 ? -6 : 1);
  copy.setUTCDate(diff);
  return copy.toISOString().split("T")[0];
}

export async function handleResetWeeklyCounters(
  req: Request,
  deps: ResetWeeklyCountersDeps
): Promise<Response> {
  const corsHeaders = buildCorsHeaders(req);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
    });

  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  try {
    if (!deps.cronSecret) {
      console.error("[reset-weekly-counters] CRON_SECRET not configured");
      return json({ error: "Server configuration error" }, 500);
    }

    if (!(await verifyCronSecret(req, deps.cronSecret))) {
      console.warn("[reset-weekly-counters] Unauthorized access attempt");
      return json({ error: "Unauthorized" }, 401);
    }

    const weekStartDate = computeUtcMondayDate((deps.now ?? (() => new Date()))());
    const { count: resetCount, error } = await deps.resetCountersBefore(weekStartDate);
    if (error) throw error;

    return json({
      success: true,
      message: `Reset ${resetCount} user counters for week ${weekStartDate}`,
      resetCount,
      weekStartDate,
    });
  } catch (error) {
    const normalized = normalizeErrorForLog(error);
    const reference = failureReference(
      "reset_weekly_counters_failed",
      normalized.error,
      normalized.context
    );
    return json(
      {
        success: false,
        code: "reset_weekly_counters_failed",
        error: "Failed to reset weekly counters",
        reference,
      },
      500
    );
  }
}

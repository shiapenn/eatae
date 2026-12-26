/**
 * ## Modification Guide
 * Logic: fails abandoned generation requests and deletes expired payment contexts;
 * retains idempotency tombstones so old tabs cannot restart AI or consume quota.
 * Auth: constant-time CRON_SECRET via `x-cron-secret` (R8) or `Authorization: Bearer`.
 */
import { buildCorsHeaders } from "../_shared/cors.ts";
import { verifyCronSecret } from "../_shared/constant-time.ts";
import { failureReference } from "../_shared/failure.ts";

export interface CleanupDraftMenusDeps {
  cronSecret: string | undefined;
  deleteExpiredPaymentContexts: (nowIso: string) => Promise<{ count: number; error: unknown }>;
  cleanupGenerationRequests: () => Promise<{ data: unknown; error: unknown }>;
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

export async function handleCleanupDraftMenus(
  req: Request,
  deps: CleanupDraftMenusDeps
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
      console.error("[cleanup-draft-menus] CRON_SECRET not configured");
      return json({ error: "Server configuration error" }, 500);
    }

    if (!(await verifyCronSecret(req, deps.cronSecret))) {
      console.warn("[cleanup-draft-menus] Unauthorized access attempt");
      return json({ error: "Unauthorized" }, 401);
    }

    const nowIso = (deps.now ?? (() => new Date()))().toISOString();
    const { count: expiredContextCount, error: contextError } =
      await deps.deleteExpiredPaymentContexts(nowIso);
    if (contextError) {
      console.error("Payment context cleanup error:", contextError);
    }

    const { data: failedRequests, error: cleanupError } = await deps.cleanupGenerationRequests();
    if (cleanupError) throw cleanupError;

    return json({
      success: true,
      failedGenerationRequests: failedRequests,
      deletedPaymentContexts: expiredContextCount,
    });
  } catch (error) {
    const normalized = normalizeErrorForLog(error);
    const reference = failureReference(
      "cleanup_draft_menus_failed",
      normalized.error,
      normalized.context
    );
    return json(
      {
        code: "cleanup_failed",
        error: "Cleanup failed",
        reference,
      },
      500
    );
  }
}

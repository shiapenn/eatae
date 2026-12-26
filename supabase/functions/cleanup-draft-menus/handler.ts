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
    const reference = failureReference("cleanup_draft_menus_failed", error);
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

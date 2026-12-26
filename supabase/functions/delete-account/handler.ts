// ## Modification Guide
// Account deletion runs one atomic database transaction (`delete_account_data_for`)
// that enforces exact subscription-entitlement blocking before any destructive DB
// write; best-effort Storage cleanup and auth user removal run only after it succeeds.
// Purchase ledger rows are never deleted. Never return raw exception messages in HTTP 500s.

import { buildCorsHeaders } from "../_shared/cors.ts";
import { failureReference } from "../_shared/failure.ts";
import { EXPORT_CLEANUP_VERSION } from "../_shared/menu-export-cleanup.ts";

export interface DeleteAccountRequest {
  feedback?: string[];
  otherFeedback?: string | null;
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

export interface DeleteAccountDeps {
  authenticate: (authHeader: string) => Promise<string | null>;
  deleteAccountData: (
    userId: string
  ) => Promise<{ error: { code?: string; message?: string } | null }>;
  insertFeedback: (payload: {
    user_id: string;
    feedback_reasons: string[];
    other_feedback: string | null;
    created_at: string;
  }) => Promise<{ error: { message?: string } | null }>;
  cleanupExports: (userId: string) => Promise<void>;
  deleteAuthUser: (userId: string) => Promise<{ error: unknown }>;
  now?: () => Date;
}

export async function handleDeleteAccount(
  req: Request,
  deps: DeleteAccountDeps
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
    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!token || token.startsWith("sb_publishable_") || token.startsWith("sb_secret_")) {
      return json({ error: "Missing authorization header" }, 401);
    }

    const userId = await deps.authenticate(`Bearer ${token}`);
    if (!userId) {
      return json({ error: "Unauthorized" }, 401);
    }

    const rawBody: unknown = await req.json().catch(() => null);
    const parsedBody =
      rawBody !== null && typeof rawBody === "object" && !Array.isArray(rawBody)
        ? (rawBody as Record<string, unknown>)
        : {};
    const feedbackReasons = Array.isArray(parsedBody.feedback)
      ? parsedBody.feedback.filter((item): item is string => typeof item === "string")
      : [];
    const otherFeedback =
      typeof parsedBody.otherFeedback === "string" && parsedBody.otherFeedback.length > 0
        ? parsedBody.otherFeedback
        : null;

    // Step 1: Single atomic database transaction enforces exact blocking eligibility
    // (matching delete_payment_records_for) BEFORE deleting saved_menus, pdf_export_log,
    // subscription_starts, usage_counters, payment_contexts, and profiles.
    const { error: accountDataError } = await deps.deleteAccountData(userId);
    if (accountDataError) {
      const isBlocked =
        accountDataError.code === "P0001" &&
        accountDataError.message?.includes("active_paid_subscription_blocks_deletion");
      if (isBlocked) {
        return json(
          {
            code: "active_paid_subscription_blocks_deletion",
            error: "Cancel subscription first",
          },
          400
        );
      }
      const normalized = normalizeErrorForLog(accountDataError);
      const reference = failureReference("delete_account_data_failed", normalized.error, {
        version: EXPORT_CLEANUP_VERSION,
        error_code: accountDataError.code ?? null,
        ...normalized.context,
      });
      return json(
        {
          code: "account_deletion_failed",
          error:
            "Your account data could not be removed. Your account has not been deleted. Please try again.",
          reference,
        },
        500
      );
    }

    // Step 2: Record feedback (optional, best-effort, only after atomic DB deletion succeeds)
    if (feedbackReasons.length > 0) {
      try {
        const { error: feedbackError } = await deps.insertFeedback({
          user_id: userId,
          feedback_reasons: feedbackReasons,
          other_feedback: otherFeedback,
          created_at: (deps.now ?? (() => new Date()))().toISOString(),
        });
        if (feedbackError) {
          console.log("Could not save feedback (table may not exist):", feedbackError.message);
        }
      } catch {
        console.warn(
          `[delete-account v=${EXPORT_CLEANUP_VERSION}] Best-effort feedback insert failed; continuing account deletion`
        );
      }
    }

    // Step 3: Best-effort Storage cleanup (only after atomic DB deletion succeeds)
    try {
      await deps.cleanupExports(userId);
    } catch {
      console.warn(
        `[delete-account v=${EXPORT_CLEANUP_VERSION}] Export cleanup failed; continuing account deletion`
      );
    }

    // Step 4: Delete the auth user
    const { error: deleteUserError } = await deps.deleteAuthUser(userId);
    if (deleteUserError) {
      const normalized = normalizeErrorForLog(deleteUserError);
      const reference = failureReference("delete_account_auth_user_failed", normalized.error, {
        version: EXPORT_CLEANUP_VERSION,
        ...normalized.context,
      });
      return json(
        {
          code: "auth_user_deletion_failed",
          error: "Failed to delete user account",
          reference,
        },
        500
      );
    }

    return json(
      {
        success: true,
        version: EXPORT_CLEANUP_VERSION,
        message: "Account permanently deleted",
      },
      200
    );
  } catch (error: unknown) {
    const normalized = normalizeErrorForLog(error);
    const reference = failureReference("delete_account_failed", normalized.error, {
      version: EXPORT_CLEANUP_VERSION,
      ...normalized.context,
    });
    return json(
      {
        code: "account_deletion_failed",
        error: "Internal server error",
        reference,
      },
      500
    );
  }
}

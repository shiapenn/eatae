// ## Modification Guide
// Menu deletion is the blocking first write, then refund export records (blocking);
// export file cleanup is logged and best effort. Purchase records are never touched.
// Keep subscription eligibility before writes and test failures with mocked services only.

import { buildCorsHeaders } from "../_shared/cors.ts";
import { EXPORT_CLEANUP_VERSION } from "../_shared/menu-export-cleanup.ts";

export interface DeleteAccountRequest {
  feedback?: string[];
  otherFeedback?: string | null;
}

export interface ActiveSubscriptionSummary {
  tier: string;
  status: string;
  cancel_at_period_end: boolean | null;
  current_period_end: string | null;
}

export interface DeleteAccountDeps {
  authenticate: (authHeader: string) => Promise<string | null>;
  findActiveSubscription: (
    userId: string
  ) => Promise<{ data: ActiveSubscriptionSummary | null; error: { code?: string } | null }>;
  deleteMenus: (userId: string) => Promise<{ error: unknown }>;
  deleteRefundRecords: (userId: string) => Promise<{ error: unknown }>;
  insertFeedback: (payload: {
    user_id: string;
    feedback_reasons: string[];
    other_feedback: string | null;
    created_at: string;
  }) => Promise<{ error: { message?: string } | null }>;
  cleanupExports: (userId: string) => Promise<void>;
  deleteUsageCounters: (userId: string) => Promise<{ error: unknown }>;
  deletePaymentContexts: (userId: string) => Promise<{ error: unknown }>;
  deletePaymentRecords: (userId: string) => Promise<{ error: { message?: string } | null }>;
  deleteProfile: (userId: string) => Promise<{ error: unknown }>;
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

    const body: DeleteAccountRequest = await req.json().catch(() => ({}));

    // Step 1: Verify user is eligible for deletion using neutral billing_subscriptions
    const { data: subscription, error: subError } = await deps.findActiveSubscription(userId);
    if (subError && subError.code !== "PGRST116") {
      console.error("Error fetching subscription:", subError);
      return json({ error: "Failed to verify subscription status" }, 500);
    }

    if (subscription && subscription.tier !== "free") {
      const now = (deps.now ?? (() => new Date()))();
      const endDate = subscription.current_period_end
        ? new Date(subscription.current_period_end)
        : null;

      if (subscription.status === "active" && !subscription.cancel_at_period_end) {
        return json({ error: "Cancel subscription first" }, 400);
      }

      if (subscription.cancel_at_period_end && endDate && now < endDate) {
        return json({ error: "Wait until billing period ends" }, 400);
      }
    }

    // One atomic database DELETE must succeed before any other deletion/cleanup.
    const { error: menusError } = await deps.deleteMenus(userId);
    if (menusError) {
      console.error(`[delete-account v=${EXPORT_CLEANUP_VERSION}] Menu removal failed`);
      return json(
        {
          code: "menu_deletion_failed",
          error:
            "Your menus could not be removed. Your account has not been deleted. Please try again.",
        },
        500
      );
    }

    // Refund-eligibility records are personal data: every export-log row is deleted before the account.
    const { error: refundRecordsError } = await deps.deleteRefundRecords(userId);
    if (refundRecordsError) {
      console.error(`[delete-account v=${EXPORT_CLEANUP_VERSION}] Export record removal failed`);
      return json(
        {
          code: "export_records_deletion_failed",
          error:
            "Your export records could not be removed. Your account has not been deleted. Please try again.",
        },
        500
      );
    }

    // Step 2: Record feedback (optional)
    if (body.feedback && body.feedback.length > 0) {
      const { error: feedbackError } = await deps.insertFeedback({
        user_id: userId,
        feedback_reasons: body.feedback,
        other_feedback: body.otherFeedback || null,
        created_at: (deps.now ?? (() => new Date()))().toISOString(),
      });
      if (feedbackError) {
        console.log("Could not save feedback (table may not exist):", feedbackError.message);
      }
    }

    // Best-effort cleanup: Storage outages must never block account deletion.
    try {
      await deps.cleanupExports(userId);
    } catch {
      console.warn(
        `[delete-account v=${EXPORT_CLEANUP_VERSION}] Export cleanup failed; continuing account deletion`
      );
    }

    // Step 3: Delete user data and anonymize neutral payment records
    const { error: usageError } = await deps.deleteUsageCounters(userId);
    if (usageError) console.error("Error deleting usage counters:", usageError);

    const { error: paymentError } = await deps.deletePaymentContexts(userId);
    if (paymentError) console.error("Error deleting payment contexts:", paymentError);

    const { error: paymentRecordsError } = await deps.deletePaymentRecords(userId);
    if (paymentRecordsError) {
      console.error("Error deleting payment records:", paymentRecordsError);
      const isBlocked = paymentRecordsError.message?.includes(
        "active_paid_subscription_blocks_deletion"
      );
      return json(
        {
          code: isBlocked
            ? "active_paid_subscription_blocks_deletion"
            : "payment_records_deletion_failed",
          error: isBlocked
            ? "Cancel subscription first"
            : "Your billing records could not be updated. Your account has not been deleted. Please try again.",
        },
        isBlocked ? 400 : 500
      );
    }

    const { error: profileError } = await deps.deleteProfile(userId);
    if (profileError) console.error("Error deleting profile:", profileError);

    // Step 4: Delete the auth user
    const { error: deleteUserError } = await deps.deleteAuthUser(userId);
    if (deleteUserError) {
      console.error("Error deleting auth user:", deleteUserError);
      return json({ error: "Failed to delete user account" }, 500);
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
    console.error("Unexpected error in delete-account:", error);
    const errorMessage = error instanceof Error ? error.message : "Internal server error";
    return json({ error: errorMessage }, 500);
  }
}

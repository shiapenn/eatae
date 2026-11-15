import { buildCorsHeaders } from "../_shared/cors.ts";
import { EXPORT_CLEANUP_VERSION } from "../_shared/menu-export-cleanup.ts";

export interface DeleteAccountRequest {
  feedback?: string[];
  otherFeedback?: string | null;
}

export interface ActiveBillingSubscription {
  tier: string;
  status: string;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
}

export interface DeleteAccountDeps {
  authenticateUser: (req: Request) => Promise<{ id: string } | null>;
  findBillingSubscription: (userId: string) => Promise<ActiveBillingSubscription | null>;
  deleteSavedMenus: (userId: string) => Promise<void>;
  deleteRefundRecords: (userId: string) => Promise<void>;
  saveFeedback: (userId: string, body: DeleteAccountRequest) => Promise<void>;
  cleanupExportsBestEffort: (userId: string) => Promise<void>;
  deleteUsageCounters: (userId: string) => Promise<void>;
  deletePaymentContexts: (userId: string) => Promise<void>;
  deletePaymentRecords: (userId: string) => Promise<void>;
  deleteProfile: (userId: string) => Promise<void>;
  deleteAuthUser: (userId: string) => Promise<void>;
  now?: () => Date;
}

function jsonResponse(
  status: number,
  body: Record<string, unknown>,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

export async function handleDeleteAccount(
  req: Request,
  deps: DeleteAccountDeps
): Promise<Response> {
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return jsonResponse(401, { error: "Missing authorization header" }, corsHeaders);
    }

    const user = await deps.authenticateUser(req);
    if (!user?.id) {
      return jsonResponse(401, { error: "Unauthorized" }, corsHeaders);
    }

    const userId = user.id;
    const body: DeleteAccountRequest = await req.json().catch(() => ({}));

    let subscription: ActiveBillingSubscription | null;
    try {
      subscription = await deps.findBillingSubscription(userId);
    } catch {
      return jsonResponse(500, { error: "Failed to verify subscription status" }, corsHeaders);
    }

    if (subscription && subscription.tier !== "free") {
      const now = (deps.now ?? (() => new Date()))();
      const endDate = subscription.currentPeriodEnd
        ? new Date(subscription.currentPeriodEnd)
        : null;

      if (subscription.status === "active" && !subscription.cancelAtPeriodEnd) {
        return jsonResponse(400, { error: "Cancel subscription first" }, corsHeaders);
      }
      if (subscription.cancelAtPeriodEnd && endDate && now < endDate) {
        return jsonResponse(400, { error: "Wait until billing period ends" }, corsHeaders);
      }
    }

    // One atomic database DELETE must succeed before any other deletion/cleanup.
    try {
      await deps.deleteSavedMenus(userId);
    } catch {
      return jsonResponse(
        500,
        {
          code: "menu_deletion_failed",
          error:
            "Your menus could not be removed. Your account has not been deleted. Please try again.",
        },
        corsHeaders
      );
    }

    // Refund-eligibility records are personal data: every export-log row is deleted before the account.
    try {
      await deps.deleteRefundRecords(userId);
    } catch {
      return jsonResponse(
        500,
        {
          code: "export_records_deletion_failed",
          error:
            "Your export records could not be removed. Your account has not been deleted. Please try again.",
        },
        corsHeaders
      );
    }

    if (body.feedback && body.feedback.length > 0) {
      await deps.saveFeedback(userId, body).catch(() => undefined);
    }

    await deps.cleanupExportsBestEffort(userId).catch(() => undefined);
    await deps.deleteUsageCounters(userId).catch(() => undefined);
    await deps.deletePaymentContexts(userId).catch(() => undefined);

    try {
      await deps.deletePaymentRecords(userId);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg.includes("active_paid_subscription_blocks_deletion")) {
        return jsonResponse(400, { error: "Cancel subscription first" }, corsHeaders);
      }
      return jsonResponse(
        500,
        {
          code: "payment_records_deletion_failed",
          error:
            "Your billing records could not be updated. Your account has not been deleted. Please try again.",
        },
        corsHeaders
      );
    }

    await deps.deleteProfile(userId).catch(() => undefined);

    try {
      await deps.deleteAuthUser(userId);
    } catch {
      return jsonResponse(500, { error: "Failed to delete user account" }, corsHeaders);
    }

    return jsonResponse(
      200,
      {
        success: true,
        version: EXPORT_CLEANUP_VERSION,
        message: "Account permanently deleted",
      },
      corsHeaders
    );
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : "Internal server error";
    return jsonResponse(500, { error: errorMessage }, corsHeaders);
  }
}

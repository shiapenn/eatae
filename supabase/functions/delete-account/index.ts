// ## Modification Guide
// Menu deletion is the blocking first write, then refund export records (blocking);
// export file cleanup is logged and best effort. Purchase records are never touched.
// Keep subscription eligibility before writes and test failures with mocked services only.
// Delete Account Edge Function
// Handles secure account deletion with:
// 1. Subscription eligibility verification
// 2. Optional feedback collection
// 3. Data anonymization for GDPR compliance
// 4. User account deletion

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { buildCorsHeaders } from "../_shared/cors.ts";
import {
  EXPORT_CLEANUP_VERSION,
  listExportObjects,
  removeExportObjects,
} from "../_shared/menu-export-cleanup.ts";

interface DeleteAccountRequest {
  feedback?: string[];
  otherFeedback?: string | null;
}

Deno.serve(async (req: Request) => {
  console.log(`[delete-account v=${EXPORT_CLEANUP_VERSION}] request`);
  const corsHeaders = buildCorsHeaders(req);
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Verify authorization
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Missing authorization header" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Initialize Supabase clients
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceKey)
      throw new Error("configuration_unavailable");

    // User client for auth verification
    const supabaseUser = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    // Service role client for admin operations
    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

    // Get authenticated user
    const {
      data: { user },
      error: authError,
    } = await supabaseUser.auth.getUser();
    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const userId = user.id;
    console.log(`Processing account deletion for user: ${userId}`);

    // Parse request body
    const body: DeleteAccountRequest = await req.json().catch(() => ({}));

    // Step 1: Verify user is eligible for deletion
    const { data: subscription, error: subError } = await supabaseAdmin
      .from("subscriptions")
      .select("tier, status, cancel_at_period_end, current_period_end")
      .eq("user_id", userId)
      .single();

    if (subError && subError.code !== "PGRST116") {
      console.error("Error fetching subscription:", subError);
      return new Response(JSON.stringify({ error: "Failed to verify subscription status" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Check eligibility
    if (subscription && subscription.tier !== "free") {
      const now = new Date();
      const endDate = subscription.current_period_end
        ? new Date(subscription.current_period_end)
        : null;

      // Active subscription (not canceled)
      if (subscription.status === "active" && !subscription.cancel_at_period_end) {
        return new Response(JSON.stringify({ error: "Cancel subscription first" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Canceled but still in billing period
      if (subscription.cancel_at_period_end && endDate && now < endDate) {
        return new Response(JSON.stringify({ error: "Wait until billing period ends" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    // One atomic database DELETE must succeed before any other deletion/cleanup.
    const { error: menusError } = await supabaseAdmin
      .from("saved_menus")
      .delete()
      .eq("user_id", userId);

    if (menusError) {
      console.error(`[delete-account v=${EXPORT_CLEANUP_VERSION}] Menu removal failed`);
      return new Response(
        JSON.stringify({
          code: "menu_deletion_failed",
          error:
            "Your menus could not be removed. Your account has not been deleted. Please try again.",
        }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Refund-eligibility records are personal data: every export-log row (and the
    // subscription start link) is deleted before the account. Failure stops deletion.
    const { error: refundRecordsError } = await supabaseAdmin.rpc("delete_refund_records_for", {
      p_user: userId,
    });
    if (refundRecordsError) {
      console.error(`[delete-account v=${EXPORT_CLEANUP_VERSION}] Export record removal failed`);
      return new Response(
        JSON.stringify({
          code: "export_records_deletion_failed",
          error:
            "Your export records could not be removed. Your account has not been deleted. Please try again.",
        }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Step 2: Record feedback (optional)
    if (body.feedback && body.feedback.length > 0) {
      const feedbackData = {
        user_id: userId,
        feedback_reasons: body.feedback,
        other_feedback: body.otherFeedback || null,
        created_at: new Date().toISOString(),
      };

      // Insert into a feedback table if it exists, otherwise just log
      const { error: feedbackError } = await supabaseAdmin
        .from("account_deletion_feedback")
        .insert(feedbackData);

      if (feedbackError) {
        // Log but don't fail - feedback is optional
        console.log("Could not save feedback (table may not exist):", feedbackError.message);
      }
    }

    // Best-effort cleanup: Storage outages must never block account deletion.
    try {
      const exportStorage = supabaseAdmin.storage.from("menu-exports");
      const userExports = await listExportObjects(exportStorage, userId);
      await removeExportObjects(exportStorage, userExports);
    } catch {
      console.warn(
        `[delete-account v=${EXPORT_CLEANUP_VERSION}] Export cleanup failed; continuing account deletion`
      );
    }

    // Step 3: Delete user data (cascade will handle related records)
    // Order matters due to foreign key constraints

    // Delete usage counters
    const { error: usageError } = await supabaseAdmin
      .from("usage_counters")
      .delete()
      .eq("user_id", userId);

    if (usageError) {
      console.error("Error deleting usage counters:", usageError);
    }

    // Delete payment contexts
    const { error: paymentError } = await supabaseAdmin
      .from("payment_contexts")
      .delete()
      .eq("user_id", userId);

    if (paymentError) {
      console.error("Error deleting payment contexts:", paymentError);
    }

    // Anonymize subscription data (keep for legal compliance)
    const { error: subAnonymizeError } = await supabaseAdmin
      .from("subscriptions")
      .update({
        stripe_customer_id: null,
        stripe_subscription_id: null,
        status: "canceled",
        tier: "free",
      })
      .eq("user_id", userId);

    if (subAnonymizeError) {
      console.error("Error anonymizing subscription:", subAnonymizeError);
    }

    // Delete profile
    const { error: profileError } = await supabaseAdmin
      .from("profiles")
      .delete()
      .eq("user_id", userId);

    if (profileError) {
      console.error("Error deleting profile:", profileError);
    }

    // Step 4: Delete the auth user
    const { error: deleteUserError } = await supabaseAdmin.auth.admin.deleteUser(userId);

    if (deleteUserError) {
      console.error("Error deleting auth user:", deleteUserError);
      return new Response(JSON.stringify({ error: "Failed to delete user account" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    console.log(`Successfully deleted account for user: ${userId}`);

    return new Response(
      JSON.stringify({
        success: true,
        version: EXPORT_CLEANUP_VERSION,
        message: "Account permanently deleted",
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (error: unknown) {
    console.error("Unexpected error in delete-account:", error);
    const errorMessage = error instanceof Error ? error.message : "Internal server error";
    return new Response(JSON.stringify({ error: errorMessage }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});

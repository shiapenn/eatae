/**
 * ## Modification Guide
 * Logic: the legacy scheduled endpoint now fails abandoned generation requests;
 * retain idempotency tombstones so old tabs cannot restart AI or consume quota.
 * Data: cleanup_generation_requests RPC and expired payment contexts; cron secret required.
 */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.88.0";

import { buildCorsHeaders } from "../_shared/cors.ts";
import { verifyBearerSecret } from "../_shared/constant-time.ts";

serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Only the scheduled cron job may invoke this privileged maintenance endpoint.
    const cronSecret = Deno.env.get("CRON_SECRET");
    if (!cronSecret) {
      console.error("[cleanup-draft-menus] CRON_SECRET not configured");
      return new Response(JSON.stringify({ error: "Server configuration error" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const authHeader = req.headers.get("Authorization");
    if (!(await verifyBearerSecret(authHeader, cronSecret))) {
      console.warn("[cleanup-draft-menus] Unauthorized access attempt");
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !supabaseServiceKey) {
      throw new Error("Missing Supabase configuration");
    }

    // Use service role key to bypass RLS
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // ========================================
    // 1. Cleanup expired payment contexts
    // ========================================
    console.log("Cleaning up expired payment contexts...");

    const { data: expiredContexts, error: contextError } = await supabase
      .from("payment_contexts")
      .delete()
      .lt("expires_at", new Date().toISOString())
      .select("id");

    if (contextError) {
      console.error("Payment context cleanup error:", contextError);
      // Continue with request cleanup even if this fails
    }

    const expiredContextCount = expiredContexts?.length || 0;
    console.log(`Deleted ${expiredContextCount} expired payment contexts`);

    const { data: failedRequests, error: cleanupError } = await supabase.rpc(
      "cleanup_generation_requests"
    );
    if (cleanupError) throw cleanupError;
    return new Response(
      JSON.stringify({
        success: true,
        failedGenerationRequests: failedRequests,
        deletedPaymentContexts: expiredContextCount,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (error) {
    console.error("Cleanup function error:", error);
    return new Response(
      JSON.stringify({
        error: "Cleanup failed",
        message: error instanceof Error ? error.message : "Unknown error",
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});

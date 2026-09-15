/**
 * Cleanup Edge Function
 *
 * Handles periodic cleanup of:
 * - Abandoned draft menus (older than 7 days with no user)
 * - Expired payment contexts (past expires_at timestamp)
 *
 * ## Modification Guide
 * - **Draft Retention**: Adjust DRAFT_RETENTION_HOURS constant
 * - **Schedule**: Configure via Supabase cron job (see below)
 * - **Data Source**: Queries saved_menus and payment_contexts tables
 *
 * ## Cron Setup
 * Run this SQL in Supabase to schedule daily cleanup at 3 AM UTC:
 *
 * select cron.schedule(
 *   'cleanup-draft-menus-daily',
 *   '0 3 * * *',
 *   $$
 *   select net.http_post(
 *     url:='https://yityvtolpcpbmxqnddan.supabase.co/functions/v1/cleanup-draft-menus',
 *     headers:='{"Content-Type": "application/json", "Authorization": "Bearer YOUR_ANON_KEY"}'::jsonb,
 *     body:='{}'::jsonb
 *   ) as request_id;
 *   $$
 * );
 */

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.88.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Draft menus older than this will be deleted (168 hours = 7 days)
const DRAFT_RETENTION_HOURS = 168;

serve(async (req) => {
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
    if (authHeader !== `Bearer ${cronSecret}`) {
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
      // Continue with draft cleanup even if this fails
    }

    const expiredContextCount = expiredContexts?.length || 0;
    console.log(`Deleted ${expiredContextCount} expired payment contexts`);

    // ========================================
    // 2. Cleanup abandoned draft menus
    // ========================================
    // Calculate cutoff timestamp
    const cutoffDate = new Date();
    cutoffDate.setHours(cutoffDate.getHours() - DRAFT_RETENTION_HOURS);
    const cutoffTimestamp = cutoffDate.toISOString();

    console.log(`Cleaning up draft menus older than ${cutoffTimestamp}`);

    // Delete draft menus that are older than the retention period and have no user_id
    const { data, error, count } = await supabase
      .from("saved_menus")
      .delete()
      .eq("status", "draft")
      .is("user_id", null)
      .lt("created_at", cutoffTimestamp)
      .select("id");

    if (error) {
      console.error("Draft menu cleanup error:", error);
      throw error;
    }

    const deletedDraftCount = data?.length || 0;
    console.log(`Deleted ${deletedDraftCount} abandoned draft menus`);

    return new Response(
      JSON.stringify({
        success: true,
        deletedDraftMenus: deletedDraftCount,
        deletedPaymentContexts: expiredContextCount,
        cutoff: cutoffTimestamp,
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

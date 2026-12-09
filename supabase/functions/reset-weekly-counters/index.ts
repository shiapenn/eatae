// Weekly Usage Reset Cron Edge Function
// Runs every Monday at 12am UTC to reset weekly counters
// Protected by CRON_SECRET authentication

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.88.0";

import { buildCorsHeaders } from "../_shared/cors.ts";
import { verifyBearerSecret } from "../_shared/constant-time.ts";

Deno.serve(async (req) => {
  const corsHeaders = buildCorsHeaders(req);
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  console.log("[reset-weekly-counters] Request received");

  try {
    // Validate CRON_SECRET authentication
    const cronSecret = Deno.env.get("CRON_SECRET");
    if (!cronSecret) {
      console.error("[reset-weekly-counters] CRON_SECRET not configured");
      return new Response(JSON.stringify({ error: "Server configuration error" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const authHeader = req.headers.get("Authorization");
    if (!(await verifyBearerSecret(authHeader, cronSecret))) {
      console.warn("[reset-weekly-counters] Unauthorized access attempt");
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    console.log("[reset-weekly-counters] Authentication successful, starting weekly reset...");

    // Create Supabase client with service role for admin access
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error("Missing Supabase environment variables");
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey);

    // Calculate new week start date (Monday)
    const now = new Date();
    const day = now.getUTCDay();
    const diff = now.getUTCDate() - day + (day === 0 ? -6 : 1);
    const monday = new Date(now.setUTCDate(diff));
    const weekStartDate = monday.toISOString().split("T")[0];

    console.log(`[reset-weekly-counters] Resetting to week starting: ${weekStartDate}`);

    // Reset all weekly counters
    const { data, error } = await supabase
      .from("usage_counters")
      .update({
        weekly_menus: 0,
        weekly_pdfs: 0,
        week_start_date: weekStartDate,
      })
      .lt("week_start_date", weekStartDate)
      .select("id");

    if (error) {
      console.error("[reset-weekly-counters] Error:", error);
      throw error;
    }

    const resetCount = data?.length || 0;
    console.log(`[reset-weekly-counters] Reset ${resetCount} user counters`);

    return new Response(
      JSON.stringify({
        success: true,
        message: `Reset ${resetCount} user counters for week ${weekStartDate}`,
        resetCount,
        weekStartDate,
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 200,
      }
    );
  } catch (error) {
    console.error("[reset-weekly-counters] Fatal error:", error);

    return new Response(
      JSON.stringify({
        success: false,
        error: error instanceof Error ? error.message : "Unknown error",
      }),
      {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        status: 500,
      }
    );
  }
});

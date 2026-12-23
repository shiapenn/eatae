/**
 * ## Modification Guide
 * Logic: the legacy scheduled endpoint now fails abandoned generation requests;
 * retain idempotency tombstones so old tabs cannot restart AI or consume quota.
 * Data: cleanup_generation_requests RPC and expired payment contexts; cron secret required.
 */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.88.0";
import { handleCleanupDraftMenus } from "./handler.ts";

serve((req) =>
  handleCleanupDraftMenus(req, {
    cronSecret: Deno.env.get("CRON_SECRET"),
    deleteExpiredPaymentContexts: async (nowIso) => {
      const supabaseUrl = Deno.env.get("SUPABASE_URL");
      const supabaseServiceKey =
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_SECRET_KEY");
      if (!supabaseUrl || !supabaseServiceKey) {
        throw new Error("Missing Supabase configuration");
      }
      const supabase = createClient(supabaseUrl, supabaseServiceKey);
      const { data, error } = await supabase
        .from("payment_contexts")
        .delete()
        .lt("expires_at", nowIso)
        .select("id");
      return { count: data?.length || 0, error };
    },
    cleanupGenerationRequests: async () => {
      const supabaseUrl = Deno.env.get("SUPABASE_URL");
      const supabaseServiceKey =
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_SECRET_KEY");
      if (!supabaseUrl || !supabaseServiceKey) {
        throw new Error("Missing Supabase configuration");
      }
      const supabase = createClient(supabaseUrl, supabaseServiceKey);
      return await supabase.rpc("cleanup_generation_requests");
    },
  })
);

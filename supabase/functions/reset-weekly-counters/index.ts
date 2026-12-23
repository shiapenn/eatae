// Weekly Usage Reset Cron Edge Function
// Runs every Monday at 00:00 UTC to reset weekly counters
// Protected by CRON_SECRET authentication (x-cron-secret per R8 or Authorization: Bearer)

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.88.0";
import { handleResetWeeklyCounters } from "./handler.ts";

Deno.serve((req) =>
  handleResetWeeklyCounters(req, {
    cronSecret: Deno.env.get("CRON_SECRET"),
    resetCountersBefore: async (weekStartDate) => {
      const supabaseUrl = Deno.env.get("SUPABASE_URL");
      const serviceRoleKey =
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_SECRET_KEY");
      if (!supabaseUrl || !serviceRoleKey) {
        throw new Error("Missing Supabase environment variables");
      }
      const supabase = createClient(supabaseUrl, serviceRoleKey);
      const { data, error } = await supabase
        .from("usage_counters")
        .update({
          weekly_menus: 0,
          weekly_pdfs: 0,
          week_start_date: weekStartDate,
        })
        .lt("week_start_date", weekStartDate)
        .select("id");
      return { count: data?.length || 0, error };
    },
  })
);

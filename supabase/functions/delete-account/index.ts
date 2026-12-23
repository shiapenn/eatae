// ## Modification Guide
// Menu deletion is the blocking first write, then refund export records (blocking);
// export file cleanup is logged and best effort. Purchase records are never touched.
// Keep subscription eligibility before writes and test failures with mocked services only.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import {
  EXPORT_CLEANUP_VERSION,
  listExportObjects,
  removeExportObjects,
} from "../_shared/menu-export-cleanup.ts";
import { handleDeleteAccount } from "./handler.ts";

Deno.serve((req: Request) => {
  console.log(`[delete-account v=${EXPORT_CLEANUP_VERSION}] request`);
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey =
    Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const supabaseServiceKey =
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_SECRET_KEY");

  const getAdmin = () => {
    if (!supabaseUrl || !supabaseServiceKey) throw new Error("configuration_unavailable");
    return createClient(supabaseUrl, supabaseServiceKey);
  };

  return handleDeleteAccount(req, {
    authenticate: async (authHeader) => {
      if (!supabaseUrl || !supabaseAnonKey) throw new Error("configuration_unavailable");
      const supabaseUser = createClient(supabaseUrl, supabaseAnonKey, {
        global: { headers: { Authorization: authHeader } },
      });
      const {
        data: { user },
        error,
      } = await supabaseUser.auth.getUser();
      if (error || !user) return null;
      return user.id;
    },
    findActiveSubscription: async (userId) =>
      await getAdmin()
        .from("billing_subscriptions")
        .select("tier, status, cancel_at_period_end, current_period_end")
        .eq("user_id", userId)
        .in("status", ["active", "trialing", "past_due"])
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    deleteMenus: async (userId) =>
      await getAdmin().from("saved_menus").delete().eq("user_id", userId),
    deleteRefundRecords: async (userId) =>
      await getAdmin().rpc("delete_refund_records_for", { p_user: userId }),
    insertFeedback: async (payload) =>
      await getAdmin().from("account_deletion_feedback").insert(payload),
    cleanupExports: async (userId) => {
      const exportStorage = getAdmin().storage.from("menu-exports");
      const userExports = await listExportObjects(exportStorage, userId);
      await removeExportObjects(exportStorage, userExports);
    },
    deleteUsageCounters: async (userId) =>
      await getAdmin().from("usage_counters").delete().eq("user_id", userId),
    deletePaymentContexts: async (userId) =>
      await getAdmin().from("payment_contexts").delete().eq("user_id", userId),
    deletePaymentRecords: async (userId) =>
      await getAdmin().rpc("delete_payment_records_for", { p_user_id: userId }),
    deleteProfile: async (userId) =>
      await getAdmin().from("profiles").delete().eq("user_id", userId),
    deleteAuthUser: async (userId) => await getAdmin().auth.admin.deleteUser(userId),
  });
});

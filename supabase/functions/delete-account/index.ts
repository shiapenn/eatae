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
import {
  handleDeleteAccount,
  type ActiveBillingSubscription,
  type DeleteAccountDeps,
} from "./handler.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

const deps: DeleteAccountDeps = {
  authenticateUser: async (req) => {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader || !supabaseUrl || !supabaseAnonKey) return null;
    const supabaseUser = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data, error } = await supabaseUser.auth.getUser();
    if (error || !data?.user?.id) return null;
    return { id: data.user.id };
  },
  findBillingSubscription: async (userId): Promise<ActiveBillingSubscription | null> => {
    const { data, error } = await supabaseAdmin
      .from("billing_subscriptions")
      .select("tier, status, cancel_at_period_end, current_period_end")
      .eq("user_id", userId)
      .in("status", ["active", "trialing", "past_due"])
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return null;
    return {
      tier: data.tier,
      status: data.status,
      cancelAtPeriodEnd: Boolean(data.cancel_at_period_end),
      currentPeriodEnd: data.current_period_end ?? null,
    };
  },
  deleteSavedMenus: async (userId) => {
    const { error } = await supabaseAdmin.from("saved_menus").delete().eq("user_id", userId);
    if (error) throw new Error(error.message);
  },
  deleteRefundRecords: async (userId) => {
    const { error } = await supabaseAdmin.rpc("delete_refund_records_for", { p_user: userId });
    if (error) throw new Error(error.message);
  },
  saveFeedback: async (userId, body) => {
    await supabaseAdmin.from("account_deletion_feedback").insert({
      user_id: userId,
      feedback_reasons: body.feedback,
      other_feedback: body.otherFeedback || null,
      created_at: new Date().toISOString(),
    });
  },
  cleanupExportsBestEffort: async (userId) => {
    const exportStorage = supabaseAdmin.storage.from("menu-exports");
    const userExports = await listExportObjects(exportStorage, userId);
    await removeExportObjects(exportStorage, userExports);
  },
  deleteUsageCounters: async (userId) => {
    await supabaseAdmin.from("usage_counters").delete().eq("user_id", userId);
  },
  deletePaymentContexts: async (userId) => {
    await supabaseAdmin.from("payment_contexts").delete().eq("user_id", userId);
  },
  deletePaymentRecords: async (userId) => {
    const { error } = await supabaseAdmin.rpc("delete_payment_records_for", {
      p_user_id: userId,
    });
    if (error) throw new Error(error.message);
  },
  deleteProfile: async (userId) => {
    await supabaseAdmin.from("profiles").delete().eq("user_id", userId);
  },
  deleteAuthUser: async (userId) => {
    const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
    if (error) throw new Error(error.message);
  },
};

Deno.serve(async (req: Request) => {
  console.log(`[delete-account v=${EXPORT_CLEANUP_VERSION}] request`);
  return handleDeleteAccount(req, deps);
});

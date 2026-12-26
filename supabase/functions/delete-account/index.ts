// ## Modification Guide
// Account deletion runs one atomic database transaction (`delete_account_data_for`)
// that enforces exact subscription-entitlement blocking before any destructive DB
// write; best-effort Storage cleanup and auth user removal run only after it succeeds.
// Purchase ledger rows are never deleted.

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
    deleteAccountData: async (userId) =>
      await getAdmin().rpc("delete_account_data_for", { p_user_id: userId }),
    insertFeedback: async (payload) =>
      await getAdmin().from("account_deletion_feedback").insert(payload),
    cleanupExports: async (userId) => {
      const exportStorage = getAdmin().storage.from("menu-exports");
      const userExports = await listExportObjects(exportStorage, userId);
      await removeExportObjects(exportStorage, userExports);
    },
    deleteAuthUser: async (userId) => await getAdmin().auth.admin.deleteUser(userId),
  });
});

/**
 * consume-quota — atomic weekly quota check-and-increment for signed-in users.
 *
 * ## Modification Guide
 * - **Logic**: `consume_usage_quota_for(p_kind, p_user)` in the database holds the
 *   whole rule set (tier lookup, weekly reset, conditional increment). It is
 *   SECURITY DEFINER and executable by `service_role` only, so the quota cannot be
 *   bypassed by calling the database directly.
 * - **Auth**: a valid user JWT is required; the user id comes from that token only.
 * - **Kinds**: "menu" | "pdf".
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.88.0";
import { handleConsumeQuota } from "./handler.ts";

Deno.serve((req) => {
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const anonKey =
    Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";
  const serviceKey =
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_SECRET_KEY") || "";

  return handleConsumeQuota(req, {
    anonKey,
    getUserId: async (token) => {
      if (!supabaseUrl || !anonKey) throw new Error("Missing Supabase configuration");
      const authClient = createClient(supabaseUrl, anonKey);
      const { data: userData } = await authClient.auth.getUser(token);
      return userData.user?.id ?? null;
    },
    consumeQuota: async (kind, userId) => {
      if (!supabaseUrl || !serviceKey) throw new Error("Missing Supabase configuration");
      const admin = createClient(supabaseUrl, serviceKey);
      return await admin.rpc("consume_usage_quota_for", {
        p_kind: kind,
        p_user: userId,
      });
    },
  });
});

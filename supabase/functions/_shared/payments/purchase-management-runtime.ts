/** ## Modification Guide: verified JWT subject and service-scoped permanent menu deletion. */
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  purchaseManagementHandler,
  PURCHASE_MANAGEMENT_VERSION,
  type ManagementDependencies,
} from "./purchase-management.ts";

export function createPurchaseManagementHandler(kind: "delete") {
  // Construct lazily so OPTIONS and malformed authentication survive missing service configuration.
  let deps: ManagementDependencies | null = null;
  const configure = () => {
    if (deps) return deps;
    const url = Deno.env.get("SUPABASE_URL"),
      anon = Deno.env.get("SUPABASE_ANON_KEY"),
      service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anon || !service) throw new Error("server_configuration_unavailable");
    const client = createClient(url, service, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    deps = {
      authenticate: async (req) => {
        const auth = req.headers.get("Authorization");
        if (!auth?.startsWith("Bearer ")) return null;
        const authClient = createClient(url, anon, {
          auth: { persistSession: false, autoRefreshToken: false },
          global: { headers: { Authorization: auth } },
        });
        const { data, error } = await authClient.auth.getClaims(auth.slice(7));
        return !error && typeof data?.claims?.sub === "string" ? data.claims.sub : null;
      },
      findPaidPurchase: async () => null,
      receipt: async () => null,
      findMenu: async (id) => {
        const { data, error } = await client
          .from("saved_menus")
          .select("id,user_id,status")
          .eq("id", id)
          .maybeSingle();
        if (error) throw new Error("menu_lookup_failed");
        return data;
      },
      deleteMenu: async (id, userId) => {
        const { data, error } = await client
          .from("saved_menus")
          .delete()
          .eq("id", id)
          .eq("user_id", userId)
          .eq("status", "deleted")
          .select("id");
        if (error) throw new Error("menu_delete_failed");
        return Boolean(data?.length);
      },
      storage: client.storage.from("menu-exports"),
      warn: (event) => console.warn(JSON.stringify({ event, v: PURCHASE_MANAGEMENT_VERSION })),
    };
    return deps;
  };
  const lazy: ManagementDependencies = {
    authenticate: (req) => configure().authenticate(req),
    findPaidPurchase: (id, userId) => configure().findPaidPurchase(id, userId),
    receipt: (id) => configure().receipt(id),
    findMenu: (id) => configure().findMenu(id),
    deleteMenu: (id, userId) => configure().deleteMenu(id, userId),
    storage: {
      list: (prefix, options) => configure().storage.list(prefix, options),
      remove: (paths) => configure().storage.remove(paths),
    },
    warn: (event) => console.warn(JSON.stringify({ event, v: PURCHASE_MANAGEMENT_VERSION })),
  };
  return purchaseManagementHandler(kind, lazy);
}

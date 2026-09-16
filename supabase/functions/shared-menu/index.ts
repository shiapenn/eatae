/**
 * shared-menu — public read endpoint for a single menu by id.
 *
 * ## Modification Guide
 * - **Data source**: `get_shared_menu_for(p_menu_id, p_viewer)` in the database.
 *   That function is SECURITY DEFINER and executable by `service_role` only, so
 *   clients cannot call it directly — this function is the single entry point.
 * - **Auth**: the Authorization header is optional. When present it is verified
 *   and the resolved user id is passed as `p_viewer`, which unlocks the owner's
 *   own draft menus and the `is_owner` flag. Never trust a client-supplied id.
 * - **CORS**: shared helper in `../_shared/cors.ts`.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.88.0";
import { buildCorsHeaders } from "../_shared/cors.ts";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  const cors = buildCorsHeaders(req);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, "Content-Type": "application/json" },
    });

  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const { menuId } = (await req.json().catch(() => ({}))) as { menuId?: unknown };

    if (typeof menuId !== "string" || !UUID_RE.test(menuId)) {
      return json({ error: "Invalid menu id" }, 400);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    // Optional viewer identity — verified server-side, never taken from the body.
    let viewerId: string | null = null;
    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    if (token && token !== anonKey) {
      const authClient = createClient(supabaseUrl, anonKey);
      const { data } = await authClient.auth.getUser(token);
      viewerId = data.user?.id ?? null;
    }

    const admin = createClient(supabaseUrl, serviceKey);
    const { data, error } = await admin.rpc("get_shared_menu_for", {
      p_menu_id: menuId,
      p_viewer: viewerId,
    });

    if (error) {
      console.error("[shared-menu] RPC error:", error.message);
      return json({ error: "Failed to load menu" }, 500);
    }

    const row = Array.isArray(data) ? data[0] : data;
    if (!row) return json({ error: "Menu not found" }, 404);

    return json({ menu: row });
  } catch (err) {
    console.error("[shared-menu] Unexpected error:", err);
    return json({ error: "Failed to load menu" }, 500);
  }
});

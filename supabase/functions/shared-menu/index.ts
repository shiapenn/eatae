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
import { buildCorsHeaders } from "../_shared/cors.ts";
import { serverEnvironment } from "../_shared/menu-runtime.ts";
import { sharedOverview } from "../_shared/menu-contract.ts";
import { createAccessResolver } from "../_shared/resolver.ts";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  const cors = buildCorsHeaders(req);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
    });

  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const { menuId } = (await req.json().catch(() => ({}))) as { menuId?: unknown };

    if (typeof menuId !== "string" || !UUID_RE.test(menuId)) {
      return json({ error: "Invalid menu id" }, 400);
    }

    const { repository } = serverEnvironment();
    const access = await createAccessResolver(repository)(null, menuId);
    if (!access.overview) return json({ error: "Menu not found" }, 404);
    const row = await repository.record(menuId);
    if (!row || row.is_shared !== true || row.status !== "saved") return json({ error: "Menu not found" }, 404);
    return json({ menu: sharedOverview(row) });
  } catch (err) {
    return json({ error: "content_unavailable" }, 503);
  }
});

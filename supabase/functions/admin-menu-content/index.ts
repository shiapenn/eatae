/**
 * ## Modification Guide
 * Design: existing admin review/export UI; never give clients recipe table grants.
 * Logic: separate administrator permission, verified through the deployed role RPC.
 * Data: server repository; no ordinary-user entitlement override in menu-content.
 */
import { buildCorsHeaders } from "../_shared/cors.ts";
import { serverEnvironment, verifiedViewer, validMenuId } from "../_shared/menu-runtime.ts";
import { recipeOnly, overviewOnly } from "../_shared/menu-contract.ts";
Deno.serve(async (req) => {
  const cors = buildCorsHeaders(req);
  const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  try {
    const { url, anonKey, repository } = serverEnvironment();
    const viewer = await verifiedViewer(req, url, anonKey);
    if (!viewer) return json({ error: "authentication_required" }, 401);
    const role = await fetch(`${url}/rest/v1/rpc/has_role`, {
      method: "POST",
      headers: {
        apikey: anonKey,
        Authorization: req.headers.get("Authorization") ?? "",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ check_role: "admin" }),
      signal: AbortSignal.timeout(10000),
    });
    if (!role.ok || (await role.json()) !== true) return json({ error: "admin_required" }, 403);
    const { menuId } = await req.json();
    if (!validMenuId(menuId)) return json({ error: "invalid_menu_id" }, 400);
    const row = await repository.record(menuId);
    if (!row) return json({ error: "not_found" }, 404);
    const recipes = new Map(
      (await repository.recipes(menuId)).map((entry) => [
        entry.dish_index,
        recipeOnly(entry.recipe),
      ])
    );
    const overview = overviewOnly(row.menu_data);
    return json({
      menu: {
        ...row,
        menu_data: {
          ...overview,
          dishes: overview.dishes.map((dish, index) => ({ ...dish, recipe: recipes.get(index) })),
        },
      },
    });
  } catch {
    return json({ error: "service_unavailable" }, 503);
  }
});

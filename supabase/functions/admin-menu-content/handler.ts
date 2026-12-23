/**
 * ## Modification Guide
 * Design: existing admin review/export UI; never give clients recipe table grants.
 * Logic: separate administrator permission, verified through the deployed role RPC.
 * Data: server repository; no ordinary-user entitlement override in menu-content.
 */
import { buildCorsHeaders } from "../_shared/cors.ts";
import { validMenuId } from "../_shared/menu-runtime.ts";
import { recipeOnly, overviewOnly, type JsonObject } from "../_shared/menu-contract.ts";

export interface AdminMenuContentDeps {
  verifyViewer: (req: Request) => Promise<string | null>;
  isAdmin: (req: Request) => Promise<boolean>;
  record: (menuId: string) => Promise<JsonObject | null>;
  recipes: (menuId: string) => Promise<Array<{ dish_index: number; recipe: unknown }>>;
}

export async function handleAdminMenuContent(
  req: Request,
  deps: AdminMenuContentDeps
): Promise<Response> {
  const cors = buildCorsHeaders(req);
  const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  try {
    const viewer = await deps.verifyViewer(req);
    if (!viewer) return json({ error: "authentication_required" }, 401);
    const admin = await deps.isAdmin(req);
    if (!admin) return json({ error: "admin_required" }, 403);
    const body = (await req.json().catch(() => null)) as { menuId?: unknown } | null;
    const menuId = body?.menuId;
    if (!validMenuId(menuId)) return json({ error: "invalid_menu_id" }, 400);
    const row = await deps.record(menuId);
    if (!row) return json({ error: "not_found" }, 404);
    const recipes = new Map(
      (await deps.recipes(menuId)).map((entry) => [entry.dish_index, recipeOnly(entry.recipe)])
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
}

/** ## Modification Guide: contracts in menu-content-service; auth in menu-runtime; visual copy in lazy locales. */
import { buildCorsHeaders } from "../_shared/cors.ts";
import { serverEnvironment, verifiedViewer, validMenuId } from "../_shared/menu-runtime.ts";
import { menuContent } from "../_shared/menu-content-service.ts";
Deno.serve(async (req) => {
  const cors = buildCorsHeaders(req);
  const json = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: {
        ...cors,
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        Vary: "Authorization, Origin",
      },
    });
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  try {
    const { menuId } = await req.json();
    if (!validMenuId(menuId)) return json({ error: "invalid_menu_id" }, 400);
    const { url, anonKey, repository } = serverEnvironment();
    const viewer = await verifiedViewer(req, url, anonKey);
    const content = await menuContent(repository, viewer, menuId);
    return content ? json(content) : json({ error: "not_found" }, 404);
  } catch {
    return json({ error: "content_unavailable", code: "service_unavailable" }, 503);
  }
});

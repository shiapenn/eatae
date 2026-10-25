/** ## Modification Guide: current access/quota logic is in the runtime-independent export-authorization module; never render before approval. */
import { buildCorsHeaders } from "../_shared/cors.ts";
import { serverEnvironment, verifiedViewer, validMenuId } from "../_shared/menu-runtime.ts";
import { authorizeMenuExport } from "../_shared/export-authorization.ts";
Deno.serve(async (req) => {
  const cors = buildCorsHeaders(req);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  try {
    const { url, anonKey, repository } = serverEnvironment();
    const viewer = await verifiedViewer(req, url, anonKey);
    if (!viewer) return json({ allowed: false, error: "authentication_required" }, 401);
    const { menuId } = await req.json();
    if (!validMenuId(menuId)) return json({ allowed: false, error: "invalid_menu_id" }, 400);
    const result = await authorizeMenuExport(repository, viewer, menuId);
    return json(result.body, result.status);
  } catch {
    return json({ allowed: false, error: "export_unavailable" }, 503);
  }
});

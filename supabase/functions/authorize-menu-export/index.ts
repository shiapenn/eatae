/** ## Modification Guide: current access/quota logic is in the runtime-independent export-authorization module; never render before approval; failures carry a logged reference. */
import { buildCorsHeaders } from "../_shared/cors.ts";
import { serverEnvironment, verifiedViewer, validMenuId } from "../_shared/menu-runtime.ts";
import { authorizeMenuExport } from "../_shared/export-authorization.ts";
import { failureReference } from "../_shared/failure.ts";
Deno.serve(async (req) => {
  console.log("[AUTHORIZE-MENU-EXPORT v=phase10-v3] request");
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
  } catch (error) {
    const reference = failureReference("menu_export_authorization_failed", error, {
      origin: req.headers.get("Origin"),
    });
    return json({ allowed: false, error: "export_unavailable", reference }, 503);
  }
});

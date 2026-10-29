/** ## Modification Guide: contracts in menu-content-service; auth in menu-runtime; visual copy in lazy locales; failures carry a logged reference (failure.ts). */
import { buildCorsHeaders } from "../_shared/cors.ts";
import { serverEnvironment, verifiedViewer, validMenuId } from "../_shared/menu-runtime.ts";
import { menuContent } from "../_shared/menu-content-service.ts";
import { failureReference } from "../_shared/failure.ts";
const FUNCTION_VERSION = "phase8-polish-v2";
Deno.serve(async (req) => {
  const t0 = performance.now();
  const cors = buildCorsHeaders(req);
  const json = (data: unknown, status = 200) =>
    new Response(
      JSON.stringify(
        typeof data === "object" && data !== null
          ? { ...(data as Record<string, unknown>), version: FUNCTION_VERSION }
          : data
      ),
      {
        status,
        headers: {
          ...cors,
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
          Vary: "Authorization, Origin",
        },
      }
    );
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  let menuId: unknown = null;
  let viewerPresent = false;
  try {
    ({ menuId } = await req.json());
    if (!validMenuId(menuId)) return json({ error: "invalid_menu_id" }, 400);
    const { url, anonKey, repository } = serverEnvironment();
    const tStartAuth = performance.now();
    const viewer = await verifiedViewer(req, url, anonKey);
    const tEndAuth = performance.now();
    viewerPresent = viewer !== null;
    const tStartContent = performance.now();
    const content = await menuContent(repository, viewer, menuId);
    const tEndContent = performance.now();
    const totalMs = (tEndContent - t0).toFixed(1);
    console.log(
      `[MENU-CONTENT v=${FUNCTION_VERSION}] latency_ms: auth=${(tEndAuth - tStartAuth).toFixed(1)} content=${(tEndContent - tStartContent).toFixed(1)} total=${totalMs}`,
      { menuId, viewerPresent }
    );
    return content ? json(content) : json({ error: "not_found" }, 404);
  } catch (error) {
    const reference = failureReference("menu_content_failed", error, {
      menu_id: typeof menuId === "string" ? menuId : null,
      viewer_present: viewerPresent,
      origin: req.headers.get("Origin"),
    });
    console.error(
      `[MENU-CONTENT v=${FUNCTION_VERSION}] error after ${(performance.now() - t0).toFixed(1)}ms:`,
      { reference, error }
    );
    return json({ error: "content_unavailable", code: "service_unavailable", reference }, 503);
  }
});

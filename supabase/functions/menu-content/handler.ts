/** ## Modification Guide: contracts in menu-content-service; auth in menu-runtime; visual copy in lazy locales; failures carry a logged reference (failure.ts). */
import { buildCorsHeaders } from "../_shared/cors.ts";
import { validMenuId } from "../_shared/menu-runtime.ts";
import { failureReference } from "../_shared/failure.ts";

export const MENU_CONTENT_VERSION = "phase10-v3";

export interface MenuContentDeps {
  verifyViewer: (req: Request) => Promise<string | null>;
  loadContent: (viewer: string | null, menuId: string) => Promise<unknown | null>;
}

export async function handleMenuContent(req: Request, deps: MenuContentDeps): Promise<Response> {
  const cors = buildCorsHeaders(req);
  const json = (data: unknown, status = 200) =>
    new Response(
      JSON.stringify(
        typeof data === "object" && data !== null
          ? { ...(data as Record<string, unknown>), version: MENU_CONTENT_VERSION }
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
    const body = (await req.json().catch(() => null)) as { menuId?: unknown } | null;
    menuId = body?.menuId;
    if (!validMenuId(menuId)) return json({ error: "invalid_menu_id" }, 400);
    const viewer = await deps.verifyViewer(req);
    viewerPresent = viewer !== null;
    const content = await deps.loadContent(viewer, menuId);
    return content ? json(content) : json({ error: "not_found" }, 404);
  } catch (error) {
    const reference = failureReference("menu_content_failed", error, {
      menu_id: typeof menuId === "string" ? menuId : null,
      viewer_present: viewerPresent,
      origin: req.headers.get("Origin"),
    });
    console.error(`[MENU-CONTENT v=${MENU_CONTENT_VERSION}] unavailable`, { reference });
    return json({ error: "content_unavailable", code: "service_unavailable", reference }, 503);
  }
}

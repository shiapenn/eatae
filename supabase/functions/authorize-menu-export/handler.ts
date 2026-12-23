/** ## Modification Guide: current access/quota logic is in the runtime-independent export-authorization module; never render before approval; failures carry a logged reference. */
import { buildCorsHeaders } from "../_shared/cors.ts";
import { validMenuId } from "../_shared/menu-runtime.ts";
import { authorizeMenuExport } from "../_shared/export-authorization.ts";
import { failureReference } from "../_shared/failure.ts";
import type { MenuRepository } from "../_shared/menu-repository.ts";

export interface AuthorizeMenuExportDeps {
  verifyViewer: (req: Request) => Promise<string | null>;
  authorize: (
    viewer: string,
    menuId: string
  ) => Promise<{ status: number; body: Record<string, unknown> }>;
}

export async function handleAuthorizeMenuExport(
  req: Request,
  deps: AuthorizeMenuExportDeps
): Promise<Response> {
  const cors = buildCorsHeaders(req);
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  try {
    const viewer = await deps.verifyViewer(req);
    if (!viewer) return json({ allowed: false, error: "authentication_required" }, 401);
    const body = (await req.json().catch(() => null)) as { menuId?: unknown } | null;
    const menuId = body?.menuId;
    if (!validMenuId(menuId)) return json({ allowed: false, error: "invalid_menu_id" }, 400);
    const result = await deps.authorize(viewer, menuId);
    return json(result.body, result.status);
  } catch (error) {
    const reference = failureReference("menu_export_authorization_failed", error, {
      origin: req.headers.get("Origin"),
    });
    return json({ allowed: false, error: "export_unavailable", reference }, 503);
  }
}

export function createRepositoryAuthorizer(repository: MenuRepository) {
  return (viewer: string, menuId: string) => authorizeMenuExport(repository, viewer, menuId);
}

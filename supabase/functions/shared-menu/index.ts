/**
 * shared-menu — public read endpoint for a single menu by id.
 *
 * ## Modification Guide
 * - **Data source**: service repository, shared resolver and overview whitelist.
 * - **Auth**: intentionally public overview only; requires explicit saved sharing.
 *   Owner draft/recipe reads use menu-content, never this endpoint.
 * - **CORS**: shared helper in `../_shared/cors.ts`.
 */
import { buildCorsHeaders } from "../_shared/cors.ts";
import { serverEnvironment } from "../_shared/menu-runtime.ts";
import { sharedOverview } from "../_shared/menu-contract.ts";
import { createAccessResolver } from "../_shared/resolver.ts";
import { failureReference } from "../_shared/failure.ts";
import { PUBLIC_BASE_URL_KEY, publicSiteBase } from "../_shared/public-site.ts";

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
    if (!row || row.is_shared !== true || row.status !== "saved")
      return json({ error: "Menu not found" }, 404);
    const settings = await repository.settings();
    return json({
      menu: sharedOverview(row),
      publicBaseUrl: publicSiteBase(
        settings.get(PUBLIC_BASE_URL_KEY)?.value,
        req.headers.get("Origin") || req.url
      ),
    });
  } catch (err) {
    const reference = failureReference("shared_menu_failed", err, {
      origin: req.headers.get("Origin"),
    });
    return json({ error: "content_unavailable", reference }, 503);
  }
});

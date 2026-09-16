/**
 * eatae.xyz social-preview worker.
 *
 * Runs on the app's own domain so the HTML content type survives (the Supabase
 * functions gateway rewrites HTML to text/plain with nosniff; this domain does
 * not). Bots on a registered route get real OG tags; everything else is sent
 * straight to the SPA with a 302 and no other change.
 *
 * ## Modification Guide
 * - **New shareable route**: edit `src/registry.ts` only.
 * - **New bot**: edit `src/crawlers.ts` only.
 * - **Markup tweak**: edit `src/html.ts`.
 * - **Deploy**: `bunx wrangler deploy` from this folder; see README.md.
 */

import { isCrawler } from "./crawlers";
import { htmlResponse, renderPreviewHtml } from "./html";
import { matchRoute, type Env } from "./registry";

/**
 * Human path: hand the request back to the origin SPA. `?__spa=1` marks the
 * follow-up request so the worker never loops on itself.
 */
function passthrough(request: Request): Promise<Response> {
  const url = new URL(request.url);
  url.searchParams.set("__spa", "1");
  return fetch(new Request(url.toString(), request));
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.searchParams.has("__spa")) return fetch(request);
    if (request.method !== "GET" && request.method !== "HEAD") return fetch(request);
    if (!isCrawler(request.headers.get("User-Agent"))) return passthrough(request);

    const match = matchRoute(url.pathname);
    if (!match) return passthrough(request);

    const { route, params } = match;

    try {
      const data = await route.fetch(params, env);
      if (data == null) {
        const fallback = route.fallback?.({ params, env });
        if (!fallback) return passthrough(request);
        return htmlResponse(renderPreviewHtml(fallback), 404);
      }
      return htmlResponse(renderPreviewHtml(route.template(data, { params, env })));
    } catch (err) {
      console.error("[social-preview] failed:", err);
      // Graceful degradation: a bot that gets the SPA shell is no worse off
      // than before the worker existed.
      return passthrough(request);
    }
  },
};

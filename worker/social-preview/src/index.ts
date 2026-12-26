/**
 * eatae.xyz social-preview worker.
 *
 * Runs on the app's own domain so the HTML content type survives (the Supabase
 * functions gateway rewrites HTML to text/plain with nosniff; this domain does
 * not). Bots on a registered route with a valid id get real OG tags; every
 * other request is proxied to the origin unchanged (never redirected).

 *
 * ## Modification Guide
 * - **New shareable route**: edit `src/registry.ts` only.
 * - **New bot**: edit `src/crawlers.ts` only.
 * - **Markup tweak**: edit `src/html.ts`.
 * - **Deploy**: `bunx wrangler deploy` from this folder; see README.md.
 */

import { isCrawler } from "./crawlers";
import { htmlResponse, renderPreviewHtml, withVaryUserAgent } from "./html";
import { matchRoute, type Env } from "./registry";

/** Header marker so a passthrough subrequest never re-enters this worker. */
const LOOP_HEADER = "x-eatae-spa";

/**
 * Human path: hand the request to the origin EXACTLY as received — same URL,
 * same method, same body. No query params, no redirects, no rewriting: the
 * request must behave as if this worker were not on the route at all. Loop
 * protection uses an internal header, which the app never sees in its URL.
 */
async function passthrough(request: Request, varyUserAgent = false): Promise<Response> {
  const req = new Request(request);
  req.headers.set(LOOP_HEADER, "1");
  const response = await fetch(req);
  return varyUserAgent ? withVaryUserAgent(response) : response;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.headers.has(LOOP_HEADER)) return fetch(request);
    if (request.method !== "GET" && request.method !== "HEAD") return fetch(request);

    const match = matchRoute(url.pathname);
    if (!match) return passthrough(request);
    if (!isCrawler(request.headers.get("User-Agent"))) return passthrough(request, true);

    try {
      const { route, params } = match;
      const data = await route.fetch(params, env);
      // Resource gone or not public (e.g. an unshared menu): hand the request
      // to the app exactly as received. Never serve an empty or broken preview.
      if (data == null) return passthrough(request, true);
      return htmlResponse(renderPreviewHtml(route.template(data, { params, env })));
    } catch (err) {
      console.error("[social-preview] failed:", err);
      // Graceful degradation: a bot that gets the SPA shell is no worse off
      // than before the worker existed.
      return passthrough(request, true);
    }
  },
};

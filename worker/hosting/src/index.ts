/**
 * Unified Cloudflare hosting Worker for Eatae (`eatae.xyz`).
 *
 * Responsibilities:
 * 1. Canonical host + HTTPS redirects (`www.eatae.xyz` / `http://eatae.xyz` -> `https://eatae.xyz`).
 * 2. Crawler OpenGraph social previews for registered shareable routes (`/menu/:id`),
 *    reusing `worker/social-preview/src/*` with graceful degradation to the SPA.
 * 3. Static asset serving and SPA fallback via Cloudflare Workers Static Assets (`env.ASSETS`).
 * 4. Consistent edge security, caching, and private-route `X-Robots-Tag` headers.
 */

import { isCrawler } from "../../social-preview/src/crawlers";
import { htmlResponse, renderPreviewHtml } from "../../social-preview/src/html";
import { matchRoute, type Env as SocialPreviewEnv } from "../../social-preview/src/registry";
import { applyEdgeHeaders, SECURITY_HEADERS } from "./headers";
import { resolveRedirect, type HostingRedirectEnv } from "./redirects";

export interface AssetsBinding {
  fetch: (request: Request | string) => Promise<Response>;
}

export interface HostingEnv extends HostingRedirectEnv {
  ASSETS?: AssetsBinding;
  SITE_URL?: string;
  SUPABASE_FUNCTIONS_URL?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  /** Legacy alias for SUPABASE_PUBLISHABLE_KEY; supported during transition. */
  SUPABASE_ANON_KEY?: string;
}

export default {
  async fetch(request: Request, env: HostingEnv): Promise<Response> {
    const url = new URL(request.url);

    // 1. Canonical host, HTTPS, and legacy path redirects.
    const redirect = resolveRedirect(url, env);
    if (redirect) return redirect;

    // 2. Social-preview OpenGraph HTML for allowlisted link-preview crawlers.
    if (
      (request.method === "GET" || request.method === "HEAD") &&
      isCrawler(request.headers.get("User-Agent"))
    ) {
      try {
        const match = matchRoute(url.pathname);
        if (match) {
          const socialEnv: SocialPreviewEnv = {
            SITE_URL: env.SITE_URL?.trim() || url.origin,
            SUPABASE_FUNCTIONS_URL: env.SUPABASE_FUNCTIONS_URL,
            SUPABASE_PUBLISHABLE_KEY: env.SUPABASE_PUBLISHABLE_KEY,
            SUPABASE_ANON_KEY: env.SUPABASE_ANON_KEY,
          };
          const data = await match.route.fetch(match.params, socialEnv);
          if (data != null) {
            const html = renderPreviewHtml(
              match.route.template(data, { params: match.params, env: socialEnv })
            );
            const previewResponse = htmlResponse(request.method === "HEAD" ? "" : html);
            return applyEdgeHeaders(previewResponse, url.pathname, {
              preserveCacheControl: true,
            });
          }
        }
      } catch (err) {
        console.error("[hosting-worker] social-preview failed:", err);
        // Graceful degradation: fall through to SPA shell.
      }
    }

    // 3. Serve static assets / SPA fallback via Cloudflare Workers Static Assets.
    if (!env.ASSETS) {
      return new Response("Static assets binding is not configured.", {
        status: 503,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "no-store",
          ...SECURITY_HEADERS,
        },
      });
    }

    const assetResponse = await env.ASSETS.fetch(request);
    return applyEdgeHeaders(assetResponse, url.pathname);
  },
};

/**
 * Canonical host (`www.eatae.xyz` -> `eatae.xyz`), HTTPS enforcement, and
 * legacy path redirects.
 *
 * ## Modification Guide
 * - Preview / staging deployments leave `CANONICAL_HOST` empty so `*.workers.dev`
 *   and `*.pages.dev` URLs are never redirected to production.
 * - Combines host/protocol normalization and legacy path rewrites in a single
 *   301 hop whenever both apply.
 */

import { SECURITY_HEADERS } from "./headers";

export interface HostingRedirectEnv {
  CANONICAL_HOST?: string;
  REDIRECT_HOSTS?: string;
}

function parseHostList(raw: string | undefined): Set<string> {
  const set = new Set<string>();
  if (!raw) return set;
  for (const part of raw.split(",")) {
    const host = part.trim().toLowerCase();
    if (host) set.add(host);
  }
  return set;
}

function rewriteLegacyPath(pathname: string): string | null {
  if (pathname === "/user/menus" || pathname.startsWith("/user/menus/")) {
    return "/menu";
  }
  return null;
}

export function resolveRedirect(url: URL, env: HostingRedirectEnv): Response | null {
  const canonicalHost = (env.CANONICAL_HOST ?? "").trim().toLowerCase();
  const redirectHosts = parseHostList(env.REDIRECT_HOSTS);
  const requestHost = url.hostname.toLowerCase();

  const needsHostRedirect = canonicalHost.length > 0 && redirectHosts.has(requestHost);
  const needsHttpsUpgrade =
    canonicalHost.length > 0 &&
    (requestHost === canonicalHost || needsHostRedirect) &&
    url.protocol === "http:";
  const legacyPathTarget = rewriteLegacyPath(url.pathname);

  if (!needsHostRedirect && !needsHttpsUpgrade && !legacyPathTarget) {
    return null;
  }

  const targetProtocol = needsHostRedirect || needsHttpsUpgrade ? "https:" : url.protocol;
  const targetHost = needsHostRedirect || needsHttpsUpgrade ? canonicalHost : url.host;
  const targetPath = legacyPathTarget ?? url.pathname;
  const location = `${targetProtocol}//${targetHost}${targetPath}${url.search}`;

  const headers = new Headers({
    Location: location,
    "Cache-Control": "public, max-age=3600",
    ...SECURITY_HEADERS,
  });

  return new Response(null, { status: 301, headers });
}

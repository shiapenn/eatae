/**
 * Edge security, caching, and crawler directives for Cloudflare hosting.
 *
 * ## Modification Guide
 * - Keep `SECURITY_HEADERS`, `PRIVATE_NOINDEX_PREFIXES`, and cache policies in
 *   sync with `public/_headers` (enforced by `worker/hosting/test/hosting.test.mjs`).
 * - `Permissions-Policy` keeps `geolocation=(self)` because `src/hooks/useGeolocation.ts`
 *   requests browser geolocation with explicit user permission.
 */

import { mergeVaryToken } from "../../social-preview/src/html";

export { mergeVaryToken };

// External font hosts stay intentionally omitted (`font-src 'self' data:`) to
// align with the repository's self-hosted font privacy rule (`checkExternalSources`).
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' https://cdn.paddle.com https://maps.googleapis.com https://maps.gstatic.com",
  "style-src 'self' 'unsafe-inline' https://cdn.paddle.com",
  "img-src 'self' data: blob: https://*.supabase.co https://*.googleusercontent.com https://maps.googleapis.com https://maps.gstatic.com https://*.paddle.com",
  "font-src 'self' data:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.paddle.com https://maps.googleapis.com https://places.googleapis.com https://maps.gstatic.com https://nominatim.openstreetmap.org https://restcountries.com https://*.sentry.io",
  "frame-src 'self' https://*.paddle.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  "Content-Security-Policy": CONTENT_SECURITY_POLICY,
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(self)",
};

export const PRIVATE_NOINDEX_PREFIXES: readonly string[] = [
  "/menu",
  "/account",
  "/admin",
  "/checkout",
];

export function isPrivatePath(pathname: string): boolean {
  const normalized = pathname.toLowerCase();
  return PRIVATE_NOINDEX_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
  );
}

export function resolveCacheControl(pathname: string, contentType: string | null): string | null {
  if (pathname.startsWith("/assets/") || pathname.startsWith("/fonts/")) {
    return "public, max-age=31536000, immutable";
  }
  if (pathname === "/sitemap.xml" || pathname === "/robots.txt" || pathname === "/manifest.json") {
    return "public, max-age=3600";
  }
  if (pathname === "/og-image.jpg") {
    return "public, max-age=86400";
  }
  if (contentType && contentType.toLowerCase().includes("text/html")) {
    return "public, max-age=0, must-revalidate";
  }
  return null;
}

export interface EdgeHeaderOptions {
  /** Keep an existing Cache-Control header (e.g. social preview 300s or redirect). */
  preserveCacheControl?: boolean;
  /** Keep an existing Content-Security-Policy header (e.g. stricter social-preview OG CSP). */
  preserveCsp?: boolean;
  /** Merge `User-Agent` into `Vary` (for routes whose representation depends on crawler UA). */
  varyUserAgent?: boolean;
}

export function applyEdgeHeaders(
  response: Response,
  pathname: string,
  options: EdgeHeaderOptions = {}
): Response {
  const headers = new Headers(response.headers);

  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    if (options.preserveCsp && name === "Content-Security-Policy" && headers.has(name)) {
      continue;
    }
    headers.set(name, value);
  }

  if (isPrivatePath(pathname)) {
    headers.set("X-Robots-Tag", "noindex, nofollow");
  }

  if (!options.preserveCacheControl) {
    const cacheControl = resolveCacheControl(pathname, headers.get("Content-Type"));
    if (cacheControl) {
      headers.set("Cache-Control", cacheControl);
    }
  }

  if (options.varyUserAgent) {
    headers.set("Vary", mergeVaryToken(headers.get("Vary"), "User-Agent"));
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

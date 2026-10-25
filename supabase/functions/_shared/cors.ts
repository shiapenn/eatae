/**
 * Shared CORS helper for authenticated edge functions.
 *
 * ## Modification Guide
 * - Add production hostnames here only; every function imports this helper.
 * - Lovable preview surfaces are matched by regex: published/preview
 *   `*.lovable.app` hosts and the in-editor `<project-uuid>.lovableproject.com`
 *   frame (optionally `-dev` / `id-preview--` prefixed). Only UUID-shaped
 *   project hosts are accepted on lovableproject.com, never arbitrary names.
 * - Local development origins (http://localhost:<port>) are matched by regex so
 *   the app can be exercised end-to-end from a dev server.
 * - Refused origins are logged (origin only, never credentials) so a browser
 *   that cannot reach a service shows up in function logs instead of silently
 *   surfacing as "temporarily unavailable".
 */

const ALLOWED_ORIGINS = [
  "https://eatae.xyz",
  "https://www.eatae.xyz",
  "https://ibuildeatae.lovable.app",
];

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PREVIEW_ORIGIN_RE = /^https:\/\/[a-z0-9-]+\.lovable\.app$/;
const EDITOR_ORIGIN_RE = new RegExp(
  `^https://(?:[a-z0-9-]+--)?${UUID}(?:-dev)?\\.lovableproject\\.com$`
);
const LOCALHOST_ORIGIN_RE = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

// Mirrors the headers current client SDKs attach to function calls.
const ALLOWED_HEADERS = [
  "authorization",
  "x-client-info",
  "apikey",
  "content-type",
  "x-supabase-client-platform",
  "x-supabase-client-platform-version",
  "x-supabase-client-runtime",
  "x-supabase-client-runtime-version",
].join(", ");

export function isAllowedOrigin(origin: string): boolean {
  return (
    ALLOWED_ORIGINS.includes(origin) ||
    PREVIEW_ORIGIN_RE.test(origin) ||
    EDITOR_ORIGIN_RE.test(origin) ||
    LOCALHOST_ORIGIN_RE.test(origin)
  );
}

export function resolveOrigin(req: Request): string {
  const origin = req.headers.get("Origin") ?? "";
  if (isAllowedOrigin(origin)) return origin;
  if (origin)
    console.warn(JSON.stringify({ level: "warn", event: "cors_origin_refused", origin }));
  return ALLOWED_ORIGINS[0];
}

export function buildCorsHeaders(
  req: Request,
  methods = "POST, OPTIONS"
): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": resolveOrigin(req),
    "Access-Control-Allow-Headers": ALLOWED_HEADERS,
    "Access-Control-Allow-Methods": methods,
    Vary: "Origin",
  };
}

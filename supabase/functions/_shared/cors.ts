/**
 * Shared CORS helper for authenticated edge functions.
 *
 * ## Modification Guide
 * - Add production hostnames to ALLOWED_ORIGINS.
 * - Lovable preview deployments (*.lovable.app) are matched by regex.
 * - For functions that intentionally serve anonymous traffic from any origin
 *   (e.g. generate-menu), keep the `*` wildcard locally with a comment.
 */

const ALLOWED_ORIGINS = [
  "https://eatae.xyz",
  "https://www.eatae.xyz",
  "https://ibuildeatae.lovable.app",
];

const PREVIEW_ORIGIN_RE = /^https:\/\/[a-z0-9-]+\.lovable\.app$/;

export function resolveOrigin(req: Request): string {
  const origin = req.headers.get("Origin") ?? "";
  if (ALLOWED_ORIGINS.includes(origin)) return origin;
  if (PREVIEW_ORIGIN_RE.test(origin)) return origin;
  return ALLOWED_ORIGINS[0];
}

export function buildCorsHeaders(req: Request): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": resolveOrigin(req),
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

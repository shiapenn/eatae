/**
 * Shared CORS helper for authenticated edge functions.
 *
 * ## Modification Guide
 * - Add production hostnames here only; every function imports this helper.
 * - Staging or preview origins may be explicitly opted in via the comma-separated
 *   `CORS_ALLOWED_ORIGINS` environment variable (exact `https://` origins only;
 *   wildcards, HTTP origins, credentials, and paths are rejected).
 * - Local development origins (`http://localhost[:<port>]` and `http://127.0.0.1[:<port>]`)
 *   are matched by regex so the app can be exercised end-to-end from a dev server.
 * - Refused origins are logged (origin only, never credentials) so a browser
 *   that cannot reach a service shows up in function logs instead of silently
 *   surfacing as "temporarily unavailable".
 */

const ALLOWED_ORIGINS = ["https://eatae.xyz", "https://www.eatae.xyz"];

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

const STRICT_HTTPS_HOSTNAME_RE =
  /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;

export function parseExtraAllowedOrigins(raw: string | undefined): string[] {
  if (!raw) return [];
  const origins: string[] = [];
  for (const entry of raw.split(",")) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (
        parsed.protocol === "https:" &&
        !parsed.username &&
        !parsed.password &&
        STRICT_HTTPS_HOSTNAME_RE.test(parsed.hostname) &&
        parsed.origin === trimmed
      ) {
        origins.push(parsed.origin);
      }
    } catch {
      // Ignore malformed entries; fail closed.
    }
  }
  return origins;
}

function configuredExtraOrigins(): string[] {
  try {
    const denoGlobal = globalThis as {
      Deno?: { env?: { get?: (key: string) => string | undefined } };
    };
    const raw = denoGlobal.Deno?.env?.get?.("CORS_ALLOWED_ORIGINS");
    return parseExtraAllowedOrigins(raw);
  } catch {
    // Fail closed when env permission is unavailable (e.g. sandboxed Deno unit tests).
    return [];
  }
}

export function isAllowedOrigin(
  origin: string,
  extraOrigins: readonly string[] = configuredExtraOrigins()
): boolean {
  return (
    ALLOWED_ORIGINS.includes(origin) ||
    extraOrigins.includes(origin) ||
    LOCALHOST_ORIGIN_RE.test(origin)
  );
}

export function resolveOrigin(
  req: Request,
  extraOrigins: readonly string[] = configuredExtraOrigins()
): string {
  const origin = req.headers.get("Origin") ?? "";
  if (isAllowedOrigin(origin, extraOrigins)) return origin;
  if (origin) console.warn(JSON.stringify({ level: "warn", event: "cors_origin_refused", origin }));
  return ALLOWED_ORIGINS[0];
}

export function buildCorsHeaders(req: Request, methods = "POST, OPTIONS"): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": resolveOrigin(req),
    "Access-Control-Allow-Headers": ALLOWED_HEADERS,
    "Access-Control-Allow-Methods": methods,
    Vary: "Origin",
  };
}

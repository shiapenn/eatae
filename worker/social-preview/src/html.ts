/**
 * Minimal OG document renderer — dependency-free on purpose.
 *
 * ## Modification Guide
 * - **Design tweak**: edit `renderPreviewHtml`. Keep it small; bots cap the bytes
 *   they read (Facebook ~1 MB, most others far less).
 * - **Copy**: never hardcode per-route copy here — it arrives via `OgPayload`
 *   from a registry template.
 */

export interface OgPayload {
  title: string;
  description: string;
  image: string;
  /** Canonical URL on the app domain — also the human redirect target. */
  url: string;
  /** og:type, defaults to "website". */
  type?: string;
  siteName?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function renderPreviewHtml(payload: OgPayload): string {
  const title = escapeHtml(payload.title);
  const description = escapeHtml(payload.description);
  const image = escapeHtml(payload.image);
  const url = escapeHtml(payload.url);
  const type = escapeHtml(payload.type ?? "website");
  const siteName = escapeHtml(payload.siteName ?? "Eatae");

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${title}</title>
    <meta name="description" content="${description}" />
    <meta name="robots" content="noindex, nofollow" />
    <link rel="canonical" href="${url}" />

    <meta property="og:site_name" content="${siteName}" />
    <meta property="og:type" content="${type}" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:image" content="${image}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />

    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${description}" />
    <meta name="twitter:image" content="${image}" />
  </head>
  <body>
    <h1>${title}</h1>
    <p>${description}</p>
    <p><a href="${url}">${title}</a></p>
  </body>
</html>
`;
}

export const SOCIAL_PREVIEW_CSP = "default-src 'none'; frame-ancestors 'none'";

/**
 * Merges a single `Vary` token into an existing `Vary` header value without
 * overwriting existing tokens or introducing case-insensitive duplicates.
 */
export function mergeVaryToken(existing: string | null, token: string): string {
  if (!existing || !existing.trim()) return token;
  const parts = existing
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.includes("*")) return "*";
  const lower = token.toLowerCase();
  if (parts.some((part) => part.toLowerCase() === lower)) {
    return parts.join(", ");
  }
  parts.push(token);
  return parts.join(", ");
}

/** Returns a response with `User-Agent` merged into its `Vary` header. */
export function withVaryUserAgent(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set("Vary", mergeVaryToken(headers.get("Vary"), "User-Agent"));
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export function htmlResponse(body: string, status = 200, cacheSeconds = 300): Response {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "X-Robots-Tag": "noindex, nofollow",
      "Cache-Control": `public, max-age=${cacheSeconds}`,
      Vary: "User-Agent",
      "X-Social-Preview": "eatae-worker",
      "Content-Security-Policy": SOCIAL_PREVIEW_CSP,
      "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "X-Frame-Options": "DENY",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=(self)",
    },
  });
}

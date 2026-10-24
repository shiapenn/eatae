/**
 * ## Modification Guide
 * Design: PDF options live in renderers.ts. Logic: keep the temporary font-CDN
 * exceptions identical for local and hosted runs. Data: inline fonts in Phase 5
 * so production rendering can deny all network requests.
 */
export const REJECT_NETWORK_PATTERN =
  "^https?://(?!(?:fonts\\.googleapis\\.com|fonts\\.gstatic\\.com)(?:/|$))";
export function requestAllowed(raw: string): boolean {
  try {
    const url = new URL(raw);
    return (
      url.protocol === "data:" ||
      (url.protocol === "https:" &&
        ["fonts.googleapis.com", "fonts.gstatic.com"].includes(url.hostname))
    );
  } catch {
    return false;
  }
}
/** Never include fetch exception messages: Browserless URLs contain credentials. */
export class RendererFailure extends Error {
  constructor(
    readonly provider: string,
    readonly status: number | null,
    readonly retryAfter: string | null = null
  ) {
    super(`${provider}: ${status === null ? "transport failure" : `HTTP ${status}`}`);
  }
}

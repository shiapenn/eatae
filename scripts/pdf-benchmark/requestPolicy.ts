/**
 * ## Modification Guide
 * Design: PDF options live in renderers.ts. Logic: local/hosted runs deny all
 * external renderer requests. Data: first-party font subsets are inlined.
 */
export const REJECT_NETWORK_PATTERN = "^https?://";
export function requestAllowed(raw: string): boolean {
  try {
    const url = new URL(raw);
    return url.protocol === "data:";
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

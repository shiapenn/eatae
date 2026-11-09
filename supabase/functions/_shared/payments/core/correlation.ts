/** ## Modification Guide: runtime-independent neutral payment core; frozen contract types and provider routing. */
// PROVISIONAL, not frozen until P1-WP06 freeze

/**
 * Generates a standard payment correlation ID for tracing end-to-end checkout and webhook requests.
 * Uses web standard crypto.randomUUID() without node/deno host globals.
 */
export function generateCorrelationId(prefix = "pay"): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "")}`;
}

/**
 * Validates that a string is a properly formatted correlation ID.
 */
export function isValidCorrelationId(id: string, prefix = "pay"): boolean {
  if (typeof id !== "string") return false;
  const regex = new RegExp(`^${prefix}_[0-9a-f]{32}$`, "i");
  return regex.test(id);
}

/** ## Modification Guide: ephemeral owner-scoped memory only with 5-minute TTL (short-lived provider links); clear on unmount/sign-out, never browser storage. */
export const RECEIPT_CACHE_TTL_MS = 5 * 60 * 1000;

export function createReceiptCache(
  ttlMs: number = RECEIPT_CACHE_TTL_MS,
  now: () => number = Date.now
) {
  const entries = new Map<string, { url: string; expiresAt: number }>();
  return {
    get: (id: string) => {
      const entry = entries.get(id);
      if (!entry) return undefined;
      if (now() >= entry.expiresAt) {
        entries.delete(id);
        return undefined;
      }
      return entry.url;
    },
    set: (id: string, url: string) => entries.set(id, { url, expiresAt: now() + ttlMs }),
    clear: () => entries.clear(),
  };
}

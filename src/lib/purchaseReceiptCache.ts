/** ## Modification Guide: ephemeral owner-scoped memory only; clear on unmount/sign-out, never browser storage. */
export function createReceiptCache() {
  const urls = new Map<string, string>();
  return {
    get: (id: string) => urls.get(id),
    set: (id: string, url: string) => urls.set(id, url),
    clear: () => urls.clear(),
  };
}

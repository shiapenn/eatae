/**
 * ## Modification Guide
 * Configuration: sharing.public_base_url in app_settings is the public share origin.
 * Logic: keep this runtime-independent so app, preview Worker and edge agree.
 * Data: public setting reader; current request origin is a fallback, not authority.
 */
export const PUBLIC_BASE_URL_KEY = "sharing.public_base_url";

export function publicSiteBase(configured: unknown, currentOrigin: string): string {
  if (typeof configured === "string") {
    try {
      const url = new URL(configured);
      if (
        url.protocol === "https:" &&
        !url.username &&
        !url.password &&
        !url.search &&
        !url.hash &&
        url.pathname === "/"
      )
        return url.origin;
    } catch {
      // Missing or invalid configuration uses the caller's current origin.
    }
  }
  return new URL(currentOrigin).origin;
}

export function sharedMenuUrl(configured: unknown, currentOrigin: string, menuId: string) {
  return `${publicSiteBase(configured, currentOrigin)}/menu/${encodeURIComponent(menuId)}`;
}

/** The trailing slash matches hosted origin/** redirect allowlist entries. */
export function signupRedirect(currentOrigin: string): string {
  return new URL("/", currentOrigin).href;
}

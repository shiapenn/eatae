/**
 * ## Modification Guide
 * Design: optional feedback country is a browser language region, not physical location.
 * Logic: use Intl locale parsing; never forward client IPs to any provider.
 * Data: Accept-Language supplied by the browser; missing regions remain null.
 */
export function feedbackLocaleRegion(header: string | null): { city?: string; country?: string } {
  const tag = header?.split(",")[0]?.split(";")[0]?.trim();
  if (!tag || tag.length > 80) return {};
  try {
    const region = new Intl.Locale(tag).region;
    return region ? { country: region } : {};
  } catch {
    return {};
  }
}

/**
 * ## Modification Guide
 * Design: no IP appears in responses or logs.
 * Logic: forwarding headers are an advisory secondary bucket, never authentication.
 * Data: hosted ingress sanitization is unverified; the verified-user cap is always enforced.
 */
export function billingClientIp(req: Request): string | null {
  const value = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim().toLowerCase();
  if (!value || value.length > 45) return null;
  const ipv4 = value.split(".");
  if (ipv4.length === 4 && ipv4.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255))
    return ipv4.map(Number).join(".");
  try {
    // URL canonicalizes IPv6 so equivalent spellings cannot split a bucket.
    return new URL(`http://[${value}]/`).hostname.slice(1, -1);
  } catch {
    return null;
  }
}

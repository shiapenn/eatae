/** ## Modification Guide: runtime IDs are forbidden; schema keys/prefix validation are not environment values. */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
export function billingIdViolations(files: Array<{ path: string; source: string }>): string[] {
  return files
    .filter(({ path, source }) => {
      if (/(?:^|\/)__tests__\//.test(path)) return false;
      // Narrow allowlist: Paddle Billing API v1 POST /transactions uses the JSON key `price_id`.
      const sourceToScan =
        path === "supabase/functions/_shared/payments/paddle/client.ts"
          ? source.replace(/\bprice_id\s*:/g, "")
          : source;
      return /(?:["'`]\s*(?:price|prod)_(?!data\b|sanity\b)[A-Za-z0-9]+["'`]|\b(?:price|prod)_(?!data\b|sanity\b)[A-Za-z0-9]+\s*:)/.test(
        sourceToScan
      );
    })
    .map(({ path }) => path);
}
export function scanBillingIds(roots = ["src", "supabase/functions"]) {
  const files: Array<{ path: string; source: string }> = [];
  const walk = (path: string) => {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const child = join(path, entry.name);
      if (entry.isDirectory()) walk(child);
      else if (/\.(?:tsx?|jsx?|json)$/.test(child))
        files.push({ path: child, source: readFileSync(child, "utf8") });
    }
  };
  roots.forEach(walk);
  const violations = billingIdViolations(files);
  if (violations.length) throw new Error(`Runtime Stripe IDs forbidden: ${violations.join(", ")}`);
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve("scripts/monetization/checkBillingIds.ts")
) {
  scanBillingIds();
  console.log("Runtime billing ID guard PASS");
}

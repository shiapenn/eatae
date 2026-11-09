/** ## Modification Guide: ratchet guard forbidding hardcoded price IDs, amounts and dollar literals in runtime code outside allowlisted baseline. */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

export const PRICE_LITERAL_REGEX =
  /(?:["'`]\s*(?:price|pri)_(?!data\b|sanity\b)[A-Za-z0-9]+["'`]|\b(?:price|pri)_(?!data\b|sanity\b)[A-Za-z0-9]+\s*:|\b(?:499|999|1999|9900|19900|4\.99|9\.99|19\.99|99\.00|199\.00|95\.88)\b|\$(?:4\.99|9\.99|19\.99|99|199|95\.88)\b)/;

export interface PriceLiteralMatch {
  file: string;
  line: number;
  snippet: string;
}

export const BASELINE_PRICE_LITERALS: readonly { file: string; line: number }[] = [
  { file: "src/types/subscription.ts", line: 70 },
  { file: "src/types/subscription.ts", line: 92 },
  { file: "src/hooks/useMonetizationSettings.ts", line: 149 },
  { file: "src/lib/conflictEngine.ts", line: 57 },
  { file: "src/pages/admin/toolkits/components/OffersAndPricesTab.tsx", line: 83 },
  { file: "src/pages/admin/toolkits/components/OffersAndPricesTab.tsx", line: 292 },
  { file: "src/pages/admin/toolkits/components/OffersAndPricesTab.tsx", line: 524 },
  { file: "src/pages/admin/toolkits/Monetization.tsx", line: 148 },
  { file: "supabase/functions/check-subscription/index.ts", line: 207 },
  { file: "supabase/functions/create-checkout/index.ts", line: 185 },
  { file: "supabase/functions/_shared/payments/fulfillment.ts", line: 239 },
  { file: "supabase/functions/_shared/payments/fulfillment.ts", line: 288 },
  { file: "supabase/functions/_shared/payments/stripe-adapter.ts", line: 46 },
  { file: "supabase/functions/verify-menu-purchase/index.ts", line: 176 },
  { file: "supabase/functions/verify-menu-purchase/index.ts", line: 232 },
] as const;

export function scanPriceLiterals(roots = ["src", "supabase/functions"]): PriceLiteralMatch[] {
  const matches: PriceLiteralMatch[] = [];

  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const child = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (
          entry.name === "__tests__" ||
          entry.name === "fixtures" ||
          entry.name === "seeds" ||
          entry.name === "legal"
        ) {
          continue;
        }
        walk(child);
      } else if (/\.(?:tsx?|jsx?|json)$/.test(child)) {
        if (
          child.includes(".test.") ||
          child.includes(".spec.") ||
          child.includes("data/monetization")
        ) {
          continue;
        }
        const lines = readFileSync(child, "utf8").split("\n");
        lines.forEach((line, idx) => {
          if (PRICE_LITERAL_REGEX.test(line)) {
            matches.push({
              file: child,
              line: idx + 1,
              snippet: line.trim(),
            });
          }
        });
      }
    }
  };

  roots.forEach(walk);
  return matches;
}

export function checkPriceLiterals(): { matches: PriceLiteralMatch[]; baselineCount: number } {
  const matches = scanPriceLiterals();
  const baselineKey = (item: { file: string; line: number }) => `${item.file}:${item.line}`;
  const baselineSet = new Set(BASELINE_PRICE_LITERALS.map(baselineKey));
  const currentSet = new Set(matches.map(baselineKey));

  // Find any new matches not in baseline
  const unexpected = matches.filter((m) => !baselineSet.has(baselineKey(m)));
  if (unexpected.length > 0) {
    const list = unexpected.map((u) => `  ${u.file}:${u.line}: ${u.snippet}`).join("\n");
    throw new Error(
      `Hardcoded price/amount literal violation (${unexpected.length} new matches):\n${list}\nRead prices from catalog or app_settings!`
    );
  }

  // Ratchet shrink check: fail if baseline has items no longer in code
  const stale = BASELINE_PRICE_LITERALS.filter((b) => !currentSet.has(baselineKey(b)));
  if (stale.length > 0) {
    throw new Error(
      `Price literal ratchet stale: ${stale.length} baseline occurrences removed (${stale
        .map(baselineKey)
        .join(", ")}). Update BASELINE_PRICE_LITERALS to ratchet down!`
    );
  }

  return { matches, baselineCount: BASELINE_PRICE_LITERALS.length };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve("scripts/monetization/checkPriceLiterals.ts")
) {
  const start = performance.now();
  const res = checkPriceLiterals();
  const duration = (performance.now() - start).toFixed(2);
  console.log(
    `Price literal guard PASS: ${res.matches.length} baseline matches verified (${duration}ms)`
  );
}

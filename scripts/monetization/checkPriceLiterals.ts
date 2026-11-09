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

export const BASELINE_PRICE_LITERALS: readonly { file: string; snippet: string }[] = [
  { file: "src/types/subscription.ts", snippet: "monthlyPrice: 9.99," },
  { file: "src/types/subscription.ts", snippet: "monthlyPrice: 19.99," },
  {
    file: "src/hooks/useMonetizationSettings.ts",
    snippet: 'const menuPassPriceCents = getNumber("offers.menu_pass.price_cents", 499);',
  },
  { file: "src/lib/conflictEngine.ts", snippet: "return idx === -1 ? 999 : idx;" },
  {
    file: "src/pages/admin/toolkits/components/OffersAndPricesTab.tsx",
    snippet: "const menuPassPriceCents = Number(menuPassPriceSetting?.value ?? 499);",
  },
  {
    file: "src/pages/admin/toolkits/components/OffersAndPricesTab.tsx",
    snippet: 'setSyncPriceDollars("9.99");',
  },
  {
    file: "src/pages/admin/toolkits/components/OffersAndPricesTab.tsx",
    snippet: 'placeholder="e.g. 9.99"',
  },
  {
    file: "src/pages/admin/toolkits/Monetization.tsx",
    snippet:
      '? `$${(Number(index.get("offers.menu_pass.price_cents")?.value ?? 499) / 100).toFixed(2)}`',
  },
  {
    file: "supabase/functions/check-subscription/index.ts",
    snippet: "amount_cents: session.amount_total ?? 499,",
  },
  { file: "supabase/functions/create-checkout/index.ts", snippet: ": 499;" },
  {
    file: "supabase/functions/_shared/payments/fulfillment.ts",
    snippet: "amount_cents: event.data.amountCents ?? 499,",
  },
  {
    file: "supabase/functions/_shared/payments/fulfillment.ts",
    snippet:
      "await tryEmitPurchaseEvent(db, metaUserId, metaMenuId, event.data.amountCents ?? 499);",
  },
  {
    file: "supabase/functions/_shared/payments/stripe-adapter.ts",
    snippet: "const amount = options.amountCents ?? 499;",
  },
  {
    file: "supabase/functions/verify-menu-purchase/index.ts",
    snippet: "amount_cents: session.amount_total ?? 499,",
  },
  {
    file: "supabase/functions/verify-menu-purchase/index.ts",
    snippet: "amount_cents: session.amount_total ?? 499,",
  },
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
  const normalizeSnippet = (s: string) => s.replace(/\s+/g, " ").trim();
  const baselineKey = (item: { file: string; snippet: string }) =>
    `${item.file}:::${normalizeSnippet(item.snippet)}`;

  const baselineCounts = new Map<string, number>();
  for (const b of BASELINE_PRICE_LITERALS) {
    const k = baselineKey(b);
    baselineCounts.set(k, (baselineCounts.get(k) ?? 0) + 1);
  }

  const currentCounts = new Map<string, number>();
  for (const m of matches) {
    const k = baselineKey(m);
    currentCounts.set(k, (currentCounts.get(k) ?? 0) + 1);
  }

  // Find any new matches not in baseline or exceeding baseline count
  const unexpected: PriceLiteralMatch[] = [];
  const runningSeen = new Map<string, number>();
  for (const m of matches) {
    const k = baselineKey(m);
    const seen = (runningSeen.get(k) ?? 0) + 1;
    runningSeen.set(k, seen);
    const allowed = baselineCounts.get(k) ?? 0;
    if (seen > allowed) {
      unexpected.push(m);
    }
  }

  if (unexpected.length > 0) {
    const list = unexpected.map((u) => `  ${u.file}:${u.line}: ${u.snippet}`).join("\n");
    throw new Error(
      `Hardcoded price/amount literal violation (${unexpected.length} new matches):\n${list}\nRead prices from catalog or app_settings!`
    );
  }

  // Ratchet shrink check: fail if baseline has items no longer in code
  const stale: string[] = [];
  for (const [k, count] of baselineCounts.entries()) {
    const current = currentCounts.get(k) ?? 0;
    if (current < count) {
      stale.push(`${k} (expected ${count}, found ${current})`);
    }
  }

  if (stale.length > 0) {
    throw new Error(
      `Price literal ratchet stale: baseline occurrences removed:\n  ${stale.join(
        "\n  "
      )}\nUpdate BASELINE_PRICE_LITERALS to ratchet down!`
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
    `Price literal guard PASS: ${res.baselineCount} baseline matches verified (${duration}ms)`
  );
}

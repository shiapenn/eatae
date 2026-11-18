/**
 * AV1 CI guard: prevents any new or restored non-legacy reader of
 * `subscriptions`, `menu_purchases`, `subscription_refunds`, `stripe_customer_id`,
 * or `stripe_subscription_id` outside the explicit legacy/historical-fallback allowlist.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const LEGACY_TABLE_OR_COL =
  /\.from\(\s*["'`](?:subscriptions|menu_purchases|subscription_refunds)["'`]\s*\)|stripe_customer_id|stripe_subscription_id/;

/** Explicit allowlist of legacy functions/helpers & historical-only fallbacks. */
const ALLOWLIST = new Set([
  // Historical-only fallbacks in active functions (never primary or gating):
  "supabase/functions/get-purchase-receipt/index.ts",
  "supabase/functions/_shared/payments/purchase-management-runtime.ts",
  // Legacy functions/helpers (not part of the new payment pipeline):
  "supabase/functions/check-subscription/index.ts",
  "supabase/functions/resume-subscription/index.ts",
  "supabase/functions/verify-menu-purchase/index.ts",
  "supabase/functions/_shared/payments/fulfillment.ts",
  "supabase/functions/_shared/payments/subscription-refund.ts",
  "supabase/functions/_shared/payments/subscription-resume.ts",
  // Frontend TypeScript interface property `stripe_subscription_id` (populated from `payments.provider_subscription_id`, no DB read):
  "src/lib/subscriptionRefunds.ts",
  "src/hooks/useSubscriptionRefunds.ts",
]);

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "__tests__") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, out);
    } else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.includes(".test.")) {
      out.push(full);
    }
  }
  return out;
}

describe("AV1 legacy payment reader guard", () => {
  it("no non-legacy file reads subscriptions, menu_purchases, subscription_refunds, or stripe_* columns", () => {
    const root = process.cwd();
    const files = [...walk(join(root, "src")), ...walk(join(root, "supabase/functions"))];
    const violations: string[] = [];

    for (const file of files) {
      const rel = relative(root, file).split("\\").join("/");
      if (rel === "src/integrations/supabase/types.ts") continue;
      if (ALLOWLIST.has(rel)) continue;
      const content = readFileSync(file, "utf8");
      if (LEGACY_TABLE_OR_COL.test(content)) {
        violations.push(rel);
      }
    }

    expect(violations).toEqual([]);
  });

  it("zero legacy table reads exist anywhere in src/", () => {
    const root = process.cwd();
    const files = walk(join(root, "src"));
    const tableReads: string[] = [];
    const legacyTableRe =
      /\.from\(\s*["'`](?:subscriptions|menu_purchases|subscription_refunds)["'`]\s*\)/;

    for (const file of files) {
      const rel = relative(root, file).split("\\").join("/");
      const content = readFileSync(file, "utf8");
      if (legacyTableRe.test(content)) {
        tableReads.push(rel);
      }
    }

    expect(tableReads).toEqual([]);
  });
});

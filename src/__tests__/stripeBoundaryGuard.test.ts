/**
 * AX3(d) guard: fails if any file in `supabase/functions/` outside
 * `supabase/functions/_shared/payments/stripe/` references `api.stripe.com`
 * or imports the Stripe SDK (`esm.sh/stripe` or `"stripe"`), except the
 * explicit legacy allowlist retired by PR #68.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const STRIPE_SDK_OR_URL_RE =
  /api\.stripe\.com|from\s+["'](?:https:\/\/esm\.sh\/stripe[^"']*|stripe)["']/;

const LEGACY_PR68_ALLOWLIST = new Set([
  "supabase/functions/_shared/payments/purchase-management-runtime.ts",
  "supabase/functions/_shared/payments/receipt.ts",
  "supabase/functions/_shared/payments/subscription-refund.ts",
  "supabase/functions/_shared/payments/subscription-resume.ts",
  "supabase/functions/check-subscription/index.ts",
  "supabase/functions/customer-portal/index.ts",
  "supabase/functions/request-subscription-refund/index.ts",
  "supabase/functions/resume-subscription/index.ts",
  "supabase/functions/stripe-webhook/index.ts",
  "supabase/functions/sync-stripe-price/index.ts",
  "supabase/functions/verify-menu-purchase/index.ts",
]);

function walkFunctions(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "__tests__" || entry.name === "node_modules") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkFunctions(full, out);
    else if (entry.name.endsWith(".ts")) out.push(full);
  }
  return out;
}

export function findStripeBoundaryViolations(root: string): string[] {
  const fnDir = join(root, "supabase/functions");
  const files = walkFunctions(fnDir);
  const violations: string[] = [];
  for (const file of files) {
    const rel = file
      .slice(root.length + 1)
      .split("\\")
      .join("/");
    if (rel.startsWith("supabase/functions/_shared/payments/stripe/")) continue;
    if (LEGACY_PR68_ALLOWLIST.has(rel)) continue;
    const content = readFileSync(file, "utf8");
    if (STRIPE_SDK_OR_URL_RE.test(content)) {
      violations.push(rel);
    }
  }
  return violations;
}

describe("AX3(d) Stripe SDK & api.stripe.com boundary guard", () => {
  it("no non-legacy Edge Function outside _shared/payments/stripe/ calls api.stripe.com or imports Stripe SDK", () => {
    expect(findStripeBoundaryViolations(process.cwd())).toEqual([]);
  });

  it("negative proof: catches direct api.stripe.com fetch and esm.sh/stripe import", () => {
    expect(
      STRIPE_SDK_OR_URL_RE.test('fetch("https://api.stripe.com/v1/subscriptions/sub_123")')
    ).toBe(true);
    expect(STRIPE_SDK_OR_URL_RE.test('import Stripe from "https://esm.sh/stripe@18.5.0";')).toBe(
      true
    );
  });
});

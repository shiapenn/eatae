/** ## Modification Guide: boundary guard enforcing that Stripe and Paddle SDKs are not imported outside designated adapter folders, with an allowlist ratchet for legacy occurrences. */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

export const STRIPE_LEGACY_ALLOWLIST = new Set([
  "supabase/functions/_shared/payments/purchase-management-runtime.ts",
  "supabase/functions/check-subscription/index.ts",
  "supabase/functions/create-checkout/index.ts",
  "supabase/functions/customer-portal/index.ts",
  "supabase/functions/resume-subscription/index.ts",
  "supabase/functions/verify-menu-purchase/index.ts",
]);

export const PADDLE_LEGACY_ALLOWLIST = new Set<string>([]);

const STRIPE_IMPORT_REGEX =
  /from\s+["'](https:\/\/esm\.sh\/stripe|npm:stripe|stripe)(@[^"']*)?["']/;
const PADDLE_IMPORT_REGEX =
  /from\s+["'](@paddle\/|https:\/\/esm\.sh\/@paddle\/|paddle)(@[^"']*)?["']/;

function isExcludedPath(path: string): boolean {
  return (
    /(?:^|\/)__tests__\//.test(path) ||
    /\.(?:test|spec)\.[tj]sx?$/.test(path) ||
    /(?:^|\/)fixtures\//.test(path)
  );
}

function isAllowedStripeFolder(path: string): boolean {
  return (
    path.startsWith("supabase/functions/_shared/payments/stripe/") ||
    path.startsWith("supabase/functions/_shared/payments/stripe-") ||
    path.startsWith("supabase/functions/stripe-webhook/") ||
    path.startsWith("supabase/functions/sync-stripe-price/")
  );
}

function isAllowedPaddleFolder(path: string): boolean {
  return (
    path.startsWith("supabase/functions/_shared/payments/paddle/") ||
    path.startsWith("supabase/functions/_shared/payments/paddle-") ||
    path.startsWith("supabase/functions/paddle-webhook/")
  );
}

export function checkProviderBoundaries(roots = ["src", "supabase/functions"]): {
  stripeImports: string[];
  paddleImports: string[];
} {
  const stripeFound = new Set<string>();
  const paddleFound = new Set<string>();
  const newStripeViolations: string[] = [];
  const newPaddleViolations: string[] = [];

  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const child = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(child);
      } else if (/\.(?:tsx?|jsx?)$/.test(child)) {
        if (isExcludedPath(child)) continue;
        const content = readFileSync(child, "utf8");

        // Check Stripe
        if (STRIPE_IMPORT_REGEX.test(content)) {
          if (!isAllowedStripeFolder(child)) {
            if (STRIPE_LEGACY_ALLOWLIST.has(child)) {
              stripeFound.add(child);
            } else {
              newStripeViolations.push(child);
            }
          }
        }

        // Check Paddle
        if (PADDLE_IMPORT_REGEX.test(content)) {
          if (!isAllowedPaddleFolder(child)) {
            if (PADDLE_LEGACY_ALLOWLIST.has(child)) {
              paddleFound.add(child);
            } else {
              newPaddleViolations.push(child);
            }
          }
        }
      }
    }
  };

  roots.forEach(walk);

  if (newStripeViolations.length > 0) {
    throw new Error(
      `Forbidden Stripe SDK import outside adapter folder: ${newStripeViolations.join(", ")}`
    );
  }

  if (newPaddleViolations.length > 0) {
    throw new Error(
      `Forbidden Paddle SDK import outside adapter folder: ${newPaddleViolations.join(", ")}`
    );
  }

  // Ratchet shrink check: fail if an allowlisted file dropped the import without updating allowlist
  const staleStripe = Array.from(STRIPE_LEGACY_ALLOWLIST).filter((f) => !stripeFound.has(f));
  if (staleStripe.length > 0) {
    throw new Error(
      `Stripe allowlist ratchet stale: files no longer import Stripe SDK (${staleStripe.join(", ")}). Remove them from STRIPE_LEGACY_ALLOWLIST!`
    );
  }

  const stalePaddle = Array.from(PADDLE_LEGACY_ALLOWLIST).filter((f) => !paddleFound.has(f));
  if (stalePaddle.length > 0) {
    throw new Error(
      `Paddle allowlist ratchet stale: files no longer import Paddle SDK (${stalePaddle.join(", ")}). Remove them from PADDLE_LEGACY_ALLOWLIST!`
    );
  }

  return {
    stripeImports: Array.from(stripeFound),
    paddleImports: Array.from(paddleFound),
  };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve("scripts/monetization/checkProviderBoundaries.ts")
) {
  const start = performance.now();
  const res = checkProviderBoundaries();
  const duration = (performance.now() - start).toFixed(2);
  console.log(
    `Provider boundary guard PASS: ${res.stripeImports.length} Stripe allowlisted, ${res.paddleImports.length} Paddle allowlisted (${duration}ms)`
  );
}

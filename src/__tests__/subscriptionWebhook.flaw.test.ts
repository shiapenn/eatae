/**
 * Phase 0 characterization test — the downgrade flaw (plan §1 problem 3).
 *
 * Root cause: there is no Stripe webhook, so `subscriptions` is only
 * refreshed when a user's browser runs `check-subscription`. A canceled or
 * past-due subscriber keeps paid access until they next log in.
 *
 * This test uses `it.fails`: it documents the flaw without breaking the
 * suite today, and starts failing (as "expected to fail but passed") once
 * Phase 4 lands the webhook — at which point it should be replaced by real
 * webhook replay tests.
 */

import { existsSync } from "node:fs";
import { describe, it, expect } from "vitest";

describe("subscription state sync (downgrade flaw resolved in Phase 4)", () => {
  it("has a server-side stripe-webhook function keeping subscriptions current", () => {
    expect(existsSync("supabase/functions/stripe-webhook/index.ts")).toBe(true);
  });
});

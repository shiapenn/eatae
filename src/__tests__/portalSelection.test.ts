/** ## Modification Guide: operator values only, invalid tier/cycle never creates a portal flow. */
import { describe, expect, it } from "vitest";
import { parseBillingSettings } from "../../supabase/functions/_shared/payments/billing-settings";
import { portalTargetPrice } from "../../supabase/functions/_shared/payments/portal-selection";
describe("settings-only portal selection", () => {
  const rows: Record<string, unknown> = {};
  for (const [n, tier] of ["home_chef", "pro_host"].entries())
    for (const [i, cycle] of ["monthly", "annual"].entries()) {
      rows[`subscription.${tier}.${cycle}_price_id`] = `price_Portal${n}${i}`;
      rows[`subscription.${tier}.${cycle}_product_id`] = `prod_Portal${n}`;
    }
  it("resolves selected tier/cycle through settings", () =>
    expect(portalTargetPrice(parseBillingSettings(rows), "pro_host", "annual")).toBe(
      "price_Portal11"
    ));
  it("rejects a client price passed as plan selection", () =>
    expect(() => portalTargetPrice(parseBillingSettings(rows), "price_Attacker", "annual")).toThrow(
      "invalid_plan_selection"
    ));
  it("missing settings fails closed", () =>
    expect(() => parseBillingSettings({})).toThrow("stripe_settings_unavailable"));
});

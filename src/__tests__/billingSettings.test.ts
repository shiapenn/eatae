/** ## Modification Guide: settings-only billing tests, all identifiers synthetic; never Stripe or live writes. */
import { describe, expect, it, vi } from "vitest";
import {
  loadBillingSettings,
  parseBillingSettings,
} from "../../supabase/functions/_shared/payments/billing-settings";
function fixture() {
  const rows: Record<string, unknown> = {};
  for (const [index, tier] of ["home_chef", "pro_host"].entries()) {
    for (const [cycleIndex, cycle] of ["monthly", "annual"].entries()) {
      rows[`subscription.${tier}.${cycle}_price_id`] = `price_Test${index}${cycleIndex}`;
      rows[`subscription.${tier}.${cycle}_product_id`] = `prod_Test${index}`;
    }
  }
  return rows;
}
describe("settings-only Stripe billing", () => {
  it("uses operator settings for every tier and cycle and reverse lookup", () => {
    const config = parseBillingSettings(fixture());
    expect(config.tiers.home_chef.monthly.priceId).toBe("price_Test00");
    expect(config.tiers.home_chef.annual.priceId).toBe("price_Test01");
    expect(config.tiers.pro_host.monthly.priceId).toBe("price_Test10");
    expect(config.tiers.pro_host.annual.priceId).toBe("price_Test11");
    expect(config.prices.get("price_Test11")).toEqual({ tier: "pro_host", billingCycle: "annual" });
    expect(config.products.get("prod_Test1")).toBe("pro_host");
  });
  it("operator ID edits immediately replace mapping, with no code fallback", () => {
    const rows = fixture();
    rows["subscription.home_chef.monthly_price_id"] = "price_Changed";
    const config = parseBillingSettings(rows);
    expect(config.tiers.home_chef.monthly.priceId).toBe("price_Changed");
    expect(config.prices.has("price_Test00")).toBe(false);
  });
  it("fails closed if any required identifier is missing", () => {
    const rows = fixture();
    delete rows["subscription.home_chef.annual_price_id"];
    expect(() => parseBillingSettings(rows)).toThrow("stripe_settings_unavailable");
  });
  it("fails closed on malformed or colliding identifier settings", () => {
    const malformed = fixture();
    malformed["subscription.home_chef.monthly_price_id"] = "";
    expect(() => parseBillingSettings(malformed)).toThrow("stripe_settings_unavailable");
    const conflict = fixture();
    conflict["subscription.pro_host.monthly_price_id"] = "price_Test00";
    expect(() => parseBillingSettings(conflict)).toThrow("stripe_settings_conflict");
  });
  it("database failures never use legacy constant IDs", async () => {
    await expect(
      loadBillingSettings({ rpc: vi.fn(async () => ({ data: fixture(), error: "unavailable" })) })
    ).rejects.toThrow("stripe_settings_unavailable");
  });
  it("loads through the service-only RPC", async () => {
    const rpc = vi.fn(async () => ({ data: fixture(), error: null }));
    expect((await loadBillingSettings({ rpc })).tiers.pro_host.annual.productId).toBe("prod_Test1");
    expect(rpc).toHaveBeenCalledExactlyOnceWith("get_stripe_billing_config");
  });
});

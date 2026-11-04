import { describe, expect, it } from "vitest";
import { getTierConfig } from "@/types/subscription";
import launchDefaults from "@/data/monetization/launch-defaults.json";

describe("plan prices (Nov 4, 2026)", () => {
  it("Home Chef is $9.99 monthly and $99 annual", () => {
    expect(getTierConfig("home_chef").monthlyPrice).toBe(9.99);
    expect(getTierConfig("home_chef").annualPrice).toBe(99);
  });
  it("Pro Host is $19.99 monthly and $199 annual", () => {
    expect(getTierConfig("pro_host").monthlyPrice).toBe(19.99);
    expect(getTierConfig("pro_host").annualPrice).toBe(199);
  });
  it("Menu Pass default is $4.99", () => {
    expect(launchDefaults["offers.menu_pass.price_cents"].value).toBe(499);
  });
});

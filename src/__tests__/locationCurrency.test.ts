import { describe, it, expect } from "vitest";
import { isSupportedCurrency } from "@/lib/locationCurrency";

describe("isSupportedCurrency", () => {
  it("accepts known currency codes", () => {
    expect(isSupportedCurrency("USD")).toBe(true);
    expect(isSupportedCurrency("EUR")).toBe(true);
  });

  it("rejects unknown or malformed codes", () => {
    expect(isSupportedCurrency("XXX")).toBe(false);
    expect(isSupportedCurrency("usd")).toBe(false);
    expect(isSupportedCurrency("")).toBe(false);
    expect(isSupportedCurrency("US")).toBe(false);
  });
});

/** ## Modification Guide: guard actual runtime IDs, not schema keys or prefix validators. */
import { describe, expect, it } from "vitest";
import { billingIdViolations, scanBillingIds } from "../../scripts/monetization/checkBillingIds";
describe("runtime billing identifiers", () => {
  it("rejects concrete prices and products outside test fixtures", () => {
    expect(
      billingIdViolations([
        { path: "src/config.ts", source: '"price_Concrete12345"' },
        { path: "supabase/functions/a.ts", source: '"prod_Concrete12345"' },
        { path: "src/short.ts", source: '"price_X"' },
      ])
    ).toEqual(["src/config.ts", "supabase/functions/a.ts", "src/short.ts"]);
    expect(
      billingIdViolations([
        { path: "src/__tests__/fixtures/test.json", source: '"price_Concrete12345"' },
      ])
    ).toEqual([]);
  });
  it("permits settings keys and format validators without IDs", () => {
    expect(
      billingIdViolations([
        {
          path: "src/settings.ts",
          source: '"monthly_price_id"; /^price_[A-Za-z0-9]+$/; price_data: {}; "price_sanity"',
        },
      ])
    ).toEqual([]);
  });
  it("current runtime tree has no literal billing IDs", () =>
    expect(() => scanBillingIds()).not.toThrow());
});

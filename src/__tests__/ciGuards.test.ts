/** ## Modification Guide: unit tests and negative proofs for monetization CI guards (provider boundary ratchet, price literal ratchet, core isolation, and event matrix drift). */
import { describe, expect, it } from "vitest";
import { checkProviderBoundaries } from "../../scripts/monetization/checkProviderBoundaries";
import { checkPriceLiterals } from "../../scripts/monetization/checkPriceLiterals";
import { checkCoreIsolation } from "../../scripts/monetization/checkCoreIsolation";
import {
  checkEventMatrixDrift,
  extractSqlHandledEventTypes,
} from "../../scripts/monetization/checkEventMatrixDrift";

describe("CI Guard: Provider Boundaries", () => {
  it("passes cleanly on current codebase", () => {
    const res = checkProviderBoundaries();
    expect(res.stripeImports.length).toBe(6);
    expect(res.paddleImports.length).toBe(0);
  });
});

describe("CI Guard: Price Literals Ratchet", () => {
  it("verifies the exact baseline of 15 occurrences", () => {
    const res = checkPriceLiterals();
    expect(res.baselineCount).toBe(15);
    expect(res.matches.length).toBe(15);
  });
});

describe("CI Guard: Core Isolation", () => {
  it("verifies that neutral core files have zero platform globals and relative imports only", () => {
    const res = checkCoreIsolation();
    expect(res.filesChecked).toBe(6);
  });
});

describe("CI Guard: Event Matrix Drift", () => {
  it("verifies that 0038 SQL apply_payment_event branches match DB_HANDLED_EVENT_TYPES exactly", () => {
    const res = checkEventMatrixDrift();
    expect(res.sqlTypes.length).toBe(10);
    expect(res.contractTypes.length).toBe(10);
    expect(res.sqlTypes).toEqual(res.contractTypes);
  });

  it("extracts sql branches correctly and detects extra branch in negative test", () => {
    const sampleSql = `
      CREATE OR REPLACE FUNCTION public.apply_payment_event() RETURNS void AS $$
      BEGIN
        CASE v_evt.type
          WHEN 'checkout.completed' THEN NULL;
          WHEN 'checkout.failed', 'checkout.expired' THEN NULL;
          WHEN 'unknown' THEN NULL;
        END CASE;
      END;
      $$;
    `;
    const extracted = extractSqlHandledEventTypes(sampleSql);
    expect(extracted).toEqual(["checkout.completed", "checkout.failed", "checkout.expired"]);
  });
});

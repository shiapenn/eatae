/** ## Modification Guide: opt-in real deployed RPC checks, rollback-only; ordinary CI never mutates hosted data. */
import { describe, it, expect } from "vitest";
import { verifyPhase3Safeguards } from "../../scripts/monetization/phase3Safeguards";
describe.skipIf(process.env.EATAE_VERIFY_PHASE3_DB !== "1")("deployed Phase 3 safeguards", () => {
  it("preserves failed quota, expiry tombstones and configured clone caps", async () => {
    const results = await verifyPhase3Safeguards();
    expect(results).toHaveLength(5);
    expect(results.every((result) => result.startsWith("PASS"))).toBe(true);
  }, 60000);
});

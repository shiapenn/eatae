/** ## Modification Guide: live rollback-only RPC checks; enabled when managed test connection is available. */
import { describe, it, expect } from "vitest";
import { verifySafeguards } from "../../scripts/monetization/safeguards";
import { isEditConflict } from "@/lib/monetization/conflicts";

it("recognizes a non-retryable edit conflict, not a service failure", () => {
  expect(isEditConflict({ code: "PT409" })).toBe(true);
  expect(isEditConflict({ code: "503" })).toBe(false);
});
describe.skipIf(!process.env.PGHOST || !process.env.PGPASSWORD)("live Phase 1 database safeguards", () => {
  it("rejects conflicts, invalid edits and non-admin writes; audits and restores all four types", async () => {
    const results = await verifySafeguards();
    expect(results).toHaveLength(6);
    expect(results[5]).toContain("6 PASS");
  }, 60000);
});
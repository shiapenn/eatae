/** ## Modification Guide: live rollback-only RPC checks; enabled when managed test connection is available. */
import { beforeAll, describe, it, expect } from "vitest";
import { verifySafeguards } from "../../scripts/monetization/safeguards";
import { isEditConflict } from "@/lib/monetization/conflicts";

it("recognizes a non-retryable edit conflict, not a service failure", () => {
  expect(isEditConflict({ code: "PT409" })).toBe(true);
  expect(isEditConflict({ code: "503" })).toBe(false);
});
describe.skipIf(process.env.EATAE_VERIFY_LIVE_SETTINGS !== "1")(
  "live Phase 1 database safeguards",
  () => {
    let results: string[] = [];
    beforeAll(async () => {
      results = await verifySafeguards();
    }, 60000);
    for (const [i, rule] of [
      "Version conflict",
      "Cross-field and subscriber guards",
      "Value validation",
      "Audit-only toggles",
      "Typed rollback",
      "Non-admin writes",
    ].entries()) {
      it(rule, () => expect(results[i]).toContain(`${i + 1} PASS`));
    }
  }
);

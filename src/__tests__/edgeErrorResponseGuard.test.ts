/**
 * Unit tests and negative proofs for scripts/checkEdgeErrorResponses.ts (SEC-003 & SEC-021).
 */
import { describe, expect, it } from "vitest";
import {
  scanDeleteAccountEntrypoint,
  scanEdgeErrorResponses,
  scanFileForRawCatchErrorResponses,
} from "../../scripts/checkEdgeErrorResponses";

describe("CI Guard: Edge error responses & atomic delete-account", () => {
  it("passes cleanly on current supabase/functions codebase", () => {
    const res = scanEdgeErrorResponses();
    expect(res.filesChecked).toBeGreaterThan(50);
    expect(res.violations).toEqual([]);
  });

  it("negative proof: flags catch block returning error.message directly in HTTP 500 JSON", () => {
    const bad = `
      try {
        await doWork();
      } catch (error) {
        return json({ error: error instanceof Error ? error.message : "Unknown error" }, 500);
      }
    `;
    const violations = scanFileForRawCatchErrorResponses("supabase/functions/bad/handler.ts", bad);
    expect(violations).toHaveLength(1);
    expect(violations[0].rule).toBe("raw_error_message_in_response");
  });

  it("negative proof: flags catch block returning aliased error.message variable in HTTP 500 JSON", () => {
    const bad = `
      try {
        await doWork();
      } catch (err: unknown) {
        const errorMessage = err instanceof Error ? err.message : "Internal server error";
        return json({ error: errorMessage }, 500);
      }
    `;
    const violations = scanFileForRawCatchErrorResponses("supabase/functions/bad/handler.ts", bad);
    expect(violations).toHaveLength(1);
    expect(violations[0].rule).toBe("raw_error_message_in_response");
  });

  it("allows catch blocks that log error.message server-side and return opaque code + reference", () => {
    const good = `
      try {
        await doWork();
      } catch (error) {
        console.error(error instanceof Error ? error.message : String(error));
        const reference = failureReference("example_failed", error);
        return json({ code: "internal_error", reference }, 500);
      }
    `;
    const violations = scanFileForRawCatchErrorResponses(
      "supabase/functions/good/handler.ts",
      good
    );
    expect(violations).toEqual([]);
  });

  it("negative proof: flags non-atomic piecemeal deletes in delete-account/index.ts", () => {
    const badIndex = `
      deleteMenus: async (userId) => await getAdmin().from("saved_menus").delete().eq("user_id", userId),
      deleteRefundRecords: async (userId) => await getAdmin().rpc("delete_refund_records_for", { p_user: userId }),
    `;
    const violations = scanDeleteAccountEntrypoint(
      "supabase/functions/delete-account/index.ts",
      badIndex
    );
    expect(violations.length).toBeGreaterThanOrEqual(3);
    expect(violations.every((v) => v.rule === "non_atomic_delete_account")).toBe(true);
  });
});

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

  it("negative proof: flags Response.json, destructured message, temporary Response vars, and template-literal deletes", () => {
    const responseJsonBad = `
      try {
        await doWork();
      } catch (e) {
        return Response.json({ error: e.message }, { status: 500 });
      }
    `;
    expect(scanFileForRawCatchErrorResponses("bad1.ts", responseJsonBad)).toHaveLength(1);

    const destructuredBad = `
      try {
        await doWork();
      } catch (e) {
        const { message } = e;
        return json({ error: message }, 500);
      }
    `;
    expect(scanFileForRawCatchErrorResponses("bad2.ts", destructuredBad)).toHaveLength(1);

    const tempResponseBad = `
      try {
        await doWork();
      } catch (e) {
        const r = new Response(JSON.stringify({ error: e.message }), { status: 500 });
        return r;
      }
    `;
    expect(scanFileForRawCatchErrorResponses("bad3.ts", tempResponseBad)).toHaveLength(1);

    const staticKeyGood = `
      try {
        await doWork();
      } catch (e) {
        const { message } = e;
        console.error(message);
        return json({ message: "Cleanup failed" }, 500);
      }
    `;
    expect(scanFileForRawCatchErrorResponses("good-static-key.ts", staticKeyGood)).toEqual([]);

    const templateDeleteBad = `
      await getAdmin().rpc(\`delete_account_data_for\`, { p_user_id: userId });
      await getAdmin().from(\`saved_menus\`).delete().eq("user_id", userId);
    `;
    const templateViolations = scanDeleteAccountEntrypoint(
      "supabase/functions/delete-account/index.ts",
      templateDeleteBad
    );
    expect(templateViolations).toHaveLength(1);
    expect(templateViolations[0].rule).toBe("non_atomic_delete_account");
  });
});

/**
 * ## Modification Guide
 * - Exercise the edge quota helper directly; no live quota is spent here.
 * - Limits are owned by the database; these fixtures check allowance vs failure.
 */
import { describe, expect, it, vi } from "vitest";
import {
  consumeMenuQuota,
  MenuQuotaCheckError,
} from "../../supabase/functions/generate-menu/quota";

const verifiedUserId = "1fedf302-aaaa-4aaa-8aaa-000000000001";

describe("menu generation quota", () => {
  it("uses the service-only quota function with the verified user id", async () => {
    const result = { allowed: true, used: 1, quota: 5, tier: "free" };
    const rpc = vi.fn().mockResolvedValue({ data: [result], error: null });

    await expect(consumeMenuQuota({ rpc }, verifiedUserId)).resolves.toEqual(result);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("consume_usage_quota_for", {
      p_kind: "menu",
      p_user: verifiedUserId,
    });
  });

  it("preserves a genuine exhausted quota result", async () => {
    const result = { allowed: false, used: 5, quota: 5, tier: "free" };
    const rpc = vi.fn().mockResolvedValue({ data: [result], error: null });
    await expect(consumeMenuQuota({ rpc }, verifiedUserId)).resolves.toEqual(result);
  });

  it("does not report a permission failure as quota exhaustion", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { message: "permission denied for function consume_usage_quota_for" },
    });
    await expect(consumeMenuQuota({ rpc }, verifiedUserId)).rejects.toBeInstanceOf(
      MenuQuotaCheckError
    );
  });

  it.each([
    null,
    [],
    [{ allowed: false }],
    [{ allowed: "false", used: 5, quota: 5, tier: "free" }],
  ])("rejects a missing or malformed quota result (%j)", async (data) => {
    const rpc = vi.fn().mockResolvedValue({ data, error: null });
    await expect(consumeMenuQuota({ rpc }, verifiedUserId)).rejects.toBeInstanceOf(
      MenuQuotaCheckError
    );
  });

  it("never consumes quota without a verified user", async () => {
    const rpc = vi.fn();
    await expect(consumeMenuQuota({ rpc }, "")).rejects.toBeInstanceOf(MenuQuotaCheckError);
    expect(rpc).not.toHaveBeenCalled();
  });
});

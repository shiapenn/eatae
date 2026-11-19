/** ## Modification Guide: test the production single-request adapter, with synthetic transport. */
import { describe, expect, it, vi } from "vitest";
import { retrieveReceipt } from "../../supabase/functions/_shared/payments/stripe/receipt";
describe("receipt transport", () => {
  it("retrieves once with nested charge expansion and logs duration", async () => {
    const retrieve = vi.fn(async () => ({
      payment_intent: { latest_charge: { receipt_url: "https://pay.stripe.com/receipts/fixture" } },
    }));
    const log = vi.fn();
    const now = vi.fn().mockReturnValueOnce(10).mockReturnValueOnce(45);
    expect(await retrieveReceipt({ retrieve }, "synthetic", log, now)).toBe(
      "https://pay.stripe.com/receipts/fixture"
    );
    expect(retrieve).toHaveBeenCalledExactlyOnceWith("synthetic", {
      expand: ["payment_intent.latest_charge"],
    });
    expect(log).toHaveBeenCalledExactlyOnceWith({
      v: "phase10-v3",
      duration_ms: 35,
      outcome: "available",
    });
  });
  it("transport failure logs once without retry", async () => {
    const retrieve = vi.fn(async () => {
      throw new Error("offline");
    });
    const log = vi.fn();
    await expect(retrieveReceipt({ retrieve }, "synthetic", log)).rejects.toThrow("offline");
    expect(retrieve).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(expect.objectContaining({ outcome: "failed" }));
  });
});

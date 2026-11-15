import { describe, it, expect } from "vitest";
import { normalizeCheckoutPresentation } from "@/hooks/useCheckout";

describe("normalizeCheckoutPresentation", () => {
  it("handles redirect presentation", () => {
    expect(
      normalizeCheckoutPresentation(
        { type: "redirect", url: "https://checkout.stripe.com/c/1" },
        "pay-1"
      )
    ).toEqual({
      type: "redirect",
      url: "https://checkout.stripe.com/c/1",
    });
  });

  it("handles overlay presentation", () => {
    expect(
      normalizeCheckoutPresentation(
        { type: "overlay", provider: "paddle", sessionId: "txn_1", clientToken: "ct_1" },
        "pay-2"
      )
    ).toEqual({
      type: "overlay",
      provider: "paddle",
      sessionId: "txn_1",
      clientToken: "ct_1",
    });
  });

  it("handles qr_code presentation", () => {
    expect(
      normalizeCheckoutPresentation(
        {
          type: "qr_code",
          qrDataUrl: "data:image/png;base64,abc",
          expiresAt: "2026-11-15T10:00:00Z",
        },
        "pay-3"
      )
    ).toEqual({
      type: "qr_code",
      qrDataUrl: "data:image/png;base64,abc",
      expiresAt: "2026-11-15T10:00:00Z",
      paymentId: "pay-3",
    });
  });

  it("returns null on invalid or unsupported presentation", () => {
    expect(normalizeCheckoutPresentation({ type: "unknown" }, "pay-4")).toBeNull();
    expect(normalizeCheckoutPresentation(null, "pay-4")).toBeNull();
  });
});

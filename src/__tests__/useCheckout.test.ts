import { describe, it, expect } from "vitest";
import {
  normalizeCheckoutPresentation,
  isSafeCheckoutRedirectUrl,
  resolveCheckoutRedirectUrl,
} from "@/hooks/useCheckout";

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

  it("rejects non-https or untrusted redirect hosts (no open redirect)", () => {
    expect(isSafeCheckoutRedirectUrl("http://checkout.stripe.com/c/1")).toBe(false);
    expect(isSafeCheckoutRedirectUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeCheckoutRedirectUrl("https://evil.example/phish")).toBe(false);
    expect(isSafeCheckoutRedirectUrl("https://evil.example/checkout/paddle?_ptxn=txn_01abc")).toBe(
      false
    );
    expect(isSafeCheckoutRedirectUrl("https://eatae.xyz/other?_ptxn=txn_01abc")).toBe(false);
    expect(
      normalizeCheckoutPresentation({ type: "redirect", url: "https://evil.example/phish" }, "p-x")
    ).toBeNull();
  });

  it("allows https://eatae.xyz/checkout/paddle redirect URLs for Paddle overlay checkout", () => {
    const paddleUrl = "https://eatae.xyz/checkout/paddle?_ptxn=txn_01sandbox123";
    expect(isSafeCheckoutRedirectUrl(paddleUrl)).toBe(true);
    expect(
      resolveCheckoutRedirectUrl({
        paymentId: "pay-paddle-1",
        presentation: { type: "redirect", url: paddleUrl },
      })
    ).toBe(paddleUrl);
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

  it("resolveCheckoutRedirectUrl extracts safe redirect URL from { paymentId, presentation }", () => {
    expect(
      resolveCheckoutRedirectUrl({
        paymentId: "pay-5",
        presentation: { type: "redirect", url: "https://checkout.stripe.com/c/pay/cs_123" },
      })
    ).toBe("https://checkout.stripe.com/c/pay/cs_123");
  });

  it("resolveCheckoutRedirectUrl rejects legacy url-only shape and unsafe redirect hosts", () => {
    expect(
      resolveCheckoutRedirectUrl({ url: "https://checkout.stripe.com/c/pay/cs_legacy" })
    ).toBeNull();
    expect(
      resolveCheckoutRedirectUrl({
        paymentId: "pay-6",
        presentation: { type: "redirect", url: "https://evil.example/phish" },
      })
    ).toBeNull();
    expect(
      resolveCheckoutRedirectUrl({
        paymentId: "pay-7",
        presentation: { type: "overlay", provider: "paddle", sessionId: "txn_1" },
      })
    ).toBeNull();
  });
});

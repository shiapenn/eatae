import { describe, expect, it } from "vitest";
import { billingErrorMessage } from "@/lib/billingError";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";

describe("PR3: Paddle subscriber graceful manage message", () => {
  it("translates 409 paddle_manage_via_provider in en and zh without raw errors or invented URLs", async () => {
    const fnError = {
      context: new Response(
        JSON.stringify({ code: "paddle_manage_via_provider", provider: "paddle" }),
        { status: 409, headers: { "Content-Type": "application/json" } }
      ),
    };

    const enMsg = await billingErrorMessage(
      fnError,
      null,
      en.billing.errors,
      en.checkoutReturn.reference
    );
    expect(enMsg).toContain(en.billing.errors.paddle_manage_via_provider);
    expect(enMsg).toContain("Paddle");
    expect(enMsg).toContain("info@eatae.xyz");
    expect(enMsg).not.toMatch(/https?:\/\//);

    const fnErrorZh = {
      context: new Response(
        JSON.stringify({ code: "paddle_manage_via_provider", provider: "paddle" }),
        { status: 409, headers: { "Content-Type": "application/json" } }
      ),
    };
    const zhMsg = await billingErrorMessage(
      fnErrorZh,
      null,
      zh.billing.errors,
      zh.checkoutReturn.reference
    );
    expect(zhMsg).toContain(zh.billing.errors.paddle_manage_via_provider);
    expect(zhMsg).toContain("Paddle");
    expect(zhMsg).toContain("info@eatae.xyz");
    expect(zhMsg).not.toMatch(/https?:\/\//);
  });
});

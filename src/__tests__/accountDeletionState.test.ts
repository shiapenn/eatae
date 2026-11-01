import { describe, expect, it } from "vitest";
import { decideAccountDeletion } from "@/lib/accountDeletionState";
import { fillCopy } from "@/lib/localeFormat";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";

const END = "2026-12-01T06:55:49Z";
const canceled = {
  tier: "home_chef",
  status: "active",
  cancel_at_period_end: true,
  current_period_end: END,
};

describe("account deletion gate", () => {
  it("blocks a canceled subscription until the paid period ends", () => {
    const d = decideAccountDeletion(canceled, new Date("2026-11-01T00:00:00Z"));
    expect(d).toEqual({ enabled: false, block: "canceled", endsAt: "2026-12-01T06:55:49.000Z" });
  });

  it("allows deletion once the paid period has ended", () => {
    expect(decideAccountDeletion(canceled, new Date("2026-12-01T06:55:50Z")).enabled).toBe(true);
  });

  it("blocks a renewing subscription", () => {
    const d = decideAccountDeletion({ ...canceled, cancel_at_period_end: false });
    expect(d.block).toBe("active");
  });

  it("allows free accounts and missing rows", () => {
    expect(decideAccountDeletion({ tier: "free" }).enabled).toBe(true);
    expect(decideAccountDeletion(null).enabled).toBe(true);
  });

  it("fills the {endDate} placeholder in both languages", () => {
    for (const locale of [en, zh]) {
      const text = fillCopy(locale.deleteAccount.stateCanceledMessage, { endDate: "X-DATE" });
      expect(text).toContain("X-DATE");
      expect(text).not.toContain("{endDate}");
    }
  });
});

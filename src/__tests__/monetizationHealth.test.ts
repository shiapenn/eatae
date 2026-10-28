import { describe, it, expect } from "vitest";
import { runHealthDiagnostics, validatePlaceholders } from "@/lib/monetization/health";
import seeds from "@/data/monetization/phase1-seeds.json";
import type { Setting } from "@/lib/monetization/settings";

describe("Monetization Health Diagnostics", () => {
  it("passes all checks on default checked-in seeds", () => {
    const results = runHealthDiagnostics(seeds.settings as unknown as Setting[]);
    const errors = results.filter((r) => r.status === "error");
    expect(errors).toHaveLength(0);
    expect(results.every((r) => r.status === "pass")).toBe(true);
  });

  it("detects when both offers are disabled", () => {
    const testSettings = structuredClone(seeds.settings) as unknown as Setting[];
    const pass = testSettings.find((s) => s.key === "offers.menu_pass.enabled");
    const sub = testSettings.find((s) => s.key === "offers.subscription.enabled");
    if (pass) pass.value = false;
    if (sub) sub.value = false;

    const results = runHealthDiagnostics(testSettings);
    const offerCheck = results.find((r) => r.id === "offers_active");
    expect(offerCheck?.status).toBe("error");
  });

  it("warns when subscription offer is paused", () => {
    const testSettings = structuredClone(seeds.settings) as unknown as Setting[];
    const sub = testSettings.find((s) => s.key === "offers.subscription.enabled");
    if (sub) sub.value = false;

    const results = runHealthDiagnostics(testSettings);
    const offerCheck = results.find((r) => r.id === "offers_active");
    expect(offerCheck?.status).toBe("warning");
  });

  it("detects missing translation or invalid placeholder", () => {
    const testSettings = structuredClone(seeds.settings) as unknown as Setting[];
    const copy = testSettings.find((s) => s.key === "copy.trigger.menu_generation_limit.title");
    if (copy) {
      (copy.value as { en: string; zh: string }).zh = "";
    }

    const results = runHealthDiagnostics(testSettings);
    const transCheck = results.find((r) => r.id === "missing_translations");
    expect(transCheck?.status).toBe("error");
  });

  it("validates placeholder syntax strictly", () => {
    expect(validatePlaceholders("Hello {limit} times", ["limit"]).valid).toBe(true);
    expect(validatePlaceholders("Hello {unregistered}", ["limit"]).valid).toBe(false);
    expect(validatePlaceholders("Unbalanced {limit", ["limit"]).valid).toBe(false);
    expect(validatePlaceholders("Unbalanced limit}", ["limit"]).valid).toBe(false);
  });

  it("detects non-monotonic quotas or non-zero free PDF quota", () => {
    const testSettings = structuredClone(seeds.settings) as unknown as Setting[];
    const freePdf = testSettings.find((s) => s.key === "limits.free.weekly_pdfs");
    if (freePdf) freePdf.value = 2;

    const results = runHealthDiagnostics(testSettings);
    const quotaCheck = results.find((r) => r.id === "quota_consistency");
    expect(quotaCheck?.status).toBe("error");
    expect(quotaCheck?.details).toContain("Free tier PDF limit must be 0");
  });
});

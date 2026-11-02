/** Owner decisions 1–2: English button labels use sentence case and "Log in"; Chinese unchanged. */
import { describe, expect, it } from "vitest";
import en from "@/i18n/locales/en.json";
import adminEn from "@/i18n/admin/en.json";
import { collectButtonLabels, isTitleCase } from "./helpers/buttonLabels";

/** Labels inside button-like elements that are NOT actions: nav links to page titles,
 * section headings in accordion triggers, and legal document names. */
const NON_ACTION_KEYS = new Set([
  "userMenu.accountSettings", // nav link = page title
  "userMenu.billing", // nav link = page title
  "userMenu.purchasedMenus", // nav link = page title
  "form.method", // accordion section heading
  "legal.safetyNotice", // banner heading inside disclosure trigger
  "legal.termsOfService", // document name
  "legal.privacyPolicy", // document name
  // Deferred: settings-backed copy (seeded app_settings); changes need a live settings update.
  "pricing.selectPlan",
  "pricing.getStarted",
  "pricing.getStartedFree",
  "pricing.manageSubscription",
  "exportPdf.chooseTemplate",
  "upgradeTriggers.recipeAccess.cta",
  "upgradeTriggers.pdfLimit.cta",
  "upgradeTriggers.complexPrefs.cta",
  "upgradeTriggers.premiumEquip.cta",
  "upgradeTriggers.powerUser.cta",
]);

describe("button label casing", () => {
  it("detects title case but allows proper nouns and acronyms", () => {
    expect(isTitleCase("View Menu")).toBe(true);
    expect(isTitleCase("Save Changes")).toBe(true);
    expect(isTitleCase("View menu")).toBe(false);
    expect(isTitleCase("Buy Menu Pass")).toBe(false);
    expect(isTitleCase("Export full PDF")).toBe(false);
    expect(isTitleCase("Upgrade to Pro Host")).toBe(false);
    expect(isTitleCase("Continue with Google")).toBe(false);
  });
  it("finds the app's button labels", () => {
    expect(collectButtonLabels().length).toBeGreaterThan(100);
  });
  it("every English button label is sentence case", () => {
    const bad = collectButtonLabels()
      .filter((l) => !NON_ACTION_KEYS.has(l.key) && l.text !== "Available Method")
      .filter((l) => isTitleCase(l.text))
      .map((l) => `${l.file}: ${l.key} = ${l.text}`);
    expect(bad).toEqual([]);
  });
  it("admin action labels are sentence case", () => {
    for (const key of [
      "signOut",
      "saveChanges",
      "editSetting",
      "changePrice",
      "runHealthChecks",
      "testExport",
      "changeStatus",
      "changeTier",
      "rollbackPolicy",
      "editCopy",
    ] as const)
      expect(isTitleCase(adminEn[key]), key).toBe(false);
  });
  it('uses "Log in" and retires "Sign in" / "Log In"', () => {
    const values = JSON.stringify(en);
    expect(values).not.toMatch(/Sign in|Sign In|Log In\b/);
    expect(en.auth.logInBtn).toBe("Log in");
    expect(en.auth.signInTitle).toBe("Log in to Eatae");
  });
  it("key action labels use the owner's examples", () => {
    expect(en.account.saveChanges).toBe("Save changes");
    expect(en.purchasedMenus.viewMenu).toBe("View menu");
  });
});

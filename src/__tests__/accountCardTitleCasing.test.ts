/** ## Modification Guide: card titles on Billing, Purchased Menus and Account Settings must use
 * the shared AccountHeading (sentence case); this fails if a page renders its own <h2> title
 * or a title string is typed in capitals. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import en from "@/i18n/locales/en.json";
import zh from "@/i18n/locales/zh.json";

const FILES = [
  "src/pages/AccountBilling.tsx",
  "src/pages/AccountPurchasedMenus.tsx",
  "src/pages/AccountSettings.tsx",
  "src/components/account/DeleteAccountSection.tsx",
  "src/components/pricing/SubscriptionRefundCard.tsx",
];
const TITLES = (t: typeof en) => [
  t.billing.currentPlanTitle,
  t.billing.usageThisWeek,
  t.billing.refundRecordTitle,
  t.purchasedMenus.activeTitle,
  t.purchasedMenus.deletedTitle,
  t.purchasedMenus.refundedTitle,
  t.account.setPassword,
  t.deleteAccount.title,
];
const sentenceCase = (s: string) => s === s.charAt(0) + s.slice(1).toLowerCase();

describe("account card titles use one shared sentence-case style", () => {
  for (const file of FILES)
    it(`${file} renders card titles only through AccountHeading`, () => {
      const src = readFileSync(file, "utf8");
      expect(src).not.toMatch(/<h2[\s>]/);
      expect(src).not.toMatch(/\buppercase\b/);
      expect(src).not.toMatch(/<AccountHeading(?=\s|>)(?![^>]*\bicon=)/);
    });
  it("EN titles are sentence case; ZH titles are not Latin capitals", () => {
    for (const title of TITLES(en)) expect(sentenceCase(title), title).toBe(true);
    for (const title of TITLES(zh as typeof en)) expect(title).not.toMatch(/[A-Z]{2,}/);
  });
  it("the guard catches a violation", () => {
    expect(sentenceCase("USAGE THIS WEEK")).toBe(false);
    expect("<h2 className>").toMatch(/<h2[\s>]/);
    expect("<AccountHeading>{title}</AccountHeading>").toMatch(
      /<AccountHeading(?=\s|>)(?![^>]*\bicon=)/
    );
  });
});

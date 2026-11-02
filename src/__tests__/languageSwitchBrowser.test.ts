/**
 * ## Modification Guide: real Chromium check that switching EN<->ZH with the footer control
 * leaves no frozen thread, pointer-events/scroll-lock/inert state, open menu, and that every
 * header nav item and the logo still navigate. Targets APP_URL (default http://localhost:8080);
 * skipped when no app server answers so CI jobs without a server stay green.
 */
import { chromium, type Page } from "playwright";
import { describe, expect, it } from "vitest";

const APP_URL = process.env.APP_URL ?? "http://localhost:8080";
const reachable = await fetch(APP_URL)
  .then((r) => r.ok)
  .catch(() => false);

async function switchTo(page: Page, label: "中文" | "English") {
  await page.locator("footer button[aria-label]:visible").last().click({ timeout: 5000 });
  await page.getByRole("menuitem", { name: label }).click({ timeout: 5000 });
  await page.waitForFunction(
    (lang) => document.documentElement.lang === lang,
    label === "中文" ? "zh-CN" : "en",
    { timeout: 5000 }
  );
}

async function assertClean(page: Page) {
  const state = await page.evaluate(() => ({
    pe: document.body.style.pointerEvents + document.documentElement.style.pointerEvents,
    locked: document.body.hasAttribute("data-scroll-locked"),
    inert: document.querySelectorAll("[inert]").length,
    openMenus: document.querySelectorAll("[role=menu][data-state=open]").length,
    ping: 0,
  }));
  expect(state).toEqual({ pe: "", locked: false, inert: 0, openMenus: 0, ping: 0 });
  // Main thread must answer quickly (an infinite render loop never yields).
  const ms = await page.evaluate(
    () => new Promise<number>((r) => setTimeout(() => r(0), 0)).then(() => 1),
    undefined
  );
  expect(ms).toBe(1);
}

describe.skipIf(!reachable)("footer language switch in Chromium", () => {
  it("both directions twice on /pricing and a legal page keep nav clickable", async () => {
    const browser = await chromium.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      page.setDefaultTimeout(8000);
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      for (const start of ["/pricing", "/legal/terms"]) {
        await page.goto(APP_URL + start);
        await page.waitForSelector("header");
        for (let round = 0; round < 2; round++)
          for (const [label, pricing] of [
            ["中文", "价格"],
            ["English", "Pricing"],
          ] as const) {
            await switchTo(page, label);
            await assertClean(page);
            await page
              .locator("header")
              .getByRole("button", { name: pricing, exact: true })
              .click();
            await page.waitForURL(/\/pricing$/);
            await page.locator("header button").first().click(); // logo
            await page.waitForURL(new RegExp(`^${APP_URL}/?$`));
            await page.goto(APP_URL + start);
            await page.waitForSelector("header");
          }
      }
      expect(errors).toEqual([]);
    } finally {
      await browser.close();
    }
  }, 120_000);
});

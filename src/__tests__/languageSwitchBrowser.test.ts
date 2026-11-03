/**
 * ## Modification Guide: real Chromium check that switching EN<->ZH with the footer control
 * leaves no frozen thread, pointer-events/scroll-lock/inert state, open menu, and that every
 * header nav item and the logo still navigate, and that opening/closing the language menu and
 * the Log in dialog across switches leaves no residue. The app URL comes from the browser
 * suite's global setup (own Vite server, or APP_URL). Never skipped: no server is a failure.
 */
import { chromium, type Page } from "playwright";
import { describe, expect, inject, it } from "vitest";

declare module "vitest" {
  export interface ProvidedContext {
    appUrl: string;
  }
}
const APP_URL = inject("appUrl");

async function switchTo(page: Page, label: "中文" | "English") {
  await page.locator("footer button[aria-label]:visible").last().click({ timeout: 5000 });
  await page.getByRole("menuitem", { name: label }).click({ timeout: 5000 });
  await page.waitForFunction(
    (lang) => document.documentElement.lang === lang,
    label === "中文" ? "zh-CN" : "en",
    { timeout: 5000 }
  );
  await page.getByRole("menu").waitFor({ state: "detached", timeout: 5000 });
}

async function assertClean(page: Page) {
  // Radix removes scroll-lock/pointer-events after its close animation; allow that to finish.
  // A real residue never clears and fails the equality check below.
  await page
    .waitForFunction(
      () =>
        !document.body.hasAttribute("data-scroll-locked") &&
        !document.body.style.pointerEvents &&
        !document.querySelector("[inert]"),
      undefined,
      { timeout: 2000 }
    )
    .catch(() => undefined);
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

describe("footer language switch in Chromium", () => {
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

  it("language menu and Log in dialog open/close across switches leave no residue", async () => {
    const browser = await chromium.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      page.setDefaultTimeout(8000);
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      await page.goto(APP_URL + "/pricing");
      await page.waitForSelector("header");
      await switchTo(page, "中文");
      for (const [login, next] of [
        ["登录", "English"],
        ["Log in", "中文"],
        ["登录", "English"],
      ] as const) {
        // Dropdown: open and dismiss with Escape without choosing.
        await page.locator("footer button[aria-label]:visible").last().click();
        await page.getByRole("menu").waitFor();
        await page.keyboard.press("Escape");
        await page.getByRole("menu").waitFor({ state: "detached" });
        await assertClean(page);
        // Dialog: open Log in, close with Escape.
        await page.locator("header").getByRole("button", { name: login, exact: true }).click();
        await page.getByRole("dialog").waitFor();
        await page.keyboard.press("Escape");
        await page.getByRole("dialog").waitFor({ state: "detached" });
        await assertClean(page);
        await switchTo(page, next);
        await assertClean(page);
      }
      expect(errors).toEqual([]);
    } finally {
      await browser.close();
    }
  }, 120_000);
});

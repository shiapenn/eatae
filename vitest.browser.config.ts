// Browser-only regression checks; CI installs Playwright Chromium before this suite.
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": new URL("./src", import.meta.url).pathname } },
  test: {
    environment: "node",
    globalSetup: ["./vitest.browser.global-setup.ts"],
    testTimeout: 180_000,
    hookTimeout: 120_000,
    include: [
      "src/__tests__/recipeModalBrowser.test.ts",
      "src/__tests__/localFontsBrowser.test.ts",
      "src/__tests__/languageSwitchBrowser.test.ts",
      "src/__tests__/hostingCspBrowser.test.ts",
    ],
  },
});

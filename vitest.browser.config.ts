// Browser-only regression checks; CI installs Playwright Chromium before this suite.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: [
      "src/__tests__/recipeModalBrowser.test.ts",
      "src/__tests__/localFontsBrowser.test.ts",
    ],
  },
});

import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react-swc";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    // Plain Node by default; files needing a DOM opt in with `// @vitest-environment jsdom`.
    // Revert: set this back to "jsdom" (the per-file directives then become no-ops).
    environment: "node",
    globals: true,
    setupFiles: ["./src/__tests__/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    exclude: [
      "src/__tests__/recipeModalBrowser.test.ts",
      "src/__tests__/localFontsBrowser.test.ts",
      "src/__tests__/languageSwitchBrowser.test.ts",
    ],
    coverage: {
      reporter: ["text", "lcov"],
      include: ["src/hooks/**", "src/lib/**"],
    },
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});

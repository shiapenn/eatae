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
    // Fallback test-only placeholders so clean clones and CI (no tracked `.env`) can import
    // modules referencing the Supabase client without throwing `supabaseUrl is required.`.
    env: {
      VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL || "https://test.supabase.invalid",
      VITE_SUPABASE_PUBLISHABLE_KEY:
        process.env.VITE_SUPABASE_PUBLISHABLE_KEY || "sb_publishable_test_placeholder",
    },
    setupFiles: ["./src/__tests__/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    exclude: [
      "src/__tests__/recipeModalBrowser.test.ts",
      "src/__tests__/localFontsBrowser.test.ts",
      "src/__tests__/languageSwitchBrowser.test.ts",
      "src/__tests__/hostingCspBrowser.test.ts",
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

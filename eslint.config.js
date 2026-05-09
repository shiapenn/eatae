import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist", ".vite-cache-v4", "node_modules", "supabase/functions"] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      // Pre-existing exhaustive-deps warnings in legacy hooks; review case-by-case
      // before re-enabling. Tracked in audit Section 11 follow-up.
      "react-hooks/exhaustive-deps": "off",
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          vars: "all",
          args: "after-used",
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          ignoreRestSiblings: true,
        },
      ],
    },
  },
  {
    // shadcn/ui primitives intentionally co-export variants alongside components.
    files: [
      "src/components/ui/**/*.{ts,tsx}",
      "src/i18n/LanguageContext.tsx",
      "src/components/legal/AgeVerificationGate.tsx",
      "src/components/EquipmentAccordion.tsx",
      "src/components/MenuFeedback.tsx",
    ],
    rules: {
      "react-refresh/only-export-components": "off",
    },
  }
);

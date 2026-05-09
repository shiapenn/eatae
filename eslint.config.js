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
      // Design token governance: forbid raw Tailwind palette literals in
      // component files. Use semantic tokens (text-warning, bg-success,
      // text-destructive, bg-overlay, etc.) instead. See src/tokens/README.md.
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "Literal[value=/\\b(red|green|amber|blue|purple|pink|orange|yellow|lime|cyan|indigo|violet|rose|fuchsia|emerald|teal|sky)-[0-9]{2,3}\\b/]",
          message:
            "Use semantic design tokens (text-warning, bg-success, text-destructive, etc.) instead of raw Tailwind palette classes. See src/tokens/README.md.",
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
  },
  {
    // Tests and PDF renderer legitimately use raw color literals
    // (rgba HTML inline styles for html2canvas, hex assertions in tests).
    files: ["src/__tests__/**/*.{ts,tsx}", "src/lib/pdf/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": "off",
    },
  },
  {
    // System B data layer (cultural palettes consumed by the PDF renderer
    // and the useEventTheme hook). Raw HSL strings here are palette data,
    // not UI styling. See src/data/design-tokens/README.md.
    files: ["src/data/design-tokens/**/*.ts", "src/data/cultural-events/**/*.ts"],
    rules: {
      "no-restricted-syntax": "off",
    },
  }
);

// i18n Type Definitions
//
// ## Modification Guide
// - The single source of truth for translation keys is `src/i18n/locales/en.json`.
//   Add or rename keys there first, then mirror the change in `zh.json`.
// - `TranslationSchema` is derived from `en.json` so it stays in sync automatically.
// - To add a new locale: add the JSON file under `locales/`, extend `SiteLanguage`,
//   and register it in `src/i18n/loader.ts`.

import type en from "./locales/en.json";

export type SiteLanguage = "en" | "zh";

// Schema is inferred directly from the English locale file.
// Any new key added to en.json is immediately part of the type.
export type TranslationSchema = typeof en;

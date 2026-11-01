// Dynamic Translation Loader
// Lazy-loads language files to reduce initial bundle size
// Implements caching to avoid re-fetching loaded translations

import type { SiteLanguage, TranslationSchema } from "./types";
import { applyPlanCopy } from "./planCopy";

// Cache for loaded translations
const translationCache: Partial<Record<SiteLanguage, TranslationSchema>> = {};
const pendingLoads: Partial<Record<SiteLanguage, Promise<TranslationSchema>>> = {};

// Dynamic import map for locale files.
// Non-English locales are typed loosely; missing keys are handled at runtime
// by the fallback proxy in LanguageContext.
const localeImports: Record<SiteLanguage, () => Promise<{ default: unknown }>> = {
  en: () => import("./locales/en.json"),
  zh: () => import("./locales/zh.json"),
};

/**
 * Loads translations for the specified language.
 * Uses caching to avoid re-fetching already loaded translations.
 *
 * @param language - The language code to load
 * @returns Promise resolving to the translation schema
 */
export async function loadTranslations(language: SiteLanguage): Promise<TranslationSchema> {
  // Return cached translations if available
  const cached = translationCache[language];
  if (cached) return cached;
  const pending = pendingLoads[language];
  if (pending) return pending;

  const request = importTranslations(language);
  pendingLoads[language] = request;
  try {
    return await request;
  } finally {
    delete pendingLoads[language];
  }
}

async function importTranslations(language: SiteLanguage): Promise<TranslationSchema> {
  try {
    const module = await localeImports[language]();
    // Plan limits/prices are filled from plan data, never typed into translations.
    const data = applyPlanCopy(module.default as TranslationSchema, language);
    translationCache[language] = data;
    return data;
  } catch (error) {
    console.error(`[i18n] Failed to load translations for ${language}:`, error);

    // If loading fails and it's not English, try loading English as fallback
    if (language !== "en") {
      console.warn(`[i18n] Falling back to English translations`);
      return loadTranslations("en");
    }

    // If even English fails, throw an error
    throw new Error(`Failed to load translations for ${language}`);
  }
}

/**
 * Preloads translations for faster language switching.
 * Useful for preloading alternate languages in the background.
 *
 * @param languages - Array of language codes to preload
 */
export async function preloadTranslations(languages: SiteLanguage[]): Promise<void> {
  await Promise.all(
    languages.map((lang) =>
      loadTranslations(lang).catch(() => {
        // Silently ignore preload failures
      })
    )
  );
}

/**
 * Gets English translations synchronously from cache.
 * Assumes English is always loaded first (it's the default/fallback).
 * Returns undefined if not yet loaded.
 */
export function getEnglishTranslations(): TranslationSchema | undefined {
  return translationCache.en;
}

/**
 * Checks if translations for a language are cached.
 *
 * @param language - The language code to check
 * @returns True if translations are cached
 */
export function isTranslationCached(language: SiteLanguage): boolean {
  return !!translationCache[language];
}

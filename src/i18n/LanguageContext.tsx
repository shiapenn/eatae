// Full-Site Language Switching Context
// v2.0 - Lazy-loaded translations with async loading and fallback chain
// Persists to localStorage, detects browser language on first visit

import {
  createContext,
  useContext,
  useState,
  useEffect,
  ReactNode,
  useMemo,
  useCallback,
} from "react";
import type { SiteLanguage, TranslationSchema } from "./types";
import { loadTranslations, preloadTranslations } from "./loader";
import enTranslations from "./locales/en.json";

// Re-export types for convenience
export type { SiteLanguage, TranslationSchema as Translations };

interface LanguageContextType {
  language: SiteLanguage;
  setLanguage: (lang: SiteLanguage) => void;
  t: TranslationSchema;
  isLoading: boolean;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

const STORAGE_KEY = "siteLang";

function detectBrowserLanguage(): SiteLanguage {
  const browserLang =
    navigator.language || (navigator as Navigator & { userLanguage?: string }).userLanguage;
  // If browser language starts with 'zh', use Chinese
  if (browserLang?.toLowerCase().startsWith("zh")) {
    return "zh";
  }
  return "en";
}

/**
 * Creates a proxy that provides fallback for missing translation keys.
 * Fallback chain: current language → English → key path as placeholder
 */
function createFallbackProxy<T extends object>(target: T, fallback: T, path: string[] = []): T {
  return new Proxy(target, {
    get(obj, prop: string | symbol) {
      // Handle symbol properties (e.g., Symbol.toStringTag, Symbol.iterator)
      if (typeof prop === "symbol") {
        return (obj as Record<symbol, unknown>)[prop];
      }

      const value = (obj as Record<string, unknown>)[prop];
      const fallbackValue = (fallback as Record<string, unknown>)[prop];

      // If value exists in target
      if (value !== undefined && value !== null) {
        // If it's an object, wrap it with fallback proxy
        if (typeof value === "object" && value !== null && !Array.isArray(value)) {
          return createFallbackProxy(value, fallbackValue || {}, [...path, prop]);
        }
        return value;
      }

      // If value doesn't exist, try fallback
      if (fallbackValue !== undefined && fallbackValue !== null) {
        // If fallback is an object, wrap it too
        if (
          typeof fallbackValue === "object" &&
          fallbackValue !== null &&
          !Array.isArray(fallbackValue)
        ) {
          return createFallbackProxy(fallbackValue, fallbackValue, [...path, prop]);
        }
        // Log in development for debugging missing translations
        if (import.meta.env.DEV) {
          console.warn(`[i18n] Missing translation: ${[...path, prop].join(".")}`);
        }
        return fallbackValue;
      }

      // Last resort: return the key path as a placeholder
      const keyPath = [...path, prop].join(".");
      if (import.meta.env.DEV) {
        console.warn(`[i18n] Missing translation key: ${keyPath}`);
      }
      return keyPath;
    },
  }) as T;
}

// Loading-state fallback uses the synchronously-imported English bundle.
// This guarantees we always have a complete TranslationSchema available
// before async language loading completes.
const loadingTranslations: TranslationSchema = enTranslations as TranslationSchema;

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<SiteLanguage>(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === "en" || stored === "zh") {
      return stored;
    }
    return detectBrowserLanguage();
  });

  // Seed both translation slots synchronously with the bundled English file.
  // English is statically imported, so first paint is already final-shape —
  // no async commit flicker. Non-English languages overwrite `translations`
  // when their JSON resolves; the English fallback stays in place.
  const [translations, setTranslations] = useState<TranslationSchema>(loadingTranslations);
  const [englishTranslations] = useState<TranslationSchema>(loadingTranslations);
  const [isLoading, setIsLoading] = useState(false);

  // Load non-English translations when language changes. For English the
  // synchronously-imported bundle is already in state, so skip the effect
  // entirely — no setState, no second paint.
  useEffect(() => {
    if (language === "en") return;

    let cancelled = false;
    setIsLoading(true);

    loadTranslations(language)
      .then((loaded) => {
        if (cancelled) return;
        setTranslations(loaded);
        setIsLoading(false);
      })
      .catch((error) => {
        console.error("[i18n] Failed to load translations:", error);
        if (!cancelled) setIsLoading(false);
      });

    // Preload alternates in background.
    preloadTranslations(["en", "zh"].filter((l) => l !== language) as SiteLanguage[]);

    return () => {
      cancelled = true;
    };
  }, [language]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, language);
  }, [language]);

  useEffect(() => {
    const langMap: Record<SiteLanguage, string> = { en: "en", zh: "zh-CN" };
    document.documentElement.lang = langMap[language] ?? "en";
  }, [language]);

  const setLanguage = useCallback((lang: SiteLanguage) => {
    setLanguageState(lang);
  }, []);

  const t = useMemo(() => {
    if (language === "en") return translations;
    return createFallbackProxy(translations, englishTranslations);
  }, [translations, englishTranslations, language]);

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t, isLoading }}>
      {children}
    </LanguageContext.Provider>
  );
}


export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error("useLanguage must be used within a LanguageProvider");
  }
  return context;
}

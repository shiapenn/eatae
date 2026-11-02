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
 *
 * Nested proxies are cached per (target, fallback) pair so every read of the same
 * section (e.g. `t.billing.errors`) returns the SAME object. Hooks list these sections
 * as effect/callback dependencies; a fresh proxy per read made them change every render
 * and caused infinite re-render loops in non-English locales.
 */
export function createFallbackProxy<T extends object>(
  target: T,
  fallback: T,
  path: string[] = [],
  cache: WeakMap<object, WeakMap<object, object>> = new WeakMap()
): T {
  const cached = cache.get(target)?.get(fallback);
  if (cached && false) return cached as T;
  const proxy = new Proxy(target, {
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
          const fb =
            fallbackValue && typeof fallbackValue === "object" ? fallbackValue : EMPTY_FALLBACK;
          return createFallbackProxy(value, fb as typeof value, [...path, prop], cache);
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
          return createFallbackProxy(fallbackValue, fallbackValue, [...path, prop], cache);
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
  let byFallback = cache.get(target);
  if (!byFallback) {
    byFallback = new WeakMap();
    cache.set(target, byFallback);
  }
  byFallback.set(fallback, proxy);
  return proxy;
}

const EMPTY_FALLBACK = Object.freeze({});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<SiteLanguage>(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === "en" || stored === "zh") {
      return stored;
    }
    return detectBrowserLanguage();
  });

  // Commit language and its bundle together. Never expose zh text as English.
  // The initial frame waits for the selected locale rather than flashing English.
  const [loaded, setLoaded] = useState<{
    language: SiteLanguage;
    translations: TranslationSchema;
    english: TranslationSchema;
  } | null>(null);
  const [requestedLoading, setRequestedLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    setRequestedLoading(true);

    Promise.all([loadTranslations(language), loadTranslations("en")])
      .then(([translations, english]) => {
        if (cancelled) return;
        setLoaded({ language, translations, english });
        setRequestedLoading(false);
      })
      .catch((error) => {
        console.error("[i18n] Failed to load translations:", error);
        if (!cancelled) setRequestedLoading(false);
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
    document.documentElement.lang = langMap[loaded?.language ?? language] ?? "en";
  }, [loaded?.language, language]);

  const setLanguage = useCallback((lang: SiteLanguage) => {
    localStorage.setItem(STORAGE_KEY, lang);
    setLanguageState(lang);
  }, []);

  const t = useMemo(() => {
    if (!loaded) return null;
    if (loaded.language === "en") return loaded.translations;
    return createFallbackProxy(loaded.translations, loaded.english);
  }, [loaded]);

  if (!loaded || !t)
    return <div role="status" aria-busy="true" className="min-h-screen bg-background" />;
  const isLoading = requestedLoading || loaded.language !== language;

  return (
    <LanguageContext.Provider value={{ language: loaded.language, setLanguage, t, isLoading }}>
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

// Full-Site Language Switching Context
// Persists to localStorage, detects browser language on first visit
// v1.3 - Added fallback chain: user language → English → key path

import { createContext, useContext, useState, useEffect, ReactNode, useMemo } from 'react';
import { translations, SiteLanguage, Translations } from './translations';

// Re-export SiteLanguage for use in other components
export type { SiteLanguage };

interface LanguageContextType {
  language: SiteLanguage;
  setLanguage: (lang: SiteLanguage) => void;
  t: Translations;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

const STORAGE_KEY = 'siteLang';

function detectBrowserLanguage(): SiteLanguage {
  const browserLang = navigator.language || (navigator as any).userLanguage;
  // If browser language starts with 'zh', use Chinese
  if (browserLang?.toLowerCase().startsWith('zh')) {
    return 'zh';
  }
  return 'en';
}

/**
 * Creates a proxy that provides fallback for missing translation keys.
 * Fallback chain: current language → English → key path as placeholder
 */
function createFallbackProxy<T extends object>(
  target: T,
  fallback: T,
  path: string[] = []
): T {
  return new Proxy(target, {
    get(obj, prop: string | symbol) {
      // Handle symbol properties (e.g., Symbol.toStringTag, Symbol.iterator)
      if (typeof prop === 'symbol') {
        return (obj as any)[prop];
      }

      const value = (obj as any)[prop];
      const fallbackValue = (fallback as any)[prop];

      // If value exists in target
      if (value !== undefined && value !== null) {
        // If it's an object, wrap it with fallback proxy
        if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
          return createFallbackProxy(
            value,
            fallbackValue || {},
            [...path, prop]
          );
        }
        return value;
      }

      // If value doesn't exist, try fallback
      if (fallbackValue !== undefined && fallbackValue !== null) {
        // If fallback is an object, wrap it too
        if (typeof fallbackValue === 'object' && fallbackValue !== null && !Array.isArray(fallbackValue)) {
          return createFallbackProxy(
            fallbackValue,
            fallbackValue,
            [...path, prop]
          );
        }
        // Log in development for debugging missing translations
        if (process.env.NODE_ENV === 'development') {
          console.warn(`[i18n] Missing translation: ${[...path, prop].join('.')}`);
        }
        return fallbackValue;
      }

      // Last resort: return the key path as a placeholder
      const keyPath = [...path, prop].join('.');
      if (process.env.NODE_ENV === 'development') {
        console.warn(`[i18n] Missing translation key: ${keyPath}`);
      }
      return keyPath;
    },
  }) as T;
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<SiteLanguage>(() => {
    // Check localStorage first
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'en' || stored === 'zh') {
      return stored;
    }
    // Fallback to browser detection
    return detectBrowserLanguage();
  });

  useEffect(() => {
    // Persist to localStorage whenever language changes
    localStorage.setItem(STORAGE_KEY, language);
  }, [language]);

  const setLanguage = (lang: SiteLanguage) => {
    setLanguageState(lang);
  };

  // Create translations with fallback to English
  const t = useMemo(() => {
    const currentTranslations = translations[language];
    const englishTranslations = translations.en;
    
    // If already English, no need for fallback proxy
    if (language === 'en') {
      return currentTranslations as Translations;
    }
    
    // Wrap with fallback proxy
    return createFallbackProxy(currentTranslations, englishTranslations) as Translations;
  }, [language]);

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
}

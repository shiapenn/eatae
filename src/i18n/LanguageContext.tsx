// Full-Site Language Switching Context
// Persists to localStorage, detects browser language on first visit
// v1.2 - force clean rebuild after translations update

import { createContext, useContext, useState, useEffect, ReactNode } from 'react';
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

  const t = translations[language];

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

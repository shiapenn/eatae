// Full-Site Language Switching Context
// v2.0 - Lazy-loaded translations with async loading and fallback chain
// Persists to localStorage, detects browser language on first visit

import { createContext, useContext, useState, useEffect, ReactNode, useMemo, useCallback } from 'react';
import type { SiteLanguage, TranslationSchema } from './types';
import { loadTranslations, preloadTranslations } from './loader';
import enTranslations from './locales/en.json';

// Re-export types for convenience
export type { SiteLanguage, TranslationSchema as Translations };

interface LanguageContextType {
  language: SiteLanguage;
  setLanguage: (lang: SiteLanguage) => void;
  t: TranslationSchema;
  isLoading: boolean;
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
        if (import.meta.env.DEV) {
          console.warn(`[i18n] Missing translation: ${[...path, prop].join('.')}`);
        }
        return fallbackValue;
      }

      // Last resort: return the key path as a placeholder
      const keyPath = [...path, prop].join('.');
      if (import.meta.env.DEV) {
        console.warn(`[i18n] Missing translation key: ${keyPath}`);
      }
      return keyPath;
    },
  }) as T;
}

// Minimal loading state translations (inline to avoid async dependency)
const loadingTranslations: TranslationSchema = {
  header: { menu: '', pricing: '', create: '', logIn: '', createAccount: '' },
  hero: { tagline: '', description: '', cta: '', trust1: '', trust2: '', trust3: '', flipTooltip: '' },
  form: { step1Title: '', step1Subtitle: '', step2Title: '', step2Subtitle: '', location: '', locationPlaceholder: '', locationHint: '', detectLocation: '', date: '', dateHint: '', guests: '', budgetPerPerson: '', currency: '', method: '', methodOptional: '', selectCookingMethods: '', equipment: '', equipmentOptional: '', featureIngredient: '', featureIngredientOptional: '', featureIngredientPlaceholder: '', menuLanguage: '', continue: '', back: '', generateMenu: '' },
  generating: { step1: '', step2: '', step3: '', step4: '', step5: '' },
  menuOutput: { carteBlanche: '', totalPerPerson: '', chefsNotes: '', viewRecipe: '', saveMenu: '', saved: '', exportPdf: '', regenerateHint: '', alreadySaved: '', footerGenerated: '' },
  library: { title: '', subtitle: '', createNew: '', createNewMobile: '', emptyTitle: '', emptyDescription: '', createFirst: '', details: '', basicMenu: '', perPerson: '' },
  account: { title: '', backToEatae: '', displayName: '', displayNamePlaceholder: '', email: '', emailCantChange: '', characters: '', setPassword: '', setPasswordHint: '', newPassword: '', confirmPassword: '', setPasswordBtn: '', saveChanges: '', profilePicture: '', changePhoto: '', cropTitle: '', cropConfirm: '', cropCancel: '', uploadFailed: '', pictureUpdated: '' },
  billing: { usageThisWeek: '', storageLimits: '', resetsMonday: '', storageNote: '', nextRenewal: '', freeFeatures: '', homeChefFeatures: '', proHostFeatures: '', menuGenerations: '', pdfExports: '', savedMenus: '', thisWeek: '', total: '', unlimited: '' },
  auth: { startCrafting: '', startEstimating: '', logInSubtitle: '', signUpSubtitle: '', createFreeAccount: '', continueWithGoogle: '', or: '', email: '', emailPlaceholder: '', continue: '', noAccount: '', haveAccount: '', createAccount: '', logIn: '', password: '', passwordPlaceholder: '', createPassword: '', edit: '', forgotPassword: '', passwordMustContain: '', atLeast8Chars: '', aNumber: '', byContinuing: '', and: '', logInBtn: '', createAccountBtn: '', enterPassword: '', invalidCredentials: '', passwordRequirements: '', passwordResetSent: '', verificationSent: '', clickLinkToVerify: '', checkEmail: '', didntReceive: '', tryAgain: '', signInTitle: '', signInSubtitle: '', orContinueWithEmail: '', sendMagicLink: '', noPasswordNeeded: '', magicLinkSent: '', clickLinkToSignIn: '', useDifferentEmail: '', enhancedDietaryTitle: '', enhancedDietarySubtitle: '', enhancedEquipmentTitle: '', enhancedEquipmentSubtitle: '' },
  userMenu: { account: '', accountSettings: '', billing: '', signOut: '', giveFeedback: '' },
  feedback: { helpUsImprove: '', bug: '', suggestion: '', other: '', placeholder: '', sendFeedback: '', sending: '', messageSent: '', thankYou: '', close: '', pleaseEnterMessage: '' },
  messages: { menuSaved: '', viewMenu: '', menuDeleted: '', failedToSaveMenu: '', failedToLoadMenus: '', failedToDeleteMenu: '', menuRegenerated: '', failedToGenerateMenu: '', signedOut: '', profileUpdated: '', failedToLoadProfile: '', failedToUpdateProfile: '', passwordSet: '', failedToSetPassword: '', welcomeBack: '', signedInClickSave: '', linkCopied: '', summaryCopied: '', failedToCopyLink: '', failedToCopySummary: '', samplePdfDownloaded: '', failedToExportPdf: '', pleaseEnterEmail: '', pleaseEnterValidEmail: '', alreadyOnList: '', onTheList: '', somethingWentWrong: '', googleSignInFailed: '', failedToSendMagicLink: '', passwordsDoNotMatch: '', passwordTooShort: '', displayNameTooLong: '' },
  unsavedAlert: { title: '', description: '', stay: '', leave: '' },
  recipeTeaser: { techniquePreview: '', plusPlating: '', fullIngredients: '', premiumIngredient1: '', seasonalElement2: '', aromaticBase3: '', houseMadeComponent: '', fullRecipeComingSoon: '', ingredientsTechniqueChains: '', earlyAccess: '', pricePerMonth: '', first100Free: '', youreOnTheList: '', fullAccessComingSoon: '', earlyAccessGuaranteed: '', confirmed: '', addedToWaitlist: '', reserveSpot: '', continueToMenu: '', upgradeToSeeFullRecipe: '' },
  exportPdf: { title: '', description: '', chooseTemplate: '', templates: '', preview: '', exporting: '', export: '', carteBlanche: '', totalPerPerson: '', generatedBy: '' },
  samplePdf: { title: '', subtitle: '', sampleIncludes: '', carteBlanche: '', manifesto: '', oneDishPreview: '', fullDishes: '', costBreakdown: '', chefsNotes: '', downloadSamplePdf: '', wantFullPdf: '', allDishesBreakdownTemplates: '', youreOnTheList: '', fullAccessComingSoon: '', earlyAccessPdf: '', reserveSpot: '' },
  waitlist: { chefFullRecipe: '', exportFullPdf: '', loveWhatYouSee: '', recipeFeature1: '', recipeFeature2: '', recipeFeature3: '', recipeFeature4: '', pdfFeature1: '', pdfFeature2: '', pdfFeature3: '', pdfFeature4: '', earlyAccess: '', first100Free: '', confirmed: '', addedToWaitlistFor: '', continue: '', notifyMe: '', noThanksJustSave: '' },
  recipeModal: { ingredients: '', instructions: '', chefsTips: '', provenance: '', origin: '', season: '', key: '', closeRecipe: '' },
  shareMenu: { shareMenu: '', copyMenuLink: '', copyMenuSummary: '', diners: '', date: '', budget: '', dishes: '' },
  atmosphere: { seasonalAtmosphere: '', optional: '', standard: '', standardDesc: '', nearFestival: '', today: '', daysAway: '', inspiredBy: '', comma: '', featuring: '', motifsAnd: '', accents: '' },
  atmosphereDescriptions: { spring_festival: '', lantern_festival: '', qingming_festival: '', dragon_boat_festival: '', qixi_festival: '', ghost_festival: '', mid_autumn_festival: '', double_ninth_festival: '', winter_solstice_festival: '', laba_festival: '', little_new_year: '', new_years_eve: '', dragon_head_raising: '', shangsi_festival: '', cold_food_festival: '', winter_clothes_festival: '', lichun: '', yushui: '', jingzhe: '', chunfen: '', qingming: '', guyu: '', lixia: '', xiaoman: '', mangzhong: '', xiazhi: '', xiaoshu: '', dashu: '', liqiu: '', chushu: '', bailu: '', qiufen: '', hanlu: '', shuangjiang: '', lidong: '', xiaoxue: '', daxue: '', dongzhi: '', xiaohan: '', dahan: '' },
  equipment: {},
  menuLanguages: { en: '', cn: '', bilingual: '' },
  preferences: { title: '', optional: '', selected: '', allergensToAvoid: '', dietaryRestrictions: '', clear: '', collapse: '', religious: '', ethical: '', fasting: '', peanuts: '', treeNuts: '', dairy: '', eggs: '', shellfish: '', wheatGluten: '', soy: '', fish: '', sesame: '', halal: '', kosher: '', hindu: '', buddhist: '', jain: '', vegetarian: '', vegan: '', pescatarian: '', ramadan: '', lent: '' },
  locationInput: { detectingLocation: '', locationDetected: '', failedToDetect: '', allowLocationAccess: '', locationAccessDescription: '', enterManually: '', allow: '', searching: '' },
  legal: { terms: '', privacy: '', cookies: '', aiDisclaimer: '', refund: '', selectVersion: '', allRightsReserved: '', legalLinks: '', lastUpdated: '', iUnderstand: '', safetyFirst: '', safetyNotice: '', safetyBannerText: '', ageVerificationTitle: '', ageVerificationSubtitle: '', birthYear: '', selectBirthYear: '', pleaseSelectYear: '', mustBe16: '', verifyAge: '', ageVerificationNote: '', iAgreeToThe: '', termsOfService: '', privacyPolicy: '', iAm16OrOlder: '', pleaseAcceptTerms: '' },
  authGate: { freeForever: '', signUpToUnlock: '', continueAsGuest: '', signUpToSeeFullRecipe: '', pdfPreviewTitle: '', pdfPreviewDescription: '', samplePreview: '', fullVersionIncludes: '', allDishes: '', elegantTemplates: '', costBreakdown: '', printReady: '', signUpForFullPdf: '', maybeLater: '', ctaViewRecipe: '', ctaSaveMenu: '', ctaExportPdf: '', ctaRegenerate: '', alreadyHaveAccount: '', logIn: '' },
  navigation: { loginToViewMenus: '', createAccountToViewMenus: '', back: '' },
  support: { support: '', title: '', emailSupport: '', emailDescription: '', responseTime: '', communitySupport: '', communityDescription: '', joinCommunity: '', memberCount: '', helpfulResources: '', gettingStarted: '', faq: '' },
  pricing: { chooseYourPlan: '', subtitle: '', monthly: '', annual: '', saveUpTo: '', year: '', month: '', perMonth: '', save: '', currentPlan: '', getStarted: '', selectPlan: '', mostPopular: '', moneyBackGuarantee: '', cancelAnytime: '', securePayment: '', tasteTheMagic: '', questionsAboutBilling: '', view30DayRefundPolicy: '', refundPolicy: '', returnToMenu: '', subscriptionSuccess: '', subscriptionCanceled: '', manageSubscription: '', switchToAnnual: '', andSave18: '', subscription: '', orUpgradeToProHost: '', tiers: { free: '', homeChef: '', proHost: '' }, features: { teaserRecipes: '', freeMenusPerWeek: '', watermarkedPdf: '', freeSavedMenus: '', fullRecipes: '', homeChefMenusPerWeek: '', homeChefCleanPdfs: '', homeChefSavedMenus: '', proHostMenusPerWeek: '', proHostCleanPdfs: '', proHostSavedMenus: '' }, getStartedFree: '', upgradeTo: '', downgradeTo: '', currentPlanTooltip: '', upgradeDowngradeNote: '' },
  changePlan: { title: '', subtitle: '', currentPlan: '', targetPlan: '', selectNewPlan: '', selectPlanPlaceholder: '', confirmChange: '', directionUpgrade: '', directionDowngrade: '', directionSwitch: '', valuePropHomeChefMenus: '', valuePropHomeChefSaved: '', valuePropHomeChefPdfs: '', valuePropProHostMenus: '', valuePropProHostSaved: '', valuePropProHostPdfs: '', valueProp3xSpeed: '', valuePropFreeMenus: '', valuePropFreeSaved: '', valuePropFreePdfs: '', tipsFreeToHomeChefAnnual: '', tipsFreeToHomeChefMonthly: '', tipsFreeToProHostAnnual: '', tipsFreeToProHostMonthly: '', tipsHomeChefMonthlyToProAnnual: '', tipsHomeChefMonthlyToProMonthly: '', tipsHomeChefMonthlyToAnnual: '', tipsHomeChefAnnualToProAnnual: '', tipsHomeChefAnnualToProMonthly: '', tipsHomeChefAnnualToMonthly: '', tipsHomeChefToFree: '', tipsProHostAnnualToMonthly: '', tipsProHostMonthlyToAnnual: '', tipsProHostToHomeChef: '', tipsProHostToFree: '' },
  cancellation: { title: '', description: '', currentPlan: '', access: '', accessPeriod: '', loseAccess: '', loseAccessItems: [], keepAccess: '', keepAccessItems: [], keepPlan: '', confirmCancel: '', note: '', sorryToSeeYouGo: '', accessContinuesUntil: '', refundEligibility: '', within30Days: '', days: '', pdfExportsUsed: '', used: '', eligibleForRefund: '', notEligibleForRefund: '', keepSubscription: '', cancelAnyway: '', viewRefundPolicy: '', homeChefBenefits: '', proHostBenefits: '', afterThatFreePlan: '', afterThatUnlessDifferent: '', allDataRemains: '', annualSavingsNudge: '', switchToMonthly: '' },
  common: { cancel: '', processing: '', confirm: '', save: '', delete: '', edit: '', close: '', loading: '', error: '', success: '' },
  upgradeTriggers: { menuLimit: { title: '', description: '', prop1: '', prop2: '', prop3: '', prop4: '', cta: '' }, recipeAccess: { title: '', description: '', prop1: '', prop2: '', prop3: '', prop4: '', cta: '' }, pdfLimit: { title: '', description: '', prop1: '', prop2: '', prop3: '', prop4: '', cta: '' }, savedMenus: { title: '', description: '', prop1: '', prop2: '', prop3: '', prop4: '', cta: '' }, complexPrefs: { title: '', description: '', prop1: '', prop2: '', prop3: '', prop4: '', cta: '' }, premiumEquip: { title: '', description: '', prop1: '', prop2: '', prop3: '', prop4: '', cta: '' }, powerUser: { title: '', description: '', prop1: '', prop2: '', prop3: '', prop4: '', cta: '' }, pdfCapacity: { title: '', description: '', prop1: '', prop2: '', prop3: '', prop4: '', cta: '' }, savedCapacity: { title: '', description: '', prop1: '', prop2: '', prop3: '', prop4: '', cta: '' }, proPattern: { title: '', description: '', prop1: '', prop2: '', prop3: '', prop4: '', cta: '' }, authRecipe: { title: '', description: '', prop1: '', prop2: '', prop3: '', prop4: '', cta: '' }, authSave: { title: '', description: '', prop1: '', prop2: '', prop3: '', prop4: '', cta: '' }, authPdf: { title: '', description: '', prop1: '', prop2: '', prop3: '', prop4: '', cta: '' }, authRegenerate: { title: '', description: '', prop1: '', prop2: '', prop3: '', prop4: '', cta: '' }, proHostPdfLimit: { title: '', description: '', cta: '' }, proHostTotalLimit: { title: '', description: '', cta: '' }, maybeLater: '' },
  upgrade: { freePdfLimit: { title: '', description: '', prop1: '', prop2: '', prop3: '', prop4: '', cta: '' }, freeMenuLimit: { title: '', description: '', prop1: '', prop2: '', prop3: '', prop4: '', cta: '' }, freeSaveLimit: { title: '', description: '', prop1: '', prop2: '', prop3: '', prop4: '', cta: '' }, homeChefPdfLimit: { title: '', description: '', prop1: '', prop2: '', prop3: '', prop4: '', cta: '' }, homeChefSaveLimit: { title: '', description: '', prop1: '', prop2: '', prop3: '', prop4: '', cta: '' }, complexPrefs: { title: '', description: '', prop1: '', prop2: '', prop3: '', prop4: '', cta: '' }, premiumEquip: { title: '', description: '', prop1: '', prop2: '', prop3: '', prop4: '', cta: '' }, powerUser: { title: '', description: '', prop1: '', prop2: '', prop3: '', prop4: '', cta: '' }, pdfCapacity: { title: '', description: '', prop1: '', prop2: '', prop3: '', prop4: '', cta: '' }, savedCapacity: { title: '', description: '', prop1: '', prop2: '', prop3: '', prop4: '', cta: '' }, proPattern: { title: '', description: '', prop1: '', prop2: '', prop3: '', prop4: '', cta: '' }, authRecipe: { title: '', description: '', prop1: '', prop2: '', prop3: '', prop4: '', cta: '' }, authSave: { title: '', description: '', prop1: '', prop2: '', prop3: '', prop4: '', cta: '' }, authPdf: { title: '', description: '', prop1: '', prop2: '', prop3: '', prop4: '', cta: '' }, authRegenerate: { title: '', description: '', prop1: '', prop2: '', prop3: '', prop4: '', cta: '' }, proHostPdfLimit: { title: '', description: '', cta: '' }, proHostTotalLimit: { title: '', description: '', cta: '' }, maybeLater: '' },
  deleteAccount: { title: '', button: '', descriptionEnabled: '', stateActiveMessage: '', stateCanceledMessage: '', feedbackTitle: '', feedbackDescription: '', feedbackPrompt: '', feedbackCulinaryChanged: '', feedbackPreferManually: '', feedbackConcernedAi: '', feedbackForPrivacy: '', feedbackOther: '', feedbackOtherPlaceholder: '', continueToDelete: '', confirmTitle: '', confirmDescription: '', confirmButton: '', deleting: '', successMessage: '' },
  menuFeedback: { thumbsUp: '', thumbsDown: '', title: '', subtitle: '', ingredientAuthenticity: '', techniqueJustification: '', budgetAlignment: '', culturalSensitivity: '', narrativeCohesion: '', other: '', otherPlaceholder: '', submit: '', close: '' },
  menuView: { notFound: '', notFoundDescription: '', createNew: '', draftMenu: '', saveToKeep: '', claimMenu: '', claimDescription: '' },
};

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

  const [translations, setTranslations] = useState<TranslationSchema | null>(null);
  const [englishTranslations, setEnglishTranslations] = useState<TranslationSchema | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Load translations when language changes
  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setIsLoading(true);

      try {
        // Always ensure English is loaded first (for fallback)
        if (!englishTranslations) {
          const en = await loadTranslations('en');
          if (!cancelled) {
            setEnglishTranslations(en);
          }
        }

        // Load the requested language
        const loaded = await loadTranslations(language);
        if (!cancelled) {
          setTranslations(loaded);
          setIsLoading(false);
        }

        // Preload other languages in the background for faster switching
        preloadTranslations(['en', 'zh'].filter(l => l !== language) as SiteLanguage[]);
      } catch (error) {
        console.error('[i18n] Failed to load translations:', error);
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    load();

    return () => {
      cancelled = true;
    };
  }, [language, englishTranslations]);

  // Persist to localStorage whenever language changes
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, language);
  }, [language]);

  // Keep <html lang="..."> in sync for SEO / accessibility / a11y tools
  useEffect(() => {
    const langMap: Record<SiteLanguage, string> = {
      en: 'en',
      zh: 'zh-CN',
    };
    document.documentElement.lang = langMap[language] ?? 'en';
  }, [language]);

  const setLanguage = useCallback((lang: SiteLanguage) => {
    setLanguageState(lang);
  }, []);

  // Create translations with fallback to English
  const t = useMemo(() => {
    // During loading, return empty translations
    if (!translations) {
      return loadingTranslations;
    }

    // If already English or no English fallback available, return as-is
    if (language === 'en' || !englishTranslations) {
      return translations;
    }

    // Wrap with fallback proxy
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
    throw new Error('useLanguage must be used within a LanguageProvider');
  }
  return context;
}

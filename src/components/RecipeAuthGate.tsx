// Recipe Auth Gate Component - Shown to unauthenticated users
// No recipe content shown at all, just auth gate with value props

import { Lock, ChefHat, List, BookOpen, Utensils } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dish, MenuInput } from "@/types/menu";
import { useLanguage } from "@/i18n/LanguageContext";

interface RecipeAuthGateProps {
  dish: Dish;
  language: MenuInput["language"];
  onClose: () => void;
  onSignUp: () => void;
  onContinueAsGuest: () => void;
}

export function RecipeAuthGate({
  dish,
  language,
  onClose,
  onSignUp,
  onContinueAsGuest,
}: RecipeAuthGateProps) {
  const { t } = useLanguage();

  const titleText = language === "cn" && dish.nameCn ? dish.nameCn : dish.name;

  return (
    <div className="fixed inset-0 z-modal flex items-center justify-center p-4">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-charcoal/70 backdrop-blur-sm" onClick={onClose} />

      {/* Modal */}
      <div className="relative bg-ivory rounded-lg shadow-2xl w-full max-w-md overflow-hidden animate-fade-up">
        {/* Header */}
        <div className="bg-ivory border-b border-stone/10 px-6 py-4 flex items-start justify-between">
          <h2 className="text-2xl font-serif text-charcoal">{titleText}</h2>
          <button
            onClick={onClose}
            className="p-2 text-stone hover:text-charcoal active:text-charcoal/70 transition-colors"
          >
            <span className="sr-only">{t.common.close}</span>
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>

        {/* Content - Auth Gate */}
        <div className="p-6 space-y-6">
          {/* Lock icon and title */}
          <div className="text-center">
            <div className="w-16 h-16 rounded-full bg-gold/10 flex items-center justify-center mx-auto mb-4">
              <Lock className="w-8 h-8 text-gold" />
            </div>
            <h3 className="text-xl font-serif text-charcoal mb-2">
              {t.upgradeTriggers.recipeAccess.title}
            </h3>
            <p className="text-sm text-muted-foreground">
              {t.upgradeTriggers.recipeAccess.description}
            </p>
          </div>

          {/* Value props */}
          <div className="space-y-3 py-4 border-y border-stone/10">
            <div className="flex items-center gap-3 text-sm text-charcoal">
              <div className="w-5 h-5 rounded-full bg-gold/10 flex items-center justify-center flex-shrink-0">
                <List className="w-3 h-3 text-gold" />
              </div>
              <span>{t.upgradeTriggers.recipeAccess.prop1}</span>
            </div>
            <div className="flex items-center gap-3 text-sm text-charcoal">
              <div className="w-5 h-5 rounded-full bg-gold/10 flex items-center justify-center flex-shrink-0">
                <BookOpen className="w-3 h-3 text-gold" />
              </div>
              <span>{t.upgradeTriggers.recipeAccess.prop2}</span>
            </div>
            <div className="flex items-center gap-3 text-sm text-charcoal">
              <div className="w-5 h-5 rounded-full bg-gold/10 flex items-center justify-center flex-shrink-0">
                <ChefHat className="w-3 h-3 text-gold" />
              </div>
              <span>{t.upgradeTriggers.recipeAccess.prop3}</span>
            </div>
            <div className="flex items-center gap-3 text-sm text-charcoal">
              <div className="w-5 h-5 rounded-full bg-gold/10 flex items-center justify-center flex-shrink-0">
                <Utensils className="w-3 h-3 text-gold" />
              </div>
              <span>{t.upgradeTriggers.recipeAccess.prop4}</span>
            </div>
          </div>
        </div>

        {/* Footer - CTAs */}
        <div className="bg-ivory border-t border-stone/10 px-6 py-4 space-y-3">
          <Button variant="hero" size="lg" className="w-full" onClick={onSignUp}>
            {t.authGate?.ctaViewRecipe || "Create account to view full recipes"}
          </Button>
          <Button variant="gold" size="lg" className="w-full" onClick={onContinueAsGuest}>
            {t.authGate?.continueAsGuest || "Continue as guest"}
          </Button>
          <p className="text-center text-sm text-stone">
            {t.authGate?.alreadyHaveAccount || "Already have an account?"}{" "}
            <button
              onClick={onSignUp}
              className="text-foreground hover:text-foreground/80 active:text-foreground/70 underline underline-offset-2 font-medium transition-colors"
            >
              {t.authGate?.logIn || "Log in"}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}

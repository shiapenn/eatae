// Recipe Teaser Component - Shows limited preview for unauthenticated users
// Displays first 2 lines of recipe with blurred full content

import { Lock, ChefHat, Clock, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dish } from '@/types/menu';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/i18n/LanguageContext';

interface RecipeTeaserProps {
  dish: Dish;
  onClose: () => void;
  onSignUp: () => void;
}

export function RecipeTeaser({ dish, onClose, onSignUp }: RecipeTeaserProps) {
  const { t } = useLanguage();

  if (!dish.recipe) return null;

  // Get first 2 ingredients and first step for teaser
  const teaserIngredients = Array.isArray(dish.recipe.ingredients)
    ? dish.recipe.ingredients.slice(0, 2)
    : Object.entries(dish.recipe.ingredients).slice(0, 2).map(([name, qty]) => `${qty} ${name}`);

  const teaserStep = dish.recipe.steps[0];
  const hasMoreContent = dish.recipe.ingredients.length > 2 || dish.recipe.steps.length > 1;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-charcoal/70 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="relative bg-ivory rounded-lg shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden animate-fade-up">
        {/* Header */}
        <div className="sticky top-0 bg-ivory border-b border-stone/10 px-6 py-4 flex items-start justify-between">
          <div>
            <h2 className="text-2xl font-serif text-charcoal">{dish.name}</h2>
            {dish.nameCn && (
              <p className="text-lg font-serif text-stone">{dish.nameCn}</p>
            )}
          </div>
          <button
            onClick={onClose}
            className="p-2 text-stone hover:text-charcoal transition-colors"
          >
            <span className="sr-only">Close</span>
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6">
          {/* Meta info */}
          <div className="flex flex-wrap gap-4 text-sm">
            {dish.recipe.cookingTime && (
              <div className="flex items-center gap-2 text-stone">
                <Clock className="w-4 h-4 text-gold" />
                <span>{dish.recipe.cookingTime}</span>
              </div>
            )}
            {dish.recipe.servings && (
              <div className="flex items-center gap-2 text-stone">
                <Users className="w-4 h-4 text-gold" />
                <span>{dish.recipe.servings}</span>
              </div>
            )}
          </div>

          {/* Intro */}
          <p className="text-muted-foreground italic border-l-2 border-gold pl-4">
            {dish.intro}
          </p>

          {/* Teaser ingredients */}
          <div>
            <h3 className="flex items-center gap-2 text-lg font-serif text-charcoal mb-3">
              <ChefHat className="w-5 h-5 text-gold" />
              {t.recipeModal?.ingredients || 'Ingredients'}
            </h3>
            <ul className="space-y-2">
              {teaserIngredients.map((ingredient, i) => (
                <li
                  key={i}
                  className="flex items-start gap-2 text-sm text-charcoal/80"
                >
                  <span className="text-gold mt-1">{'\u2022'}</span>
                  {String(ingredient)}
                </li>
              ))}
            </ul>
          </div>

          {/* Teaser step */}
          <div>
            <h3 className="text-lg font-serif text-charcoal mb-3">
              {t.recipeModal?.instructions || 'Instructions'}
            </h3>
            <div className="flex gap-4">
              <span className="flex-shrink-0 w-6 h-6 rounded-full bg-gold/10 text-gold text-sm flex items-center justify-center font-medium">
                1
              </span>
              <p className="text-sm text-charcoal/80 leading-relaxed pt-0.5">
                {teaserStep}
              </p>
            </div>
          </div>

          {/* Blurred preview indicator */}
          {hasMoreContent && (
            <div className="relative">
              {/* Fake blurred content */}
              <div className="space-y-3 opacity-30 blur-[2px] select-none pointer-events-none">
                <div className="h-4 bg-stone/20 rounded w-3/4" />
                <div className="h-4 bg-stone/20 rounded w-full" />
                <div className="h-4 bg-stone/20 rounded w-2/3" />
                <div className="h-4 bg-stone/20 rounded w-5/6" />
              </div>

              {/* Overlay CTA */}
              <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-t from-ivory via-ivory/80 to-transparent">
                <div className="text-center px-4">
                  <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center mx-auto mb-3">
                    <Lock className="w-5 h-5 text-gold" />
                  </div>
                  <p className="text-sm text-charcoal font-medium mb-1">
                    {t.authGate?.signUpToSeeFullRecipe || 'Sign up to see full recipe'}
                  </p>
                  <p className="text-xs text-stone">
                    {t.authGate?.freeForever || 'Free forever'}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="sticky bottom-0 bg-ivory border-t border-stone/10 px-6 py-4 space-y-3">
          <Button variant="hero" onClick={onSignUp} className="w-full gap-2">
            <Lock className="w-4 h-4" />
            {t.authGate?.signUpToUnlock || 'Sign up to unlock'}
          </Button>
          <Button variant="ghost" onClick={onClose} className="w-full text-stone">
            {t.authGate?.continueAsGuest || 'Continue as guest'}
          </Button>
        </div>
      </div>
    </div>
  );
}

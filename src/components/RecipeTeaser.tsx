// Recipe Teaser Component - Shows limited preview for FREE TIER authenticated users
// Displays first 2 ingredients and first step with upgrade banner and blurred content

import { Lock, ChefHat, Clock, Users, Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dish } from '@/types/menu';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/i18n/LanguageContext';
import { RecipeSafetyBanner } from '@/components/legal';

interface RecipeTeaserProps {
  dish: Dish;
  onClose: () => void;
  onUpgrade: () => void;
  onMaybeLater: () => void;
}

export function RecipeTeaser({ dish, onClose, onUpgrade, onMaybeLater }: RecipeTeaserProps) {
  const { t } = useLanguage();

  if (!dish.recipe) return null;

  // Get first 2 ingredients and first step for teaser
  const ingredientsArray = Array.isArray(dish.recipe.ingredients)
    ? dish.recipe.ingredients
    : Object.entries(dish.recipe.ingredients).map(([name, qty]) => `${qty} ${name}`);
  const teaserIngredients = ingredientsArray.slice(0, 2);

  const teaserStep = dish.recipe.steps[0];
  const hasMoreContent = ingredientsArray.length > 2 || dish.recipe.steps.length > 1;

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

        {/* AI Safety Banner */}
        <RecipeSafetyBanner />

        {/* Upgrade Banner */}
        <div className="mx-6 mt-4 p-4 bg-gold/5 border border-gold/20 rounded-lg">
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-full bg-gold/10 flex items-center justify-center flex-shrink-0">
              <Star className="w-4 h-4 text-gold" />
            </div>
            <div className="flex-1 min-w-0">
              <h4 className="text-sm font-medium text-charcoal mb-1">
                Unlock Full Recipes
              </h4>
              <p className="text-xs text-muted-foreground">
                Get complete recipes with precise ingredients, step-by-step techniques, and chef's tips.
              </p>
              <button 
                onClick={onUpgrade}
                className="text-xs text-gold hover:text-gold/80 font-medium mt-1 underline underline-offset-2"
              >
                Learn More
              </button>
            </div>
          </div>
        </div>

        {/* Content */}
        <div className="overflow-y-auto max-h-[calc(90vh-320px)] p-6 space-y-6">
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

          {/* Teaser ingredients - first 2 only */}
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

          {/* Teaser step - first step only */}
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

          {/* Blurred preview indicator - shows there's more content */}
          {hasMoreContent && (
            <div className="relative">
              {/* Fake blurred content */}
              <div className="space-y-3 opacity-30 blur-[2px] select-none pointer-events-none">
                <div className="h-4 bg-stone/20 rounded w-3/4" />
                <div className="h-4 bg-stone/20 rounded w-full" />
                <div className="h-4 bg-stone/20 rounded w-2/3" />
                <div className="h-4 bg-stone/20 rounded w-5/6" />
              </div>

              {/* Overlay with lock */}
              <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-t from-ivory via-ivory/80 to-transparent">
                <div className="text-center px-4">
                  <div className="w-10 h-10 rounded-full bg-gold/10 flex items-center justify-center mx-auto mb-2">
                    <Lock className="w-4 h-4 text-gold" />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Upgrade to see full recipe
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer - CTAs */}
        <div className="sticky bottom-0 bg-ivory border-t border-stone/10 px-6 py-4 space-y-3">
          <Button variant="hero" onClick={onUpgrade} className="w-full gap-2">
            <Star className="w-4 h-4" />
            Unlock Full Recipes
          </Button>
          <Button variant="ghost" onClick={onMaybeLater} className="w-full text-stone">
            Maybe later
          </Button>
        </div>
      </div>
    </div>
  );
}

import { X, Clock, Users, ChefHat, Lightbulb } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dish } from '@/types/menu';
import { cn } from '@/lib/utils';
import { RecipeSafetyBanner } from '@/components/legal';
import { useLanguage } from '@/i18n/LanguageContext';

interface RecipeModalProps {
  dish: Dish;
  onClose: () => void;
}

export function RecipeModal({ dish, onClose }: RecipeModalProps) {
  const { t } = useLanguage();
  
  if (!dish.recipe) return null;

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
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Safety Banner */}
        <RecipeSafetyBanner />

        {/* Content */}
        <div className="overflow-y-auto max-h-[calc(90vh-140px)] p-6 space-y-6">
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

          {/* Ingredients */}
          <div>
            <h3 className="flex items-center gap-2 text-lg font-serif text-charcoal mb-3">
              <ChefHat className="w-5 h-5 text-gold" />
              {t.recipeModal.ingredients}
            </h3>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(Array.isArray(dish.recipe.ingredients) 
                ? dish.recipe.ingredients 
                : Object.entries(dish.recipe.ingredients).map(([name, qty]) => `${qty} ${name}`)
              ).map((ingredient, i) => (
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

          {/* Steps */}
          <div>
            <h3 className="text-lg font-serif text-charcoal mb-3">
              {t.recipeModal.instructions}
            </h3>
            <ol className="space-y-4">
              {dish.recipe.steps.map((step, i) => (
                <li key={i} className="flex gap-4">
                  <span className="flex-shrink-0 w-6 h-6 rounded-full bg-gold/10 text-gold text-sm flex items-center justify-center font-medium">
                    {i + 1}
                  </span>
                  <p className="text-sm text-charcoal/80 leading-relaxed pt-0.5">
                    {step}
                  </p>
                </li>
              ))}
            </ol>
          </div>

          {/* Chef's Tips */}
          {dish.recipe.tips && (
            <div className="bg-gold/5 rounded-lg p-4">
              <h3 className="flex items-center gap-2 text-sm font-medium text-gold mb-2">
                <Lightbulb className="w-4 h-4" />
                {t.recipeModal.chefsTips}
              </h3>
              <p className="text-sm text-charcoal/70">
                {dish.recipe.tips}
              </p>
            </div>
          )}

          {/* Origin info */}
          {(dish.harvestCoords || dish.harvestTime || dish.flavorMolecule) && (
            <div className="border-t border-stone/10 pt-4">
              <h3 className="text-xs font-medium text-gold uppercase tracking-wider mb-3">
                {t.recipeModal.provenance}
              </h3>
              <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-stone">
                {dish.harvestCoords && (
                  <span className="flex items-center gap-1">
                    <span className="text-gold">{'\u25C9'}</span> {t.recipeModal.origin}: {dish.harvestCoords}
                  </span>
                )}
                {dish.harvestTime && (
                  <span className="flex items-center gap-1">
                    <span className="text-gold">{'\u25C9'}</span> {t.recipeModal.season}: {dish.harvestTime}
                  </span>
                )}
                {dish.flavorMolecule && (
                  <span className="flex items-center gap-1">
                    <span className="text-gold">{'\u25C9'}</span> {t.recipeModal.key}: {dish.flavorMolecule}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="sticky bottom-0 bg-ivory border-t border-stone/10 px-6 py-4">
          <Button variant="hero" onClick={onClose} className="w-full">
            {t.recipeModal.closeRecipe}
          </Button>
        </div>
      </div>
    </div>
  );
}

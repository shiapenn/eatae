import { useState, useEffect } from 'react';
import { AlertTriangle, X, Heart } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/i18n/LanguageContext';
import { usePreferences } from '@/hooks/usePreferences';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';

// Allergen options
const ALLERGENS = [
  { id: 'peanuts', en: 'Peanuts', zh: '\u82B1\u751F' },
  { id: 'tree_nuts', en: 'Tree nuts', zh: '\u5805\u679C' },
  { id: 'dairy', en: 'Dairy', zh: '\u4E73\u5236\u54C1' },
  { id: 'eggs', en: 'Eggs', zh: '\u9E21\u86CB' },
  { id: 'shellfish', en: 'Shellfish', zh: '\u8D1D\u7C7B' },
  { id: 'wheat_gluten', en: 'Wheat/Gluten', zh: '\u5C0F\u9EA6/\u9EBA\u8D28' },
  { id: 'soy', en: 'Soy', zh: '\u5927\u8C46' },
  { id: 'fish', en: 'Fish', zh: '\u9C7C\u7C7B' },
  { id: 'sesame', en: 'Sesame', zh: '\u829D\u9EBB' },
] as const;

// Dietary restriction categories
const RESTRICTION_CATEGORIES = {
  religious: {
    en: 'Religious',
    zh: '\u5B97\u6559',
    items: [
      { id: 'halal', en: 'Halal', zh: '\u6E05\u771F' },
      { id: 'kosher', en: 'Kosher', zh: '\u72B9\u592A\u6D01\u98DF' },
      { id: 'hindu', en: 'Hindu', zh: '\u5370\u5EA6\u6559' },
      { id: 'buddhist', en: 'Buddhist', zh: '\u4F5B\u6559\u7D20\u98DF' },
      { id: 'jain', en: 'Jain', zh: '\u8006\u90A3\u6559' },
    ],
  },
  ethical: {
    en: 'Ethical',
    zh: '\u4F26\u7406',
    items: [
      { id: 'vegetarian', en: 'Vegetarian', zh: '\u7D20\u98DF' },
      { id: 'vegan', en: 'Vegan', zh: '\u7EAF\u7D20' },
      { id: 'pescatarian', en: 'Pescatarian', zh: '\u9C7C\u7D20' },
    ],
  },
  fasting: {
    en: 'Fasting',
    zh: '\u7981\u98DF',
    items: [
      { id: 'ramadan', en: 'Ramadan', zh: '\u6591\u6708' },
      { id: 'lent', en: 'Lent', zh: '\u5927\u6591\u671F' },
    ],
  },
} as const;

// Conflict definitions
const CONFLICTS: Record<string, string[]> = {
  vegan: ['vegetarian', 'pescatarian'], // Vegan is stricter
  vegetarian: ['pescatarian'], // Vegetarian excludes fish
  halal: ['hindu'], // Different meat restrictions
  kosher: ['hindu'], // Different meat restrictions
};

interface PreferencesAccordionProps {
  onPreferencesChange?: (allergens: string[], restrictions: string[]) => void;
}

export function PreferencesAccordion({ onPreferencesChange }: PreferencesAccordionProps) {
  const { language, t: translations } = useLanguage();
  const t = language === 'zh' ? 'zh' : 'en';
  
  const {
    preferences,
    isLoading,
    updateAllergens,
    updateRestrictions,
    setAccordionExpanded,
    clearAllergens,
    clearRestrictions,
    activeCount,
  } = usePreferences();

  const [expanded, setExpanded] = useState(false);
  const [conflictWarning, setConflictWarning] = useState<string | null>(null);

  // Auto-expand if user has saved preferences
  useEffect(() => {
    if (!isLoading && activeCount > 0) {
      setExpanded(true);
    } else if (!isLoading && preferences.accordionExpanded) {
      setExpanded(true);
    }
  }, [isLoading, activeCount, preferences.accordionExpanded]);

  // Notify parent of preference changes
  useEffect(() => {
    onPreferencesChange?.(preferences.allergens, preferences.restrictions);
  }, [preferences.allergens, preferences.restrictions, onPreferencesChange]);

  const handleExpandToggle = () => {
    const newExpanded = !expanded;
    setExpanded(newExpanded);
    setAccordionExpanded(newExpanded);
  };

  const toggleAllergen = (allergenId: string) => {
    const current = preferences.allergens;
    const newSelection = current.includes(allergenId)
      ? current.filter(id => id !== allergenId)
      : [...current, allergenId];
    updateAllergens(newSelection);
  };

  const toggleRestriction = (restrictionId: string) => {
    const current = preferences.restrictions;
    let newSelection: string[];

    if (current.includes(restrictionId)) {
      newSelection = current.filter(id => id !== restrictionId);
    } else {
      newSelection = [...current, restrictionId];
      
      // Check for conflicts
      const conflicts = CONFLICTS[restrictionId];
      if (conflicts) {
        const conflicting = conflicts.filter(c => current.includes(c));
        if (conflicting.length > 0) {
          // Show warning but allow selection
          setConflictWarning(
            t === 'zh' 
              ? `\u8B66\u544A: ${restrictionId} \u53EF\u80FD\u4E0E ${conflicting.join(', ')} \u51B2\u7A81`
              : `Warning: ${restrictionId} may conflict with ${conflicting.join(', ')}`
          );
          setTimeout(() => setConflictWarning(null), 4000);
        }
      }
    }
    updateRestrictions(newSelection);
  };

  const getLabel = (item: { en: string; zh: string }) => item[t];

  if (isLoading) {
    return (
      <div className="animate-pulse bg-stone-light/50 rounded-lg h-14" />
    );
  }

  return (
    <div className="space-y-3">
      {/* Header - matching Available Equipment style */}
      <Label 
        className="flex items-center gap-2 text-charcoal flex-wrap cursor-pointer"
        onClick={handleExpandToggle}
      >
        <Heart className="w-4 h-4 text-gold" />
        <span>{t === 'zh' ? '\u504F\u597D\u8BBE\u7F6E' : 'Preferences'}</span>
        <span className="text-stone text-xs">
          {t === 'zh' ? '(\u53EF\u9009)' : '(optional)'}
          {activeCount > 0 && ` \u2022 ${activeCount} ${t === 'zh' ? '\u5DF2\u9009' : 'selected'}`}
        </span>
      </Label>

      {/* Collapsed state - show expand button */}
      {!expanded && (
        <button
          type="button"
          onClick={handleExpandToggle}
          className={cn(
            "px-3 py-1.5 text-sm rounded-full border transition-all",
            "bg-ivory text-charcoal border-stone/30 hover:border-gold"
          )}
        >
          {t === 'zh' ? '\u70B9\u51FB\u5C55\u5F00' : 'Click to expand'}
        </button>
      )}

      {/* Expanded Content */}
      {expanded && (
        <div className="space-y-5 animate-fade-up">
          {/* Conflict Warning */}
          {conflictWarning && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-sm">
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              <span>{conflictWarning}</span>
              <button
                onClick={() => setConflictWarning(null)}
                className="ml-auto p-1 hover:bg-amber-100 rounded"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* Allergens Section */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs text-stone uppercase tracking-wider">
                {t === 'zh' ? '\u8FC7\u654F\u539F\u89C4\u907F' : 'Allergens to Avoid'}
              </span>
              {preferences.allergens.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={clearAllergens}
                  className="text-xs text-stone hover:text-charcoal h-auto py-1 px-2"
                >
                  {t === 'zh' ? '\u6E05\u9664' : 'Clear'}
                </Button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {ALLERGENS.map(allergen => (
                <button
                  key={allergen.id}
                  type="button"
                  onClick={() => toggleAllergen(allergen.id)}
                  className={cn(
                    "px-3 py-1.5 text-sm rounded-full border transition-all",
                    preferences.allergens.includes(allergen.id)
                      ? "bg-charcoal text-ivory border-charcoal"
                      : "bg-ivory text-charcoal border-stone/30 hover:border-gold"
                  )}
                  aria-pressed={preferences.allergens.includes(allergen.id)}
                >
                  {getLabel(allergen)}
                </button>
              ))}
            </div>
          </div>

          {/* Dietary Restrictions Section */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-stone uppercase tracking-wider">
                {t === 'zh' ? '\u996E\u98DF\u9650\u5236' : 'Dietary Restrictions'}
              </span>
              {preferences.restrictions.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={clearRestrictions}
                  className="text-xs text-stone hover:text-charcoal h-auto py-1 px-2"
                >
                  {t === 'zh' ? '\u6E05\u9664' : 'Clear'}
                </Button>
              )}
            </div>

            {Object.entries(RESTRICTION_CATEGORIES).map(([categoryKey, category]) => (
              <div key={categoryKey} className="space-y-2">
                <span className="text-xs text-stone/70 uppercase tracking-wider">
                  {category[t]}
                </span>
                <div className="flex flex-wrap gap-2">
                  {category.items.map(item => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleRestriction(item.id)}
                      className={cn(
                        "px-3 py-1.5 text-sm rounded-full border transition-all",
                        preferences.restrictions.includes(item.id)
                          ? "bg-charcoal text-ivory border-charcoal"
                          : "bg-ivory text-charcoal border-stone/30 hover:border-gold"
                      )}
                      aria-pressed={preferences.restrictions.includes(item.id)}
                    >
                      {getLabel(item)}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Collapse button */}
          <button
            type="button"
            onClick={handleExpandToggle}
            className="text-xs text-stone hover:text-charcoal transition-colors"
          >
            {t === 'zh' ? '\u6536\u8D77' : 'Collapse'}
          </button>
        </div>
      )}
    </div>
  );
}

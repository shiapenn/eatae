import { useState, useEffect } from "react";
import { AlertTriangle, X, Heart, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/i18n/LanguageContext";
import { usePreferences } from "@/hooks/usePreferences";
import { Button } from "@/components/ui/button";

// Allergen IDs - labels come from translations
const ALLERGEN_IDS = [
  "peanuts",
  "treeNuts",
  "dairy",
  "eggs",
  "shellfish",
  "wheatGluten",
  "soy",
  "fish",
  "sesame",
] as const;

// Restriction category keys - labels come from translations
const RESTRICTION_CATEGORIES = {
  religious: ["halal", "kosher", "hindu", "buddhist", "jain"],
  ethical: ["vegetarian", "vegan", "pescatarian"],
  fasting: ["ramadan", "lent"],
} as const;

// Conflict definitions
const CONFLICTS: Record<string, string[]> = {
  vegan: ["vegetarian", "pescatarian"],
  vegetarian: ["pescatarian"],
  halal: ["hindu"],
  kosher: ["hindu"],
};

interface PreferencesAccordionProps {
  onPreferencesChange?: (allergens: string[], restrictions: string[]) => void;
  /** Maximum total preferences allowed (allergens + restrictions). Pass -1 for unlimited. */
  maxPreferences?: number;
  /** Callback when user tries to exceed the limit */
  onLimitExceeded?: () => void;
}

export function PreferencesAccordion({
  onPreferencesChange,
  maxPreferences = -1,
  onLimitExceeded,
}: PreferencesAccordionProps) {
  const { t } = useLanguage();
  const prefT = t.preferences;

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

  const expanded = preferences.accordionExpanded;
  const [conflictWarning, setConflictWarning] = useState<string | null>(null);

  // Notify parent of preference changes
  useEffect(() => {
    onPreferencesChange?.(preferences.allergens, preferences.restrictions);
  }, [preferences.allergens, preferences.restrictions, onPreferencesChange]);

  const handleExpandToggle = () => {
    if (isLoading) return;
    setAccordionExpanded(!expanded);
  };

  // Check if adding more preferences would exceed the limit
  const isAtLimit = maxPreferences !== -1 && activeCount >= maxPreferences;

  const toggleAllergen = (allergenId: string) => {
    if (isLoading) return;

    const current = preferences.allergens;
    const isRemoving = current.includes(allergenId);

    // If at limit and trying to add, don't allow and trigger callback
    if (!isRemoving && isAtLimit) {
      onLimitExceeded?.();
      return;
    }

    const newSelection = isRemoving
      ? current.filter((id) => id !== allergenId)
      : [...current, allergenId];
    updateAllergens(newSelection);
  };

  const toggleRestriction = (restrictionId: string) => {
    if (isLoading) return;

    const current = preferences.restrictions;
    const isRemoving = current.includes(restrictionId);

    // If at limit and trying to add, don't allow and trigger callback
    if (!isRemoving && isAtLimit) {
      onLimitExceeded?.();
      return;
    }

    let newSelection: string[];

    if (isRemoving) {
      newSelection = current.filter((id) => id !== restrictionId);
    } else {
      newSelection = [...current, restrictionId];

      // Check for conflicts
      const conflicts = CONFLICTS[restrictionId];
      if (conflicts) {
        const conflicting = conflicts.filter((c) => current.includes(c));
        if (conflicting.length > 0) {
          const label = (key: string) => prefT[key as keyof typeof prefT] || key;
          const warningText = t.common.error || "Warning";
          setConflictWarning(
            `${warningText}: ${label(restrictionId)} → ${conflicting.map(label).join(", ")}`
          );
          setTimeout(() => setConflictWarning(null), 4000);
        }
      }
    }
    updateRestrictions(newSelection);
  };

  // Get label from translations using key
  const getLabel = (key: string) => prefT[key as keyof typeof prefT] || key;

  return (
    <div>
      {/* Header - matching Available Equipment style with dropdown icon */}
      <button
        type="button"
        onClick={handleExpandToggle}
        className="flex items-center gap-2 text-charcoal cursor-pointer w-full text-left"
      >
        <Heart className="w-4 h-4 text-gold" />
        <span className="text-sm font-medium">{prefT.title}</span>
        <span className="text-stone text-xs">
          {prefT.optional}
          {activeCount > 0 && ` • ${activeCount} ${prefT.selected}`}
        </span>
        <ChevronDown
          className={cn(
            "w-4 h-4 text-stone ml-auto transition-transform duration-200",
            expanded && "rotate-180"
          )}
        />
      </button>

      {/* Expanded Content */}
      {expanded && (
        <div className="pt-3 pl-6 animate-fade-up space-y-4">
          {/* Conflict Warning */}
          {conflictWarning && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-warning-subtle border border-warning/40 text-warning-foreground text-sm">
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              <span>{conflictWarning}</span>
              <button
                onClick={() => setConflictWarning(null)}
                className="ml-auto p-1 hover:bg-warning/20 rounded"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* Allergens Section */}
          <div className="space-y-2">
            <div className="flex items-center justify-between h-6">
              <span className="text-xs text-stone uppercase tracking-wider">
                {prefT.allergensToAvoid}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={clearAllergens}
                className={cn(
                  "text-xs text-stone hover:text-charcoal h-6 py-0 px-2 transition-opacity",
                  preferences.allergens.length > 0 ? "opacity-100" : "opacity-0 pointer-events-none"
                )}
              >
                {prefT.clear}
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {ALLERGEN_IDS.map((allergenId) => (
                <button
                  key={allergenId}
                  type="button"
                  onClick={() => toggleAllergen(allergenId)}
                  className={cn(
                    "px-3 py-1.5 text-sm rounded-full border transition-all",
                    preferences.allergens.includes(allergenId)
                      ? "bg-charcoal text-ivory border-charcoal"
                      : "bg-ivory text-charcoal border-stone/30 hover:border-gold"
                  )}
                  aria-pressed={preferences.allergens.includes(allergenId)}
                >
                  {getLabel(allergenId)}
                </button>
              ))}
            </div>
          </div>

          {/* Dietary Restrictions Section */}
          <div className="space-y-3">
            <div className="flex items-center justify-between h-6">
              <span className="text-xs text-stone uppercase tracking-wider">
                {prefT.dietaryRestrictions}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={clearRestrictions}
                className={cn(
                  "text-xs text-stone hover:text-charcoal h-6 py-0 px-2 transition-opacity",
                  preferences.restrictions.length > 0
                    ? "opacity-100"
                    : "opacity-0 pointer-events-none"
                )}
              >
                {prefT.clear}
              </Button>
            </div>

            {Object.entries(RESTRICTION_CATEGORIES).map(([categoryKey, itemIds]) => (
              <div key={categoryKey} className="space-y-1.5">
                <span className="text-xs text-stone/70 uppercase tracking-wider">
                  {getLabel(categoryKey)}
                </span>
                <div className="flex flex-wrap gap-2">
                  {itemIds.map((itemId) => (
                    <button
                      key={itemId}
                      type="button"
                      onClick={() => toggleRestriction(itemId)}
                      className={cn(
                        "px-3 py-1.5 text-sm rounded-full border transition-all",
                        preferences.restrictions.includes(itemId)
                          ? "bg-charcoal text-ivory border-charcoal"
                          : "bg-ivory text-charcoal border-stone/30 hover:border-gold"
                      )}
                      aria-pressed={preferences.restrictions.includes(itemId)}
                    >
                      {getLabel(itemId)}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

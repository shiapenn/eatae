/**
 * PreferencesAccordion (Step 2 Expansion — Phase 4)
 *
 * ## Modification Guide
 * - **Add a category or item**: Update `src/data/preferences/categories.ts`
 *   and `src/data/preferences/items.ts`. This component renders directly from
 *   those registries — no edits required here for new taxonomy entries.
 * - **Conflict UI**: Driven entirely by `evaluate()` in
 *   `src/lib/conflictEngine.ts`. Disabled items get greyed out; warnings emit
 *   an amber dot + banner; auto-added items render as read-only "derived" chips.
 * - **Single-select categories**: Read from `category.selectionMode === "single"`.
 * - **Paywall cap**: Pass `maxPreferences`; cap is summed across all
 *   categories + custom (see `activeCount` in `usePreferences`).
 */

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, X, Heart, ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLanguage } from "@/i18n/LanguageContext";
import { usePreferences } from "@/hooks/usePreferences";
import { Button } from "@/components/ui/button";
import { CustomChipInput } from "@/components/ui/CustomChipInput";
import {
  PREFERENCE_CATEGORIES,
  type PreferenceCategoryId,
} from "@/data/preferences/categories";
import { PREFERENCE_ITEMS } from "@/data/preferences/items";
import { evaluate, type ConflictWarning } from "@/lib/conflictEngine";

interface PreferencesAccordionProps {
  onPreferencesChange?: (
    byCategory: Record<string, string[]>,
    custom: Record<string, string[]>
  ) => void;
  /** Maximum total preferences (byCategory + custom). -1 = unlimited. */
  maxPreferences?: number;
  onLimitExceeded?: () => void;
  /** Cooking-method selections, for cross-registry conflict evaluation. */
  selectedCookingMethods?: string[];
  /** Optional dining date for temporal conflicts (e.g. Ramadan window). */
  diningDate?: string;
}

export function PreferencesAccordion({
  onPreferencesChange,
  maxPreferences = -1,
  onLimitExceeded,
  selectedCookingMethods = [],
  diningDate,
}: PreferencesAccordionProps) {
  const { t } = useLanguage();
  const prefT = t.preferences as Record<string, string>;
  const conflictT = (t as unknown as { conflicts?: Record<string, string> }).conflicts ?? {};

  const {
    preferences,
    isLoading,
    updateByCategory,
    updateCustom,
    clearCategory,
    setAccordionExpanded,
    activeCount,
  } = usePreferences();

  const expanded = preferences.accordionExpanded;
  const [openCategory, setOpenCategory] = useState<string | null>(null);
  const [dismissedWarnings, setDismissedWarnings] = useState<Set<string>>(new Set());

  const allSelectedPrefIds = useMemo(() => {
    return Object.values(preferences.byCategory).flat();
  }, [preferences.byCategory]);

  const conflictResult = useMemo(
    () => evaluate(allSelectedPrefIds, selectedCookingMethods, undefined, undefined, diningDate),
    [allSelectedPrefIds, selectedCookingMethods, diningDate]
  );

  // Push conflict state up so parent (or sibling Equipment) can react if needed.
  // Skip the initial emit while preferences are still loading to avoid a
  // second paint in InputForm from the default empty hydrate.
  useEffect(() => {
    if (isLoading) return;
    onPreferencesChange?.(preferences.byCategory, preferences.custom);
  }, [isLoading, preferences.byCategory, preferences.custom, onPreferencesChange]);


  const getLabel = (key: string) => prefT[key] ?? key;

  const isAtLimit = maxPreferences !== -1 && activeCount >= maxPreferences;

  const itemsByCategory = useMemo(() => {
    const map = new Map<string, typeof PREFERENCE_ITEMS>();
    for (const it of PREFERENCE_ITEMS) {
      const arr = map.get(it.categoryId) ?? [];
      arr.push(it);
      map.set(it.categoryId, arr);
    }
    return map;
  }, []);

  const toggleItem = (categoryId: PreferenceCategoryId, itemId: string) => {
    if (isLoading) return;
    if (conflictResult.disabled.has(itemId)) return;

    const current = preferences.byCategory[categoryId] ?? [];
    const isSelected = current.includes(itemId);
    const category = PREFERENCE_CATEGORIES.find((c) => c.id === categoryId);

    if (!isSelected && isAtLimit) {
      onLimitExceeded?.();
      return;
    }

    let next: string[];
    if (category?.selectionMode === "single") {
      next = isSelected ? [] : [itemId];
    } else {
      next = isSelected ? current.filter((id) => id !== itemId) : [...current, itemId];
    }
    updateByCategory(categoryId, next);
  };

  const addCustom = (categoryId: PreferenceCategoryId, value: string) => {
    if (isAtLimit) {
      onLimitExceeded?.();
      return;
    }
    const current = preferences.custom[categoryId] ?? [];
    if (current.includes(value)) return;
    updateCustom(categoryId, [...current, value]);
  };

  const removeCustom = (categoryId: PreferenceCategoryId, value: string) => {
    const current = preferences.custom[categoryId] ?? [];
    updateCustom(categoryId, current.filter((v) => v !== value));
  };

  const formatWarning = (w: ConflictWarning) => {
    const tpl = conflictT[w.conflictType] ?? `${w.triggeredBy} ↔ ${w.conflictingWith.join(", ")}`;
    return tpl
      .replace("{{a}}", getLabel(w.triggeredBy))
      .replace("{{b}}", w.conflictingWith.map(getLabel).join(", "));
  };

  const visibleWarnings = conflictResult.warnings.filter(
    (w) => !dismissedWarnings.has(`${w.triggeredBy}|${w.conflictingWith.join(",")}`)
  );

  return (
    <div>
      <button
        type="button"
        onClick={() => !isLoading && setAccordionExpanded(!expanded)}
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

      {expanded && (
        <div className="pt-3 pl-6 animate-fade-up space-y-3">
          {visibleWarnings.length > 0 && (
            <div className="space-y-1.5">
              {visibleWarnings.map((w, i) => {
                const key = `${w.triggeredBy}|${w.conflictingWith.join(",")}`;
                return (
                  <div
                    key={`${key}-${i}`}
                    className="flex items-center gap-2 p-2 rounded-md bg-warning-subtle border border-warning/40 text-charcoal text-xs"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0 text-warning" />

                    <span className="flex-1">{formatWarning(w)}</span>
                    <button
                      type="button"
                      onClick={() =>
                        setDismissedWarnings((prev) => new Set(prev).add(key))
                      }
                      className="p-0.5 hover:bg-warning/20 rounded"
                      aria-label="Dismiss"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {PREFERENCE_CATEGORIES.map((category) => {
            const items = itemsByCategory.get(category.id) ?? [];
            const selected = preferences.byCategory[category.id] ?? [];
            const customEntries = preferences.custom[category.id] ?? [];
            const isOpen = openCategory === category.id;
            const subCount = selected.length + customEntries.length;
            const isSingle = category.selectionMode === "single";

            return (
              <div key={category.id} className="border border-stone/10 rounded-md">
                <button
                  type="button"
                  onClick={() => setOpenCategory(isOpen ? null : category.id)}
                  className="w-full flex items-center gap-2 px-3 py-2 text-left text-sm text-charcoal hover:bg-stone-light/40"
                >
                  {isOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 text-stone" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-stone" />
                  )}
                  <span className="font-medium">{getLabel(category.id)}</span>
                  {subCount > 0 && (
                    <span className="ml-auto text-xs text-stone">
                      {subCount} {prefT.selected}
                    </span>
                  )}
                </button>

                {isOpen && (
                  <div className="px-3 pb-3 pt-1 space-y-2 animate-fade-up">
                    {subCount > 0 && (
                      <div className="flex justify-end">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => clearCategory(category.id)}
                          className="text-xs text-stone hover:text-charcoal h-6 py-0 px-2"
                        >
                          {prefT.clear}
                        </Button>
                      </div>
                    )}
                    <div
                      className="flex flex-wrap gap-2"
                      role={isSingle ? "radiogroup" : undefined}
                    >
                      {items.map((item) => {
                        const isSelected = selected.includes(item.id);
                        const isDisabled = conflictResult.disabled.has(item.id) && !isSelected;
                        // (autoAdded chips rendered separately below)

                        const hasWarning = conflictResult.warnings.some(
                          (w) => w.triggeredBy === item.id || w.conflictingWith.includes(item.id)
                        );

                        return (
                          <button
                            key={item.id}
                            type="button"
                            disabled={isDisabled}
                            onClick={() => toggleItem(category.id, item.id)}
                            role={isSingle ? "radio" : undefined}
                            aria-checked={isSingle ? isSelected : undefined}
                            aria-pressed={!isSingle ? isSelected : undefined}
                            className={cn(
                              "px-3 py-1.5 text-sm rounded-full border transition-all flex items-center gap-1.5",
                              isSelected
                                ? "bg-charcoal text-ivory border-charcoal"
                                : "bg-ivory text-charcoal border-stone/30 hover:border-gold",
                              isDisabled && "opacity-40 cursor-not-allowed hover:border-stone/30"
                            )}
                          >
                            {getLabel(item.id)}
                            {hasWarning && !isDisabled && (
                              <span className="w-1.5 h-1.5 rounded-full bg-warning" />
                            )}
                          </button>
                        );
                      })}

                      {/* Derived / auto-added chips (read-only) */}
                      {[...conflictResult.autoAdded]
                        .filter((id) => {
                          const item = PREFERENCE_ITEMS.find((p) => p.id === id);
                          return item?.categoryId === category.id;
                        })
                        .map((id) => (
                          <span
                            key={`auto-${id}`}
                            className="px-3 py-1.5 text-sm rounded-full border border-dashed border-gold/60 text-stone bg-ivory cursor-default"
                            title="Auto-added by derived rule"
                          >
                            {getLabel(id)}
                          </span>
                        ))}

                      {/* Custom user entries */}
                      {customEntries.map((entry) => (
                        <button
                          key={`custom-${entry}`}
                          type="button"
                          onClick={() => removeCustom(category.id, entry)}
                          className="px-3 py-1.5 text-sm rounded-full border bg-charcoal text-ivory border-charcoal flex items-center gap-1.5"
                        >
                          {entry}
                          <X className="w-3 h-3" />
                        </button>
                      ))}


                      <CustomChipInput
                        addLabel={prefT.addCustom ?? "+ Custom"}
                        placeholder={prefT.customPlaceholder ?? "Type and press Enter"}
                        disabled={isAtLimit}
                        onAdd={(v) => addCustom(category.id, v)}
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

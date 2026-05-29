/**
 * usePreferences hook (Step 2 Expansion — Phase 4)
 *
 * ## Modification Guide
 * - **Add a category**: Update the registries in `src/data/preferences/*`.
 *   This hook stays agnostic — it just stores `byCategory` keyed by
 *   `PreferenceCategoryId`.
 * - **Legacy shape**: Pre-Step-2 records use `{ allergens, restrictions }`.
 *   `migrateLegacy()` folds them into `byCategory` via the taxonomy mapping
 *   and persists the result. Idempotent — running it twice is a no-op.
 * - **Persistence**: Authenticated users → `profiles.dietary_preferences`
 *   (jsonb). Guests → `localStorage[STORAGE_KEY]`.
 */

import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { getCategoryIdForItem } from "@/data/preferences/items";
import type { PreferenceCategoryId } from "@/data/preferences/categories";

export interface DietaryPreferences {
  /** Canonical: category id → selected item ids. */
  byCategory: Record<string, string[]>;
  /** Category id → user-typed custom entries. */
  custom: Record<string, string[]>;
  accordionExpanded: boolean;
  /** @deprecated Legacy alias derived from `byCategory.allergens`. */
  allergens: string[];
  /** @deprecated Legacy alias for any non-allergen restriction. */
  restrictions: string[];
}

const DEFAULT_PREFERENCES: DietaryPreferences = {
  byCategory: {},
  custom: {},
  accordionExpanded: false,
  allergens: [],
  restrictions: [],
};

const STORAGE_KEY = "eatae_dietary_prefs";

/** Fold a legacy `{ allergens, restrictions }` payload into `byCategory`. */
function migrateLegacy(raw: unknown): DietaryPreferences {
  const r = (raw ?? {}) as Partial<DietaryPreferences> & {
    allergens?: string[];
    restrictions?: string[];
  };

  const byCategory: Record<string, string[]> = { ...(r.byCategory ?? {}) };
  const custom: Record<string, string[]> = { ...(r.custom ?? {}) };

  const push = (catId: string, id: string) => {
    const list = byCategory[catId] ?? [];
    if (!list.includes(id)) byCategory[catId] = [...list, id];
  };

  // Legacy allergens always land in the 'allergens' category.
  for (const a of r.allergens ?? []) {
    push("allergens", a);
  }
  // Legacy restrictions are routed by the taxonomy.
  for (const id of r.restrictions ?? []) {
    const catId = getCategoryIdForItem(id);
    if (catId) push(catId, id);
    else {
      // Unknown ids fall back to ingredientExclusions and warn once.
      if (typeof console !== "undefined") {
        console.warn(`[usePreferences] Unknown legacy preference id: ${id}`);
      }
      push("ingredientExclusions", id);
    }
  }

  return {
    byCategory,
    custom,
    accordionExpanded: !!r.accordionExpanded,
    allergens: byCategory["allergens"] ?? [],
    restrictions: deriveLegacyRestrictions(byCategory),
  };
}

/** Recompute the legacy `restrictions` alias (everything except allergens + custom). */
function deriveLegacyRestrictions(byCategory: Record<string, string[]>): string[] {
  const out: string[] = [];
  for (const [cat, ids] of Object.entries(byCategory)) {
    if (cat === "allergens") continue;
    out.push(...ids);
  }
  return out;
}

function reconcileAliases(prefs: DietaryPreferences): DietaryPreferences {
  return {
    ...prefs,
    allergens: prefs.byCategory["allergens"] ?? [],
    restrictions: deriveLegacyRestrictions(prefs.byCategory),
  };
}

export function usePreferences() {
  const { user } = useAuth();
  const [preferences, setPreferences] = useState<DietaryPreferences>(DEFAULT_PREFERENCES);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    loadPreferences();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const loadPreferences = async () => {
    setIsLoading(true);
    try {
      if (user) {
        const { data, error } = await supabase
          .from("profiles")
          .select("dietary_preferences")
          .eq("user_id", user.id)
          .single();

        if (!error && data?.dietary_preferences) {
          const raw = data.dietary_preferences;
          const migrated = migrateLegacy(raw);
          setPreferences(migrated);
          // Only persist if the migration actually changed the shape — avoids
          // a write-storm on every mount for already-migrated profiles.
          const before = JSON.stringify(raw);
          const after = JSON.stringify(migrated);
          if (before !== after) {
            void supabase
              .from("profiles")
              .update({ dietary_preferences: JSON.parse(after) })
              .eq("user_id", user.id);
          }
        }
      } else {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored) {
          try {
            const migrated = migrateLegacy(JSON.parse(stored));
            setPreferences(migrated);
            const after = JSON.stringify(migrated);
            if (stored !== after) localStorage.setItem(STORAGE_KEY, after);
          } catch {
            // Invalid JSON, use defaults
          }
        }
      }
    } catch (error) {
      console.error("Error loading preferences:", error);
    } finally {
      setIsLoading(false);
    }
  };


  const savePreferences = useCallback(
    async (newPrefs: DietaryPreferences) => {
      setIsSaving(true);
      try {
        if (user) {
          await supabase
            .from("profiles")
            .update({ dietary_preferences: JSON.parse(JSON.stringify(newPrefs)) })
            .eq("user_id", user.id);
        } else {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(newPrefs));
        }
      } catch (error) {
        console.error("Error saving preferences:", error);
      } finally {
        setIsSaving(false);
      }
    },
    [user]
  );

  const updatePrefs = useCallback(
    (updater: (prev: DietaryPreferences) => DietaryPreferences) => {
      setPreferences((prev) => {
        const next = reconcileAliases(updater(prev));
        void savePreferences(next);
        return next;
      });
    },
    [savePreferences]
  );

  const updateByCategory = useCallback(
    (categoryId: PreferenceCategoryId, ids: string[]) => {
      updatePrefs((prev) => ({
        ...prev,
        byCategory: { ...prev.byCategory, [categoryId]: ids },
      }));
    },
    [updatePrefs]
  );

  const updateCustom = useCallback(
    (categoryId: PreferenceCategoryId, entries: string[]) => {
      updatePrefs((prev) => ({
        ...prev,
        custom: { ...prev.custom, [categoryId]: entries },
      }));
    },
    [updatePrefs]
  );

  const clearCategory = useCallback(
    (categoryId: PreferenceCategoryId) => {
      updatePrefs((prev) => {
        const nextByCat = { ...prev.byCategory };
        const nextCustom = { ...prev.custom };
        delete nextByCat[categoryId];
        delete nextCustom[categoryId];
        return { ...prev, byCategory: nextByCat, custom: nextCustom };
      });
    },
    [updatePrefs]
  );

  const setAccordionExpanded = useCallback(
    (expanded: boolean) => {
      updatePrefs((prev) => ({ ...prev, accordionExpanded: expanded }));
    },
    [updatePrefs]
  );

  const clearAll = useCallback(() => {
    updatePrefs((prev) => ({ ...prev, byCategory: {}, custom: {} }));
  }, [updatePrefs]);

  // ── Deprecated wrappers (kept for any external caller) ──
  const updateAllergens = useCallback(
    (allergens: string[]) => updateByCategory("allergens", allergens),
    [updateByCategory]
  );
  const updateRestrictions = useCallback(
    (_restrictions: string[]) => {
      // No-op safe wrapper — legacy callers should migrate to updateByCategory.
      if (typeof console !== "undefined") {
        console.warn("[usePreferences] updateRestrictions is deprecated; use updateByCategory.");
      }
    },
    []
  );
  const clearAllergens = useCallback(() => clearCategory("allergens"), [clearCategory]);
  const clearRestrictions = useCallback(() => {
    updatePrefs((prev) => {
      const next = { ...prev.byCategory };
      for (const cat of Object.keys(next)) if (cat !== "allergens") delete next[cat];
      return { ...prev, byCategory: next };
    });
  }, [updatePrefs]);

  // Active count summed across all categories + custom.
  const activeCount =
    Object.values(preferences.byCategory).reduce((n, ids) => n + ids.length, 0) +
    Object.values(preferences.custom).reduce((n, ids) => n + ids.length, 0);

  return {
    preferences,
    isLoading,
    isSaving,
    updateByCategory,
    updateCustom,
    clearCategory,
    setAccordionExpanded,
    clearAll,
    activeCount,
    // deprecated
    updateAllergens,
    updateRestrictions,
    clearAllergens,
    clearRestrictions,
  };
}

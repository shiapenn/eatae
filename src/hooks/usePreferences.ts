import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

export interface DietaryPreferences {
  allergens: string[];
  restrictions: string[];
  accordionExpanded: boolean;
}

const DEFAULT_PREFERENCES: DietaryPreferences = {
  allergens: [],
  restrictions: [],
  accordionExpanded: false,
};

const STORAGE_KEY = "eatae_dietary_prefs";

export function usePreferences() {
  const { user } = useAuth();
  const [preferences, setPreferences] = useState<DietaryPreferences>(DEFAULT_PREFERENCES);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // Load preferences on mount
  useEffect(() => {
    loadPreferences();
  }, [user]);

  const loadPreferences = async () => {
    setIsLoading(true);
    try {
      if (user) {
        // Load from database for authenticated users
        const { data, error } = await supabase
          .from("profiles")
          .select("dietary_preferences")
          .eq("user_id", user.id)
          .single();

        if (!error && data?.dietary_preferences) {
          const dbPrefs = data.dietary_preferences as unknown as DietaryPreferences;
          setPreferences({
            allergens: dbPrefs.allergens || [],
            restrictions: dbPrefs.restrictions || [],
            accordionExpanded: dbPrefs.accordionExpanded || false,
          });
        }
      } else {
        // Load from localStorage for guests
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored) {
          try {
            const parsed = JSON.parse(stored);
            setPreferences({
              allergens: parsed.allergens || [],
              restrictions: parsed.restrictions || [],
              accordionExpanded: parsed.accordionExpanded || false,
            });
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
          // Save to database for authenticated users
          // Cast to Json type for Supabase
          await supabase
            .from("profiles")
            .update({
              dietary_preferences: JSON.parse(JSON.stringify(newPrefs)),
            })
            .eq("user_id", user.id);
        } else {
          // Save to localStorage for guests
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
        const next = updater(prev);
        void savePreferences(next);
        return next;
      });
    },
    [savePreferences]
  );

  const updateAllergens = useCallback(
    (allergens: string[]) => {
      updatePrefs((prev) => ({ ...prev, allergens }));
    },
    [updatePrefs]
  );

  const updateRestrictions = useCallback(
    (restrictions: string[]) => {
      updatePrefs((prev) => ({ ...prev, restrictions }));
    },
    [updatePrefs]
  );

  const setAccordionExpanded = useCallback(
    (expanded: boolean) => {
      updatePrefs((prev) => ({ ...prev, accordionExpanded: expanded }));
    },
    [updatePrefs]
  );

  const clearAllergens = useCallback(() => {
    updatePrefs((prev) => ({ ...prev, allergens: [] }));
  }, [updatePrefs]);

  const clearRestrictions = useCallback(() => {
    updatePrefs((prev) => ({ ...prev, restrictions: [] }));
  }, [updatePrefs]);

  const clearAll = useCallback(() => {
    updatePrefs((prev) => ({ ...prev, allergens: [], restrictions: [] }));
  }, [updatePrefs]);

  // Count of active preferences (for badge display)
  const activeCount = preferences.allergens.length + preferences.restrictions.length;

  return {
    preferences,
    isLoading,
    isSaving,
    updateAllergens,
    updateRestrictions,
    setAccordionExpanded,
    clearAllergens,
    clearRestrictions,
    clearAll,
    activeCount,
  };
}

import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';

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

const STORAGE_KEY = 'whateat_dietary_prefs';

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
          .from('profiles')
          .select('dietary_preferences')
          .eq('user_id', user.id)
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
      console.error('Error loading preferences:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const savePreferences = useCallback(async (newPrefs: DietaryPreferences) => {
    setIsSaving(true);
    try {
      if (user) {
        // Save to database for authenticated users
        // Cast to Json type for Supabase
        await supabase
          .from('profiles')
          .update({ 
            dietary_preferences: JSON.parse(JSON.stringify(newPrefs))
          })
          .eq('user_id', user.id);
      } else {
        // Save to localStorage for guests
        localStorage.setItem(STORAGE_KEY, JSON.stringify(newPrefs));
      }
    } catch (error) {
      console.error('Error saving preferences:', error);
    } finally {
      setIsSaving(false);
    }
  }, [user]);

  const updateAllergens = useCallback((allergens: string[]) => {
    const newPrefs = { ...preferences, allergens };
    setPreferences(newPrefs);
    savePreferences(newPrefs);
  }, [preferences, savePreferences]);

  const updateRestrictions = useCallback((restrictions: string[]) => {
    const newPrefs = { ...preferences, restrictions };
    setPreferences(newPrefs);
    savePreferences(newPrefs);
  }, [preferences, savePreferences]);

  const setAccordionExpanded = useCallback((expanded: boolean) => {
    const newPrefs = { ...preferences, accordionExpanded: expanded };
    setPreferences(newPrefs);
    savePreferences(newPrefs);
  }, [preferences, savePreferences]);

  const clearAllergens = useCallback(() => {
    const newPrefs = { ...preferences, allergens: [] };
    setPreferences(newPrefs);
    savePreferences(newPrefs);
  }, [preferences, savePreferences]);

  const clearRestrictions = useCallback(() => {
    const newPrefs = { ...preferences, restrictions: [] };
    setPreferences(newPrefs);
    savePreferences(newPrefs);
  }, [preferences, savePreferences]);

  const clearAll = useCallback(() => {
    const newPrefs = { allergens: [], restrictions: [], accordionExpanded: preferences.accordionExpanded };
    setPreferences(newPrefs);
    savePreferences(newPrefs);
  }, [preferences.accordionExpanded, savePreferences]);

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

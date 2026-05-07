// Authentication gate hook for feature protection
// Tracks intended actions for post-signup redirect

import { useState, useCallback } from "react";
import { User } from "@supabase/supabase-js";
import { useLanguage } from "@/i18n/LanguageContext";

export type GatedFeature = "view_recipe" | "save_menu" | "export_pdf" | "regenerate_menu";

export interface IntendedAction {
  feature: GatedFeature;
  menuId?: string;
  dishIndex?: number;
  timestamp: number;
}

const INTENDED_ACTION_KEY = "eatae_intended_action";

export interface UseAuthGateReturn {
  isGated: boolean;
  gatedFeature: GatedFeature | null;
  showGate: boolean;
  setShowGate: (show: boolean) => void;
  checkAccess: (feature: GatedFeature, user: User | null) => boolean;
  triggerGate: (feature: GatedFeature, context?: { menuId?: string; dishIndex?: number }) => void;
  getFeatureMessage: (feature: GatedFeature) => {
    title: string;
    description: string;
    valueProp: string[];
  };
  saveIntendedAction: (action: IntendedAction) => void;
  getIntendedAction: () => IntendedAction | null;
  clearIntendedAction: () => void;
  continueAsGuest: () => void;
}

export function useAuthGate(): UseAuthGateReturn {
  const { t } = useLanguage();
  const [showGate, setShowGate] = useState(false);
  const [gatedFeature, setGatedFeature] = useState<GatedFeature | null>(null);

  // Check if user has access to a feature
  const checkAccess = useCallback((_feature: GatedFeature, user: User | null): boolean => {
    // All gated features require authentication
    return !!user;
  }, []);

  // Trigger the auth gate for a specific feature
  const triggerGate = useCallback(
    (feature: GatedFeature, context?: { menuId?: string; dishIndex?: number }) => {
      setGatedFeature(feature);
      setShowGate(true);

      // Save intended action for post-signup redirect
      const action: IntendedAction = {
        feature,
        menuId: context?.menuId,
        dishIndex: context?.dishIndex,
        timestamp: Date.now(),
      };
      saveIntendedAction(action);
    },
    []
  );

  // Get feature-specific messaging with i18n support
  const getFeatureMessage = useCallback(
    (feature: GatedFeature) => {
      const messages: Record<
        GatedFeature,
        { title: string; description: string; valueProp: string[] }
      > = {
        view_recipe: {
          title: t.upgradeTriggers?.authRecipe?.title || "Unlock Full Recipes",
          description:
            t.upgradeTriggers?.authRecipe?.description ||
            "Sign up to view complete recipes with ingredients and step-by-step instructions.",
          valueProp: [
            t.upgradeTriggers?.authRecipe?.prop1 ||
              "Full ingredient lists with precise measurements",
            t.upgradeTriggers?.authRecipe?.prop2 || "Step-by-step cooking instructions",
            t.upgradeTriggers?.authRecipe?.prop3 || "Chef's tips and techniques",
            t.upgradeTriggers?.authRecipe?.prop4 || "Save recipes to your personal collection",
          ],
        },
        save_menu: {
          title: t.upgradeTriggers?.authSave?.title || "Save Your Menus",
          description:
            t.upgradeTriggers?.authSave?.description ||
            "Create a free account to save menus and access them anytime.",
          valueProp: [
            t.upgradeTriggers?.authSave?.prop1 || "Save menus to your collection",
            t.upgradeTriggers?.authSave?.prop2 || "Access your menus from any device",
            t.upgradeTriggers?.authSave?.prop3 || "Share menus with friends and family",
            t.upgradeTriggers?.authSave?.prop4 || "Build your personal recipe library",
          ],
        },
        export_pdf: {
          title: t.upgradeTriggers?.authPdf?.title || "Export Full PDF",
          description:
            t.upgradeTriggers?.authPdf?.description ||
            "Sign up for complete PDF exports with professional formatting.",
          valueProp: [
            t.upgradeTriggers?.authPdf?.prop1 || "All dishes with full details",
            t.upgradeTriggers?.authPdf?.prop2 || "Elegant A4 template designs",
            t.upgradeTriggers?.authPdf?.prop3 || "Print-ready formatting",
            t.upgradeTriggers?.authPdf?.prop4 || "Share as digital menu cards",
          ],
        },
        regenerate_menu: {
          title: t.upgradeTriggers?.authRegenerate?.title || "Refresh Your Menu",
          description:
            t.upgradeTriggers?.authRegenerate?.description ||
            "Create a free account to generate new menu variations and track your usage.",
          valueProp: [
            t.upgradeTriggers?.authRegenerate?.prop1 || "Generate unlimited menu variations",
            t.upgradeTriggers?.authRegenerate?.prop2 || "Track your weekly usage",
            t.upgradeTriggers?.authRegenerate?.prop3 || "Save your favorite menus",
            t.upgradeTriggers?.authRegenerate?.prop4 || "Access full recipes with techniques",
          ],
        },
      };
      return messages[feature];
    },
    [t]
  );

  // Session storage for intended action
  const saveIntendedAction = useCallback((action: IntendedAction) => {
    try {
      sessionStorage.setItem(INTENDED_ACTION_KEY, JSON.stringify(action));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const getIntendedAction = useCallback((): IntendedAction | null => {
    try {
      const raw = sessionStorage.getItem(INTENDED_ACTION_KEY);
      if (!raw) return null;
      const action = JSON.parse(raw) as IntendedAction;

      // Expire after 30 minutes
      if (Date.now() - action.timestamp > 30 * 60 * 1000) {
        clearIntendedAction();
        return null;
      }

      return action;
    } catch {
      return null;
    }
  }, []);

  const clearIntendedAction = useCallback(() => {
    try {
      sessionStorage.removeItem(INTENDED_ACTION_KEY);
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Allow user to continue as guest (close modal without auth)
  const continueAsGuest = useCallback(() => {
    setShowGate(false);
    setGatedFeature(null);
  }, []);

  return {
    isGated: showGate,
    gatedFeature,
    showGate,
    setShowGate,
    checkAccess,
    triggerGate,
    getFeatureMessage,
    saveIntendedAction,
    getIntendedAction,
    clearIntendedAction,
    continueAsGuest,
  };
}

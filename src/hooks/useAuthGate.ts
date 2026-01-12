// Authentication gate hook for feature protection
// Tracks intended actions for post-signup redirect

import { useState, useCallback } from 'react';
import { User } from '@supabase/supabase-js';

export type GatedFeature = 'view_recipe' | 'save_menu' | 'export_pdf';

export interface IntendedAction {
  feature: GatedFeature;
  menuId?: string;
  dishIndex?: number;
  timestamp: number;
}

const INTENDED_ACTION_KEY = 'whateat_intended_action';

// Feature-specific messaging
const FEATURE_MESSAGES: Record<GatedFeature, { title: string; description: string; valueProp: string[] }> = {
  view_recipe: {
    title: 'Unlock Full Recipes',
    description: 'Sign up to view complete recipes with ingredients and step-by-step instructions.',
    valueProp: [
      'Full ingredient lists with precise measurements',
      'Step-by-step cooking instructions',
      "Chef's tips and techniques",
      'Save recipes to your personal collection',
    ],
  },
  save_menu: {
    title: 'Save Your Menus',
    description: 'Create a free account to save menus and access them anytime.',
    valueProp: [
      'Save unlimited menus to your collection',
      'Access your menus from any device',
      'Share menus with friends and family',
      'Build your personal recipe library',
    ],
  },
  export_pdf: {
    title: 'Export Full PDF',
    description: 'Sign up for complete PDF exports with professional formatting.',
    valueProp: [
      'All dishes with full details',
      'Elegant A4 template designs',
      'Print-ready formatting',
      'Share as digital menu cards',
    ],
  },
};

export interface UseAuthGateReturn {
  isGated: boolean;
  gatedFeature: GatedFeature | null;
  showGate: boolean;
  setShowGate: (show: boolean) => void;
  checkAccess: (feature: GatedFeature, user: User | null) => boolean;
  triggerGate: (feature: GatedFeature, context?: { menuId?: string; dishIndex?: number }) => void;
  getFeatureMessage: (feature: GatedFeature) => typeof FEATURE_MESSAGES['view_recipe'];
  saveIntendedAction: (action: IntendedAction) => void;
  getIntendedAction: () => IntendedAction | null;
  clearIntendedAction: () => void;
  continueAsGuest: () => void;
}

export function useAuthGate(): UseAuthGateReturn {
  const [showGate, setShowGate] = useState(false);
  const [gatedFeature, setGatedFeature] = useState<GatedFeature | null>(null);

  // Check if user has access to a feature
  const checkAccess = useCallback((feature: GatedFeature, user: User | null): boolean => {
    // All gated features require authentication
    return !!user;
  }, []);

  // Trigger the auth gate for a specific feature
  const triggerGate = useCallback((feature: GatedFeature, context?: { menuId?: string; dishIndex?: number }) => {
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
  }, []);

  // Get feature-specific messaging
  const getFeatureMessage = useCallback((feature: GatedFeature) => {
    return FEATURE_MESSAGES[feature];
  }, []);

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

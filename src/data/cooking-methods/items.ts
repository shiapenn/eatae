/**
 * Cooking Method Items Registry
 *
 * ## Modification Guide
 * - **Add an item**: Append to `COOKING_METHOD_ITEMS`. The `id` MUST match an
 *   existing entry in `DEVICES` (`src/types/menu.ts`) — that constant is the
 *   permanent backward-compat key set for saved menus and payloads.
 * - **isPremium**: Mirrors the `PREMIUM_DEVICES` set from `src/types/menu.ts`.
 *   Do not diverge — paywall gating reads from this registry now, but the
 *   result must remain identical to the legacy constant.
 * - **conflictsWith**: May reference preference ids (e.g. `lowFat`) OR other
 *   cooking-method ids. The conflict engine handles both.
 * - **Sync to Edge**: Mirror to `supabase/functions/_shared/taxonomy.ts`.
 */

import type { CookingMethodCategoryId } from "./categories";
import type { ConflictType } from "@/data/preferences/items";

export interface CookingMethodItem {
  id: string;
  categoryId: CookingMethodCategoryId;
  isPremium: boolean;
  conflictType: ConflictType | null;
  conflictsWith: string[];
}

export const COOKING_METHOD_ITEMS: CookingMethodItem[] = [
  // Frying Methods
  {
    id: "stir-frying",
    categoryId: "fryingMethods",
    isPremium: false,
    conflictType: null,
    conflictsWith: [],
  },
  {
    id: "pan-frying",
    categoryId: "fryingMethods",
    isPremium: false,
    conflictType: "softPreference",
    conflictsWith: ["lowFat"],
  },
  {
    id: "deep-frying",
    categoryId: "fryingMethods",
    isPremium: false,
    conflictType: "methodCompatibility",
    conflictsWith: ["lowFat", "gerdFriendly", "heartHealth"],
  },
  {
    id: "sauteing",
    categoryId: "fryingMethods",
    isPremium: false,
    conflictType: null,
    conflictsWith: [],
  },
  {
    id: "shallow-fry",
    categoryId: "fryingMethods",
    isPremium: false,
    conflictType: "methodCompatibility",
    conflictsWith: ["lowFat"],
  },
  {
    id: "tempura",
    categoryId: "fryingMethods",
    isPremium: true,
    conflictType: "hardConstraint",
    conflictsWith: ["gluten", "celiacDisease"],
  },
  {
    id: "griddle-cooking",
    categoryId: "fryingMethods",
    isPremium: false,
    conflictType: null,
    conflictsWith: [],
  },
  {
    id: "wok-cooking",
    categoryId: "fryingMethods",
    isPremium: false,
    conflictType: null,
    conflictsWith: [],
  },

  // Water-Based Cooking
  {
    id: "boiling",
    categoryId: "waterBasedCooking",
    isPremium: false,
    conflictType: null,
    conflictsWith: [],
  },
  {
    id: "simmering",
    categoryId: "waterBasedCooking",
    isPremium: false,
    conflictType: null,
    conflictsWith: [],
  },
  {
    id: "steaming",
    categoryId: "waterBasedCooking",
    isPremium: false,
    conflictType: null,
    conflictsWith: [],
  },
  {
    id: "pressure-cooking",
    categoryId: "waterBasedCooking",
    isPremium: false,
    conflictType: null,
    conflictsWith: [],
  },
  {
    id: "slow-cooking",
    categoryId: "waterBasedCooking",
    isPremium: false,
    conflictType: null,
    conflictsWith: [],
  },
  {
    id: "poaching",
    categoryId: "waterBasedCooking",
    isPremium: false,
    conflictType: null,
    conflictsWith: [],
  },
  {
    id: "blanching",
    categoryId: "waterBasedCooking",
    isPremium: false,
    conflictType: null,
    conflictsWith: [],
  },
  {
    id: "coconut-milk-stew",
    categoryId: "waterBasedCooking",
    isPremium: false,
    conflictType: "softPreference",
    conflictsWith: ["lowFat"],
  },

  // Oven & Dry-Heat
  {
    id: "roasting",
    categoryId: "ovenDryHeat",
    isPremium: false,
    conflictType: null,
    conflictsWith: [],
  },
  {
    id: "baking",
    categoryId: "ovenDryHeat",
    isPremium: false,
    conflictType: null,
    conflictsWith: [],
  },
  {
    id: "gratin",
    categoryId: "ovenDryHeat",
    isPremium: false,
    conflictType: "medicalConflict",
    conflictsWith: ["dairy", "lactoseIntolerance"],
  },
  {
    id: "convection-cooking",
    categoryId: "ovenDryHeat",
    isPremium: false,
    conflictType: null,
    conflictsWith: [],
  },
  {
    id: "en-papillote",
    categoryId: "ovenDryHeat",
    isPremium: false,
    conflictType: null,
    conflictsWith: [],
  },
  {
    id: "broiling",
    categoryId: "ovenDryHeat",
    isPremium: false,
    conflictType: null,
    conflictsWith: [],
  },

  // Fire & Grill
  {
    id: "grilling",
    categoryId: "fireGrillCooking",
    isPremium: false,
    conflictType: null,
    conflictsWith: [],
  },
  {
    id: "char-grill",
    categoryId: "fireGrillCooking",
    isPremium: false,
    conflictType: null,
    conflictsWith: [],
  },
  {
    id: "asado",
    categoryId: "fireGrillCooking",
    isPremium: true,
    conflictType: "ethicalConflict",
    conflictsWith: ["vegan", "vegetarian"],
  },
  {
    id: "shawarma",
    categoryId: "fireGrillCooking",
    isPremium: true,
    conflictType: "ethicalConflict",
    conflictsWith: ["vegan", "vegetarian"],
  },
  {
    id: "tandoori",
    categoryId: "fireGrillCooking",
    isPremium: true,
    conflictType: null,
    conflictsWith: [],
  },
  {
    id: "rotisserie-cooking",
    categoryId: "fireGrillCooking",
    isPremium: true,
    conflictType: "ethicalConflict",
    conflictsWith: ["vegan"],
  },

  // Braising & Stewing
  {
    id: "braising",
    categoryId: "braisingStewing",
    isPremium: false,
    conflictType: null,
    conflictsWith: [],
  },
  {
    id: "claypot-cooking",
    categoryId: "braisingStewing",
    isPremium: true,
    conflictType: null,
    conflictsWith: [],
  },

  // Smoking & Preservation
  {
    id: "fermentation",
    categoryId: "smokingPreservation",
    isPremium: true,
    conflictType: "medicalConflict",
    conflictsWith: ["histamineIntolerance", "lowOdorFoods"],
  },
  {
    id: "canning-pickling",
    categoryId: "smokingPreservation",
    isPremium: true,
    conflictType: "softPreference",
    conflictsWith: ["lowSodium"],
  },
  {
    id: "smoking-hot",
    categoryId: "smokingPreservation",
    isPremium: true,
    conflictType: "softPreference",
    conflictsWith: ["lowOdorFoods", "histamineIntolerance"],
  },
  {
    id: "smoking-cold",
    categoryId: "smokingPreservation",
    isPremium: true,
    conflictType: "softPreference",
    conflictsWith: ["lowOdorFoods", "histamineIntolerance"],
  },

  // Precision & Modernist
  {
    id: "sous-vide",
    categoryId: "precisionModernist",
    isPremium: true,
    conflictType: null,
    conflictsWith: [],
  },
  {
    id: "microwaving",
    categoryId: "precisionModernist",
    isPremium: false,
    conflictType: null,
    conflictsWith: [],
  },
  {
    id: "induction-cooking",
    categoryId: "precisionModernist",
    isPremium: false,
    conflictType: null,
    conflictsWith: [],
  },
  {
    id: "flambe",
    categoryId: "precisionModernist",
    isPremium: true,
    conflictType: "hardConstraint",
    conflictsWith: ["noAlcohol"],
  },

  // Specialty Regional
  {
    id: "rice-sushi-prep",
    categoryId: "specialtyRegional",
    isPremium: true,
    conflictType: "hardConstraint",
    conflictsWith: ["noRawFoods"],
  },
  {
    id: "tostada",
    categoryId: "specialtyRegional",
    isPremium: false,
    conflictType: "softPreference",
    conflictsWith: ["lowCarb"],
  },
  {
    id: "cold-brew",
    categoryId: "specialtyRegional",
    isPremium: false,
    conflictType: null,
    conflictsWith: [],
  },
];

const METHOD_MAP = new Map<string, CookingMethodItem>(COOKING_METHOD_ITEMS.map((m) => [m.id, m]));

export function getCookingMethodById(id: string): CookingMethodItem | undefined {
  return METHOD_MAP.get(id);
}

export function getCookingMethodsByCategory(
  categoryId: CookingMethodCategoryId
): CookingMethodItem[] {
  return COOKING_METHOD_ITEMS.filter((m) => m.categoryId === categoryId);
}

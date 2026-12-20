/**
 * allergen-patterns.ts
 * Deterministic bilingual hard-constraint allergen/restriction keyword validator.
 */

import { DERIVED_RULE_EXPANSIONS } from "../_shared/taxonomy.ts";
import type { MenuResponse } from "./menu-schema.ts";
import type { MenuInput } from "./types.ts";

export interface AllergenViolation {
  constraintId: string;
  dishIndex: number;
  dishName: string;
  matchedTerm: string;
  field: "name" | "nameCn" | "intro" | "unitCost" | "ingredient";
}

export interface AllergenValidation {
  ok: boolean;
  code: "allergen_violation";
  violations: AllergenViolation[];
  message: string;
}

interface ConstraintPattern {
  en?: RegExp;
  zh?: RegExp;
  /** Compound phrases that should NOT trigger a match (e.g. "coconut milk" for dairy). */
  safePhrases?: RegExp[];
}

const NEGATION_PREFIX = /(?:^|[\s,(（/-])(?:no|without|free\s+of|不含|无)\s+$/i;
const NEGATION_SUFFIX = /^\s*(?:-?\s*free\b|不含|无)/i;

const SHELLFISH_EN =
  /\b(shrimp|prawns?|crabs?|lobsters?|oysters?|clams?|mussels?|scallops?|crayfish|crawfish|langoustine|abalone|squid|calamari|octopus)\b/i;
const SHELLFISH_ZH = /(虾|蟹|螃蟹|龙虾|牡蛎|生蚝|蛤|蛤蜊|贻贝|青口|扇贝|鲍鱼|鱿鱼|章鱼)/;

const FISH_EN =
  /\b(fish|salmon|tuna|cod|trout|mackerel|sardines?|anchov(?:y|ies)|halibut|sea\s*bass|snapper|tilapia|carp|eel|bonito|dashi)\b/i;
const FISH_ZH = /(三文鱼|金枪鱼|鳕鱼|鲈鱼|鳗鱼|柴鱼|鱼露|鱼片|鱼肉|草鱼|鲫鱼|带鱼|黄鱼)/;

const DAIRY_PATTERN: ConstraintPattern = {
  en: /\b(milk|cream|butter(?!nut)|cheese|yogurt|yoghurt|whey|casein|ghee|parmesan|mozzarella|cheddar|ricotta|mascarpone|paneer)\b/i,
  zh: /(牛奶|奶油|黄油|奶酪|芝士|酸奶|乳清|炼乳)/,
  safePhrases: [
    /\b(?:coconut|almond|oat|soy|rice|cashew|plant)\s+milk\b/gi,
    /\b(?:coconut|cashew)\s+cream\b/gi,
    /\b(?:cocoa|peanut|almond|cashew|shea)\s+butter\b/gi,
    /\bdairy[-\s]?free\b/gi,
  ],
};

const EGG_PATTERN: ConstraintPattern = {
  en: /\b(eggs?(?!plant)|egg\s*yolks?|egg\s*whites?|mayonnaise|aioli|meringue|custard)\b/i,
  zh: /(鸡蛋|鸭蛋|鹌鹑蛋|蛋黄|蛋白|蛋液|蛋黄酱)/,
  safePhrases: [/\begg[-\s]?free\b/gi],
};

const GLUTEN_PATTERN: ConstraintPattern = {
  en: /\b(wheat|flour|bread|pasta|noodles?|spaghetti|barley|rye|couscous|seitan|soy\s*sauce|breadcrumbs?|croutons?|panko|tempura|udon|ramen|dumpling\s*wrappers?)\b/i,
  zh: /(小麦|面粉|面包|意面|面条|大麦|黑麦|酱油|生抽|老抽|饺子皮)/,
  safePhrases: [
    /\b(?:rice|glutinous\s+rice|almond|coconut|corn|chickpea|tapioca|buckwheat|potato)\s+flour\b/gi,
    /\b(?:rice|glass|cellophane|sweet\s+potato|soba)\s+noodles?\b/gi,
    /\bgluten[-\s]?free\b/gi,
  ],
};

const CONSTRAINT_PATTERNS: Record<string, ConstraintPattern> = {
  peanuts: {
    en: /\bpeanuts?\b/i,
    zh: /(花生)/,
    safePhrases: [/\bpeanut[-\s]?free\b/gi],
  },
  treeNuts: {
    en: /\b(almonds?|walnuts?|cashews?|pistachios?|hazelnuts?|pecans?|macadamias?|pine\s*nuts?|brazil\s*nuts?|chestnuts?)\b/i,
    zh: /(杏仁|核桃|腰果|开心果|榛子|松子|碧根果|夏威夷果|栗子)/,
    safePhrases: [/\bnut[-\s]?free\b/gi],
  },
  dairy: DAIRY_PATTERN,
  noDairy: DAIRY_PATTERN,
  lactoseIntolerance: DAIRY_PATTERN,
  eggs: EGG_PATTERN,
  noEggs: EGG_PATTERN,
  shellfish: { en: SHELLFISH_EN, zh: SHELLFISH_ZH },
  noShellfish: { en: SHELLFISH_EN, zh: SHELLFISH_ZH },
  fish: { en: FISH_EN, zh: FISH_ZH },
  noFish: { en: FISH_EN, zh: FISH_ZH },
  noSeafood: {
    en: new RegExp(`${SHELLFISH_EN.source}|${FISH_EN.source}`, "i"),
    zh: new RegExp(`${SHELLFISH_ZH.source}|${FISH_ZH.source}`),
  },
  gluten: GLUTEN_PATTERN,
  wheatGluten: GLUTEN_PATTERN,
  glutenSensitivity: GLUTEN_PATTERN,
  celiacDisease: GLUTEN_PATTERN,
  soy: {
    en: /\b(soy(?:\s*sauce|\s*milk|\s*beans?)?|tofu|tempeh|edamame|miso|tamari|natto)\b/i,
    zh: /(大豆|黄豆|酱油|生抽|老抽|豆腐|豆浆|毛豆|味噌|纳豆)/,
    safePhrases: [/\bsoy[-\s]?free\b/gi],
  },
  sesame: {
    en: /\b(sesame|tahini)\b/i,
    zh: /(芝麻|麻油|芝麻酱)/,
    safePhrases: [/\bsesame[-\s]?free\b/gi],
  },
  noPork: {
    en: /\b(pork|bacon|ham|prosciutto|pancetta|lard|chorizo|salami|pepperoni|char\s*siu)\b/i,
    zh: /(猪肉|培根|火腿|猪油|五花肉|排骨|叉烧)/,
  },
  noBeef: {
    en: /\b(beef|steak|veal|brisket|sirloin|ribeye|wagyu|oxtail|short\s*ribs?)\b/i,
    zh: /(牛肉|牛排|牛腩|和牛|牛尾)/,
  },
  noGarlic: {
    en: /\bgarlic\b/i,
    zh: /(大蒜|蒜蓉|蒜末|蒜瓣|蒜头)/,
  },
  noOnion: {
    en: /\b(onions?|shallots?|scallions?|spring\s*onions?|leeks?|chives?)\b/i,
    zh: /(洋葱|红葱头|青葱|香葱|大葱|韭葱)/,
  },
  noAlcohol: {
    en: /\b(wine|beer|sake|mirin|shaoxing|brandy|cognac|whiskey|whisky|rum|vodka|bourbon|champagne|sherry|liqueur|marsala|kirsch)\b/i,
    zh: /(红酒|白酒|啤酒|清酒|味醂|绍兴酒|料酒|黄酒|白兰地|朗姆酒)/,
    safePhrases: [
      /\b(?:rice|red\s+wine|white\s+wine|apple\s+cider|shaoxing)\s+vinegar\b/gi,
      /\balcohol[-\s]?free\b/gi,
      /\bnon[-\s]?alcoholic\b/gi,
    ],
  },
};

function collectActiveHardConstraints(input: MenuInput): string[] {
  const ids = new Set<string>();
  const add = (id: string | undefined) => {
    if (id && id !== "None" && id !== "none") ids.add(id);
  };

  for (const a of input.allergens ?? []) add(a);
  for (const r of input.restrictions ?? []) add(r);
  add(input.ethicalDiet);

  const byCat = input.preferencesByCategory ?? {};
  for (const cat of [
    "allergens",
    "intolerancesSensitivities",
    "ingredientExclusions",
    "ethicalLifestyleDiets",
    "religiousRestrictions",
  ]) {
    for (const item of byCat[cat] ?? []) add(item);
  }

  // Expand derived rules (e.g. vegan -> noDairy/noEggs/noFish/noShellfish)
  for (const id of [...ids]) {
    const derived = DERIVED_RULE_EXPANSIONS[id];
    if (derived) {
      for (const d of derived) ids.add(d);
    }
  }

  return [...ids].filter((id) => id in CONSTRAINT_PATTERNS);
}

function findPatternMatch(text: string, pattern: ConstraintPattern): string | null {
  if (!text) return null;
  let cleaned = text;
  if (pattern.safePhrases) {
    for (const safe of pattern.safePhrases) {
      cleaned = cleaned.replace(safe, " ");
    }
  }

  for (const regex of [pattern.en, pattern.zh]) {
    if (!regex) continue;
    const match = regex.exec(cleaned);
    if (!match) continue;
    const before = cleaned.slice(Math.max(0, match.index - 20), match.index);
    const after = cleaned.slice(match.index + match[0].length, match.index + match[0].length + 15);
    if (NEGATION_PREFIX.test(before) || NEGATION_SUFFIX.test(after)) {
      continue;
    }
    return match[0];
  }
  return null;
}

export function validateAllergens(menu: MenuResponse, input: MenuInput): AllergenValidation {
  const activeConstraints = collectActiveHardConstraints(input);
  const violations: AllergenViolation[] = [];

  for (const constraintId of activeConstraints) {
    const pattern = CONSTRAINT_PATTERNS[constraintId];
    if (!pattern) continue;

    menu.dishes.forEach((dish, dishIndex) => {
      const fields: Array<{ field: AllergenViolation["field"]; text: string }> = [
        { field: "name", text: dish.name ?? "" },
        { field: "nameCn", text: dish.nameCn ?? "" },
        { field: "intro", text: dish.intro ?? "" },
        { field: "unitCost", text: dish.unitCost ?? "" },
      ];
      for (const ing of dish.recipe?.ingredients ?? []) {
        fields.push({ field: "ingredient", text: ing });
      }

      for (const { field, text } of fields) {
        const matchedTerm = findPatternMatch(text, pattern);
        if (matchedTerm) {
          violations.push({
            constraintId,
            dishIndex,
            dishName: dish.name,
            matchedTerm,
            field,
          });
          // One violation per (constraintId, dishIndex) is enough for clear reporting
          break;
        }
      }
    });
  }

  const ok = violations.length === 0;
  return {
    ok,
    code: "allergen_violation",
    violations,
    message: ok
      ? "No hard-constraint allergen keywords detected."
      : `Detected ${violations.length} potential hard-constraint violation(s): ${violations
          .slice(0, 5)
          .map((v) => `${v.constraintId} ("${v.matchedTerm}" in "${v.dishName}")`)
          .join("; ")}.`,
  };
}

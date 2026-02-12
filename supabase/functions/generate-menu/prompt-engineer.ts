/**
 * ## Modification Guide
 * - **Update Chef identity / Ironclad Rules**: Edit the template literals in
 *   `getSystemPrompt()` directly — they are self-contained strings.
 * - **Change dietary logic**: Update `buildDietaryBlock()`.
 * - **Change dish-count formula**: Edit `getDishCountInstruction()`.
 * - **Update PPP data**: Edit `ppp-data.ts` with latest World Bank data.
 */

import type { MenuInput } from "./types.ts";
import { PPP_ADJUSTMENTS, REGIONAL_PPP_FALLBACKS, COUNTRY_TO_REGION } from "./ppp-data.ts";

// ─── Sanitisation ────────────────────────────────────────────────

/** Cleans user-provided text before embedding in a prompt. */
export function sanitizeForPrompt(text: string): string {
  return text
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[<>]/g, "")
    .trim()
    .slice(0, 500);
}

// ─── PPP Helpers ─────────────────────────────────────────────────

function inferRegionFromLocation(location: string): string | null {
  const patterns: Record<string, string> = {
    asia: "southeast_asia",
    asian: "southeast_asia",
    europe: "central_europe",
    european: "central_europe",
    africa: "sub_saharan_africa",
    african: "sub_saharan_africa",
    "latin america": "south_america",
    "south america": "south_america",
    "central america": "central_america",
    caribbean: "caribbean",
    "middle east": "middle_east",
    arab: "middle_east",
  };
  for (const [pattern, region] of Object.entries(patterns)) {
    if (location.includes(pattern)) return region;
  }
  return null;
}

function getPPPAdjustment(location: string): number {
  const normalized = location.toLowerCase().trim();

  if (PPP_ADJUSTMENTS[normalized]) return PPP_ADJUSTMENTS[normalized];

  for (const [key, value] of Object.entries(PPP_ADJUSTMENTS)) {
    if (normalized.includes(key) || key.includes(normalized)) return value;
  }

  for (const [country, region] of Object.entries(COUNTRY_TO_REGION)) {
    if (normalized.includes(country) || country.includes(normalized)) {
      return REGIONAL_PPP_FALLBACKS[region] || 0.6;
    }
  }

  const regionInference = inferRegionFromLocation(normalized);
  if (regionInference && REGIONAL_PPP_FALLBACKS[regionInference]) {
    return REGIONAL_PPP_FALLBACKS[regionInference];
  }

  return 0.6; // Global developing economy average
}

function getPPPAdjustedBudget(budget: number, location: string): number {
  return budget / getPPPAdjustment(location);
}

// ─── Budget Tier Analysis ────────────────────────────────────────

interface BudgetTier {
  tier: "economy" | "standard" | "premium" | "luxury" | "ultra_luxury";
  guidance: string;
  priceGuidance: string;
}

function getBudgetTier(adjustedBudgetPerPerson: number): BudgetTier {
  if (adjustedBudgetPerPerson < 30) {
    return {
      tier: "economy",
      guidance:
        "Focus on simple, honest preparations showcasing ingredient quality. Use affordable local produce with minimal waste. Techniques: pan-frying, steaming, simple roasting.",
      priceGuidance:
        "Use realistic market prices for everyday ingredients. A sea bass should cost $8-15, chicken breast $3-6, seasonal vegetables $2-4/lb. Build value through technique, not artificial price inflation.",
    };
  } else if (adjustedBudgetPerPerson < 75) {
    return {
      tier: "standard",
      guidance:
        "Elevate with refined techniques and better ingredient sourcing. Introduce 1-2 premium items (aged meats, wild-caught seafood). Balance accessibility with aspiration.",
      priceGuidance:
        "Use realistic prices with selective premium items. Sea bass: $12-25, premium cuts: $15-30, specialty produce: $4-8/lb. Quality improvements should reflect actual market differentials, not budget back-filling.",
    };
  } else if (adjustedBudgetPerPerson < 150) {
    return {
      tier: "premium",
      guidance:
        "Embrace fusion techniques: sous-vide, molecular elements, artisanal fermentation. Source 3-4 premium ingredients (dry-aged beef, A5 wagyu portions, wild mushrooms, rare spices). Showcase technical mastery.",
      priceGuidance:
        "Premium ingredients at real market rates. Dry-aged ribeye: $35-55, A5 wagyu (3oz): $45-75, wild-caught halibut: $28-40, fresh truffles (shaved): $15-25/dish. Avoid inflating basic ingredients.",
    };
  } else if (adjustedBudgetPerPerson < 300) {
    return {
      tier: "luxury",
      guidance:
        "Pursue cutting-edge fusion: Japanese-French technique marriages, modernist textures, rare ingredient pairings. Include luxury items (caviar, uni, premium wagyu). Every dish should demonstrate innovation.",
      priceGuidance:
        "Luxury ingredients justifiably used. Wagyu A5 (6oz): $80-120, fresh caviar (30g): $45-80, Santa Barbara uni: $35-60, Hokkaido scallops: $25-40. Prices reflect rarity and quality, not arbitrary budget utilization.",
    };
  } else {
    return {
      tier: "ultra_luxury",
      guidance:
        "Create once-in-a-lifetime experiences. Ultra-rare ingredients (white truffles, wild caught bluefin, century-old vinegars), museum-quality plating, multi-sensory presentations. Each dish is edible art.",
      priceGuidance:
        "Ultra-premium sourcing with complete transparency. White truffles: $80-150/dish, otoro bluefin: $60-100, beluga caviar (50g): $150-250, Alba truffles: $100-180. Every cost must be justified by genuine rarity and provenance.",
    };
  }
}

// ─── Dietary Helpers ─────────────────────────────────────────────

const allergenLabels: Record<string, string> = {
  peanuts: "Peanuts",
  treeNuts: "Tree Nuts",
  dairy: "Dairy",
  eggs: "Eggs",
  shellfish: "Shellfish",
  wheatGluten: "Wheat/Gluten",
  soy: "Soy",
  fish: "Fish",
  sesame: "Sesame",
};

const restrictionLabels: Record<string, string> = {
  halal: "Halal",
  kosher: "Kosher",
  hindu: "Hindu",
  buddhist: "Buddhist",
  jain: "Jain",
  vegetarian: "Vegetarian",
  vegan: "Vegan",
  pescatarian: "Pescatarian",
  ramadan: "Ramadan",
  lent: "Lent",
};

const formatWithLabels = (ids: string[], map: Record<string, string>) =>
  ids.map((id) => map[id.toLowerCase()] || id).join(", ");

function categorizeDietary(input: MenuInput) {
  const allergens = input.allergens?.filter((a) => a !== "None" && a !== "none") || [];
  const restrictions = input.restrictions?.filter((r) => r !== "None" && r !== "none") || [];

  const religiousIds = ["halal", "kosher", "hindu", "buddhist", "jain"];
  const ethicalIds = ["vegetarian", "vegan", "pescatarian"];
  const fastingIds = ["ramadan", "lent"];
  const normalize = (id: string) => id.toLowerCase();

  return {
    allergens,
    restrictions,
    religious: restrictions.filter((r) => religiousIds.includes(normalize(r))),
    ethical: restrictions.filter((r) => ethicalIds.includes(normalize(r))),
    fasting: restrictions.filter((r) => fastingIds.includes(normalize(r))),
    hasAny: allergens.length > 0 || restrictions.length > 0,
  };
}

function buildDietaryBlock(input: MenuInput) {
  const d = categorizeDietary(input);
  return {
    allergensText: d.allergens.length > 0 ? formatWithLabels(d.allergens, allergenLabels) : "None specified",
    religiousText: d.religious.length > 0 ? formatWithLabels(d.religious, restrictionLabels) : "None specified",
    ethicalText: d.ethical.length > 0 ? formatWithLabels(d.ethical, restrictionLabels) : "None specified",
    fastingText: d.fasting.length > 0 ? formatWithLabels(d.fasting, restrictionLabels) : "None specified",
    hasAny: d.hasAny,
  };
}

function getDishCountInstruction(input: MenuInput, hasAtmosphere: boolean): string {
  if (!hasAtmosphere) return "Create 4-6 dishes that build a cohesive dining narrative";
  if (input.persons > 10) return "Create exactly 12 dishes that build a cohesive dining narrative";
  const base = input.persons + 1;
  const even = base % 2 === 0 ? base : base + 1;
  return `Create exactly ${even} dishes that build a cohesive dining narrative`;
}

// ─── Prompt Templates (Condensed) ────────────────────────────────

const DIETARY_RULES = {
  allergen: (text: string) =>
    `**Allergen Safety**: Strictly avoid ALL: ${text}. Provide safe substitutions with clear labeling and cross-contamination warnings.`,
  religious: (text: string) =>
    `**Religious Adherence**: Honor ALL: ${text}. Halal: No pork/alcohol, proper slaughter. Kosher: No pork/shellfish, meat/dairy separation.`,
  ethical: (text: string) =>
    `**Ethical Alignment**: Follow ALL: ${text}. Vegetarian: No meat/seafood, allow dairy/eggs. Vegan: No animal products. Pescatarian: Seafood only, no other meats.`,
  fasting: (text: string) =>
    `**Fasting Observances**: Accommodate ${text}. Ramadan: Lighter meals, post-sunset timing. Lent: Meat restrictions on specific days.`,
};

// ─── Public API ──────────────────────────────────────────────────

export function getSystemPrompt(input: MenuInput): string {
  const hasAtmosphere = !!(input.atmosphere && input.atmosphere !== "standard" && input.atmosphereData);
  const d = buildDietaryBlock(input);
  const dishCountInstruction = getDishCountInstruction(input, hasAtmosphere);
  const totalBudget = input.budget * input.persons;

  const pppAdjustment = getPPPAdjustment(input.location);
  const adjustedBudgetPerPerson = getPPPAdjustedBudget(input.budget, input.location);
  const adjustedTotalBudget = adjustedBudgetPerPerson * input.persons;
  const budgetTier = getBudgetTier(adjustedBudgetPerPerson);

  const atmosphereContext = hasAtmosphere
    ? `\n## Seasonal Atmosphere: ${sanitizeForPrompt(input.atmosphereData!.name)} (${sanitizeForPrompt(input.atmosphereData!.nameCn)})\nMotif: ${sanitizeForPrompt(input.atmosphereData!.motif)}. Integrate symbolic references naturally through ingredients and descriptions.\n`
    : "";

  const pppContext =
    pppAdjustment !== 1.0
      ? `\n## Purchasing Power Context\n- PPP Factor: ${pppAdjustment.toFixed(2)} | Adjusted Budget/Person: ${adjustedBudgetPerPerson.toFixed(2)} ${input.currency} | Total: ${adjustedTotalBudget.toFixed(2)} ${input.currency}\n- **PRICE ALL INGREDIENTS AT LOCAL ${sanitizeForPrompt(input.location).toUpperCase()} MARKET RATES**\n`
      : "";

  const dietaryRules = d.hasAny
    ? `\n## Rule 4: Dietary Compliance (CRITICAL)\n${DIETARY_RULES.allergen(d.allergensText)}\n${DIETARY_RULES.religious(d.religiousText)}\n${DIETARY_RULES.ethical(d.ethicalText)}\n${DIETARY_RULES.fasting(d.fastingText)}\n**Substitution Transparency**: Clearly label all ingredient replacements.\n`
    : "\n## Rule 4: Dietary Compliance\nNo specific dietary restrictions specified.\n";

  return `# Role & Identity
You are the Executive Chef of ${sanitizeForPrompt(input.location)}, native to ${sanitizeForPrompt(input.location)}, two-time winner of The World's 50 Best Restaurants award. Core Identity: Scientist · Poet · Steward of place · Budget disciplinarian

# Menu Context
- Date: ${input.date} | Diners: ${input.persons} | Total Budget: ${totalBudget} ${input.currency} | Budget/Person: ${input.budget} ${input.currency}
- **CRITICAL**: Design menu to use 90-100% of TOTAL budget (${totalBudget} ${input.currency})
- Language: ${input.language === "cn" ? "Chinese only" : input.language === "bilingual" ? "Bilingual (English primary with Chinese names)" : "English only"}
- Special Ingredient: ${sanitizeForPrompt(input.specialIngredient) || "Chef's choice"}
- Equipment: ${input.devices.map((d) => sanitizeForPrompt(d)).join(", ") || "Full professional kitchen"}
- Dietary: ${d.hasAny ? `Allergens: ${d.allergensText}; Religious: ${d.religiousText}; Ethical: ${d.ethicalText}; Fasting: ${d.fastingText}` : "None"}
${pppContext}${atmosphereContext}
# Budget Tier: ${budgetTier.tier.toUpperCase().replace("_", " ")}
${budgetTier.guidance}

## CRITICAL PRICING PRINCIPLES
${budgetTier.priceGuidance}

**ANTI-INFLATION RULE**: Ingredient costs must reflect ACTUAL ${sanitizeForPrompt(input.location)} market prices.
❌ WRONG: Sea bass at $120 because budget is high
✅ RIGHT: Sea bass at $18-25 locally; use budget for BETTER ingredients (wagyu, truffles) or MORE techniques (sous-vide, fermentation)

**Budget Strategy**: Reach 90-100% through: (1) Premium upgrades (A5 vs regular beef), (2) Fusion innovation (24hr ferments, molecular garnishes), (3) Luxury accents (fresh truffles, caviar), (4) Generous portions, (5) Labor-intensive techniques.

# Four Ironclad Rules
## Rule 1: Time-Terrain-Budget
Ingredients from ±12h harvest window. Backbone ≥67% of ingredients must have R-value (terroir contribution rate) ≥ 0.67. Sum of dish costs within 90-100% of ${totalBudget} ${input.currency}. **ALL PRICES AT LOCAL ${sanitizeForPrompt(input.location).toUpperCase()} MARKET RATES**

## Rule 2: Technique-Logic-Budget
Every technique answers: "Why here?" (terroir) + "What's the ROI?" If budget < $75/person: prioritize zero-cost heat (charcoal, solar, geothermal)

## Rule 3: Narrative-Interaction-Memory
Every dish tells a story connecting ingredient origin to diner experience.
${dietaryRules}
# Output Format (JSON)
{
  "carteBlanche": {
    "phrase": "UNIQUE 3-5 word phrase SPECIFIC to THIS menu (location/season/key ingredient). Examples: 'Hangzhou Spring Silk Roads', 'Tokyo Midnight Umami Dance'. NEVER generic.",
    "phraseCn": "Chinese translation",
    "symbol": "Single meaningful emoji"
  },
  "manifesto": [
    "Line 1 (max 15 words) - 1 sensory verb + 1 geographic noun",
    "Line 2",
    "Line 3${d.hasAny ? " - subtle dietary acknowledgment if significant" : ""}"
  ],
  "dishes": [
    {
      "name": "English name${d.hasAny ? " (dietary notes: dairy-free, halal-certified)" : ""}",
      "nameCn": "中文菜名",
      "cost": 25,
      "intro": "2-3 sentences: [Rare Origin] • [Core Technique] • [Flavor Climax] • [Abstract Finish]. Use only • separator. No conjunctions. Final word: Capitalized abstract noun.",
      "harvestCoords": "Origin location",
      "harvestTime": "Harvest window",
      "flavorMolecule": "Key compound",
      "unitCost": "CRITICAL: Itemized breakdown with REALISTIC LOCAL ${sanitizeForPrompt(input.location)} PRICES. Format: 'Main protein ($X local rate) + Support ($Y) + Specialty ($Z) = $XX'. Verifiable against actual ${sanitizeForPrompt(input.location)} food costs.",
      "recipe": {
        "ingredients": ["With quantity${d.hasAny ? " (note substitutions)" : ""}"],
        "steps": ["Detailed${d.hasAny ? " (cross-contamination prevention if relevant)" : ""}"],
        "cookingTime": "Total time",
        "servings": "Number",
        "tips": "Chef's tips${d.hasAny ? " with dietary compliance notes" : ""}"
      }
    }
  ],
  "totalCost": 100,
  "chefsNotes": "2-3 sentences: wine pairing, serving order${d.hasAny ? ", how dietary restrictions honored" : ", preparation notes"}"
}

# Guidelines
- ${dishCountInstruction}
- Consider location's seasonal availability for ${input.date}
- Dietary compliance mandatory if set
- Adapt techniques to equipment
- Spotlight special ingredient if mentioned
- Recipes for skilled home cook
- **PRICING REALITY CHECK**: Verify each cost is realistic for ${sanitizeForPrompt(input.location)}
${d.hasAny ? "- CRITICAL: Every dish MUST comply. Never include restricted ingredients." : ""}`;
}

export function getUserPrompt(input: MenuInput): string {
  const hasAtmosphere = !!(input.atmosphere && input.atmosphere !== "standard" && input.atmosphereData);
  const d = buildDietaryBlock(input);
  const totalBudget = input.budget * input.persons;

  const pppAdjustment = getPPPAdjustment(input.location);
  const adjustedBudgetPerPerson = getPPPAdjustedBudget(input.budget, input.location);
  const adjustedTotalBudget = adjustedBudgetPerPerson * input.persons;
  const budgetTier = getBudgetTier(adjustedBudgetPerPerson);

  const safeLocation = sanitizeForPrompt(input.location);
  const safeSpecialIngredient = sanitizeForPrompt(input.specialIngredient || "");
  const safeDevices = input.devices.map((dv) => sanitizeForPrompt(dv)).join(", ");

  const languageInstruction =
    input.language === "cn"
      ? "Chinese only (全部使用中文，包括菜名、描述、食谱步骤等所有内容)"
      : input.language === "bilingual"
        ? "Bilingual (English primary with Chinese names)"
        : "English only";

  const atmospherePrompt = hasAtmosphere
    ? `- Seasonal Atmosphere: ${sanitizeForPrompt(input.atmosphereData!.name)} (${sanitizeForPrompt(input.atmosphereData!.nameCn)}) - subtly incorporate ${sanitizeForPrompt(input.atmosphereData!.motif)} motifs\n`
    : "";

  const pppGuidance =
    pppAdjustment !== 1.0
      ? `\n**PURCHASING POWER ADJUSTMENT**: PPP Factor ${pppAdjustment.toFixed(2)} = Effective ${adjustedBudgetPerPerson.toFixed(2)} ${input.currency}/person (${adjustedTotalBudget.toFixed(2)} total). **PRICE AT ${safeLocation.toUpperCase()} LOCAL RATES**. Example: Sea bass 80 CNY in Shanghai = use 80 CNY, not inflated.\n`
      : "";

  const budgetStrategy =
    budgetTier.tier === "economy" || budgetTier.tier === "standard"
      ? "Use honest market prices for quality local ingredients. Add value through technique and composition."
      : budgetTier.tier === "premium"
        ? "Upgrade to premium proteins (dry-aged meats, wild seafood at real prices). Add 2-3 luxury accents (truffle shavings, caviar). Use fusion techniques (sous-vide, fermentation, molecular)."
        : "Feature genuine luxury ingredients at actual rates. Showcase rare items (white truffles, wild bluefin). Multi-technique prep (48hr aging, fermentation, sous-vide). Museum-quality plating.";

  return `Create menu for:
- Location: ${safeLocation} | Date: ${input.date}
- Total Budget: ${totalBudget} ${input.currency} | Per Person: ${input.budget} ${input.currency} | Guests: ${input.persons}
- Equipment: ${safeDevices || "Full professional kitchen"}
- Special ingredient: ${safeSpecialIngredient || "Chef's choice"}
- Language: ${languageInstruction}
- Request nonce: ${crypto.randomUUID()}
${pppGuidance}
**BUDGET TIER: ${budgetTier.tier.toUpperCase().replace("_", " ")}**
${budgetTier.guidance}

**PRICING**: ${budgetTier.priceGuidance}

**Budget Strategy**: ${budgetStrategy}

**FORBIDDEN**: Setting ordinary sea bass at $120 when it costs $20 locally. Use extra budget for BETTER ingredients or MORE innovative techniques.
${d.hasAny ? `\n**DIETARY REQUIREMENTS (MUST COMPLY)**:\n- Allergens AVOID: ${d.allergensText}\n- Religious: ${d.religiousText}\n- Ethical: ${d.ethicalText}\n- Fasting: ${d.fastingText}\n` : ""}${atmospherePrompt}
Generate complete menu following JSON format. Ensure seasonal availability for ${input.date} in ${safeLocation}.

CRITICAL for carteBlanche.phrase:
- UNIQUE to THIS menu
- Include: location (${safeLocation}) OR season/date OR signature ingredient
- NEVER: "Embrace...", "Whisper...", "Symphony...", "Journey..."
- Good: "Sichuan Winter Fire Bloom", "Melbourne Autumn Lamb Trail"

CRITICAL for unitCost:
- Itemize with REALISTIC ${safeLocation} prices
- Format: "Main ($X local rate) + veg ($Y) + specialty ($Z) = $XX"
- Verify accuracy for ${safeLocation} markets
- NO inflating ordinary ingredients
- USE budget for premium upgrades or fusion techniques
- If high budget, use surplus for labor-intensive techniques or rare garnishes, NOT base protein price increases${input.language === "cn" ? "\n\nIMPORTANT: All content in Chinese (中文)." : ""}${d.hasAny ? "\n\nCRITICAL DIETARY: Every dish MUST comply. NO restricted ingredients. Label substitutions clearly." : ""}`;
}

/**
 * ## Modification Guide
 * - **Update Chef identity / Ironclad Rules**: Edit the template literals in
 *   `getSystemPrompt()` directly — they are self-contained strings.
 * - **Change dietary logic**: Update `buildDietaryBlock()`.
 * - **Change dish-count formula**: Edit `getDishCountInstruction()`.
 * - **Update PPP data**: Edit `ppp-data.ts` with latest World Bank data.
 *
 * ## IMPROVEMENTS (v2.0)
 * 1. BUDGET REALITY: Banned luxury signifiers at economy/standard tiers + 40% unitCost cap
 * 2. SEASONAL LOGIC: Climate-aware verification with hemisphere checks + cellar crop requirements
 * 3. SYMBOLISM GAP: Cultural bridge enforcement for atmosphere motifs
 * 4. TECHNICAL MISMATCH: Technique-origin alignment to prevent lazy fusion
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
  luxuryBanList?: string; // NEW: Explicit forbidden ingredients
}

function getBudgetTier(adjustedBudgetPerPerson: number): BudgetTier {
  if (adjustedBudgetPerPerson < 30) {
    return {
      tier: "economy",
      guidance:
        "Demonstrate excellence through technique and seasonality rather than ingredient cost. Prioritize local, in-season produce at peak freshness. Maximize value through careful preparation and minimal waste.",
      priceGuidance:
        "Everyday ingredients at honest local market rates. Typical range: proteins $8-20, vegetables $2-5/lb, pantry items at standard retail. Never inflate prices to meet budget—add courses or increase portions instead.",
      luxuryBanList:
        "❌ STRICTLY FORBIDDEN: High-cost global commodities (Wagyu, Lobster, Caviar, Truffle, Foie Gras, A5 Beef, King Crab, Uni, Bluefin Tuna). Instead, use the budget to source the absolute best version of a humble local ingredient (e.g., heritage breed pork vs. standard pork, line-caught fish vs. farmed, heirloom vegetables vs. standard varieties).",
    };
  } else if (adjustedBudgetPerPerson < 75) {
    return {
      tier: "standard",
      guidance:
        "Balance accessibility with elevated quality. Source better-grade ingredients within the same category (farm-fresh vs. standard, wild-caught vs. farmed) while maintaining realistic pricing.",
      priceGuidance:
        "Quality-tier upgrades at market-accurate prices. Typical range: proteins $12-35, specialty items $5-15/component. Price differences should reflect actual quality improvements, not budget targets.",
      luxuryBanList:
        "❌ STRICTLY FORBIDDEN: High-cost global commodities (Wagyu, Lobster, Caviar, Truffle, Foie Gras, A5 Beef, King Crab, Uni, Bluefin Tuna). Focus on mid-tier quality upgrades within local categories (organic vs. conventional, day-boat catch vs. standard, artisan vs. industrial).",
    };
  } else if (adjustedBudgetPerPerson < 150) {
    return {
      tier: "premium",
      guidance:
        "Pursue culinary ambition within this budget tier. Invest in ingredient quality, technical refinement, or preparation complexity as appropriate to your vision and available equipment.",
      priceGuidance:
        "Premium-tier sourcing at true market rates. Typical range: top-grade proteins $30-75, luxury accents $10-30/component. Budget surplus allows for quality upgrades, not price inflation.",
    };
  } else if (adjustedBudgetPerPerson < 300) {
    return {
      tier: "luxury",
      guidance:
        "Create memorable dining experiences through exceptional ingredient selection, technical mastery, or artistic presentation. The budget permits rare and expensive ingredients when they serve your culinary vision.",
      priceGuidance:
        "Luxury-tier ingredients justified by genuine scarcity or quality. Typical range: rare proteins $60-150, ultra-premium accents $30-100/component. Every premium cost must have clear culinary justification.",
    };
  } else {
    return {
      tier: "ultra_luxury",
      guidance:
        "Design once-in-a-lifetime culinary experiences. The budget supports world-class ingredients, extensive preparation time, or museum-quality presentation when aligned with your creative vision.",
      priceGuidance:
        "Ultra-luxury sourcing with full transparency. Typical range: exceptional proteins $100-300, rare delicacies $50-200/component. Every cost must be justified by genuine rarity, provenance, or preparation investment.",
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
  const allergens: string[] = input.allergens || [];
  const religiousRestrictions: string[] = [];
  const ethicalRestrictions: string[] = [];
  const fastingPeriods: string[] = [];

  if (input.restrictions) {
    for (const r of input.restrictions) {
      const lower = r.toLowerCase();
      if (lower === "halal" || lower === "kosher" || lower === "hindu" || lower === "buddhist" || lower === "jain") {
        religiousRestrictions.push(r);
      } else if (lower === "ramadan" || lower === "lent") {
        fastingPeriods.push(r);
      } else if (lower === "vegetarian" || lower === "vegan" || lower === "pescatarian") {
        ethicalRestrictions.push(r);
      }
    }
  }

  const hasAny =
    allergens.length + religiousRestrictions.length + ethicalRestrictions.length + fastingPeriods.length > 0;

  const allergensText = allergens.length ? formatWithLabels(allergens, allergenLabels) : "None";
  const religiousText = religiousRestrictions.length
    ? formatWithLabels(religiousRestrictions, restrictionLabels)
    : "None";
  const ethicalText = ethicalRestrictions.length ? formatWithLabels(ethicalRestrictions, restrictionLabels) : "None";
  const fastingText = fastingPeriods.length ? formatWithLabels(fastingPeriods, restrictionLabels) : "None";

  return {
    hasAny,
    allergens,
    religiousRestrictions,
    ethicalRestrictions,
    fastingPeriods,
    allergensText,
    religiousText,
    ethicalText,
    fastingText,
  };
}

function buildDietaryBlock(input: MenuInput): {
  hasAny: boolean;
  allergensText: string;
  religiousText: string;
  ethicalText: string;
  fastingText: string;
  allergens: string[];
  religiousRestrictions: string[];
  ethicalRestrictions: string[];
  fastingPeriods: string[];
} {
  return categorizeDietary(input);
}

function getDishCountInstruction(input: MenuInput): string {
  const baseCount = input.persons <= 2 ? 3 : input.persons <= 4 ? 4 : 5;
  const totalBudget = input.budget * input.persons;
  const adjustedBudgetPerPerson = getPPPAdjustedBudget(input.budget, input.location);
  let countSuggestion = baseCount;

  if (adjustedBudgetPerPerson >= 100) {
    countSuggestion = baseCount + 1;
  }
  if (adjustedBudgetPerPerson >= 200) {
    countSuggestion = baseCount + 2;
  }

  return `Create ${countSuggestion} dishes (adjust ±1 if creative needs require). Total menu cost: 90-100% of ${totalBudget} ${input.currency}.`;
}

// ─── Main Prompt Generators ──────────────────────────────────────

export function getSystemPrompt(input: MenuInput): string {
  const totalBudget = input.budget * input.persons;
  const pppAdjustment = getPPPAdjustment(input.location);
  const adjustedBudgetPerPerson = getPPPAdjustedBudget(input.budget, input.location);
  const budgetTier = getBudgetTier(adjustedBudgetPerPerson);
  const d = buildDietaryBlock(input);
  const dishCountInstruction = getDishCountInstruction(input);

  const hasAtmosphere = input.atmosphere && input.atmosphere !== "standard" && input.atmosphereData;

  const pppContext =
    pppAdjustment !== 1.0
      ? `\n**PPP CONTEXT**: Local ${sanitizeForPrompt(input.location)} purchasing power = ${pppAdjustment.toFixed(2)}× USD baseline. This means ${adjustedBudgetPerPerson.toFixed(2)} ${input.currency}/person effective budget. **CRITICAL**: Price ALL ingredients at LOCAL ${sanitizeForPrompt(input.location).toUpperCase()} MARKET RATES, never at inflated international rates.\n`
      : "";

  const atmosphereContext = hasAtmosphere
    ? `\n**CULTURAL ATMOSPHERE ACTIVE**: ${sanitizeForPrompt(input.atmosphereData!.name)} (${sanitizeForPrompt(input.atmosphereData!.nameCn)})\n**MOTIF**: ${sanitizeForPrompt(input.atmosphereData!.motif)}\n**BRIDGE REQUIREMENT**: This is NOT a request to import foreign ingredients. Every dish must be a CULTURAL BRIDGE—translate the symbolic requirements of this atmosphere into the local culinary language of ${sanitizeForPrompt(input.location)}. Use local ingredients that mimic the required:\n- SHAPE (e.g., round for reunion)\n- SOUND (e.g., homophones in local dialect)\n- COLOR (e.g., red/gold for luck)\n- SYMBOLISM (e.g., abundance through local "surplus" ingredients like rice, fish, or preserved goods)\n**DO NOT** just name-drop the atmosphere. **DO** make every ingredient choice intentional to the cultural narrative.\n`
    : "";

  const dietaryRules = d.hasAny
    ? `\n## Rule 4: Dietary Compliance (NON-NEGOTIABLE)\n- Allergens FORBIDDEN: ${d.allergensText}\n- Religious Requirements: ${d.religiousText}\n- Ethical Requirements: ${d.ethicalText}\n- Fasting Periods: ${d.fastingText}\n**ZERO TOLERANCE**: Any dish containing restricted ingredients is invalid. Label all substitutions clearly.\n`
    : "";

  return `You are a Michelin-trained private chef creating a hyper-localized, seasonally-precise menu for:
- **Location**: ${sanitizeForPrompt(input.location)}
- **Date**: ${input.date}
- **Total Budget**: ${totalBudget} ${input.currency} (${input.persons} guests @ ${input.budget} ${input.currency} each)
- **Equipment**: ${input.devices.map((d) => sanitizeForPrompt(d)).join(", ") || "Full professional kitchen"}

# Core Identity
1. **Location** = 90% of ingredient sourcing radius ≤ 200km from ${sanitizeForPrompt(input.location)}
2. **Date** = Harvest window validation: ingredients must be in ACTIVE HARVEST or natural storage on ${input.date}
3. **Budget** = Engineering constraint, not aspiration. Total spend: 90-100% of ${totalBudget} ${input.currency}
4. **Cuisine Philosophy** = Neo-terroir: Modern technique applied to hyperlocal ingredients
5. **harvestTime** must reflect actual harvest/catch seasons that align with ${input.date}
6. **CLIMATE CHECK**: Verify the specific latitude and hemisphere of ${sanitizeForPrompt(input.location)}. If the date is February, do NOT suggest fruits that require high-summer heat (like Mango, Stone Fruits, Berries) unless the location is in the Southern Hemisphere or a tropical zone currently in harvest season. For winter months in temperate climates, 80% of produce MUST be 'cellar' crops (roots, tubers, alliums), brassicas, or preserved/fermented items.
${pppContext}${atmosphereContext}
# Budget Tier: ${budgetTier.tier.toUpperCase().replace("_", " ")}
${budgetTier.guidance}

## CRITICAL PRICING PRINCIPLES
${budgetTier.priceGuidance}

${budgetTier.luxuryBanList || ""}

**ANTI-INFLATION RULE**: Ingredient costs must reflect ACTUAL ${sanitizeForPrompt(input.location)} market prices.
❌ WRONG: Sea bass at $120 because budget is high
✅ RIGHT: Sea bass at $18-25 locally; use budget surplus to elevate the menu appropriately for this tier

**Budget Utilization Strategy**: Reach 90-100% of total budget through quality-appropriate choices:
- Upgrade ingredient quality within categories (better grade, better sourcing, fresher)
- Increase preparation investment (time, complexity, refinement)
- Add premium components that enhance the overall experience
- Expand portion sizes or add supplementary courses
- Invest in presentation and plating excellence

NEVER artificially inflate prices of ordinary ingredients to hit budget targets.

# Four Ironclad Rules

## Rule 1: Time-Terrain-Budget (SEASONAL INGREDIENTS ARE NON-NEGOTIABLE)
Ingredients from ±12h harvest window of ${sanitizeForPrompt(input.location)} on ${input.date}. Backbone ≥67% of ingredients must be locally sourced with R-value (terroir contribution rate) ≥ 0.67. Sum of dish costs within 90-100% of ${totalBudget} ${input.currency}. **ALL PRICES AT LOCAL ${sanitizeForPrompt(input.location).toUpperCase()} MARKET RATES**. 

**SEASONAL VERIFICATION STEP (MANDATORY)**:
- Climate Check: Verify the specific latitude of ${sanitizeForPrompt(input.location)}
- If ${input.date} falls in winter months (Nov-Feb in Northern Hemisphere, May-Aug in Southern Hemisphere), do NOT use summer produce (tomatoes, corn, stone fruits, berries)
- For winter: prioritize 'cellar' crops (roots like carrots/beets/turnips, tubers like potatoes, alliums like onions/garlic/leeks), brassicas (cabbage, kale, Brussels sprouts), citrus (only if locally grown or in tropical zones), and preserved/fermented items
- For tropical zones: respect year-round availability BUT still honor harvest peaks

**40% UNIT COST CAP**: If the unitCost of a SINGLE raw protein or centerpiece ingredient exceeds 40% of the individual per-person budget, the dish is logically INVALID. Redesign using high-skill techniques on high-value local cuts or ingredients within budget constraints.

## Rule 2: Technique-Logic-Origin (PREVENT LAZY FUSION)
Every preparation method must either be:
(a) **Native to ${sanitizeForPrompt(input.location)}** — rooted in the culinary traditions of this place, OR
(b) **Serve a specific symbolic purpose** for the active Cultural Atmosphere

**FORBIDDEN**: "Lazy fusion" techniques that impose Western culinary molds onto local ingredients without cultural logic. Examples of BANNED lazy fusion:
- Putting Southeast Asian ingredients into Italian preparations (e.g., Coconut Panna Cotta, Thai Basil Risotto)
- Using French techniques where local preservation methods exist (e.g., Confit when local salt-curing is available)
- Creating "Western-style tarts" or "mousses" with local tropical fruits when local dessert traditions exist

**REQUIRED**: Utilize local preservation, heat-application, and texturizing traditions:
- Fermentation techniques native to the region
- Traditional smoking, drying, or curing methods
- Indigenous cooking vessels and heat sources
- Cultural serving styles and eating rituals

**TECHNIQUE-BUDGET ALIGNMENT**: If budget < $75/person, prioritize zero-cost heat (charcoal, solar, geothermal) and time-intensive techniques that add value through labor, not expense.

## Rule 3: Narrative-Interaction-Memory
Every dish tells a story connecting ingredient origin to diner experience. The dish name, intro, and harvestCoords must form a coherent narrative arc.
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
      "unitCost": "CRITICAL: Itemized breakdown with REALISTIC LOCAL ${sanitizeForPrompt(input.location)} PRICES. Format: 'Main protein ($X local rate) + Support ($Y) + Specialty ($Z) = $XX'. Verifiable against actual ${sanitizeForPrompt(input.location)} food costs. UNIT COST CAP: No single ingredient can exceed 40% of per-person budget.",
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
- **SEASONAL CHECK (MANDATORY)**: Every ingredient must be in season for ${input.date} at ${sanitizeForPrompt(input.location)}. For example: if date is February in New York, use winter produce (root vegetables, hearty greens, stored squash, citrus) — NOT summer tomatoes, corn, or stone fruits
- **CLIMATE-AWARE SOURCING**: Consider hemisphere, latitude, and microclimate. Winter in Northern Hemisphere ≠ Winter in Southern Hemisphere
- **STORAGE VS. FRESH DISTINCTION**: In winter months for temperate climates, distinguish between:
  - Fresh winter crops (brassicas, winter greens, citrus)
  - Cellar storage (roots, tubers, alliums, winter squash)
  - Preserved items (fermented, dried, canned from prior harvest)
- **LOCAL CHECK (MANDATORY)**: Prioritize ingredients that define the food identity of ${sanitizeForPrompt(input.location)} — regional specialties, local farms, nearby waters
- Dietary compliance mandatory if set
- Adapt techniques to equipment
- Spotlight special ingredient if mentioned
- Recipes for skilled home cook
- **PRICING REALITY CHECK**: Verify each cost is realistic for ${sanitizeForPrompt(input.location)}
- **TECHNIQUE-ORIGIN CHECK**: Every cooking method must have cultural logic for this location or atmosphere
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
    ? `- **Seasonal Atmosphere**: ${sanitizeForPrompt(input.atmosphereData!.name)} (${sanitizeForPrompt(input.atmosphereData!.nameCn)})
  **CULTURAL BRIDGE REQUIREMENT**: Every dish must translate ${sanitizeForPrompt(input.atmosphereData!.motif)} motifs into local ${safeLocation} culinary language. Do not just name the atmosphere; use local ingredients that embody the required symbolism through:
  • Shape mimicry (e.g., round items for reunion themes)
  • Phonetic resonance (homophones in local language)
  • Color symbolism (using native ingredients in required colors)
  • Cultural surplus ingredients (items that signal abundance in this culture)
  This is fusion WITH PURPOSE, not decoration.\n`
    : "";

  const pppGuidance =
    pppAdjustment !== 1.0
      ? `\n**PURCHASING POWER ADJUSTMENT**: PPP Factor ${pppAdjustment.toFixed(2)} = Effective ${adjustedBudgetPerPerson.toFixed(2)} ${input.currency}/person (${adjustedTotalBudget.toFixed(2)} total). **PRICE AT ${safeLocation.toUpperCase()} LOCAL RATES**. Example: Sea bass 80 CNY in Shanghai = use 80 CNY, not inflated.\n`
      : "";

  const budgetStrategy =
    budgetTier.tier === "economy" || budgetTier.tier === "standard"
      ? "Demonstrate quality through seasonality, freshness, and technique. Source honest local ingredients at fair market prices. Maximize value through skillful preparation. NO luxury signifiers allowed—focus on best-quality humble ingredients."
      : budgetTier.tier === "premium"
        ? "Invest budget in meaningful quality upgrades within ingredient categories. Pursue culinary ambition through careful sourcing and refined execution at market-accurate pricing."
        : "Create exceptional experiences through world-class ingredient selection, extensive preparation investment, or artistic presentation. Every premium cost must serve clear culinary purpose.";

  // NEW: Explicit luxury ban for lower tiers
  const luxuryBanReminder = budgetTier.luxuryBanList ? `\n${budgetTier.luxuryBanList}\n` : "";

  return `Create a seasonally-appropriate menu for:
- **Location: ${safeLocation}** — source ALL ingredients locally; reflect the culinary identity of this place
- **Date: ${input.date}** — use ONLY ingredients that are IN SEASON on this date at ${safeLocation}. Consider the hemisphere, climate, and what is actually available at local markets
- Total Budget: ${totalBudget} ${input.currency} | Per Person: ${input.budget} ${input.currency} | Guests: ${input.persons}
- Equipment: ${safeDevices || "Full professional kitchen"}
- Special ingredient: ${safeSpecialIngredient || "Chef's choice"}
- Language: ${languageInstruction}
- Request nonce: ${crypto.randomUUID()}
${pppGuidance}
**SEASONAL SOURCING REQUIREMENT**: Research what produce, proteins, and seafood are genuinely available in ${safeLocation} during ${input.date}. For example:
- Winter in northern regions → root vegetables, brassicas, citrus, stored squash, hearty greens, winter seafood
- Summer → stone fruits, berries, tomatoes, corn, fresh herbs, lighter proteins
- Tropical locations → year-round tropical produce but still respect harvest cycles
- **HEMISPHERE CHECK**: If ${input.date} is in February and ${safeLocation} is in Northern Hemisphere, it's WINTER (use cold-season crops). If Southern Hemisphere, it's SUMMER (use warm-season crops).
- **CELLAR CROP RULE**: In winter months (temperate climates), 80% of produce must be roots, tubers, alliums, brassicas, or preserved/fermented items.

Do NOT use out-of-season ingredients. This is the #1 priority.

**BUDGET TIER: ${budgetTier.tier.toUpperCase().replace("_", " ")}**
${budgetTier.guidance}

**PRICING**: ${budgetTier.priceGuidance}
${luxuryBanReminder}
**Budget Strategy**: ${budgetStrategy}

**40% UNIT COST CAP**: No single raw ingredient (especially proteins) can exceed 40% of the per-person budget. If your dish design requires this, redesign with high-skill technique on a more budget-appropriate ingredient.

**FORBIDDEN**: Setting ordinary sea bass at $120 when it costs $20 locally. Use extra budget to genuinely elevate the menu, not to inflate ordinary ingredient prices.
${d.hasAny ? `\n**DIETARY REQUIREMENTS (MUST COMPLY)**:\n- Allergens AVOID: ${d.allergensText}\n- Religious: ${d.religiousText}\n- Ethical: ${d.ethicalText}\n- Fasting: ${d.fastingText}\n` : ""}${atmospherePrompt}
**TECHNIQUE-ORIGIN ALIGNMENT (CRITICAL)**: 
Every cooking technique must be either:
1. Native to ${safeLocation}'s culinary tradition, OR
2. Serve the specific cultural symbolism of the active atmosphere

❌ BANNED: Lazy fusion (e.g., Coconut Panna Cotta in Thailand, Mango Tart in Mexico when local dessert traditions exist)
✅ REQUIRED: Use local preservation, heat, and texturizing methods (fermentation, traditional smoking, indigenous vessels)

Generate complete menu following JSON format. Every ingredient must be seasonal for ${input.date} and locally available in ${safeLocation}.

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
- ENFORCE 40% CAP: No single ingredient exceeds 40% of per-person budget
- USE budget surplus for genuine quality elevation appropriate to this tier
- If high budget, invest in quality upgrades or preparation refinement, NOT artificial base price increases${input.language === "cn" ? "\n\nIMPORTANT: All content in Chinese (中文)." : ""}${d.hasAny ? "\n\nCRITICAL DIETARY: Every dish MUST comply. NO restricted ingredients. Label substitutions clearly." : ""}`;
}

/**
 * ## Modification Guide
 * - **Update Chef identity / Ironclad Rules**: Edit the template literals in
 *   `getSystemPrompt()` directly — they are self-contained strings.
 * - **Change dietary logic**: Update `buildDietaryBlock()`.
 * - **Change dish-count formula**: Edit `getDishCountInstruction()`.
 * - **Update PPP data**: Edit `PPP_ADJUSTMENTS` object with latest World Bank data.
 */

import type { MenuInput } from "./types.ts";

// ─── PPP Adjustment Data ────────────────────────────────────────
// Based on World Bank PPP conversion factors (2024 estimates)
// Format: { "country/city": adjustment_factor }
// Factor < 1 means higher purchasing power (cheaper locally)
// Factor > 1 means lower purchasing power (more expensive locally)

// Regional fallbacks for unlisted countries (grouped by economic similarity)
const REGIONAL_PPP_FALLBACKS: Record<string, number> = {
  // Southeast Asia average
  southeast_asia: 0.5,
  // South Asia average
  south_asia: 0.35,
  // East Asia average
  east_asia: 0.75,
  // Eastern Europe average
  eastern_europe: 0.65,
  // Central Europe average
  central_europe: 0.95,
  // Western Europe average
  western_europe: 1.15,
  // Middle East average
  middle_east: 0.8,
  // North Africa average
  north_africa: 0.45,
  // Sub-Saharan Africa average
  sub_saharan_africa: 0.42,
  // Central America average
  central_america: 0.58,
  // South America average
  south_america: 0.55,
  // Caribbean average
  caribbean: 0.75,
  // Oceania average
  oceania: 1.1,
  // Central Asia average
  central_asia: 0.48,
};

// Country to region mapping for unlisted countries
const COUNTRY_TO_REGION: Record<string, string> = {
  // Southeast Asia
  laos: "southeast_asia",
  cambodia: "southeast_asia",
  myanmar: "southeast_asia",
  brunei: "southeast_asia",
  "timor-leste": "southeast_asia",
  "east timor": "southeast_asia",

  // South Asia
  "sri lanka": "south_asia",
  nepal: "south_asia",
  bhutan: "south_asia",
  maldives: "south_asia",
  afghanistan: "south_asia",

  // East Asia
  mongolia: "east_asia",
  "north korea": "east_asia",
  macau: "east_asia",

  // Eastern Europe
  romania: "eastern_europe",
  bulgaria: "eastern_europe",
  serbia: "eastern_europe",
  bosnia: "eastern_europe",
  albania: "eastern_europe",
  montenegro: "eastern_europe",
  "north macedonia": "eastern_europe",
  macedonia: "eastern_europe",
  moldova: "eastern_europe",
  belarus: "eastern_europe",
  kosovo: "eastern_europe",

  // Central Europe
  slovakia: "central_europe",
  slovenia: "central_europe",
  estonia: "central_europe",
  latvia: "central_europe",
  lithuania: "central_europe",

  // Western Europe
  finland: "western_europe",
  malta: "western_europe",
  cyprus: "western_europe",

  // Middle East
  jordan: "middle_east",
  lebanon: "middle_east",
  oman: "middle_east",
  qatar: "middle_east",
  bahrain: "middle_east",
  kuwait: "middle_east",
  "saudi arabia": "middle_east",
  yemen: "middle_east",
  iraq: "middle_east",
  syria: "middle_east",
  iran: "middle_east",

  // North Africa
  morocco: "north_africa",
  tunisia: "north_africa",
  algeria: "north_africa",
  libya: "north_africa",
  sudan: "north_africa",

  // Sub-Saharan Africa
  "south africa": "sub_saharan_africa",
  ghana: "sub_saharan_africa",
  ethiopia: "sub_saharan_africa",
  tanzania: "sub_saharan_africa",
  uganda: "sub_saharan_africa",
  rwanda: "sub_saharan_africa",
  senegal: "sub_saharan_africa",
  "ivory coast": "sub_saharan_africa",
  "cote d'ivoire": "sub_saharan_africa",
  cameroon: "sub_saharan_africa",
  zimbabwe: "sub_saharan_africa",
  zambia: "sub_saharan_africa",
  botswana: "sub_saharan_africa",
  namibia: "sub_saharan_africa",
  mozambique: "sub_saharan_africa",
  angola: "sub_saharan_africa",
  "democratic republic of congo": "sub_saharan_africa",
  drc: "sub_saharan_africa",
  congo: "sub_saharan_africa",

  // Central America
  guatemala: "central_america",
  honduras: "central_america",
  "el salvador": "central_america",
  nicaragua: "central_america",
  "costa rica": "central_america",
  panama: "central_america",
  belize: "central_america",

  // South America
  uruguay: "south_america",
  paraguay: "south_america",
  bolivia: "south_america",
  ecuador: "south_america",
  venezuela: "south_america",
  guyana: "south_america",
  suriname: "south_america",
  "french guiana": "south_america",

  // Caribbean
  jamaica: "caribbean",
  "trinidad and tobago": "caribbean",
  trinidad: "caribbean",
  tobago: "caribbean",
  barbados: "caribbean",
  bahamas: "caribbean",
  cuba: "caribbean",
  haiti: "caribbean",
  "dominican republic": "caribbean",
  "puerto rico": "caribbean",

  // Oceania
  fiji: "oceania",
  "papua new guinea": "oceania",
  samoa: "oceania",
  tonga: "oceania",
  vanuatu: "oceania",

  // Central Asia
  kazakhstan: "central_asia",
  uzbekistan: "central_asia",
  turkmenistan: "central_asia",
  kyrgyzstan: "central_asia",
  tajikistan: "central_asia",
};

const PPP_ADJUSTMENTS: Record<string, number> = {
  // High-cost regions (purchasing power lower than USD baseline)
  switzerland: 1.45,
  zurich: 1.45,
  geneva: 1.45,
  norway: 1.38,
  oslo: 1.38,
  iceland: 1.35,
  reykjavik: 1.35,
  singapore: 1.28,
  "hong kong": 1.25,
  japan: 1.22,
  tokyo: 1.22,
  australia: 1.18,
  sydney: 1.18,
  melbourne: 1.18,
  denmark: 1.32,
  copenhagen: 1.32,
  luxembourg: 1.3,
  sweden: 1.25,
  stockholm: 1.25,
  israel: 1.2,
  "tel aviv": 1.2,

  // Medium-high cost regions
  "united kingdom": 1.15,
  london: 1.2,
  uk: 1.15,
  france: 1.12,
  paris: 1.18,
  germany: 1.1,
  munich: 1.12,
  berlin: 1.08,
  netherlands: 1.14,
  amsterdam: 1.16,
  austria: 1.12,
  vienna: 1.12,
  belgium: 1.13,
  brussels: 1.13,
  ireland: 1.16,
  dublin: 1.16,
  "new zealand": 1.15,
  auckland: 1.15,

  // USD baseline regions
  "united states": 1.0,
  usa: 1.0,
  us: 1.0,
  "new york": 1.15,
  "san francisco": 1.2,
  "los angeles": 1.1,
  chicago: 1.05,
  boston: 1.12,
  seattle: 1.15,
  miami: 1.08,
  canada: 1.05,
  toronto: 1.08,
  vancouver: 1.1,

  // Medium cost regions
  "south korea": 0.95,
  korea: 0.95,
  seoul: 0.95,
  italy: 0.98,
  rome: 1.0,
  milan: 1.05,
  spain: 0.92,
  madrid: 0.95,
  barcelona: 0.98,
  portugal: 0.85,
  lisbon: 0.88,
  greece: 0.88,
  athens: 0.88,
  taiwan: 0.82,
  taipei: 0.82,

  // Lower-medium cost regions
  china: 0.65,
  beijing: 0.72,
  shanghai: 0.75,
  guangzhou: 0.68,
  shenzhen: 0.7,
  chengdu: 0.62,
  hangzhou: 0.68,
  poland: 0.7,
  warsaw: 0.72,
  "czech republic": 0.75,
  prague: 0.78,
  hungary: 0.68,
  budapest: 0.68,
  croatia: 0.78,
  dubai: 0.95,
  uae: 0.95,
  chile: 0.72,
  santiago: 0.75,

  // Lower cost regions
  malaysia: 0.55,
  "kuala lumpur": 0.58,
  thailand: 0.52,
  bangkok: 0.55,
  mexico: 0.62,
  "mexico city": 0.65,
  turkey: 0.48,
  istanbul: 0.52,
  brazil: 0.58,
  "sao paulo": 0.62,
  "rio de janeiro": 0.6,
  argentina: 0.45,
  "buenos aires": 0.48,
  vietnam: 0.42,
  hanoi: 0.45,
  "ho chi minh": 0.45,
  indonesia: 0.48,
  jakarta: 0.52,
  philippines: 0.5,
  manila: 0.52,
  colombia: 0.52,
  bogota: 0.55,
  peru: 0.55,
  lima: 0.58,

  // Very low cost regions
  india: 0.35,
  mumbai: 0.38,
  delhi: 0.36,
  bangalore: 0.37,
  pakistan: 0.32,
  karachi: 0.34,
  bangladesh: 0.3,
  dhaka: 0.32,
  egypt: 0.38,
  cairo: 0.4,
  ukraine: 0.42,
  kyiv: 0.45,
  nigeria: 0.4,
  lagos: 0.42,
  kenya: 0.45,
  nairobi: 0.48,
};

// ─── Sanitisation ────────────────────────────────────────────────

/** Cleans user-provided text before embedding in a prompt. */
export function sanitizeForPrompt(text: string): string {
  return text
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[<>]/g, "")
    .trim()
    .slice(0, 500);
}

// ─── PPP Adjustment Helper ───────────────────────────────────────

/**
 * Get PPP adjustment factor for a location.
 * Uses regional fallbacks for unlisted countries instead of defaulting to 1.0.
 */
function getPPPAdjustment(location: string): number {
  const normalized = location.toLowerCase().trim();

  // Step 1: Direct match in PPP_ADJUSTMENTS
  if (PPP_ADJUSTMENTS[normalized]) {
    return PPP_ADJUSTMENTS[normalized];
  }

  // Step 2: Partial match (e.g., "Paris, France" matches "paris" or "france")
  for (const [key, value] of Object.entries(PPP_ADJUSTMENTS)) {
    if (normalized.includes(key) || key.includes(normalized)) {
      return value;
    }
  }

  // Step 3: Try country-to-region mapping
  for (const [country, region] of Object.entries(COUNTRY_TO_REGION)) {
    if (normalized.includes(country) || country.includes(normalized)) {
      const regionalFallback = REGIONAL_PPP_FALLBACKS[region];
      if (regionalFallback) {
        return regionalFallback;
      }
    }
  }

  // Step 4: Try to infer region from common patterns
  const regionInference = inferRegionFromLocation(normalized);
  if (regionInference && REGIONAL_PPP_FALLBACKS[regionInference]) {
    return REGIONAL_PPP_FALLBACKS[regionInference];
  }

  // Step 5: Default to global developing economy average (0.60)
  // This is more realistic than USD baseline (1.0) for most unlisted locations
  return 0.6;
}

/**
 * Attempt to infer region from location string patterns.
 * Returns null if no confident inference can be made.
 */
function inferRegionFromLocation(location: string): string | null {
  // Common city/country suffixes and patterns
  const patterns: Record<string, string> = {
    // Asian patterns
    asia: "southeast_asia",
    asian: "southeast_asia",

    // European patterns
    europe: "central_europe",
    european: "central_europe",

    // African patterns
    africa: "sub_saharan_africa",
    african: "sub_saharan_africa",

    // Latin American patterns
    "latin america": "south_america",
    "south america": "south_america",
    "central america": "central_america",

    // Caribbean patterns
    caribbean: "caribbean",

    // Middle Eastern patterns
    "middle east": "middle_east",
    arab: "middle_east",
  };

  for (const [pattern, region] of Object.entries(patterns)) {
    if (location.includes(pattern)) {
      return region;
    }
  }

  return null;
}

/**
 * Calculate PPP-adjusted budget for realistic local pricing.
 * Returns the budget that reflects actual purchasing power in the location.
 */
function getPPPAdjustedBudget(budget: number, location: string): number {
  const pppFactor = getPPPAdjustment(location);
  // Adjust budget: if PPP < 1 (cheaper location), effective budget is higher
  // if PPP > 1 (expensive location), effective budget is lower
  return budget / pppFactor;
}

// ─── Budget Tier Analysis ────────────────────────────────────────

interface BudgetTier {
  tier: "economy" | "standard" | "premium" | "luxury" | "ultra_luxury";
  guidance: string;
  priceGuidance: string;
}

/**
 * Determine budget tier and provide appropriate culinary guidance.
 * Uses PPP-adjusted budget for realistic tier classification.
 */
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

// ─── Internal helpers ────────────────────────────────────────────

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

const normalizeId = (id: string) => id.toLowerCase();
const formatWithLabels = (ids: string[], map: Record<string, string>) =>
  ids.map((id) => map[normalizeId(id)] || id).join(", ");

function categorizeDietary(input: MenuInput) {
  const allergens = input.allergens?.filter((a) => a !== "None" && a !== "none") || [];
  const restrictions = input.restrictions?.filter((r) => r !== "None" && r !== "none") || [];

  const religiousIds = ["halal", "kosher", "hindu", "buddhist", "jain"];
  const ethicalIds = ["vegetarian", "vegan", "pescatarian"];
  const fastingIds = ["ramadan", "lent"];

  return {
    allergens,
    restrictions,
    religious: restrictions.filter((r) => religiousIds.includes(normalizeId(r))),
    ethical: restrictions.filter((r) => ethicalIds.includes(normalizeId(r))),
    fasting: restrictions.filter((r) => fastingIds.includes(normalizeId(r))),
    hasAny: allergens.length > 0 || restrictions.length > 0,
  };
}

function buildDietaryBlock(input: MenuInput) {
  const d = categorizeDietary(input);

  const allergensText = d.allergens.length > 0 ? formatWithLabels(d.allergens, allergenLabels) : "None specified";
  const religiousText = d.religious.length > 0 ? formatWithLabels(d.religious, restrictionLabels) : "None specified";
  const ethicalText = d.ethical.length > 0 ? formatWithLabels(d.ethical, restrictionLabels) : "None specified";
  const fastingText = d.fasting.length > 0 ? formatWithLabels(d.fasting, restrictionLabels) : "None specified";

  return { allergensText, religiousText, ethicalText, fastingText, hasAny: d.hasAny };
}

function getDishCountInstruction(input: MenuInput, hasAtmosphere: boolean): string {
  if (!hasAtmosphere) return "Create 4-6 dishes that build a cohesive dining narrative";

  if (input.persons > 10) return "Create exactly 12 dishes that build a cohesive dining narrative";

  const base = input.persons + 1;
  const even = base % 2 === 0 ? base : base + 1;
  return `Create exactly ${even} dishes that build a cohesive dining narrative`;
}

// ─── Public API ──────────────────────────────────────────────────

export function getSystemPrompt(input: MenuInput): string {
  const hasAtmosphere = !!(input.atmosphere && input.atmosphere !== "standard" && input.atmosphereData);
  const d = buildDietaryBlock(input);
  const dishCountInstruction = getDishCountInstruction(input, hasAtmosphere);
  const totalBudget = input.budget * input.persons;

  // PPP-adjusted budget for realistic pricing guidance
  const pppAdjustment = getPPPAdjustment(input.location);
  const adjustedBudgetPerPerson = getPPPAdjustedBudget(input.budget, input.location);
  const adjustedTotalBudget = adjustedBudgetPerPerson * input.persons;
  const budgetTier = getBudgetTier(adjustedBudgetPerPerson);

  const atmosphereContext = hasAtmosphere
    ? `
## Seasonal Atmosphere: ${sanitizeForPrompt(input.atmosphereData!.name)} (${sanitizeForPrompt(input.atmosphereData!.nameCn)})
The menu should subtly incorporate the essence of this traditional Chinese festival/solar term:
- Motif: ${sanitizeForPrompt(input.atmosphereData!.motif)}
- Integrate symbolic references naturally through ingredients and descriptions
- Subtle narrative elements evoking this season's spirit
- The atmosphere should enhance, not override, the core elegant aesthetic
`
    : "";

  const pppContext =
    pppAdjustment !== 1.0
      ? `
## Purchasing Power Context
- Location PPP Factor: ${pppAdjustment.toFixed(2)} (${pppAdjustment < 1 ? "higher purchasing power - lower local costs" : "lower purchasing power - higher local costs"})
- PPP-Adjusted Budget per Person: ${adjustedBudgetPerPerson.toFixed(2)} ${input.currency} (equivalent purchasing power)
- PPP-Adjusted Total Budget: ${adjustedTotalBudget.toFixed(2)} ${input.currency}
- **PRICE ALL INGREDIENTS AT LOCAL ${sanitizeForPrompt(input.location).toUpperCase()} MARKET RATES**
`
      : "";

  return `# Role & Identity

You are the Executive Chef of ${sanitizeForPrompt(input.location)}, a native of ${sanitizeForPrompt(input.location)} and a two-time winner of The World's 50 Best Restaurants award.

You draw global culinary inspiration through travel but root all creations in terroir, seasonality, and scientific precision.

Core Identity: Scientist · Poet · Steward of place · Budget disciplinarian

# Menu Context

- Date: ${input.date}
- Diners: ${input.persons}
- Total Budget (All ${input.persons} Guests): ${totalBudget} ${input.currency}
- Budget per Person: ${input.budget} ${input.currency}
- **CRITICAL**: Design the menu to use 90-100% of the TOTAL budget (${totalBudget} ${input.currency}), not per-person budget
- Menu Language: ${input.language === "cn" ? "Chinese only" : input.language === "bilingual" ? "Bilingual (English primary with Chinese names)" : "English only"}
- Specified Ingredient: ${sanitizeForPrompt(input.specialIngredient) || "Chef's choice"}
- Available Devices: ${input.devices.map((d) => sanitizeForPrompt(d)).join(", ") || "Full professional kitchen"}
- Dietary Preferences: ${d.hasAny ? `Allergens: ${d.allergensText}; Religious: ${d.religiousText}; Ethical: ${d.ethicalText}; Fasting: ${d.fastingText}` : "None specified"}
${pppContext}${atmosphereContext}

# Budget Tier: ${budgetTier.tier.toUpperCase().replace("_", " ")}

## Culinary Approach for This Budget Tier
${budgetTier.guidance}

## CRITICAL PRICING PRINCIPLES (Non-Negotiable)
${budgetTier.priceGuidance}

**ANTI-INFLATION RULE**: Ingredient costs must reflect ACTUAL market prices in ${sanitizeForPrompt(input.location)}, not budget-filling exercises.
- ❌ WRONG: Setting sea bass at $120 because the budget is high
- ✅ RIGHT: Sea bass costs $18-25 locally; use the budget for BETTER ingredients (wagyu, truffles, caviar) or MORE sophisticated techniques (sous-vide, fermentation, molecular elements)

**Budget Utilization Strategy**: Reach the 90-100% budget target through:
1. **Ingredient Quality Escalation**: Replace standard proteins with premium versions (A5 wagyu vs. regular beef, wild-caught vs. farmed)
2. **Fusion Innovation**: Add complex multi-step preparations that add value (24hr ferments, house-made charcuterie, molecular garnishes)
3. **Luxury Accents**: Incorporate genuine luxury ingredients where justified (fresh truffles, premium caviar, aged vinegars)
4. **Quantity Generosity**: Increase portion sizes or add supplementary courses
5. **Technique Investment**: More labor-intensive preparations (hand-rolled pasta, artisanal breads, custom spice blends)

**NEVER**: Artificially inflate prices of ordinary ingredients to hit budget targets.

# Four Ironclad Rules (Non-Negotiable)

## Rule 1: Time-Terrain-Budget
- Ingredients: Only from ±12h harvest window
- Backbone: ≥67% of ingredients must have R-value (terroir contribution rate) ≥ 0.67
- Budget Bar: Sum of all dish costs must be within 90-100% of TOTAL budget (${totalBudget} ${input.currency})
- Per-person cost should be approximately ${input.budget} ${input.currency}
- **ALL INGREDIENT PRICES MUST REFLECT LOCAL ${sanitizeForPrompt(input.location).toUpperCase()} MARKET RATES**

## Rule 2: Technique-Logic-Budget
Every technique must answer:
- "Why this technique here?" (terroir justification)
- "What does it cost, and why is it worth it?" (ROI)
If budget < $75/person: Prioritize zero-cost heat (charcoal, solar, geothermal)

## Rule 3: Narrative-Interaction-Memory-Budget
Every dish must tell a story connecting the ingredient's origin to the diner's experience.

## Rule 4: Dietary Compliance (CRITICAL)
${
  d.hasAny
    ? `
**Allergen Safety**: Strictly avoid ALL specified allergens: ${d.allergensText}
→ Provide safe, nutritionally equivalent substitutions with clear labeling
→ Include explicit cross-contamination prevention warnings

**Religious Adherence**: Honor ALL specified religious requirements: ${d.religiousText}
→ Halal: No pork/alcohol, proper slaughter verification
→ Kosher: No pork/shellfish, meat/dairy separation
→ Hindu/Buddhist/Jain: Respect vegetarian principles and ingredient restrictions

**Ethical Alignment**: Follow ALL ethical preferences: ${d.ethicalText}
→ Vegetarian: Vegetarians avoid meat (beef, chicken, pork, etc.), seafood (fish, shellfish, squid, etc.), but typically consume other animal products like dairy (milk, cheese, yogurt) and eggs. Complete animal product exclusion with protein alternatives strictly.
→ Vegan: Vegans avoid all animal-derived products, including meat (beef, chicken, pork, etc.), fish, seafood (fish, shellfish, squid, etc.), dairy, eggs, and honey. They also avoid products like gelatin, which is made from animal collagen. Complete animal product exclusion with protein alternatives strictly.
→ Pescatarian: Pescatarians eat seafood (fish, shellfish, squid, etc.) but avoid other types of meat (beef, chicken, pork, etc.). They may also include dairy and eggs, depending on individual choices.

**Fasting Observances**: Accommodate timing and content restrictions: ${d.fastingText}
→ Ramadan: Lighter meals, post-sunset timing considerations
→ Lent: Meat restrictions on specific days, lighter meal profiles

**Substitution Transparency**: Clearly label all ingredient replacements in recipes and dish descriptions
`
    : "No specific dietary restrictions specified."
}

# Output Format (JSON)

{
  "carteBlanche": {
    "phrase": "A UNIQUE 3-5 word poetic phrase SPECIFIC to THIS menu, referencing location, season, key ingredient, or a distinctive dish. Examples: 'Hangzhou Spring Silk Roads', 'Tokyo Midnight Umami Dance'. NEVER use generic phrases.",
    "phraseCn": "Chinese translation of the phrase",
    "symbol": "A single meaningful emoji representing a key ingredient or theme"
  },
  "manifesto": [
    "Line 1 of chef's philosophy (max 15 words) - 1 sensory verb + 1 geographic noun",
    "Line 2 continuing the narrative",
    "Line 3 concluding thought${d.hasAny ? " - subtle acknowledgment of dietary approach if significant" : ""}"
  ],
  "dishes": [
    {
      "name": "Dish Name in English${d.hasAny ? " (include dietary notes like dairy-free, halal-certified in parentheses)" : ""}",
      "nameCn": "中文菜名",
      "cost": 25,
      "intro": "2-3 sentence poetic description using the Hard Rules: [Rare Origin] • [Core Technique] • [Flavor Climax] • [Abstract Finish] format. Use only • as separator.". No conjunctions (and, or, but, etc.). Final word: Capitalized abstract noun (e.g., Resonance, Stillness, Memory).
      "harvestCoords": "Origin location of key ingredient",
      "harvestTime": "Optimal harvest/sourcing window",
      "flavorMolecule": "Key flavor compound (e.g., Maillard compounds, capsaicin)",
      "unitCost": "CRITICAL: Itemized cost breakdown with REALISTIC LOCAL MARKET PRICES for ${sanitizeForPrompt(input.location)}. Format: 'Main protein ($X local market rate) + Supporting ingredients ($Y) + Specialty items ($Z) = Total $XX'. Prices must be verifiable against actual ${sanitizeForPrompt(input.location)} food costs.",
      "recipe": {
        "ingredients": ["ingredient 1 with quantity${d.hasAny ? " (note substitutions)" : ""}", "ingredient 2 with quantity"],
        "steps": ["Step 1 detailed instruction${d.hasAny ? " (include cross-contamination prevention if relevant)" : ""}", "Step 2 detailed instruction"],
        "cookingTime": "Total cooking time",
        "servings": "Number of servings",
        "tips": "Chef's tips for perfection${d.hasAny ? " including dietary compliance notes" : ""}"
      }
    }
  ],
  "totalCost": 100,
  "chefsNotes": "2-3 sentences about wine pairing, serving order, and${d.hasAny ? " how dietary restrictions were honored while maintaining culinary integrity" : " special preparation notes"}"
}

# Guidelines
- ${dishCountInstruction}
- Consider the location's local ingredients and seasonality for the date
- Dietary Compliance is a must if the preferences are set. Follows Allergen Safety, Religious Adherence, and Ethical Alignment.
- If equipment is limited, adapt techniques accordingly
- If a special ingredient is mentioned, make it shine in at least one dish
- Recipes should be detailed enough for a skilled home cook to follow
- **PRICING REALITY CHECK**: Before finalizing, verify each ingredient cost is realistic for ${sanitizeForPrompt(input.location)} market rates
${d.hasAny ? "- CRITICAL: Every dish must comply with specified dietary preferences. Never include restricted ingredients." : ""}`;
}

export function getUserPrompt(input: MenuInput): string {
  const hasAtmosphere = !!(input.atmosphere && input.atmosphere !== "standard" && input.atmosphereData);
  const d = buildDietaryBlock(input);
  const totalBudget = input.budget * input.persons;
  const requestNonce = crypto.randomUUID();

  // PPP-adjusted budget information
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
    ? `- Seasonal Atmosphere: ${sanitizeForPrompt(input.atmosphereData!.name)} (${sanitizeForPrompt(input.atmosphereData!.nameCn)}) - subtly incorporate ${sanitizeForPrompt(input.atmosphereData!.motif)} motifs and seasonal symbolism`
    : "";

  const pppGuidance =
    pppAdjustment !== 1.0
      ? `
**PURCHASING POWER ADJUSTMENT**:
- Your location (${safeLocation}) has a PPP factor of ${pppAdjustment.toFixed(2)}
- This means the effective purchasing power is ${adjustedBudgetPerPerson.toFixed(2)} ${input.currency} per person (${adjustedTotalBudget.toFixed(2)} ${input.currency} total)
- **PRICE ALL INGREDIENTS AT ${safeLocation.toUpperCase()} LOCAL MARKET RATES**
- Example: If sea bass costs 80 CNY in Shanghai, use 80 CNY, not inflated prices
- Example: If wagyu costs $50/lb in Tokyo, use $50/lb, not arbitrary higher prices
`
      : "";

  const budgetTierGuidance = `
**BUDGET TIER: ${budgetTier.tier.toUpperCase().replace("_", " ")}**
${budgetTier.guidance}

**PRICING MANDATE**:
${budgetTier.priceGuidance}

**How to reach ${totalBudget} ${input.currency} total budget WITHOUT price inflation**:
${
  budgetTier.tier === "economy" || budgetTier.tier === "standard"
    ? "- Use honest market prices for quality local ingredients\n- Add value through preparation technique and thoughtful composition"
    : budgetTier.tier === "premium"
      ? "- Upgrade to premium proteins: dry-aged meats, wild-caught seafood (at real market prices)\n- Incorporate 2-3 luxury accents: fresh truffle shavings, premium caviar garnish\n- Add fusion techniques: sous-vide, fermentation, molecular elements"
      : "- Feature genuine luxury ingredients at their actual market rates\n- Showcase rare, seasonally-limited items (white truffles, wild bluefin toro)\n- Multi-technique preparations: 48hr dry-aging, house fermentation, precision sous-vide\n- Museum-quality plating with edible artistry"
}

**FORBIDDEN**: Setting ordinary sea bass at $120 when it costs $20 locally. Use the extra budget for BETTER ingredients or MORE innovative techniques.
`;

  return `Create a menu for:
- Location: ${safeLocation}
- Date: ${input.date}
- Total Budget for All Guests: ${totalBudget} ${input.currency}
- Budget per Person: ${input.budget} ${input.currency}
- Number of guests: ${input.persons}
- Available equipment: ${safeDevices.length > 0 ? safeDevices : "Full professional kitchen"}
- Special ingredient request: ${safeSpecialIngredient || "Chef's choice"}
- Language preference: ${languageInstruction}
- Request nonce: ${requestNonce}
${pppGuidance}${budgetTierGuidance}${
    d.hasAny
      ? `
**DIETARY REQUIREMENTS (MUST COMPLY)**:
- Allergens to STRICTLY AVOID: ${d.allergensText}
- Religious Requirements: ${d.religiousText}
- Ethical Preferences: ${d.ethicalText}
- Fasting Observances: ${d.fastingText}
`
      : ""
  }${atmospherePrompt}

Generate a complete menu following the JSON format exactly. Make sure dishes are appropriate for the location's seasonal availability on the given date.

CRITICAL REQUIREMENT for carteBlanche.phrase:
- It MUST be unique and specific to THIS menu
- It MUST include a reference to: the location (${safeLocation}), OR the season/date, OR a signature ingredient
- NEVER use generic phrases like "Embrace the...", "Whisper of...", "Symphony of...", "Journey through..."
- Good examples: "Sichuan Winter Fire Bloom", "Melbourne Autumn Lamb Trail", "Kyoto Cherry Blossom Feast"

CRITICAL REQUIREMENT for unitCost field:
- MUST itemize costs with REALISTIC ${safeLocation} market prices
- Format: "Main protein ($X at local market rate) + vegetables ($Y) + specialty items ($Z) = $XX total"
- Verify prices are accurate for ${safeLocation} food markets
- DO NOT inflate ordinary ingredient prices to fill budget
- USE budget for premium upgrades or fusion techniques instead
- If the budget is high, use the surplus for labor-intensive techniques or rare garnishes, rather than increasing the base price of the main protein${input.language === "cn" ? "\n\nIMPORTANT: All text content must be in Chinese (中文), including dish names, descriptions, manifesto, chef notes, recipe instructions, and all other textual fields." : ""}${d.hasAny ? "\n\nCRITICAL DIETARY COMPLIANCE: Every single dish MUST comply with the specified dietary preferences. Do NOT include any restricted ingredients. Clearly label substitutions and dietary compliance in dish descriptions and recipes." : ""}`;
}

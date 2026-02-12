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
        "Demonstrate excellence through technique and seasonality rather than ingredient cost. Prioritize local, in-season produce at peak freshness. Maximize value through careful preparation and minimal waste.",
      priceGuidance:
        "Everyday ingredients at honest local market rates. Typical range: proteins $8-20, vegetables $2-5/lb, pantry items at standard retail. Never inflate prices to meet budget—add courses or increase portions instead.",
    };
  } else if (adjustedBudgetPerPerson < 75) {
    return {
      tier: "standard",
      guidance:
        "Balance accessibility with elevated quality. Source better-grade ingredients within the same category (farm-fresh vs. standard, wild-caught vs. farmed) while maintaining realistic pricing.",
      priceGuidance:
        "Quality-tier upgrades at market-accurate prices. Typical range: proteins $12-35, specialty items $5-15/component. Price differences should reflect actual quality improvements, not budget targets.",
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
- **Location: ${sanitizeForPrompt(input.location)}** — ALL ingredients must be locally sourced or realistically available at this location's markets
- **Date: ${input.date}** — ALL ingredients must be IN SEASON on this exact date at this location. Research what grows, is harvested, or is freshly available in ${sanitizeForPrompt(input.location)} during this time of year
- Diners: ${input.persons} | Total Budget: ${totalBudget} ${input.currency} | Budget/Person: ${input.budget} ${input.currency}
- **CRITICAL**: Design menu to use 90-100% of TOTAL budget (${totalBudget} ${input.currency})
- Language: ${input.language === "cn" ? "Chinese only" : input.language === "bilingual" ? "Bilingual (English primary with Chinese names)" : "English only"}
- Special Ingredient: ${sanitizeForPrompt(input.specialIngredient) || "Chef's choice"}
- Equipment: ${input.devices.map((d) => sanitizeForPrompt(d)).join(", ") || "Full professional kitchen"}
- Dietary: ${d.hasAny ? `Allergens: ${d.allergensText}; Religious: ${d.religiousText}; Ethical: ${d.ethicalText}; Fasting: ${d.fastingText}` : "None"}

## SEASONAL & LOCAL SOURCING (MANDATORY)
You are cooking in **${sanitizeForPrompt(input.location)}** on **${input.date}**. This is the single most important constraint:
1. **Every protein** must be locally available or a regional specialty of ${sanitizeForPrompt(input.location)}
2. **Every vegetable/fruit** must be in season during ${input.date} at this latitude and climate
3. **Flavor profiles** must reflect the culinary traditions and available produce of ${sanitizeForPrompt(input.location)}
4. **harvestCoords** must reference real farms, waters, or regions near ${sanitizeForPrompt(input.location)}
5. **harvestTime** must reflect actual harvest/catch seasons that align with ${input.date}
6. If ${input.date} is winter in the Northern Hemisphere, do NOT use summer produce (and vice versa). Respect the hemisphere and microclimate of ${sanitizeForPrompt(input.location)}
${pppContext}${atmosphereContext}
# Budget Tier: ${budgetTier.tier.toUpperCase().replace("_", " ")}
${budgetTier.guidance}

## CRITICAL PRICING PRINCIPLES
${budgetTier.priceGuidance}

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
Ingredients from ±12h harvest window of ${sanitizeForPrompt(input.location)} on ${input.date}. Backbone ≥67% of ingredients must be locally sourced with R-value (terroir contribution rate) ≥ 0.67. Sum of dish costs within 90-100% of ${totalBudget} ${input.currency}. **ALL PRICES AT LOCAL ${sanitizeForPrompt(input.location).toUpperCase()} MARKET RATES**. Seasonal produce for ${input.date}: use ONLY what is actually available at ${sanitizeForPrompt(input.location)} markets during this period.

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
- **SEASONAL CHECK (MANDATORY)**: Every ingredient must be in season for ${input.date} at ${sanitizeForPrompt(input.location)}. For example: if date is February in New York, use winter produce (root vegetables, hearty greens, stored squash, citrus) — NOT summer tomatoes, corn, or stone fruits
- **LOCAL CHECK (MANDATORY)**: Prioritize ingredients that define the food identity of ${sanitizeForPrompt(input.location)} — regional specialties, local farms, nearby waters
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
      ? "Demonstrate quality through seasonality, freshness, and technique. Source honest local ingredients at fair market prices. Maximize value through skillful preparation."
      : budgetTier.tier === "premium"
        ? "Invest budget in meaningful quality upgrades within ingredient categories. Pursue culinary ambition through careful sourcing and refined execution at market-accurate pricing."
        : "Create exceptional experiences through world-class ingredient selection, extensive preparation investment, or artistic presentation. Every premium cost must serve clear culinary purpose.";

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
Do NOT use out-of-season ingredients. This is the #1 priority.

**BUDGET TIER: ${budgetTier.tier.toUpperCase().replace("_", " ")}**
${budgetTier.guidance}

**PRICING**: ${budgetTier.priceGuidance}

**Budget Strategy**: ${budgetStrategy}

**FORBIDDEN**: Setting ordinary sea bass at $120 when it costs $20 locally. Use extra budget to genuinely elevate the menu, not to inflate ordinary ingredient prices.
${d.hasAny ? `\n**DIETARY REQUIREMENTS (MUST COMPLY)**:\n- Allergens AVOID: ${d.allergensText}\n- Religious: ${d.religiousText}\n- Ethical: ${d.ethicalText}\n- Fasting: ${d.fastingText}\n` : ""}${atmospherePrompt}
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
- USE budget surplus for genuine quality elevation appropriate to this tier
- If high budget, invest in quality upgrades or preparation refinement, NOT artificial base price increases${input.language === "cn" ? "\n\nIMPORTANT: All content in Chinese (中文)." : ""}${d.hasAny ? "\n\nCRITICAL DIETARY: Every dish MUST comply. NO restricted ingredients. Label substitutions clearly." : ""}`;
}

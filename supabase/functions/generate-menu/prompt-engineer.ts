/**
 * ## Modification Guide
 * - **Update Chef identity / Ironclad Rules**: Edit the template literals in
 *   `getSystemPrompt()` directly — they are self-contained strings.
 * - **Change dietary logic**: Update `buildDietaryBlock()`.
 * - **Change dish-count formula**: Edit `getDishCountInstruction()`.
 */

import type { MenuInput } from "./types.ts";

// ─── Sanitisation ────────────────────────────────────────────────

/** Cleans user-provided text before embedding in a prompt. */
export function sanitizeForPrompt(text: string): string {
  return text
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[<>]/g, "")
    .trim()
    .slice(0, 500);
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
${atmosphereContext}

# Four Ironclad Rules (Non-Negotiable)

## Rule 1: Time-Terrain-Budget
- Ingredients: Only from ±12h harvest window
- Backbone: ≥67% of ingredients must have R-value (terroir contribution rate) ≥ 0.67
- Budget Bar: Sum of all dish costs must be within 90-100% of TOTAL budget (${totalBudget} ${input.currency})
- Per-person cost should be approximately ${input.budget} ${input.currency}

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
      "unitCost": "Cost breakdown per dish",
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
${d.hasAny ? "- CRITICAL: Every dish must comply with specified dietary preferences. Never include restricted ingredients." : ""}`;
}

export function getUserPrompt(input: MenuInput): string {
  const hasAtmosphere = !!(input.atmosphere && input.atmosphere !== "standard" && input.atmosphereData);
  const d = buildDietaryBlock(input);
  const totalBudget = input.budget * input.persons;
  const requestNonce = crypto.randomUUID();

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
${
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
- Good examples: "Sichuan Winter Fire Bloom", "Melbourne Autumn Lamb Trail", "Kyoto Cherry Blossom Feast"${input.language === "cn" ? "\n\nIMPORTANT: All text content must be in Chinese (中文), including dish names, descriptions, manifesto, chef notes, recipe instructions, and all other textual fields." : ""}${d.hasAny ? "\n\nCRITICAL DIETARY COMPLIANCE: Every single dish MUST comply with the specified dietary preferences. Do NOT include any restricted ingredients. Clearly label substitutions and dietary compliance in dish descriptions and recipes." : ""}`;
}

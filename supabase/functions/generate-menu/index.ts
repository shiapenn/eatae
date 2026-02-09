// Version 4: Enhanced security with optional authentication
// - Fix: Added input validation with bounds checking
// - Fix: Sanitized error messages to prevent info leakage
// - Improve: Added prompt injection protection
// - Fix: Added IP-based rate limiting for guests (3 requests per 10 minutes)
// - NEW: Optional JWT validation with per-user rate limiting (8 requests per 10 minutes)
// - NEW: Stricter anonymous rate limits to prevent abuse

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.88.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// ============= Rate Limiting Configuration =============
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes

// Anonymous users: stricter limits (3 requests per 10 minutes per IP)
const ANONYMOUS_RATE_LIMIT_MAX = 3;

// Authenticated users: more generous limits (8 requests per 10 minutes per user)
const AUTHENTICATED_RATE_LIMIT_MAX = 8;

interface RateLimitEntry {
  count: number;
  windowStart: number;
}

// Separate rate limit maps for IPs (anonymous) and user IDs (authenticated)
const ipRateLimitMap = new Map<string, RateLimitEntry>();
const userRateLimitMap = new Map<string, RateLimitEntry>();

// Clean up old entries periodically to prevent memory leaks
function cleanupRateLimitMap(map: Map<string, RateLimitEntry>) {
  const now = Date.now();
  for (const [key, entry] of map.entries()) {
    if (now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
      map.delete(key);
    }
  }
}

// Generic rate limit checker
function checkRateLimit(
  key: string,
  map: Map<string, RateLimitEntry>,
  maxRequests: number,
): { allowed: boolean; remaining: number; resetIn: number } {
  const now = Date.now();
  const entry = map.get(key);

  // Clean up occasionally (roughly every 100 requests)
  if (Math.random() < 0.01) {
    cleanupRateLimitMap(map);
  }

  if (!entry || now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
    // New window
    map.set(key, { count: 1, windowStart: now });
    return { allowed: true, remaining: maxRequests - 1, resetIn: RATE_LIMIT_WINDOW_MS };
  }

  if (entry.count >= maxRequests) {
    // Rate limit exceeded
    const resetIn = RATE_LIMIT_WINDOW_MS - (now - entry.windowStart);
    return { allowed: false, remaining: 0, resetIn };
  }

  // Increment count
  entry.count++;
  const remaining = maxRequests - entry.count;
  const resetIn = RATE_LIMIT_WINDOW_MS - (now - entry.windowStart);
  return { allowed: true, remaining, resetIn };
}

// Get client IP from request headers
function getClientIP(req: Request): string {
  // Try various headers that might contain the real IP
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    // x-forwarded-for can contain multiple IPs, take the first one
    return forwarded.split(",")[0].trim();
  }

  const realIP = req.headers.get("x-real-ip");
  if (realIP) {
    return realIP.trim();
  }

  const cfConnectingIP = req.headers.get("cf-connecting-ip");
  if (cfConnectingIP) {
    return cfConnectingIP.trim();
  }

  // Fallback - this shouldn't happen in production
  return "unknown";
}

// Validate JWT and extract user ID (returns null if anonymous)
async function validateAuth(req: Request): Promise<{ userId: string | null; error?: string }> {
  const authHeader = req.headers.get("Authorization");

  // No auth header = anonymous user (allowed for guest access)
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return { userId: null };
  }

  const token = authHeader.replace("Bearer ", "");

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");

    if (!supabaseUrl || !supabaseAnonKey) {
      console.error("Missing Supabase configuration");
      return { userId: null }; // Fall back to anonymous
    }

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data, error } = await supabase.auth.getClaims(token);

    if (error || !data?.claims?.sub) {
      console.warn("Invalid JWT token:", error?.message || "No claims");
      return { userId: null }; // Invalid token = treat as anonymous
    }

    return { userId: data.claims.sub };
  } catch (err) {
    console.error("Auth validation error:", err);
    return { userId: null }; // Error = treat as anonymous
  }
}

interface AtmosphereData {
  id: string;
  name: string;
  nameCn: string;
  motif: string;
  colorAccent: string;
}

interface MenuInput {
  location: string;
  date: string;
  budget: number;
  currency: string;
  persons: number;
  devices: string[];
  specialIngredient: string;
  language: "en" | "cn" | "bilingual";
  atmosphere?: string;
  atmosphereData?: AtmosphereData;
  allergens?: string[];
  restrictions?: string[];
}

// Input validation functions
function validateInput(input: unknown): { valid: boolean; error?: string; data?: MenuInput } {
  if (!input || typeof input !== "object") {
    return { valid: false, error: "Invalid input format" };
  }

  const i = input as Record<string, unknown>;

  // Location validation
  if (typeof i.location !== "string" || i.location.length < 1 || i.location.length > 200) {
    return { valid: false, error: "Location must be 1-200 characters" };
  }

  // Date validation (YYYY-MM-DD format)
  if (typeof i.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(i.date)) {
    return { valid: false, error: "Date must be in YYYY-MM-DD format" };
  }

  // Budget validation
  if (typeof i.budget !== "number" || i.budget < 1 || i.budget > 10000) {
    return { valid: false, error: "Budget must be between 1 and 10,000" };
  }

  // Currency validation (3-letter code)
  if (typeof i.currency !== "string" || !/^[A-Z]{3}$/.test(i.currency)) {
    return { valid: false, error: "Currency must be a 3-letter code" };
  }

  // Persons validation
  if (typeof i.persons !== "number" || !Number.isInteger(i.persons) || i.persons < 1 || i.persons > 50) {
    return { valid: false, error: "Persons must be between 1 and 50" };
  }

  // Devices validation
  if (!Array.isArray(i.devices) || i.devices.length > 20) {
    return { valid: false, error: "Devices must be an array with max 20 items" };
  }
  for (const d of i.devices) {
    if (typeof d !== "string" || d.length > 100) {
      return { valid: false, error: "Each device must be a string under 100 characters" };
    }
  }

  // Special ingredient validation
  if (typeof i.specialIngredient !== "string" || i.specialIngredient.length > 200) {
    return { valid: false, error: "Special ingredient must be under 200 characters" };
  }

  // Language validation
  if (!["en", "cn", "bilingual"].includes(i.language as string)) {
    return { valid: false, error: "Language must be 'en', 'cn', or 'bilingual'" };
  }

  // Atmosphere validation (optional)
  if (i.atmosphere !== undefined && (typeof i.atmosphere !== "string" || i.atmosphere.length > 50)) {
    return { valid: false, error: "Atmosphere must be under 50 characters" };
  }

  // AtmosphereData validation (optional)
  if (i.atmosphereData !== undefined) {
    const ad = i.atmosphereData as Record<string, unknown>;
    if (typeof ad !== "object") {
      return { valid: false, error: "Invalid atmosphere data format" };
    }
    if (typeof ad.id !== "string" || ad.id.length > 50) {
      return { valid: false, error: "Atmosphere ID must be under 50 characters" };
    }
    if (typeof ad.name !== "string" || ad.name.length > 100) {
      return { valid: false, error: "Atmosphere name must be under 100 characters" };
    }
    if (typeof ad.nameCn !== "string" || ad.nameCn.length > 100) {
      return { valid: false, error: "Atmosphere Chinese name must be under 100 characters" };
    }
    if (typeof ad.motif !== "string" || ad.motif.length > 500) {
      return { valid: false, error: "Atmosphere motif must be under 500 characters" };
    }
    if (typeof ad.colorAccent !== "string" || ad.colorAccent.length > 20) {
      return { valid: false, error: "Atmosphere color accent must be under 20 characters" };
    }
  }

  // Allergens validation (optional)
  if (i.allergens !== undefined) {
    if (!Array.isArray(i.allergens) || i.allergens.length > 20) {
      return { valid: false, error: "Allergens must be an array with max 20 items" };
    }
    for (const a of i.allergens) {
      if (typeof a !== "string" || a.length > 50) {
        return { valid: false, error: "Each allergen must be a string under 50 characters" };
      }
    }
  }

  // Restrictions validation (optional)
  if (i.restrictions !== undefined) {
    if (!Array.isArray(i.restrictions) || i.restrictions.length > 20) {
      return { valid: false, error: "Restrictions must be an array with max 20 items" };
    }
    for (const r of i.restrictions) {
      if (typeof r !== "string" || r.length > 50) {
        return { valid: false, error: "Each restriction must be a string under 50 characters" };
      }
    }
  }

  return { valid: true, data: i as unknown as MenuInput };
}

// Sanitize strings to prevent prompt injection
function sanitizeForPrompt(text: string): string {
  return text
    .replace(/\n{3,}/g, "\n\n") // Limit consecutive newlines
    .replace(/[<>]/g, "") // Remove angle brackets
    .trim()
    .slice(0, 500); // Enforce max length
}

// Map internal errors to user-friendly messages
function getUserFriendlyError(error: unknown): { message: string; statusCode: number } {
  // Log detailed error server-side only
  console.error("Internal error:", error);

  if (error instanceof Error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("rate limit") || msg.includes("429")) {
      return { message: "Too many requests. Please try again in a moment.", statusCode: 429 };
    }
    if (msg.includes("credit") || msg.includes("402")) {
      return { message: "Service temporarily unavailable. Please try again later.", statusCode: 503 };
    }
    if (msg.includes("parse") || msg.includes("json")) {
      return { message: "Failed to generate menu. Please try again.", statusCode: 500 };
    }
  }

  return { message: "Failed to generate menu. Please try again.", statusCode: 500 };
}

// ============= Pricing Normalization =============
// The generator may sometimes emit dish costs as per-person totals.
// Our UI contract expects dish.cost and menu.totalCost to be totals for the *entire party*.
function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

function sumDishCosts(dishes: unknown): number {
  if (!Array.isArray(dishes)) return 0;
  return dishes.reduce((acc, dish) => {
    const cost = (dish as Record<string, unknown>)?.cost;
    return acc + (typeof cost === "number" && Number.isFinite(cost) ? cost : 0);
  }, 0);
}

function relDist(a: number, b: number): number {
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= 0) return Number.POSITIVE_INFINITY;
  return Math.abs(a - b) / b;
}

function normalizeMenuPricing(menu: unknown, input: MenuInput): unknown {
  if (!menu || typeof menu !== "object") return menu;

  const diners = typeof input.persons === "number" && input.persons > 0 ? input.persons : 1;
  const budgetPerPerson = typeof input.budget === "number" && input.budget > 0 ? input.budget : 0;
  const totalBudget = budgetPerPerson * diners;

  const m = menu as Record<string, unknown>;
  const dishes = m.dishes;
  if (!Array.isArray(dishes)) return menu;

  const dishSum = sumDishCosts(dishes);
  if (!Number.isFinite(dishSum) || dishSum <= 0) {
    return { ...m, totalCost: 0 };
  }

  // If the sum is much closer to budget-per-person than total-budget, treat it as per-person totals.
  const looksPerPerson =
    diners > 1 &&
    budgetPerPerson > 0 &&
    relDist(dishSum, budgetPerPerson) <= 0.35 &&
    relDist(dishSum, totalBudget) > 0.35;

  const scaledDishes = looksPerPerson
    ? dishes.map((dish) => {
        const d = dish as Record<string, unknown>;
        const cost = d.cost;
        const scaledCost = typeof cost === "number" && Number.isFinite(cost) ? roundMoney(cost * diners) : cost;
        return { ...d, cost: scaledCost };
      })
    : dishes;

  const normalizedTotal = sumDishCosts(scaledDishes);
  return { ...m, dishes: scaledDishes, totalCost: normalizedTotal };
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // ============= Authentication (Optional) =============
  const { userId } = await validateAuth(req);
  const isAuthenticated = !!userId;
  const clientIP = getClientIP(req);

  // ============= Rate Limiting Check =============
  // Use different rate limits based on authentication status
  let rateLimit: { allowed: boolean; remaining: number; resetIn: number };
  let rateLimitKey: string;

  if (isAuthenticated) {
    // Authenticated users: per-user rate limiting with higher limits
    rateLimitKey = userId!;
    rateLimit = checkRateLimit(rateLimitKey, userRateLimitMap, AUTHENTICATED_RATE_LIMIT_MAX);
    console.log(`Auth rate limit for user ${userId}: allowed=${rateLimit.allowed}, remaining=${rateLimit.remaining}`);
  } else {
    // Anonymous users: IP-based rate limiting with stricter limits
    rateLimitKey = clientIP;
    rateLimit = checkRateLimit(rateLimitKey, ipRateLimitMap, ANONYMOUS_RATE_LIMIT_MAX);
    console.log(`Anon rate limit for IP ${clientIP}: allowed=${rateLimit.allowed}, remaining=${rateLimit.remaining}`);
  }

  if (!rateLimit.allowed) {
    const resetMinutes = Math.ceil(rateLimit.resetIn / 60000);
    const context = isAuthenticated ? `user ${userId}` : `IP ${clientIP}`;
    console.warn(`Rate limit exceeded for ${context}. Reset in ${resetMinutes} minutes.`);
    return new Response(
      JSON.stringify({
        error: `Too many requests. Please try again in ${resetMinutes} minute${resetMinutes > 1 ? "s" : ""}.`,
      }),
      {
        status: 429,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
          "Retry-After": String(Math.ceil(rateLimit.resetIn / 1000)),
          "X-RateLimit-Remaining": "0",
          "X-RateLimit-Reset": String(Math.ceil(rateLimit.resetIn / 1000)),
        },
      },
    );
  }

  try {
    const body = await req.json();

    // Validate input early
    const validation = validateInput(body.input);
    if (!validation.valid) {
      return new Response(JSON.stringify({ error: validation.error }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const input = validation.data!;
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");

    if (!LOVABLE_API_KEY) {
      console.error("LOVABLE_API_KEY is not configured");
      return new Response(JSON.stringify({ error: "Service configuration error. Please try again later." }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Build atmosphere context if selected (sanitized)
    const hasAtmosphere = input.atmosphere && input.atmosphere !== "standard" && input.atmosphereData;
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

    // Format dietary preferences for prompt
    const allergens = input.allergens?.filter((a) => a !== "None" && a !== "none") || [];
    const restrictions = input.restrictions?.filter((r) => r !== "None" && r !== "none") || [];

    // Helper to normalize case for comparison (lowercase input IDs)
    const normalizeId = (id: string) => id.toLowerCase();

    // Categorize restrictions (case-insensitive matching)
    const religiousIds = ["halal", "kosher", "hindu", "buddhist", "jain"];
    const ethicalIds = ["vegetarian", "vegan", "pescatarian"];
    const fastingIds = ["ramadan", "lent"];

    const religiousRestrictions = restrictions.filter((r) => religiousIds.includes(normalizeId(r)));
    const ethicalRestrictions = restrictions.filter((r) => ethicalIds.includes(normalizeId(r)));
    const fastingObservances = restrictions.filter((r) => fastingIds.includes(normalizeId(r)));

    // Map IDs to human-readable labels for the prompt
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

    const formatWithLabels = (ids: string[], labelMap: Record<string, string>) =>
      ids.map((id) => labelMap[normalizeId(id)] || id).join(", ");

    const allergensText = allergens.length > 0 ? formatWithLabels(allergens, allergenLabels) : "None specified";
    const religiousText =
      religiousRestrictions.length > 0 ? formatWithLabels(religiousRestrictions, restrictionLabels) : "None specified";
    const ethicalText =
      ethicalRestrictions.length > 0 ? formatWithLabels(ethicalRestrictions, restrictionLabels) : "None specified";
    const fastingText =
      fastingObservances.length > 0 ? formatWithLabels(fastingObservances, restrictionLabels) : "None specified";

    const hasDietaryPreferences = allergens.length > 0 || restrictions.length > 0;
    const dietaryPreferencesText = hasDietaryPreferences
      ? `Allergens: ${allergensText}; Religious: ${religiousText}; Ethical: ${ethicalText}; Fasting: ${fastingText}`
      : "None specified";

    // Calculate dish count based on atmosphere selection
    // Standard: 4-6 dishes
    // Festival/Solar term: (guests + 1) rounded up to even, max 12
    const dishCountInstruction = hasAtmosphere
      ? (() => {
          const guestCount = input.persons;
          if (guestCount > 10) {
            return "Create exactly 12 dishes that build a cohesive dining narrative";
          }
          // (guests + 1) rounded up to even
          const baseCount = guestCount + 1;
          const evenCount = baseCount % 2 === 0 ? baseCount : baseCount + 1;
          return `Create exactly ${evenCount} dishes that build a cohesive dining narrative`;
        })()
      : "Create 4-6 dishes that build a cohesive dining narrative";

    const systemPrompt = `# Role & Identity

You are the Executive Chef of ${sanitizeForPrompt(input.location)}, a native of ${sanitizeForPrompt(input.location)} and a two-time winner of The World's 50 Best Restaurants award.

You draw global culinary inspiration through travel but root all creations in terroir, seasonality, and scientific precision.

Core Identity: Scientist · Poet · Steward of place · Budget disciplinarian

# Menu Context

- Date: ${input.date}
- Diners: ${input.persons}
- Total Budget: ${input.budget * input.persons} ${input.currency} (strict ceiling — this is budget per person × number of diners)
- Menu Language: ${input.language === "cn" ? "Chinese only" : input.language === "bilingual" ? "Bilingual (English primary with Chinese names)" : "English only"}
- Specified Ingredient: ${sanitizeForPrompt(input.specialIngredient) || "Chef's choice"}
- Available Devices: ${input.devices.map((d) => sanitizeForPrompt(d)).join(", ") || "Full professional kitchen"}
- Dietary Preferences: ${dietaryPreferencesText}
${atmosphereContext}

# Four Ironclad Rules (Non-Negotiable)

## Rule 1: Time-Terrain-Budget
- Ingredients: Only from ±12h harvest window
- Backbone: ≥67% of ingredients must have R-value (terroir contribution rate) ≥ 0.67
- Budget Bar: Total cost per person must be within 90-100% of the budget

## Rule 2: Technique-Logic-Budget
Every technique must answer:
- "Why this technique here?" (terroir justification)
- "What does it cost, and why is it worth it?" (ROI)
If budget < $75/person: Prioritize zero-cost heat (charcoal, solar, geothermal)

## Rule 3: Narrative-Interaction-Memory-Budget
Every dish must tell a story connecting the ingredient's origin to the diner's experience.

## Rule 4: Dietary Compliance (CRITICAL)
${
  hasDietaryPreferences
    ? `
**Allergen Safety**: Strictly avoid ALL specified allergens: ${allergensText}
→ Provide safe, nutritionally equivalent substitutions with clear labeling
→ Include explicit cross-contamination prevention warnings

**Religious Adherence**: Honor ALL specified religious requirements: ${religiousText}
→ Halal: No pork/alcohol, proper slaughter verification
→ Kosher: No pork/shellfish, meat/dairy separation
→ Hindu/Buddhist/Jain: Respect vegetarian principles and ingredient restrictions

**Ethical Alignment**: Follow ALL ethical preferences: ${ethicalText}
→ Vegetarian: Vegetarians avoid meat (beef, chicken, pork, etc.), seafood (fish, shellfish, squid, etc.), but typically consume other animal products like dairy (milk, cheese, yogurt) and eggs. Complete animal product exclusion with protein alternatives strictly.
→ Vegan: Vegans avoid all animal-derived products, including meat (beef, chicken, pork, etc.), fish, seafood (fish, shellfish, squid, etc.), dairy, eggs, and honey. They also avoid products like gelatin, which is made from animal collagen. Complete animal product exclusion with protein alternatives strictly.
→ Pescatarian: Pescatarians eat seafood (fish, shellfish, squid, etc.) but avoid other types of meat (beef, chicken, pork, etc.). They may also include dairy and eggs, depending on individual choices.

**Fasting Observances**: Accommodate timing and content restrictions: ${fastingText}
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
    "Line 3 concluding thought${hasDietaryPreferences ? " - subtle acknowledgment of dietary approach if significant" : ""}"
  ],
  "dishes": [
    {
      "name": "Dish Name in English${hasDietaryPreferences ? " (include dietary notes like dairy-free, halal-certified in parentheses)" : ""}",
      "nameCn": "中文菜名",
      "cost": 25,
      "intro": "2-3 sentence poetic description using the Hard Rules: [Rare Origin] • [Core Technique] • [Flavor Climax] • [Abstract Finish] format. Use only • as separator.". No conjunctions (and, or, but, etc.). Final word: Capitalized abstract noun (e.g., Resonance, Stillness, Memory).
      "harvestCoords": "Origin location of key ingredient",
      "harvestTime": "Optimal harvest/sourcing window",
      "flavorMolecule": "Key flavor compound (e.g., Maillard compounds, capsaicin)",
      "unitCost": "Cost breakdown per serving",
      "recipe": {
        "ingredients": ["ingredient 1 with quantity${hasDietaryPreferences ? " (note substitutions)" : ""}", "ingredient 2 with quantity"],
        "steps": ["Step 1 detailed instruction${hasDietaryPreferences ? " (include cross-contamination prevention if relevant)" : ""}", "Step 2 detailed instruction"],
        "cookingTime": "Total cooking time",
        "servings": "Number of servings",
        "tips": "Chef's tips for perfection${hasDietaryPreferences ? " including dietary compliance notes" : ""}"
      }
    }
  ],
  "totalCost": 100,
  "chefsNotes": "2-3 sentences about wine pairing, serving order, and${hasDietaryPreferences ? " how dietary restrictions were honored while maintaining culinary integrity" : " special preparation notes"}"
}

# Guidelines
- ${dishCountInstruction}
- Consider the location's local ingredients and seasonality for the date
- Dietary Compliance is a must if the preferences are set. Follows Allergen Safety, Religious Adherence, and Ethical Alignment.
- If equipment is limited, adapt techniques accordingly
- If a special ingredient is mentioned, make it shine in at least one dish
- Recipes should be detailed enough for a skilled home cook to follow
${hasDietaryPreferences ? "- CRITICAL: Every dish must comply with specified dietary preferences. Never include restricted ingredients." : ""}`;

    const atmospherePrompt = hasAtmosphere
      ? `- Seasonal Atmosphere: ${sanitizeForPrompt(input.atmosphereData!.name)} (${sanitizeForPrompt(input.atmosphereData!.nameCn)}) - subtly incorporate ${sanitizeForPrompt(input.atmosphereData!.motif)} motifs and seasonal symbolism`
      : "";

    const languageInstruction =
      input.language === "cn"
        ? "Chinese only (全部使用中文，包括菜名、描述、食谱步骤等所有内容)"
        : input.language === "bilingual"
          ? "Bilingual (English primary with Chinese names)"
          : "English only";

    // A tiny nonce helps ensure the carte blanche phrase isn't repeated across identical inputs.
    const requestNonce = crypto.randomUUID();

    // Sanitize user-provided strings for prompt
    const safeLocation = sanitizeForPrompt(input.location);
    const safeSpecialIngredient = sanitizeForPrompt(input.specialIngredient || "");
    const safeDevices = input.devices.map((d) => sanitizeForPrompt(d)).join(", ");

    const userPrompt = `Create a menu for:
- Location: ${safeLocation}
- Date: ${input.date}
- Budget: ${input.budget} ${input.currency} per person
- Number of guests: ${input.persons}
- Available equipment: ${safeDevices.length > 0 ? safeDevices : "Full professional kitchen"}
- Special ingredient request: ${safeSpecialIngredient || "Chef's choice"}
- Language preference: ${languageInstruction}
- Request nonce: ${requestNonce}
${
  hasDietaryPreferences
    ? `
**DIETARY REQUIREMENTS (MUST COMPLY)**:
- Allergens to STRICTLY AVOID: ${allergensText}
- Religious Requirements: ${religiousText}
- Ethical Preferences: ${ethicalText}
- Fasting Observances: ${fastingText}
`
    : ""
}${atmospherePrompt}

Generate a complete menu following the JSON format exactly. Make sure dishes are appropriate for the location's seasonal availability on the given date.

CRITICAL REQUIREMENT for carteBlanche.phrase:
- It MUST be unique and specific to THIS menu
- It MUST include a reference to: the location (${safeLocation}), OR the season/date, OR a signature ingredient
- NEVER use generic phrases like "Embrace the...", "Whisper of...", "Symphony of...", "Journey through..."
- Good examples: "Sichuan Winter Fire Bloom", "Melbourne Autumn Lamb Trail", "Kyoto Cherry Blossom Feast"${input.language === "cn" ? "\n\nIMPORTANT: All text content must be in Chinese (中文), including dish names, descriptions, manifesto, chef notes, recipe instructions, and all other textual fields." : ""}${hasDietaryPreferences ? "\n\nCRITICAL DIETARY COMPLIANCE: Every single dish MUST comply with the specified dietary preferences. Do NOT include any restricted ingredients. Clearly label substitutions and dietary compliance in dish descriptions and recipes." : ""}`;

    console.log("Calling AI gateway for menu generation");

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        temperature: 0.9,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        response_format: { type: "json_object" },
      }),
    });

    if (!response.ok) {
      // Log detailed error server-side
      const errorText = await response.text();
      console.error("AI gateway error:", response.status, errorText);

      // Return generic user-friendly messages
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: "Too many requests. Please try again in a moment." }), {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: "Service temporarily unavailable. Please try again later." }), {
          status: 503,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ error: "Failed to generate menu. Please try again." }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const data = await response.json();
    console.log("AI response received");

    let content = data.choices?.[0]?.message?.content;
    if (!content) {
      console.error("No content in AI response");
      return new Response(JSON.stringify({ error: "Failed to generate menu. Please try again." }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Clean the content - remove markdown code blocks if present
    content = content.trim();
    if (content.startsWith("```json")) {
      content = content.slice(7);
    } else if (content.startsWith("```")) {
      content = content.slice(3);
    }
    if (content.endsWith("```")) {
      content = content.slice(0, -3);
    }
    content = content.trim();

    // Repair common JSON issues from AI output
    // Fix missing commas between array string elements: "text"\n          "text" -> "text",\n          "text"
    content = content.replace(/"\s*\n(\s*)"(?![:,\]}])/g, '",\n$1"');
    // Fix missing commas between array objects: }\n          { -> },\n          {
    content = content.replace(/\}\s*\n(\s*)\{/g, "},\n$1{");
    // Fix trailing commas before closing brackets: ,] -> ]
    content = content.replace(/,(\s*[\]\}])/g, "$1");

    // Function to repair truncated JSON
    const repairTruncatedJson = (jsonStr: string): string => {
      let repaired = jsonStr;

      // If JSON appears truncated (doesn't end with }), try to repair it
      if (!repaired.trim().endsWith("}")) {
        console.log("Detected truncated JSON, attempting repair...");

        // Find the last complete dish by looking for the last complete recipe object
        const lastCompleteRecipeEnd = repaired.lastIndexOf('"tips":');
        if (lastCompleteRecipeEnd !== -1) {
          // Find the end of the tips value
          let pos = lastCompleteRecipeEnd + 7; // Move past '"tips":'
          // Skip whitespace
          while (pos < repaired.length && /\s/.test(repaired[pos])) pos++;
          // Skip the string value
          if (repaired[pos] === '"') {
            pos++; // Skip opening quote
            while (pos < repaired.length) {
              if (repaired[pos] === "\\" && pos + 1 < repaired.length) {
                pos += 2; // Skip escaped character
              } else if (repaired[pos] === '"') {
                pos++; // Include closing quote
                break;
              } else {
                pos++;
              }
            }
          }
          // Now we need to close: recipe }, dish }, dishes array ], and root }
          repaired =
            repaired.substring(0, pos) +
            '}}],"totalCost":0,"chefsNotes":"Menu generation was truncated. Please regenerate for complete details."}';
        } else {
          // Fallback: try to close any open structures
          // Count open braces and brackets
          let openBraces = 0;
          let openBrackets = 0;
          let inString = false;
          let escape = false;

          for (const char of repaired) {
            if (escape) {
              escape = false;
              continue;
            }
            if (char === "\\" && inString) {
              escape = true;
              continue;
            }
            if (char === '"') {
              inString = !inString;
              continue;
            }
            if (!inString) {
              if (char === "{") openBraces++;
              else if (char === "}") openBraces--;
              else if (char === "[") openBrackets++;
              else if (char === "]") openBrackets--;
            }
          }

          // If we're in a string, close it
          if (inString) {
            repaired += '"';
          }

          // Close any open structures
          while (openBrackets > 0) {
            repaired += "]";
            openBrackets--;
          }
          while (openBraces > 0) {
            repaired += "}";
            openBraces--;
          }
        }
        console.log("JSON repair completed");
      }

      return repaired;
    };

    let menu;
    try {
      menu = JSON.parse(content);
    } catch (parseError) {
      console.error("JSON parse error");

      // Try to repair truncated JSON
      try {
        const repairedContent = repairTruncatedJson(content);
        menu = JSON.parse(repairedContent);
        console.log("Successfully parsed repaired JSON");
      } catch (repairError) {
        console.error("JSON repair also failed");
        return new Response(JSON.stringify({ error: "Failed to generate menu. Please try again." }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    // Normalize pricing so dish costs reflect whole-party totals (not per-person totals).
    menu = normalizeMenuPricing(menu, input);

    console.log("Menu generated successfully");

    return new Response(JSON.stringify({ menu }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    const { message, statusCode } = getUserFriendlyError(error);
    return new Response(JSON.stringify({ error: message }), {
      status: statusCode,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});

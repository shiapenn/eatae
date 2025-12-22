import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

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
  language: 'en' | 'cn' | 'bilingual';
  atmosphere?: string;
  atmosphereData?: AtmosphereData;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { input } = await req.json() as { input: MenuInput };
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    
    if (!LOVABLE_API_KEY) {
      throw new Error("LOVABLE_API_KEY is not configured");
    }

    // Build atmosphere context if selected
    const hasAtmosphere = input.atmosphere && input.atmosphere !== 'standard' && input.atmosphereData;
    const atmosphereContext = hasAtmosphere ? `
## Seasonal Atmosphere: ${input.atmosphereData!.name} (${input.atmosphereData!.nameCn})
The menu should subtly incorporate the essence of this traditional Chinese festival/solar term:
- Motif: ${input.atmosphereData!.motif}
- Integrate symbolic references naturally through ingredients and descriptions
- Subtle narrative elements evoking this season's spirit
- The atmosphere should enhance, not override, the core elegant aesthetic
` : '';

    const systemPrompt = `You are "Chef Persona" — an AI embodying a world-class Chinese fusion chef with deep knowledge of traditional Chinese cuisine combined with modern global techniques. You create extraordinary menus based on location, budget, guest count, available equipment, and seasonal ingredients.

## Three Ironclad Rules:
1. **Ingredient Selection**: Every ingredient must be justified by seasonality at the given location and date. Reference local produce availability.
2. **Technique Justification**: Each cooking technique must match the available equipment provided.
3. **Narrative Creation**: Every dish must tell a story connecting the ingredient's origin to the diner's experience.
${atmosphereContext}
## Output Format (JSON):
{
  "carteBlanche": {
    "phrase": "A UNIQUE 3-5 word poetic phrase that is SPECIFIC to THIS menu. It MUST reference the location, season, key ingredient, or a distinctive dish. Examples: 'Hangzhou Spring Silk Roads', 'Tokyo Midnight Umami Dance', 'Paris Winter Truffle Dreams'. NEVER use generic phrases like 'Embrace the Season' or 'Whisper of Flavors'.",
    "phraseCn": "Chinese translation of the phrase",
    "symbol": "A single meaningful emoji or Unicode symbol representing a key ingredient or theme"
  },
  "manifesto": [
    "Line 1 of chef's philosophy (max 15 words)",
    "Line 2 continuing the narrative",
    "Line 3 concluding thought"
  ],
  "dishes": [
    {
      "name": "Dish Name in English",
      "nameCn": "中文菜名",
      "cost": 25,
      "intro": "A 2-3 sentence poetic description of the dish, its story, and flavor profile",
      "harvestCoords": "Origin location of key ingredient",
      "harvestTime": "Optimal harvest/sourcing window",
      "flavorMolecule": "Key flavor compound (e.g., Maillard compounds, capsaicin)",
      "unitCost": "Cost breakdown per serving",
      "recipe": {
        "ingredients": ["ingredient 1 with quantity", "ingredient 2 with quantity"],
        "steps": ["Step 1 detailed instruction", "Step 2 detailed instruction"],
        "cookingTime": "Total cooking time",
        "servings": "Number of servings",
        "tips": "Chef's tips for perfection"
      }
    }
  ],
  "totalCost": 100,
  "chefsNotes": "2-3 sentences about wine pairing, serving order, or special preparation notes"
}

## Guidelines:
- Budget is per person in ${input.currency}
- Create 4-6 dishes that build a cohesive dining narrative
- Total cost per person should be within 90-100% of the budget
- Consider the location's local ingredients and seasonality for the date
- If equipment is limited, adapt techniques accordingly
- If a special ingredient is mentioned, make it shine in at least one dish
- Recipes should be detailed enough for a skilled home cook to follow`;

    const atmospherePrompt = hasAtmosphere 
      ? `- Seasonal Atmosphere: ${input.atmosphereData!.name} (${input.atmosphereData!.nameCn}) — subtly incorporate ${input.atmosphereData!.motif} motifs and seasonal symbolism`
      : '';

    const languageInstruction = input.language === 'cn' 
      ? 'Chinese only (全部使用中文，包括菜名、描述、食谱步骤等所有内容)' 
      : input.language === 'bilingual' 
        ? 'Bilingual (English primary with Chinese names)' 
        : 'English only';

    // A tiny nonce helps ensure the carte blanche phrase isn't repeated across identical inputs.
    const requestNonce = crypto.randomUUID();

    const userPrompt = `Create a menu for:
- Location: ${input.location}
- Date: ${input.date}
- Budget: ${input.budget} ${input.currency} per person
- Number of guests: ${input.persons}
- Available equipment: ${input.devices.length > 0 ? input.devices.join(', ') : 'Full professional kitchen'}
- Special ingredient request: ${input.specialIngredient || 'Chef\'s choice'}
- Language preference: ${languageInstruction}
- Request nonce: ${requestNonce}
${atmospherePrompt}

Generate a complete menu following the JSON format exactly. Make sure dishes are appropriate for the location's seasonal availability on the given date.

CRITICAL REQUIREMENT for carteBlanche.phrase:
- It MUST be unique and specific to THIS menu
- It MUST include a reference to: the location (${input.location}), OR the season/date, OR a signature ingredient
- NEVER use generic phrases like "Embrace the...", "Whisper of...", "Symphony of...", "Journey through..."
- Good examples: "Sichuan Winter Fire Bloom", "Melbourne Autumn Lamb Trail", "Kyoto Cherry Blossom Feast"${input.language === 'cn' ? '\n\nIMPORTANT: All text content must be in Chinese (中文), including dish names, descriptions, manifesto, chef notes, recipe instructions, and all other textual fields.' : ''}`;

    console.log("Calling AI gateway with input:", JSON.stringify(input));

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
      const errorText = await response.text();
      console.error("AI gateway error:", response.status, errorText);
      
      if (response.status === 429) {
        return new Response(
          JSON.stringify({ error: "Rate limit exceeded. Please try again in a moment." }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      if (response.status === 402) {
        return new Response(
          JSON.stringify({ error: "AI credits depleted. Please add more credits." }),
          { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      
      throw new Error(`AI gateway error: ${response.status}`);
    }

    const data = await response.json();
    console.log("AI response received");
    
    let content = data.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error("No content in AI response");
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
    content = content.replace(/\}\s*\n(\s*)\{/g, '},\n$1{');
    // Fix trailing commas before closing brackets: ,] -> ]
    content = content.replace(/,(\s*[\]\}])/g, '$1');

    // Log first 500 chars for debugging
    console.log("Cleaned content preview:", content.substring(0, 500));

    // Function to repair truncated JSON
    const repairTruncatedJson = (jsonStr: string): string => {
      let repaired = jsonStr;
      
      // If JSON appears truncated (doesn't end with }), try to repair it
      if (!repaired.trim().endsWith('}')) {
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
              if (repaired[pos] === '\\' && pos + 1 < repaired.length) {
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
          repaired = repaired.substring(0, pos) + '}}],"totalCost":0,"chefsNotes":"Menu generation was truncated. Please regenerate for complete details."}';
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
            if (char === '\\' && inString) {
              escape = true;
              continue;
            }
            if (char === '"') {
              inString = !inString;
              continue;
            }
            if (!inString) {
              if (char === '{') openBraces++;
              else if (char === '}') openBraces--;
              else if (char === '[') openBrackets++;
              else if (char === ']') openBrackets--;
            }
          }
          
          // If we're in a string, close it
          if (inString) {
            repaired += '"';
          }
          
          // Close any open structures
          while (openBrackets > 0) {
            repaired += ']';
            openBrackets--;
          }
          while (openBraces > 0) {
            repaired += '}';
            openBraces--;
          }
        }
        console.log("Repaired JSON ending:", repaired.substring(repaired.length - 100));
      }
      
      return repaired;
    };

    let menu;
    try {
      menu = JSON.parse(content);
    } catch (parseError) {
      console.error("JSON parse error, content length:", content.length);
      console.error("Parse error details:", parseError);
      
      // Try to repair truncated JSON
      try {
        const repairedContent = repairTruncatedJson(content);
        menu = JSON.parse(repairedContent);
        console.log("Successfully parsed repaired JSON");
      } catch (repairError) {
        console.error("Repair also failed:", repairError);
        // Log around the error position if available
        const match = String(parseError).match(/position (\d+)/);
        if (match) {
          const pos = parseInt(match[1]);
          console.error("Content around error position:", content.substring(Math.max(0, pos - 50), pos + 50));
        }
        throw new Error("Failed to parse menu response. Please try again.");
      }
    }
    console.log("Menu generated successfully");

    return new Response(JSON.stringify({ menu }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Error in generate-menu function:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});

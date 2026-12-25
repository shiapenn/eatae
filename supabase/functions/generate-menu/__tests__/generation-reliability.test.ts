import { assertEquals, assertRejects } from "https://deno.land/std@0.208.0/assert/mod.ts";
import {
  GenerationFailure,
  runGeneration,
  type GenerationStore,
} from "../../_shared/generation-service.ts";
import type { JsonObject } from "../../_shared/menu-contract.ts";
import type { MenuInput } from "../types.ts";
import type { MenuResponse } from "../menu-schema.ts";
import {
  DEFAULT_GENERATION_CONFIG,
  executeGenerationWithRetry,
  type GenerationConfig,
} from "../post-validate.ts";

const MOCK_API_BASE = "https://mock.gemini.test/v1beta";

function makeInput(overrides: Partial<MenuInput> = {}): MenuInput {
  return {
    location: "Hangzhou, China",
    date: "2026-10-15",
    budget: 35,
    currency: "USD",
    persons: 4, // expects 6 dishes
    devices: ["Wok", "Steamer"],
    specialIngredient: "",
    language: "en",
    ...overrides,
  };
}

function makeRealMenu(dishCount: number): MenuResponse {
  const pool: MenuResponse["dishes"] = [
    {
      name: "Lotus Root Silk",
      nameCn: "云丝藕片",
      cost: 18,
      intro: "West Lake harvest • Precision mandoline",
      recipe: {
        ingredients: ["200g lotus root", "1 tbsp jasmine vinegar"],
        steps: ["Shave thin."],
        cookingTime: "15 min",
        servings: "4",
        tips: "Keep chilled.",
      },
    },
    {
      name: "Charcoal-Kissed Duck",
      nameCn: "炭香鸭",
      cost: 42,
      intro: "Nanjing heritage • Maillard crust",
      recipe: {
        ingredients: ["1 whole duck", "1 tbsp dark soy sauce"],
        steps: ["Roast."],
        cookingTime: "2 h",
        servings: "4",
        tips: "Air-dry skin.",
      },
    },
    {
      name: "Tea-Smoked Prawns",
      nameCn: "茶熏虾",
      cost: 28,
      intro: "Dongting waters • Longjing smoke veil",
      recipe: {
        ingredients: ["400g prawns", "2 tbsp Longjing tea"],
        steps: ["Smoke."],
        cookingTime: "20 min",
        servings: "4",
        tips: "Do not over-smoke.",
      },
    },
    {
      name: "Black Sesame Veil",
      nameCn: "黑芝麻薄纱",
      cost: 12,
      intro: "Henan terroir • Stone-ground essence",
      recipe: {
        ingredients: ["120g black sesame seeds", "40g rock sugar"],
        steps: ["Grind."],
        cookingTime: "25 min",
        servings: "4",
        tips: "Serve warm.",
      },
    },
    {
      name: "Steamed Winter Melon Consommé",
      nameCn: "清蒸冬瓜清汤",
      cost: 18,
      intro: "Clear mountain broth • Delicate sweetness",
      recipe: {
        ingredients: ["500g winter melon", "600ml vegetable stock"],
        steps: ["Steam."],
        cookingTime: "40 min",
        servings: "4",
        tips: "Skim clear.",
      },
    },
    {
      name: "Braised Bamboo Shoots",
      nameCn: "油焖春笋",
      cost: 20,
      intro: "Spring mountain harvest • Caramelized glaze",
      recipe: {
        ingredients: ["400g bamboo shoots", "1 tbsp rock sugar"],
        steps: ["Braise."],
        cookingTime: "30 min",
        servings: "4",
        tips: "Use tender tips.",
      },
    },
  ];
  const dishes = pool.slice(0, dishCount);
  const totalCost = dishes.reduce((s, d) => s + (d.cost ?? 0), 0);
  return {
    carteBlanche: { phrase: "West Lake Autumn", phraseCn: "西湖秋宴", symbol: "🍂" },
    manifesto: ["Seasonal clarity", "Local terroir", "Honest pricing"],
    dishes,
    totalCost,
    chefsNotes: "Serve in sequence.",
  };
}

function geminiRawOk(
  text: string,
  extra?: { modelVersion?: string; includeThoughtPart?: boolean }
): Response {
  const parts: Array<Record<string, unknown>> = [];
  if (extra?.includeThoughtPart) {
    parts.push({ thought: true, text: "Checking dish count and seasonal ingredients..." });
  }
  parts.push({ text });
  return new Response(
    JSON.stringify({
      candidates: [
        {
          finishReason: "STOP",
          content: { role: "model", parts },
        },
      ],
      modelVersion: extra?.modelVersion ?? "gemini-3.5-flash-lite",
      usageMetadata: {
        promptTokenCount: 1100,
        candidatesTokenCount: 1400,
        totalTokenCount: 2500,
      },
    }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  );
}

function geminiOk(
  menu: MenuResponse,
  extra?: { modelVersion?: string; includeThoughtPart?: boolean }
): Response {
  return geminiRawOk(JSON.stringify(menu), extra);
}

function modelFromUrl(url: string | URL | Request): string {
  const match = String(url).match(/\/models\/([^:]+):generateContent$/);
  return match ? decodeURIComponent(match[1]) : "";
}

Deno.test(
  "executeGenerationWithRetry: single Gemini API call with structured JSON schema and x-goog-api-key",
  async () => {
    const capturedUrls: string[] = [];
    const capturedHeaders: Array<Record<string, string>> = [];
    const capturedBodies: Array<Record<string, unknown>> = [];
    const config: GenerationConfig = {
      ...DEFAULT_GENERATION_CONFIG,
      model: "gemini-3.5-flash-lite",
      temperature: 0.7,
    };

    const result = await executeGenerationWithRetry({
      input: makeInput(),
      systemPrompt: "sys",
      userPrompt: "usr",
      apiKey: "test-gemini-key",
      apiBaseUrl: MOCK_API_BASE,
      config,
      fetchFn: async (url, init) => {
        capturedUrls.push(String(url));
        capturedHeaders.push(Object.fromEntries(new Headers(init?.headers).entries()));
        capturedBodies.push(JSON.parse(String(init?.body)));
        return geminiOk(makeRealMenu(6), {
          modelVersion: "gemini-3.5-flash-lite-001",
          includeThoughtPart: true,
        });
      },
    });

    assertEquals(capturedUrls, [`${MOCK_API_BASE}/models/gemini-3.5-flash-lite:generateContent`]);
    assertEquals(capturedHeaders[0]["x-goog-api-key"], "test-gemini-key");
    assertEquals(capturedHeaders[0]["authorization"], undefined);

    const genConfig = capturedBodies[0].generationConfig as Record<string, unknown>;
    assertEquals(genConfig.responseMimeType, "application/json");
    assertEquals(typeof genConfig.responseJsonSchema, "object");
    // Temperature is omitted on Gemini 3.5+ models per API deprecation
    assertEquals("temperature" in genConfig, false);

    assertEquals(result.effectiveModel, "gemini-3.5-flash-lite");
    assertEquals(result.modelVersion, "gemini-3.5-flash-lite-001");
    assertEquals(result.usageMetadata?.totalTokenCount, 2500);
    assertEquals(result.attempts, 1);
    assertEquals(result.repaired, false);
    assertEquals(result.fallbackUsed, false);
  }
);

Deno.test(
  "executeGenerationWithRetry: cleans markdown fences and repairs truncated JSON output",
  async () => {
    // Case 1: Markdown-fenced JSON
    {
      const fenced = "```json\n" + JSON.stringify(makeRealMenu(6)) + "\n```";
      const result = await executeGenerationWithRetry({
        input: makeInput({ persons: 4 }),
        systemPrompt: "sys",
        userPrompt: "usr",
        apiKey: "test-key",
        apiBaseUrl: MOCK_API_BASE,
        config: { ...DEFAULT_GENERATION_CONFIG, fallbackModel: null },
        fetchFn: async () => geminiRawOk(fenced),
      });
      assertEquals(result.attempts, 1);
      assertEquals(result.fallbackUsed, false);
      assertEquals(result.recipes.length, 6);
    }

    // Case 2: Truncated JSON repaired via repairTruncatedJson
    {
      const fullJson = JSON.stringify(makeRealMenu(6));
      // Truncate cleanly inside chefsNotes after all 6 dishes and tips are complete
      const cutAt = fullJson.lastIndexOf('"totalCost"');
      const truncated = fullJson.slice(0, cutAt - 1);
      const result = await executeGenerationWithRetry({
        input: makeInput({ persons: 4 }),
        systemPrompt: "sys",
        userPrompt: "usr",
        apiKey: "test-key",
        apiBaseUrl: MOCK_API_BASE,
        config: { ...DEFAULT_GENERATION_CONFIG, fallbackModel: null },
        fetchFn: async () => geminiRawOk(truncated),
      });
      assertEquals(result.attempts, 1);
      assertEquals(result.recipes.length, 6);
    }
  }
);

Deno.test(
  "executeGenerationWithRetry: malformed unparseable or schema-invalid output triggers fallback or fails cleanly",
  async () => {
    // Case 1: Unparseable garbage on primary -> falls back to gemini-helium and succeeds
    {
      const modelsUsed: string[] = [];
      const result = await executeGenerationWithRetry({
        input: makeInput({ persons: 4 }),
        systemPrompt: "sys",
        userPrompt: "usr",
        apiKey: "test-key",
        apiBaseUrl: MOCK_API_BASE,
        config: DEFAULT_GENERATION_CONFIG,
        fetchFn: async (url) => {
          modelsUsed.push(modelFromUrl(url));
          if (modelsUsed.length === 1) return geminiRawOk("not valid json {{{");
          return geminiOk(makeRealMenu(6), { modelVersion: "gemini-helium" });
        },
      });
      assertEquals(modelsUsed, ["gemini-3.5-flash-lite", "gemini-helium"]);
      assertEquals(result.fallbackUsed, true);
      assertEquals(result.effectiveModel, "gemini-helium");
      assertEquals(result.attempts, 2);
    }

    // Case 2: Schema-invalid output (empty dishes) with no fallback -> throws MENU_SCHEMA_INVALID (422)
    {
      const err = await assertRejects(
        () =>
          executeGenerationWithRetry({
            input: makeInput({ persons: 4 }),
            systemPrompt: "sys",
            userPrompt: "usr",
            apiKey: "test-key",
            apiBaseUrl: MOCK_API_BASE,
            config: { ...DEFAULT_GENERATION_CONFIG, fallbackModel: null },
            fetchFn: async () => geminiRawOk(JSON.stringify({ dishes: [] })),
          }),
        GenerationFailure,
        "MENU_SCHEMA_INVALID"
      );
      assertEquals(err.status, 422);
    }
  }
);

Deno.test(
  "executeGenerationWithRetry: repairs dish-count mismatch in at most 1 retry with valid user-ending turns",
  async () => {
    const capturedBodies: Array<Record<string, unknown>> = [];
    let call = 0;

    const result = await executeGenerationWithRetry({
      input: makeInput({ persons: 4 }), // expects 6 dishes
      systemPrompt: "sys",
      userPrompt: "usr",
      apiKey: "test-key",
      apiBaseUrl: MOCK_API_BASE,
      config: DEFAULT_GENERATION_CONFIG,
      fetchFn: async (_url, init) => {
        call++;
        capturedBodies.push(JSON.parse(String(init?.body)));
        // Attempt 1 returns 4 dishes (violation); Attempt 2 returns 6 dishes (valid)
        return geminiOk(makeRealMenu(call === 1 ? 4 : 6));
      },
    });

    assertEquals(call, 2);
    assertEquals(result.attempts, 2);
    assertEquals(result.repaired, true);
    // Repair contents: [user, model (prior JSON), user (repair instruction)]
    const retryContents = capturedBodies[1].contents as Array<{
      role: string;
      parts: Array<{ text: string }>;
    }>;
    assertEquals(retryContents.length, 3);
    assertEquals(retryContents[0].role, "user");
    assertEquals(retryContents[1].role, "model");
    assertEquals(retryContents[2].role, "user");
    assertEquals(retryContents[2].parts[0].text.includes("6"), true);
  }
);

Deno.test(
  "executeGenerationWithRetry: stops after 1 retry and throws GenerationFailure if still invalid",
  async () => {
    let call = 0;

    await assertRejects(
      async () => {
        await executeGenerationWithRetry({
          input: makeInput({ persons: 4 }), // expects 6 dishes
          systemPrompt: "sys",
          userPrompt: "usr",
          apiKey: "test-key",
          apiBaseUrl: MOCK_API_BASE,
          config: DEFAULT_GENERATION_CONFIG,
          fetchFn: async () => {
            call++;
            return geminiOk(makeRealMenu(3));
          },
        });
      },
      GenerationFailure,
      "MENU_VALIDATION_FAILED"
    );

    assertEquals(call, 2);
  }
);

Deno.test(
  "executeGenerationWithRetry: skips repair retry when remaining time within 90s budget is insufficient",
  async () => {
    let call = 0;
    let now = 1_000_000;

    await assertRejects(
      async () => {
        await executeGenerationWithRetry({
          input: makeInput({ persons: 4 }),
          systemPrompt: "sys",
          userPrompt: "usr",
          apiKey: "test-key",
          apiBaseUrl: MOCK_API_BASE,
          config: DEFAULT_GENERATION_CONFIG,
          nowFn: () => now,
          fetchFn: async () => {
            call++;
            // Simulate Attempt 1 taking 70s -> only 15s left before 85s fetch deadline (< 20s minimum)
            now += 70_000;
            return geminiOk(makeRealMenu(3));
          },
        });
      },
      GenerationFailure,
      "MENU_VALIDATION_FAILED"
    );

    assertEquals(call, 1);
  }
);

Deno.test(
  "executeGenerationWithRetry: handles primary timeout via fallback when budget allows, or fails with 504 when budget exhausted",
  async () => {
    // Case 1: Primary times out after 25s -> 60s left -> fallback model succeeds
    {
      const modelsUsed: string[] = [];
      let now = 2_000_000;
      const result = await executeGenerationWithRetry({
        input: makeInput({ persons: 4 }),
        systemPrompt: "sys",
        userPrompt: "usr",
        apiKey: "test-key",
        apiBaseUrl: MOCK_API_BASE,
        config: DEFAULT_GENERATION_CONFIG,
        nowFn: () => now,
        fetchFn: async (url) => {
          modelsUsed.push(modelFromUrl(url));
          if (modelsUsed.length === 1) {
            now += 25_000;
            throw new DOMException("The signal timed out", "TimeoutError");
          }
          return geminiOk(makeRealMenu(6), { modelVersion: "gemini-helium" });
        },
      });
      assertEquals(modelsUsed, ["gemini-3.5-flash-lite", "gemini-helium"]);
      assertEquals(result.fallbackUsed, true);
      assertEquals(result.attempts, 2);
    }

    // Case 2: Primary times out after 70s -> only 15s left (< 20s) -> skips fallback and throws 504
    {
      let calls = 0;
      let now = 3_000_000;
      const err = await assertRejects(
        () =>
          executeGenerationWithRetry({
            input: makeInput({ persons: 4 }),
            systemPrompt: "sys",
            userPrompt: "usr",
            apiKey: "test-key",
            apiBaseUrl: MOCK_API_BASE,
            config: DEFAULT_GENERATION_CONFIG,
            nowFn: () => now,
            fetchFn: async () => {
              calls++;
              now += 70_000;
              throw new DOMException("The signal timed out", "TimeoutError");
            },
          }),
        GenerationFailure,
        "generation_failed"
      );
      assertEquals(calls, 1);
      assertEquals(err.status, 504);
    }
  }
);

Deno.test(
  "executeGenerationWithRetry: uses fallbackModel on upstream 503 and 429 when configured",
  async () => {
    for (const status of [503, 429]) {
      const modelsUsed: string[] = [];
      const capturedFallbackBody: Array<Record<string, unknown>> = [];
      const config: GenerationConfig = {
        ...DEFAULT_GENERATION_CONFIG,
        model: "gemini-3.5-flash-lite",
        fallbackModel: "gemini-helium",
      };

      const result = await executeGenerationWithRetry({
        input: makeInput({ persons: 4 }),
        systemPrompt: "sys",
        userPrompt: "usr",
        apiKey: "test-key",
        apiBaseUrl: MOCK_API_BASE,
        config,
        fetchFn: async (url, init) => {
          modelsUsed.push(modelFromUrl(url));
          if (modelsUsed.length === 1) {
            return new Response("upstream error", { status });
          }
          capturedFallbackBody.push(JSON.parse(String(init?.body)));
          return geminiOk(makeRealMenu(6), { modelVersion: "gemini-helium" });
        },
      });

      assertEquals(modelsUsed, ["gemini-3.5-flash-lite", "gemini-helium"]);
      assertEquals(result.effectiveModel, "gemini-helium");
      assertEquals(result.fallbackUsed, true);
      assertEquals(result.attempts, 2);
      // Fallback gemini-helium receives MINIMAL thinkingLevel to stay within edge timeout
      const fallbackGenConfig = capturedFallbackBody[0].generationConfig as Record<string, unknown>;
      assertEquals(fallbackGenConfig.thinkingConfig, { thinkingLevel: "MINIMAL" });
    }
  }
);

Deno.test(
  "executeGenerationWithRetry: sets LOW thinkingLevel for gemini-4-neon and gemini-4-carbon fallbacks",
  async () => {
    for (const fallbackModel of ["gemini-4-neon", "gemini-4-carbon"]) {
      const modelsUsed: string[] = [];
      const capturedFallbackBody: Array<Record<string, unknown>> = [];
      const config: GenerationConfig = {
        ...DEFAULT_GENERATION_CONFIG,
        model: "gemini-3.5-flash-lite",
        fallbackModel,
      };

      const result = await executeGenerationWithRetry({
        input: makeInput({ persons: 4 }),
        systemPrompt: "sys",
        userPrompt: "usr",
        apiKey: "test-key",
        apiBaseUrl: MOCK_API_BASE,
        config,
        fetchFn: async (url, init) => {
          modelsUsed.push(modelFromUrl(url));
          if (modelsUsed.length === 1) {
            return new Response("upstream error", { status: 503 });
          }
          capturedFallbackBody.push(JSON.parse(String(init?.body)));
          return geminiOk(makeRealMenu(6), { modelVersion: fallbackModel });
        },
      });

      assertEquals(modelsUsed, ["gemini-3.5-flash-lite", fallbackModel]);
      assertEquals(result.effectiveModel, fallbackModel);
      assertEquals(result.fallbackUsed, true);
      const fallbackGenConfig = capturedFallbackBody[0].generationConfig as Record<string, unknown>;
      assertEquals(fallbackGenConfig.thinkingConfig, { thinkingLevel: "LOW" });
    }
  }
);

Deno.test(
  "executeGenerationWithRetry: does not retry upstream 503 when fallbackModel is null",
  async () => {
    let calls = 0;

    await assertRejects(
      async () => {
        await executeGenerationWithRetry({
          input: makeInput({ persons: 4 }),
          systemPrompt: "sys",
          userPrompt: "usr",
          apiKey: "test-key",
          apiBaseUrl: MOCK_API_BASE,
          config: { ...DEFAULT_GENERATION_CONFIG, fallbackModel: null },
          fetchFn: async () => {
            calls++;
            return new Response("upstream error", { status: 503 });
          },
        });
      },
      GenerationFailure,
      "generation_failed"
    );

    assertEquals(calls, 1);
  }
);

Deno.test(
  "runGeneration + executeGenerationWithRetry: retry does not double-charge quota and refunds on final failure",
  async () => {
    const makeStore = () => {
      const counts = { begin: 0, finish: 0, fail: 0 };
      const store: GenerationStore = {
        begin: async () => {
          counts.begin++;
          return { state: "started" };
        },
        finish: async () => {
          counts.finish++;
          return { id: "menu-123" };
        },
        fail: async () => {
          counts.fail++;
          return {};
        },
        record: async (): Promise<JsonObject | null> => null,
      };
      return { store, counts };
    };

    const requestId = "11111111-1111-4111-8111-111111111111";
    const input = makeInput({ persons: 4 });

    // Case 1: Attempt 1 fails dish count, Attempt 2 succeeds -> begin=1, finish=1, fail=0
    {
      const { store, counts } = makeStore();
      let call = 0;
      const res = await runGeneration({
        userId: "user-1",
        requestId,
        input,
        inputHash: "a".repeat(64),
        provenance: { model: DEFAULT_GENERATION_CONFIG.model, temperature: 0.9 },
        store,
        generate: async () => {
          const gen = await executeGenerationWithRetry({
            input,
            systemPrompt: "sys",
            userPrompt: "usr",
            apiKey: "test-key",
            apiBaseUrl: MOCK_API_BASE,
            config: DEFAULT_GENERATION_CONFIG,
            fetchFn: async () => {
              call++;
              return geminiOk(makeRealMenu(call === 1 ? 4 : 6));
            },
          });
          return { overview: gen.overview, recipes: gen.recipes };
        },
      });
      assertEquals(res.status, 200);
      assertEquals(counts, { begin: 1, finish: 1, fail: 0 });
    }

    // Case 2: Both attempts fail dish count -> begin=1, finish=0, fail=1 (refund triggered)
    {
      const { store, counts } = makeStore();
      await assertRejects(
        async () => {
          await runGeneration({
            userId: "user-1",
            requestId,
            input,
            inputHash: "a".repeat(64),
            provenance: { model: DEFAULT_GENERATION_CONFIG.model, temperature: 0.9 },
            store,
            generate: async () => {
              const gen = await executeGenerationWithRetry({
                input,
                systemPrompt: "sys",
                userPrompt: "usr",
                apiKey: "test-key",
                apiBaseUrl: MOCK_API_BASE,
                config: DEFAULT_GENERATION_CONFIG,
                fetchFn: async () => geminiOk(makeRealMenu(2)),
              });
              return { overview: gen.overview, recipes: gen.recipes };
            },
          });
        },
        GenerationFailure,
        "MENU_VALIDATION_FAILED"
      );
      assertEquals(counts, { begin: 1, finish: 0, fail: 1 });
    }
  }
);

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
      },
    },
    {
      name: "Charcoal-Kissed Duck",
      nameCn: "炭香鸭",
      cost: 42,
      intro: "Nanjing heritage • Maillard crust",
      recipe: { ingredients: ["1 whole duck", "1 tbsp dark soy sauce"], steps: ["Roast."] },
    },
    {
      name: "Tea-Smoked Prawns",
      nameCn: "茶熏虾",
      cost: 28,
      intro: "Dongting waters • Longjing smoke veil",
      recipe: { ingredients: ["400g prawns", "2 tbsp Longjing tea"], steps: ["Smoke."] },
    },
    {
      name: "Black Sesame Veil",
      nameCn: "黑芝麻薄纱",
      cost: 12,
      intro: "Henan terroir • Stone-ground essence",
      recipe: { ingredients: ["120g black sesame seeds", "40g rock sugar"], steps: ["Grind."] },
    },
    {
      name: "Steamed Winter Melon Consommé",
      nameCn: "清蒸冬瓜清汤",
      cost: 18,
      intro: "Clear mountain broth • Delicate sweetness",
      recipe: { ingredients: ["500g winter melon", "600ml vegetable stock"], steps: ["Steam."] },
    },
    {
      name: "Braised Bamboo Shoots",
      nameCn: "油焖春笋",
      cost: 20,
      intro: "Spring mountain harvest • Caramelized glaze",
      recipe: { ingredients: ["400g bamboo shoots", "1 tbsp rock sugar"], steps: ["Braise."] },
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

function gatewayOk(menu: MenuResponse): Response {
  return new Response(
    JSON.stringify({
      choices: [{ message: { content: JSON.stringify(menu) } }],
    }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  );
}

Deno.test(
  "executeGenerationWithRetry: single gateway call with configured model and temperature",
  async () => {
    const capturedBodies: Array<Record<string, unknown>> = [];
    const config: GenerationConfig = {
      ...DEFAULT_GENERATION_CONFIG,
      model: "google/gemini-2.5-pro",
      temperature: 0.7,
    };

    const result = await executeGenerationWithRetry({
      input: makeInput(),
      systemPrompt: "sys",
      userPrompt: "usr",
      apiKey: "test-key",
      gatewayUrl: "https://example.test/v1/chat/completions",
      config,
      fetchFn: async (_url, init) => {
        capturedBodies.push(JSON.parse(String(init?.body)));
        return gatewayOk(makeRealMenu(6));
      },
    });

    assertEquals(capturedBodies.length, 1);
    assertEquals(capturedBodies[0].model, "google/gemini-2.5-pro");
    assertEquals(capturedBodies[0].temperature, 0.7);
    assertEquals(result.effectiveModel, "google/gemini-2.5-pro");
    assertEquals(result.effectiveTemperature, 0.7);
    assertEquals(result.attempts, 1);
    assertEquals(result.repaired, false);
    assertEquals(result.fallbackUsed, false);
  }
);

Deno.test(
  "executeGenerationWithRetry: repairs dish-count mismatch in at most 1 retry",
  async () => {
    const capturedBodies: Array<Record<string, unknown>> = [];
    let call = 0;

    const result = await executeGenerationWithRetry({
      input: makeInput({ persons: 4 }), // expects 6 dishes
      systemPrompt: "sys",
      userPrompt: "usr",
      apiKey: "test-key",
      gatewayUrl: "https://example.test/v1/chat/completions",
      config: DEFAULT_GENERATION_CONFIG,
      fetchFn: async (_url, init) => {
        call++;
        capturedBodies.push(JSON.parse(String(init?.body)));
        // Attempt 1 returns 4 dishes (violation); Attempt 2 returns 6 dishes (valid)
        return gatewayOk(makeRealMenu(call === 1 ? 4 : 6));
      },
    });

    assertEquals(call, 2);
    assertEquals(result.attempts, 2);
    assertEquals(result.repaired, true);
    // Repair prompt includes previous assistant output and targeted repair user message
    const retryMessages = capturedBodies[1].messages as Array<{ role: string; content: string }>;
    assertEquals(retryMessages.length, 4);
    assertEquals(retryMessages[2].role, "assistant");
    assertEquals(retryMessages[3].role, "user");
    assertEquals(retryMessages[3].content.includes("6"), true);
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
          gatewayUrl: "https://example.test/v1/chat/completions",
          config: DEFAULT_GENERATION_CONFIG,
          fetchFn: async () => {
            call++;
            return gatewayOk(makeRealMenu(3));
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
  "executeGenerationWithRetry: skips retry when remaining time within 90s budget is insufficient",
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
          gatewayUrl: "https://example.test/v1/chat/completions",
          config: DEFAULT_GENERATION_CONFIG,
          nowFn: () => now,
          fetchFn: async () => {
            call++;
            // Simulate Attempt 1 taking 70s -> only 15s left before 85s fetch deadline (< 20s minimum)
            now += 70_000;
            return gatewayOk(makeRealMenu(3));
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
  "executeGenerationWithRetry: uses fallbackModel on gateway 503 when configured",
  async () => {
    const modelsUsed: string[] = [];
    const config: GenerationConfig = {
      ...DEFAULT_GENERATION_CONFIG,
      model: "google/gemini-2.5-pro",
      fallbackModel: "google/gemini-2.5-flash",
    };

    const result = await executeGenerationWithRetry({
      input: makeInput({ persons: 4 }),
      systemPrompt: "sys",
      userPrompt: "usr",
      apiKey: "test-key",
      gatewayUrl: "https://example.test/v1/chat/completions",
      config,
      fetchFn: async (_url, init) => {
        const body = JSON.parse(String(init?.body));
        modelsUsed.push(body.model);
        if (modelsUsed.length === 1) {
          return new Response("upstream error", { status: 503 });
        }
        return gatewayOk(makeRealMenu(6));
      },
    });

    assertEquals(modelsUsed, ["google/gemini-2.5-pro", "google/gemini-2.5-flash"]);
    assertEquals(result.effectiveModel, "google/gemini-2.5-flash");
    assertEquals(result.fallbackUsed, true);
    assertEquals(result.attempts, 2);
  }
);

Deno.test(
  "executeGenerationWithRetry: does not retry gateway 503 when fallbackModel is null",
  async () => {
    let calls = 0;

    await assertRejects(
      async () => {
        await executeGenerationWithRetry({
          input: makeInput({ persons: 4 }),
          systemPrompt: "sys",
          userPrompt: "usr",
          apiKey: "test-key",
          gatewayUrl: "https://example.test/v1/chat/completions",
          config: DEFAULT_GENERATION_CONFIG,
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
            gatewayUrl: "https://example.test/v1/chat/completions",
            config: DEFAULT_GENERATION_CONFIG,
            fetchFn: async () => {
              call++;
              return gatewayOk(makeRealMenu(call === 1 ? 4 : 6));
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
                gatewayUrl: "https://example.test/v1/chat/completions",
                config: DEFAULT_GENERATION_CONFIG,
                fetchFn: async () => gatewayOk(makeRealMenu(2)),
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

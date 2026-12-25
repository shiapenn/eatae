import {
  assertEquals,
  assertRejects,
  assertThrows,
} from "https://deno.land/std@0.208.0/assert/mod.ts";
import {
  buildGeminiGenerateContentUrl,
  buildGeminiRequestBody,
  callGeminiGenerateContent,
  DEFAULT_GEMINI_API_BASE_URL,
  defaultThinkingLevel,
  extractGeminiResponseText,
  GeminiApiError,
  isValidGeminiModelId,
  supportsTemperatureParameter,
} from "../gemini-client.ts";

Deno.test("isValidGeminiModelId accepts direct Gemini model IDs and rejects invalid inputs", () => {
  for (const valid of [
    "gemini-3.5-flash-lite",
    "gemini-helium",
    "gemini-3.8-flash",
    "gemini-4-neon",
    "gemini-4-carbon",
    "gemini-2.5-flash-lite",
  ]) {
    assertEquals(isValidGeminiModelId(valid), true, `Expected valid: ${valid}`);
  }

  for (const invalid of [
    "",
    "none",
    "google/gemini-2.5-flash",
    "openai/gpt-5",
    "anthropic/claude-4",
    "https://evil.example/model",
    "gemini-..bad",
    "gemini-foo/bar",
    "gemini-foo?key=1",
    "gemini-bad model!",
    "GEMINI-HELIUM",
    "gemini-" + "a".repeat(65),
    null,
    123,
  ]) {
    assertEquals(isValidGeminiModelId(invalid), false, `Expected invalid: ${String(invalid)}`);
  }
});

Deno.test(
  "supportsTemperatureParameter disables temperature for Gemini 3.5+ and Gemini 4 models",
  () => {
    assertEquals(supportsTemperatureParameter("gemini-3.5-flash-lite"), false);
    assertEquals(supportsTemperatureParameter("gemini-3.6-flash"), false);
    assertEquals(supportsTemperatureParameter("gemini-3.8-flash"), false);
    assertEquals(supportsTemperatureParameter("gemini-helium"), false);
    assertEquals(supportsTemperatureParameter("gemini-4-neon"), false);
    assertEquals(supportsTemperatureParameter("gemini-4-carbon"), false);

    assertEquals(supportsTemperatureParameter("gemini-2.5-flash-lite"), true);
    assertEquals(supportsTemperatureParameter("gemini-3.1-flash-lite"), true);
  }
);

Deno.test(
  "defaultThinkingLevel sets MINIMAL for gemini-helium, LOW for other Gemini 4 models, and leaves Flash-Lite at default",
  () => {
    assertEquals(defaultThinkingLevel("gemini-helium"), "MINIMAL");
    assertEquals(defaultThinkingLevel("gemini-helium-001"), "MINIMAL");
    assertEquals(defaultThinkingLevel("gemini-4-neon"), "LOW");
    assertEquals(defaultThinkingLevel("gemini-4-carbon"), "LOW");
    assertEquals(defaultThinkingLevel("gemini-3.5-flash-lite"), undefined);
    assertEquals(defaultThinkingLevel("gemini-3.8-flash"), undefined);
    assertEquals(defaultThinkingLevel("gemini-2.5-flash-lite"), undefined);
  }
);

Deno.test(
  "buildGeminiGenerateContentUrl builds v1beta endpoint and rejects invalid model IDs",
  () => {
    assertEquals(
      buildGeminiGenerateContentUrl(DEFAULT_GEMINI_API_BASE_URL, "gemini-3.5-flash-lite"),
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent"
    );
    assertEquals(
      buildGeminiGenerateContentUrl("https://mock.gemini.test/v1beta/", "gemini-helium"),
      "https://mock.gemini.test/v1beta/models/gemini-helium:generateContent"
    );
    assertThrows(
      () => buildGeminiGenerateContentUrl(DEFAULT_GEMINI_API_BASE_URL, "google/gemini-2.5-flash"),
      GeminiApiError
    );
  }
);

Deno.test(
  "buildGeminiRequestBody maps systemInstruction, turns, schema, and model-specific config",
  () => {
    const schema = { type: "object", properties: { ok: { type: "boolean" } }, required: ["ok"] };

    // Primary model (gemini-3.5-flash-lite): omits temperature, omits thinkingConfig
    const primaryBody = buildGeminiRequestBody({
      model: "gemini-3.5-flash-lite",
      systemPrompt: "You are a chef.",
      messages: [
        { role: "user", content: "Generate a menu." },
        { role: "assistant", content: '{"dishes":[]}' },
        { role: "user", content: "Fix dish count." },
      ],
      temperature: 0.9,
      responseJsonSchema: schema,
    });

    assertEquals(primaryBody.systemInstruction, { parts: [{ text: "You are a chef." }] });
    assertEquals(primaryBody.contents, [
      { role: "user", parts: [{ text: "Generate a menu." }] },
      { role: "model", parts: [{ text: '{"dishes":[]}' }] },
      { role: "user", parts: [{ text: "Fix dish count." }] },
    ]);
    assertEquals(primaryBody.generationConfig, {
      responseMimeType: "application/json",
      responseJsonSchema: schema,
    });

    // Fallback model (gemini-helium): omits temperature, sets thinkingConfig MINIMAL
    const fallbackBody = buildGeminiRequestBody({
      model: "gemini-helium",
      systemPrompt: "You are a chef.",
      messages: [{ role: "user", content: "Generate a menu." }],
      temperature: 0.9,
    });
    assertEquals(fallbackBody.generationConfig, {
      responseMimeType: "application/json",
      thinkingConfig: { thinkingLevel: "MINIMAL" },
    });

    // Other Gemini 4 models (gemini-4-neon / gemini-4-carbon): omit temperature, set thinkingConfig LOW
    for (const gemini4Model of ["gemini-4-neon", "gemini-4-carbon"]) {
      const gemini4Body = buildGeminiRequestBody({
        model: gemini4Model,
        systemPrompt: "You are a chef.",
        messages: [{ role: "user", content: "Generate a menu." }],
        temperature: 0.9,
      });
      assertEquals(gemini4Body.generationConfig, {
        responseMimeType: "application/json",
        thinkingConfig: { thinkingLevel: "LOW" },
      });
    }

    // Legacy model (gemini-2.5-flash-lite): preserves temperature
    const legacyBody = buildGeminiRequestBody({
      model: "gemini-2.5-flash-lite",
      messages: [{ role: "user", content: "Generate a menu." }],
      temperature: 0.7,
    });
    assertEquals(legacyBody.generationConfig, {
      responseMimeType: "application/json",
      temperature: 0.7,
    });
  }
);

Deno.test("buildGeminiRequestBody rejects prefilled model turns and empty messages", () => {
  assertThrows(
    () =>
      buildGeminiRequestBody({
        model: "gemini-3.5-flash-lite",
        messages: [],
      }),
    GeminiApiError
  );

  assertThrows(
    () =>
      buildGeminiRequestBody({
        model: "gemini-3.5-flash-lite",
        messages: [
          { role: "user", content: "Hello" },
          { role: "assistant", content: "Prefill" },
        ],
      }),
    GeminiApiError
  );
});

Deno.test("extractGeminiResponseText skips thought parts and parses usageMetadata", () => {
  const extracted = extractGeminiResponseText({
    candidates: [
      {
        finishReason: "STOP",
        content: {
          role: "model",
          parts: [
            { thought: true, text: "Internal reasoning about ingredients..." },
            { text: '{"dishes":' },
            { text: '[{"name":"Lotus"}]}' },
          ],
        },
      },
    ],
    modelVersion: "gemini-helium-001",
    usageMetadata: {
      promptTokenCount: 900,
      candidatesTokenCount: 600,
      thoughtsTokenCount: 120,
      totalTokenCount: 1620,
    },
  });

  assertEquals(extracted.text, '{"dishes":[{"name":"Lotus"}]}');
  assertEquals(extracted.finishReason, "STOP");
  assertEquals(extracted.modelVersion, "gemini-helium-001");
  assertEquals(extracted.usageMetadata, {
    promptTokenCount: 900,
    candidatesTokenCount: 600,
    thoughtsTokenCount: 120,
    totalTokenCount: 1620,
  });
});

Deno.test(
  "callGeminiGenerateContent sends x-goog-api-key header (never query param) and returns text",
  async () => {
    let capturedUrl = "";
    let capturedHeaders: Record<string, string> = {};

    const result = await callGeminiGenerateContent({
      apiBaseUrl: "https://mock.gemini.test/v1beta",
      apiKey: "secret-test-key",
      model: "gemini-3.5-flash-lite",
      systemPrompt: "sys",
      messages: [{ role: "user", content: "usr" }],
      timeoutMs: 15_000,
      fetchFn: async (input, init) => {
        capturedUrl = String(input);
        capturedHeaders = Object.fromEntries(new Headers(init?.headers).entries());
        return new Response(
          JSON.stringify({
            candidates: [
              {
                finishReason: "STOP",
                content: { role: "model", parts: [{ text: '{"ok":true}' }] },
              },
            ],
            modelVersion: "gemini-3.5-flash-lite",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      },
    });

    assertEquals(
      capturedUrl,
      "https://mock.gemini.test/v1beta/models/gemini-3.5-flash-lite:generateContent"
    );
    assertEquals(capturedUrl.includes("secret-test-key"), false);
    assertEquals(capturedHeaders["x-goog-api-key"], "secret-test-key");
    assertEquals(capturedHeaders["authorization"], undefined);
    assertEquals(result.text, '{"ok":true}');
    assertEquals(result.modelVersion, "gemini-3.5-flash-lite");
  }
);

Deno.test(
  "callGeminiGenerateContent maps HTTP 429, 503, 400, blocked prompt, and TimeoutError cleanly",
  async () => {
    // 429 rate limit
    const err429 = await assertRejects(
      () =>
        callGeminiGenerateContent({
          apiBaseUrl: "https://mock.gemini.test/v1beta",
          apiKey: "secret-test-key",
          model: "gemini-3.5-flash-lite",
          messages: [{ role: "user", content: "usr" }],
          timeoutMs: 5_000,
          fetchFn: async () =>
            new Response(JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED" } }), {
              status: 429,
            }),
        }),
      GeminiApiError
    );
    assertEquals(err429.status, 429);
    assertEquals(err429.code, "gemini_rate_limited");
    assertEquals(err429.upstreamStatus, "RESOURCE_EXHAUSTED");
    assertEquals(err429.retryable, true);

    // 503 upstream
    const err503 = await assertRejects(
      () =>
        callGeminiGenerateContent({
          apiBaseUrl: "https://mock.gemini.test/v1beta",
          apiKey: "secret-test-key",
          model: "gemini-3.5-flash-lite",
          messages: [{ role: "user", content: "usr" }],
          timeoutMs: 5_000,
          fetchFn: async () => new Response("upstream unavailable", { status: 503 }),
        }),
      GeminiApiError
    );
    assertEquals(err503.status, 503);
    assertEquals(err503.code, "gemini_upstream_error");
    assertEquals(err503.retryable, true);

    // Prompt blocked
    const errBlocked = await assertRejects(
      () =>
        callGeminiGenerateContent({
          apiBaseUrl: "https://mock.gemini.test/v1beta",
          apiKey: "secret-test-key",
          model: "gemini-3.5-flash-lite",
          messages: [{ role: "user", content: "usr" }],
          timeoutMs: 5_000,
          fetchFn: async () =>
            new Response(JSON.stringify({ promptFeedback: { blockReason: "SAFETY" } }), {
              status: 200,
            }),
        }),
      GeminiApiError
    );
    assertEquals(errBlocked.status, 503);
    assertEquals(errBlocked.code, "gemini_prompt_blocked");
    assertEquals(errBlocked.blockReason, "SAFETY");

    // TimeoutError
    const errTimeout = await assertRejects(
      () =>
        callGeminiGenerateContent({
          apiBaseUrl: "https://mock.gemini.test/v1beta",
          apiKey: "secret-test-key",
          model: "gemini-3.5-flash-lite",
          messages: [{ role: "user", content: "usr" }],
          timeoutMs: 5_000,
          fetchFn: async () => {
            throw new DOMException("The signal timed out", "TimeoutError");
          },
        }),
      GeminiApiError
    );
    assertEquals(errTimeout.status, 504);
    assertEquals(errTimeout.code, "gemini_timeout");
    assertEquals(errTimeout.retryable, true);
    assertEquals(errTimeout.message.includes("secret-test-key"), false);
  }
);

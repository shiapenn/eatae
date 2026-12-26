/**
 * R6/R8 negative security tests for `submit-feedback`.
 * Proves missing auth, publishable keys, and invalid JWTs are rejected with 401
 * without writing to the feedback table.
 */
import {
  assertEquals,
  assertFalse,
  assertStringIncludes,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import { handleSubmitFeedback, type SubmitFeedbackDeps } from "../handler.ts";
import {
  DEFAULT_FEEDBACK_FROM,
  DEFAULT_FEEDBACK_TO,
  RESEND_API_URL,
  sendFeedbackEmail,
} from "../resend.ts";

const USER_ID = "11111111-1111-4111-8111-111111111111";

function makeDeps(overrides: Partial<SubmitFeedbackDeps> = {}) {
  const inserted: Array<Record<string, unknown>> = [];
  const deps: SubmitFeedbackDeps = {
    authenticate: async () => ({ id: USER_ID, email: "user@example.test" }),
    checkRateLimit: async () => ({
      data: [{ allowed: true, current_count: 1, window_start: "2026-12-26T00:00:00.000Z" }],
      error: null,
    }),
    insertFeedback: async (row) => {
      inserted.push({ ...row });
      return { error: null };
    },
    ...overrides,
  };
  return { deps, inserted };
}

function post(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("https://eatae.xyz/functions/v1/submit-feedback", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

Deno.test(
  "R6/R8 submit-feedback: rejects missing auth, publishable key, and invalid JWT with 401",
  async () => {
    const { deps, inserted } = makeDeps({ authenticate: async () => null });
    const headerCases: Array<Record<string, string>> = [
      {},
      { Authorization: "Bearer sb_publishable_test" },
      { Authorization: "Bearer invalid-jwt" },
    ];
    for (const headers of headerCases) {
      const res = await handleSubmitFeedback(
        post({ category: "bug", message: "hello" }, headers),
        deps
      );
      assertEquals(res.status, 401);
    }
    assertEquals(inserted.length, 0);
  }
);

Deno.test(
  "R6 submit-feedback: rejects invalid category and binds user_id strictly to verified JWT",
  async () => {
    const { deps, inserted } = makeDeps();
    assertEquals(
      (
        await handleSubmitFeedback(
          post({ category: "invalid", message: "hi" }, { Authorization: "Bearer valid-jwt" }),
          deps
        )
      ).status,
      400
    );
    assertEquals(inserted.length, 0);

    const ok = await handleSubmitFeedback(
      post(
        { category: "suggestion", message: "Great app!", user_id: "spoofed-id" },
        { Authorization: "Bearer valid-jwt" }
      ),
      deps
    );
    assertEquals(ok.status, 200);
    assertEquals(inserted.length, 1);
    assertEquals(inserted[0].user_id, USER_ID);
  }
);

function makeTestLogger() {
  const entries: Array<{ level: string; args: unknown[] }> = [];
  const logger = {
    info: (...args: unknown[]) => entries.push({ level: "info", args }),
    warn: (...args: unknown[]) => entries.push({ level: "warn", args }),
    error: (...args: unknown[]) => entries.push({ level: "error", args }),
  };
  const serialized = () => JSON.stringify(entries);
  return { entries, logger, serialized };
}

Deno.test(
  "WP7a submit-feedback Resend: sends escaped email, awaits completion before HTTP 200, and never logs secrets or PII",
  async () => {
    const fakeApiKey = "re_test_secret_key_do_not_log_12345";
    const userEmail = "private.tester@example.test";
    const { logger, serialized } = makeTestLogger();
    const fetchCalls: Array<{
      url: string;
      init: RequestInit;
      body: Record<string, unknown>;
    }> = [];
    let fetchFinished = false;

    const mockFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const parsedBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      fetchCalls.push({ url, init: init ?? {}, body: parsedBody });
      // Delay slightly so an unawaited fire-and-forget call would NOT have finished when 200 returns.
      await new Promise((resolve) => setTimeout(resolve, 25));
      fetchFinished = true;
      return new Response(JSON.stringify({ id: "email_123" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    const { deps, inserted } = makeDeps({
      authenticate: async () => ({ id: USER_ID, email: userEmail }),
      notify: (feedback) =>
        sendFeedbackEmail(feedback, {
          apiKey: `  ${fakeApiKey}  `,
          fetchImpl: mockFetch,
          logger,
        }),
    });

    const res = await handleSubmitFeedback(
      post(
        {
          category: "bug",
          message: `<script>alert("xss" & 'bad')</script>`,
          currentUrl: `https://eatae.xyz/?q=<img src="x" onerror='y'>&a=1`,
          browserInfo: `Mozilla/5.0 <bad> & "quoted"`,
          deviceInfo: `iPhone '16' <Pro>`,
        },
        {
          Authorization: "Bearer valid-jwt",
          "Accept-Language": "en-US,en;q=0.9",
        }
      ),
      deps
    );

    assertEquals(res.status, 200);
    assertEquals(await res.json(), { success: true });
    assertEquals(inserted.length, 1);
    assertEquals(fetchFinished, true);
    assertEquals(fetchCalls.length, 1);

    const call = fetchCalls[0];
    assertEquals(call.url, RESEND_API_URL);
    assertEquals(call.init.method, "POST");
    const headers = call.init.headers as Record<string, string>;
    assertEquals(headers.Authorization, `Bearer ${fakeApiKey}`);
    assertEquals(headers["Content-Type"], "application/json");
    assertEquals(call.init.signal instanceof AbortSignal, true);

    assertEquals(call.body.from, DEFAULT_FEEDBACK_FROM);
    assertEquals(call.body.to, [DEFAULT_FEEDBACK_TO]);
    assertEquals(call.body.reply_to, userEmail);
    assertEquals(call.body.subject, "[Eatae Feedback] bug");

    const html = String(call.body.html ?? "");
    assertFalse(html.includes("<script>"));
    assertFalse(html.includes("<img "));
    assertStringIncludes(
      html,
      "&lt;script&gt;alert(&quot;xss&quot; &amp; &#39;bad&#39;)&lt;/script&gt;"
    );
    assertFalse(html.includes("?q="));
    assertStringIncludes(html, "<li><strong>URL:</strong> https://eatae.xyz/</li>");
    assertStringIncludes(html, "Mozilla/5.0 &lt;bad&gt; &amp; &quot;quoted&quot;");
    assertStringIncludes(html, "iPhone &#39;16&#39; &lt;Pro&gt;");
    assertStringIncludes(html, "US");

    const logs = serialized();
    assertFalse(logs.includes(fakeApiKey));
    assertFalse(logs.includes(userEmail));
  }
);

Deno.test(
  "WP7a submit-feedback Resend: escapes category/location, supports from/to overrides, and omits invalid reply_to",
  async () => {
    const { logger } = makeTestLogger();
    const sentPayloads: Array<Record<string, unknown>> = [];

    const mockFetch: typeof fetch = async (_input, init) => {
      sentPayloads.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
      return new Response(JSON.stringify({ id: "email_456" }), { status: 200 });
    };

    const result = await sendFeedbackEmail(
      {
        category: "bug<script>",
        message: "hello",
        userEmail: "evil@example.test\r\nBcc: victim@example.test",
        currentUrl: "https://eatae.xyz/",
        browserInfo: "Chrome",
        deviceInfo: "Desktop",
        locationCity: "<b>Paris</b>",
        locationCountry: "FR & 'EU'",
        createdAt: "2026-12-23T00:00:00.000Z",
      },
      {
        apiKey: "re_override_test",
        from: "Ops <ops@eatae.xyz>",
        to: "one@eatae.xyz, two@eatae.xyz",
        fetchImpl: mockFetch,
        logger,
      }
    );

    assertEquals(result.sent, true);
    assertEquals(sentPayloads.length, 1);
    assertEquals(sentPayloads[0].from, "Ops <ops@eatae.xyz>");
    assertEquals(sentPayloads[0].to, ["one@eatae.xyz", "two@eatae.xyz"]);
    assertEquals("reply_to" in sentPayloads[0], false);
    const html = String(sentPayloads[0].html ?? "");
    assertStringIncludes(html, "bug&lt;script&gt;");
    assertStringIncludes(html, "&lt;b&gt;Paris&lt;/b&gt;, FR &amp; &#39;EU&#39;");
  }
);

Deno.test(
  "WP7a submit-feedback Resend: skips fetch when RESEND_API_KEY is unset or blank and still returns HTTP 200",
  async () => {
    for (const apiKey of [undefined, "", "   \t\n  "]) {
      const { logger, serialized } = makeTestLogger();
      let fetchCalled = false;
      const mockFetch: typeof fetch = async () => {
        fetchCalled = true;
        return new Response(null, { status: 200 });
      };

      const { deps, inserted } = makeDeps({
        authenticate: async () => ({ id: USER_ID, email: "skip-user@example.test" }),
        notify: (feedback) =>
          sendFeedbackEmail(feedback, {
            apiKey,
            fetchImpl: mockFetch,
            logger,
          }),
      });

      const res = await handleSubmitFeedback(
        post({ category: "other", message: "No key configured" }, { Authorization: "Bearer ok" }),
        deps
      );

      assertEquals(res.status, 200);
      assertEquals(await res.json(), { success: true });
      assertEquals(inserted.length, 1);
      assertEquals(fetchCalled, false);
      const logs = serialized();
      assertStringIncludes(logs, "skipping email notification");
      assertFalse(logs.includes("skip-user@example.test"));
    }
  }
);

Deno.test(
  "WP7a submit-feedback Resend: Resend HTTP 500 and network/timeout errors do not fail HTTP 200 and never leak API key or email",
  async () => {
    const fakeApiKey = "re_secret_failure_test_99999";
    const userEmail = "fail-user@example.test";

    // Case 1: Resend returns HTTP 500
    {
      const { logger, serialized } = makeTestLogger();
      const mockFetch: typeof fetch = async () =>
        new Response(
          JSON.stringify({ message: `upstream failure for ${userEmail} ${fakeApiKey}` }),
          { status: 500 }
        );

      const { deps, inserted } = makeDeps({
        authenticate: async () => ({ id: USER_ID, email: userEmail }),
        notify: (feedback) =>
          sendFeedbackEmail(feedback, {
            apiKey: fakeApiKey,
            fetchImpl: mockFetch,
            logger,
          }),
      });

      const res = await handleSubmitFeedback(
        post({ category: "bug", message: "Resend 500 test" }, { Authorization: "Bearer ok" }),
        deps
      );

      assertEquals(res.status, 200);
      assertEquals(await res.json(), { success: true });
      assertEquals(inserted.length, 1);
      const logs = serialized();
      assertStringIncludes(logs, "500");
      assertFalse(logs.includes(fakeApiKey));
      assertFalse(logs.includes(userEmail));
    }

    // Case 2: Network throw containing sensitive string in message
    {
      const { logger, serialized } = makeTestLogger();
      const mockFetch: typeof fetch = async () => {
        throw new TypeError(`connection failed using ${fakeApiKey} for ${userEmail}`);
      };

      const { deps, inserted } = makeDeps({
        authenticate: async () => ({ id: USER_ID, email: userEmail }),
        notify: (feedback) =>
          sendFeedbackEmail(feedback, {
            apiKey: fakeApiKey,
            fetchImpl: mockFetch,
            logger,
          }),
      });

      const res = await handleSubmitFeedback(
        post(
          { category: "suggestion", message: "Network throw test" },
          { Authorization: "Bearer ok" }
        ),
        deps
      );

      assertEquals(res.status, 200);
      assertEquals(await res.json(), { success: true });
      assertEquals(inserted.length, 1);
      const logs = serialized();
      assertStringIncludes(logs, "resend_network_error");
      assertFalse(logs.includes(fakeApiKey));
      assertFalse(logs.includes(userEmail));
    }

    // Case 3: Timeout error (DOMException TimeoutError)
    {
      const { logger, serialized } = makeTestLogger();
      const mockFetch: typeof fetch = async () => {
        const err = new Error(`timed out ${fakeApiKey}`);
        err.name = "TimeoutError";
        throw err;
      };

      const { deps, inserted } = makeDeps({
        authenticate: async () => ({ id: USER_ID, email: userEmail }),
        notify: (feedback) =>
          sendFeedbackEmail(feedback, {
            apiKey: fakeApiKey,
            fetchImpl: mockFetch,
            logger,
          }),
      });

      const res = await handleSubmitFeedback(
        post({ category: "bug", message: "Timeout test" }, { Authorization: "Bearer ok" }),
        deps
      );

      assertEquals(res.status, 200);
      assertEquals(await res.json(), { success: true });
      assertEquals(inserted.length, 1);
      const logs = serialized();
      assertStringIncludes(logs, "resend_timeout");
      assertFalse(logs.includes(fakeApiKey));
      assertFalse(logs.includes(userEmail));
    }

    // Case 4: Throwing deps.notify is caught by handler and still returns HTTP 200
    {
      const { deps, inserted } = makeDeps({
        authenticate: async () => ({ id: USER_ID, email: userEmail }),
        notify: async () => {
          throw new Error(`unexpected notify crash ${fakeApiKey}`);
        },
      });
      const res = await handleSubmitFeedback(
        post({ category: "other", message: "Handler catch test" }, { Authorization: "Bearer ok" }),
        deps
      );
      assertEquals(res.status, 200);
      assertEquals(await res.json(), { success: true });
      assertEquals(inserted.length, 1);
    }
  }
);

Deno.test(
  "WP7a submit-feedback: preserves 400/500 validation & DB error paths and skips notify on DB failure",
  async () => {
    let notifyCalled = false;
    const { deps, inserted } = makeDeps({
      insertFeedback: async () => ({ error: { message: "db_down" } }),
      notify: async () => {
        notifyCalled = true;
      },
    });

    // Empty/whitespace message -> 400
    const blankRes = await handleSubmitFeedback(
      post({ category: "bug", message: "   " }, { Authorization: "Bearer ok" }),
      deps
    );
    assertEquals(blankRes.status, 400);
    assertEquals(inserted.length, 0);
    assertEquals(notifyCalled, false);

    // DB insert failure -> 500, notify NOT called
    const dbErrRes = await handleSubmitFeedback(
      post({ category: "bug", message: "Valid message" }, { Authorization: "Bearer ok" }),
      deps
    );
    assertEquals(dbErrRes.status, 500);
    assertEquals(notifyCalled, false);
  }
);

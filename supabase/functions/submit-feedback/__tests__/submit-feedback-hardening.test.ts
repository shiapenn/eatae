/**
 * Security regression tests for `submit-feedback`:
 * - Per-user check_rate_limit enforcement (429 with Retry-After, fail-closed 503)
 * - Field length caps (400 rejection for oversized message/currentUrl/browserInfo/deviceInfo)
 * - Query/hash stripping on currentUrl before DB persistence and email notification
 */
import {
  assertEquals,
  assertFalse,
  assertStringIncludes,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  FEEDBACK_LIMITS,
  FEEDBACK_RATE_LIMIT,
  handleSubmitFeedback,
  stripUrlQueryAndHash,
  type FeedbackRow,
  type SubmitFeedbackDeps,
} from "../handler.ts";
import { buildFeedbackEmailHtml, type FeedbackNotification } from "../resend.ts";

const USER_ID = "22222222-2222-4222-8222-222222222222";

function post(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("https://eatae.xyz/functions/v1/submit-feedback", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer valid-jwt",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

function makeHarness(overrides: Partial<SubmitFeedbackDeps> = {}) {
  const rateCalls: Array<{ p_key: string; p_window_seconds: number; p_max_count: number }> = [];
  const inserted: FeedbackRow[] = [];
  const notified: FeedbackNotification[] = [];

  const deps: SubmitFeedbackDeps = {
    authenticate: async () => ({ id: USER_ID, email: "user@example.test" }),
    checkRateLimit: async (args) => {
      rateCalls.push(args);
      return {
        data: [{ allowed: true, current_count: rateCalls.length, window_start: "2026-12-26T00:00:00Z" }],
        error: null,
      };
    },
    insertFeedback: async (row) => {
      inserted.push(row);
      return { error: null };
    },
    notify: async (feedback) => {
      notified.push(feedback);
    },
    now: () => 1_766_750_000_000,
    ...overrides,
  };

  return { deps, rateCalls, inserted, notified };
}

Deno.test(
  "submit-feedback rate limit: invokes check_rate_limit per verified user and returns 429 when exceeded without writing or emailing",
  async () => {
    let calls = 0;
    const { deps, rateCalls, inserted, notified } = makeHarness({
      checkRateLimit: async (args) => {
        rateCalls.push(args);
        calls += 1;
        return {
          data: [{ allowed: calls <= FEEDBACK_RATE_LIMIT.maxCount, current_count: calls }],
          error: null,
        };
      },
      now: () => 1_766_750_100_000,
    });

    for (let i = 0; i < FEEDBACK_RATE_LIMIT.maxCount; i += 1) {
      const res = await handleSubmitFeedback(
        post({ category: "suggestion", message: `Submission ${i + 1}` }),
        deps
      );
      assertEquals(res.status, 200);
    }

    const limited = await handleSubmitFeedback(
      post({ category: "suggestion", message: "Burst submission" }),
      deps
    );
    assertEquals(limited.status, 429);
    const retryAfter = Number(limited.headers.get("Retry-After"));
    assertEquals(Number.isFinite(retryAfter) && retryAfter >= 1, true);
    assertEquals((await limited.json()).code, "rate_limit_exceeded");

    assertEquals(rateCalls.length, FEEDBACK_RATE_LIMIT.maxCount + 1);
    assertEquals(rateCalls[0], {
      p_key: `feedback:user:${USER_ID}`,
      p_window_seconds: FEEDBACK_RATE_LIMIT.windowSeconds,
      p_max_count: FEEDBACK_RATE_LIMIT.maxCount,
    });
    assertEquals(inserted.length, FEEDBACK_RATE_LIMIT.maxCount);
    assertEquals(notified.length, FEEDBACK_RATE_LIMIT.maxCount);
  }
);

Deno.test(
  "submit-feedback rate limit: fails closed with 503 on limiter error without inserting or emailing",
  async () => {
    const { deps, inserted, notified } = makeHarness({
      checkRateLimit: async () => ({ data: null, error: { message: "rpc_unavailable" } }),
    });

    const res = await handleSubmitFeedback(
      post({ category: "bug", message: "Limiter down" }),
      deps
    );
    assertEquals(res.status, 503);
    assertEquals((await res.json()).code, "service_unavailable");
    assertEquals(inserted.length, 0);
    assertEquals(notified.length, 0);
  }
);

Deno.test(
  "submit-feedback length caps: rejects oversized message, currentUrl, browserInfo, and deviceInfo with 400",
  async () => {
    const oversizedPayloads = [
      { category: "bug", message: "m".repeat(FEEDBACK_LIMITS.message + 1) },
      {
        category: "bug",
        message: "ok",
        currentUrl: `https://eatae.xyz/${"a".repeat(FEEDBACK_LIMITS.currentUrl)}`,
      },
      {
        category: "bug",
        message: "ok",
        currentUrl: `https://eatae.xyz/ok?pad=${"q".repeat(FEEDBACK_LIMITS.rawCurrentUrl)}`,
      },
      {
        category: "bug",
        message: "ok",
        browserInfo: "b".repeat(FEEDBACK_LIMITS.browserInfo + 1),
      },
      {
        category: "bug",
        message: "ok",
        deviceInfo: "d".repeat(FEEDBACK_LIMITS.deviceInfo + 1),
      },
    ];

    for (const payload of oversizedPayloads) {
      const { deps, rateCalls, inserted, notified } = makeHarness();
      const res = await handleSubmitFeedback(post(payload), deps);
      assertEquals(res.status, 400);
      assertEquals((await res.json()).code, "input_too_long");
      assertEquals(rateCalls.length, 0);
      assertEquals(inserted.length, 0);
      assertEquals(notified.length, 0);
    }

    // Exact boundary lengths are accepted
    const { deps, inserted } = makeHarness();
    const boundaryUrl = `https://eatae.xyz/${"p".repeat(FEEDBACK_LIMITS.currentUrl - "https://eatae.xyz/".length)}`;
    const ok = await handleSubmitFeedback(
      post({
        category: "other",
        message: "m".repeat(FEEDBACK_LIMITS.message),
        currentUrl: boundaryUrl,
        browserInfo: "b".repeat(FEEDBACK_LIMITS.browserInfo),
        deviceInfo: "d".repeat(FEEDBACK_LIMITS.deviceInfo),
      }),
      deps
    );
    assertEquals(ok.status, 200);
    assertEquals(inserted.length, 1);
    assertEquals(inserted[0].message.length, FEEDBACK_LIMITS.message);
    assertEquals(inserted[0].current_url?.length, FEEDBACK_LIMITS.currentUrl);
  }
);

Deno.test(
  "submit-feedback URL sanitization: strips query strings and hashes before persisting and emailing",
  async () => {
    const { deps, inserted, notified } = makeHarness();
    const res = await handleSubmitFeedback(
      post({
        category: "bug",
        message: "Checkout return issue",
        currentUrl:
          "https://eatae.xyz/checkout-return?_ptxn=txn_secret_123&session_id=cs_live_456&payment_id=pay_789#access_token=jwt_secret",
        browserInfo: "Chrome on MacIntel",
        deviceInfo: "Desktop (1440x900)",
      }),
      deps
    );

    assertEquals(res.status, 200);
    assertEquals(inserted.length, 1);
    assertEquals(inserted[0].current_url, "https://eatae.xyz/checkout-return");
    assertEquals(notified.length, 1);
    assertEquals(notified[0].currentUrl, "https://eatae.xyz/checkout-return");

    const html = buildFeedbackEmailHtml(notified[0]);
    assertStringIncludes(html, "https://eatae.xyz/checkout-return");
    assertFalse(html.includes("_ptxn"));
    assertFalse(html.includes("cs_live_456"));
    assertFalse(html.includes("pay_789"));
    assertFalse(html.includes("jwt_secret"));
  }
);

Deno.test(
  "stripUrlQueryAndHash handles credentials, relative paths, non-http schemes, and buildFeedbackEmailHtml still escapes URL HTML",
  () => {
    assertEquals(
      stripUrlQueryAndHash("https://user:pass@eatae.xyz/account/billing?token=abc#frag"),
      "https://eatae.xyz/account/billing"
    );
    assertEquals(stripUrlQueryAndHash("/menu/123?secret=1#hash"), "/menu/123");
    assertEquals(stripUrlQueryAndHash("javascript:alert(1)?x=1"), "");
    assertEquals(stripUrlQueryAndHash("   "), "");

    const html = buildFeedbackEmailHtml({
      category: "bug",
      message: "test",
      userEmail: "user@example.test",
      currentUrl: `https://eatae.xyz/<img src="x" onerror='y'>&a=1`,
      browserInfo: "Chrome",
      deviceInfo: "Desktop",
      locationCity: null,
      locationCountry: null,
      createdAt: "2026-12-26T00:00:00.000Z",
    });
    assertFalse(html.includes("<img "));
    assertStringIncludes(
      html,
      "https://eatae.xyz/&lt;img src=&quot;x&quot; onerror=&#39;y&#39;&gt;&amp;a=1"
    );
  }
);

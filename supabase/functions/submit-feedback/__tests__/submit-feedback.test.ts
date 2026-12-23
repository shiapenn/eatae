/**
 * R6/R8 negative security tests for `submit-feedback`.
 * Proves missing auth, publishable keys, and invalid JWTs are rejected with 401
 * without writing to the feedback table.
 */
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { handleSubmitFeedback, type SubmitFeedbackDeps } from "../handler.ts";

const USER_ID = "11111111-1111-4111-8111-111111111111";

function makeDeps(overrides: Partial<SubmitFeedbackDeps> = {}) {
  const inserted: Array<Record<string, unknown>> = [];
  const deps: SubmitFeedbackDeps = {
    authenticate: async () => ({ id: USER_ID, email: "user@example.test" }),
    insertFeedback: async (_authHeader, row) => {
      inserted.push(row);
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

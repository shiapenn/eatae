/**
 * Negative security tests for `check-email-status` (verify_jwt = false; signed-out email step).
 * Proves missing/disallowed origins get 403 and rate-limited callers get 429 before status lookup.
 */
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { handleEmailStatus, type EmailStatusDeps } from "../../_shared/auth/email-status.ts";

function makeDeps(rateAllowed = true) {
  let lookupCalls = 0;
  const deps: EmailStatusDeps = {
    now: () => 1_000_000,
    sleep: async () => {},
    random: () => 0,
    log: () => {},
    rpc: async (name) => {
      if (name === "check_rate_limit") {
        return { data: [{ allowed: rateAllowed }], error: null };
      }
      lookupCalls += 1;
      return { data: [{ status: "not_registered", provider: null }], error: null };
    },
  };
  return { deps, lookupCalls: () => lookupCalls };
}

Deno.test(
  "check-email-status: rejects missing or disallowed Origin with 403 without DB lookup",
  async () => {
    const { deps, lookupCalls } = makeDeps();
    for (const origin of [null, "https://evil.example", "https://foo.lovable.app"]) {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (origin) headers.Origin = origin;
      const res = await handleEmailStatus(
        new Request("https://eatae.xyz/functions/v1/check-email-status", {
          method: "POST",
          headers,
          body: JSON.stringify({ email: "user@example.test" }),
        }),
        deps
      );
      assertEquals(res.status, 403);
    }
    assertEquals(lookupCalls(), 0);
  }
);

Deno.test(
  "check-email-status: rejects rate-limited requests with 429 without DB lookup",
  async () => {
    const { deps, lookupCalls } = makeDeps(false);
    const res = await handleEmailStatus(
      new Request("https://eatae.xyz/functions/v1/check-email-status", {
        method: "POST",
        headers: {
          Origin: "https://eatae.xyz",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email: "user@example.test" }),
      }),
      deps
    );
    assertEquals(res.status, 429);
    assertEquals(lookupCalls(), 0);
  }
);

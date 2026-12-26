/**
 * R8 shared security tests for opaque Supabase API keys (`sb_publishable_*`, `sb_secret_*`),
 * `MenuRepository` REST headers, `verifiedViewer`, and `verifyCronSecret`.
 */
import { assert, assertEquals, assertFalse } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { MenuRepository } from "../menu-repository.ts";
import { verifiedViewer } from "../menu-runtime.ts";
import { verifyCronSecret } from "../constant-time.ts";

Deno.test(
  "R8 MenuRepository: sends sb_secret_* on apikey ONLY (never Authorization Bearer)",
  async () => {
    const seenHeaders: Headers[] = [];
    const transport: typeof fetch = async (_input, init) => {
      seenHeaders.push(new Headers(init?.headers));
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    const repo = new MenuRepository(
      "https://example.invalid",
      "sb_secret_synthetic_key_not_a_jwt",
      transport
    );
    await repo.rows("saved_menus", { select: "id", limit: "1" });

    assertEquals(seenHeaders.length, 1);
    assertEquals(seenHeaders[0].get("apikey"), "sb_secret_synthetic_key_not_a_jwt");
    assertEquals(seenHeaders[0].get("Authorization"), null);
  }
);

Deno.test(
  "R8 MenuRepository: preserves Authorization Bearer for legacy JWT service keys",
  async () => {
    const seenHeaders: Headers[] = [];
    const transport: typeof fetch = async (_input, init) => {
      seenHeaders.push(new Headers(init?.headers));
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    };

    const repo = new MenuRepository("https://example.invalid", "eyJ.legacy.jwt", transport);
    await repo.rows("saved_menus", { select: "id", limit: "1" });

    assertEquals(seenHeaders.length, 1);
    assertEquals(seenHeaders[0].get("apikey"), "eyJ.legacy.jwt");
    assertEquals(seenHeaders[0].get("Authorization"), "Bearer eyJ.legacy.jwt");
  }
);

Deno.test(
  "R6/R8 verifiedViewer: rejects missing, anon, sb_publishable_*, and sb_secret_* without calling Auth",
  async () => {
    let fetchCalls = 0;
    const transport: typeof fetch = async () => {
      fetchCalls += 1;
      return new Response(JSON.stringify({ id: "should-not-happen" }), { status: 200 });
    };

    for (const auth of [
      null,
      "",
      "Basic abc",
      "Bearer ",
      "Bearer anon-key-value",
      "Bearer sb_publishable_fake",
      "Bearer sb_secret_fake",
    ]) {
      const req = new Request("https://eatae.xyz/functions/v1/export-menu", {
        headers: auth === null ? {} : { Authorization: auth },
      });
      assertEquals(
        await verifiedViewer(req, "https://example.invalid", "anon-key-value", transport),
        null
      );
    }
    assertEquals(fetchCalls, 0);
  }
);

Deno.test(
  "R6 verifiedViewer: accepts valid user JWT via /auth/v1/user and rejects 401/403",
  async () => {
    const okTransport: typeof fetch = async (_url, init) => {
      const headers = new Headers(init?.headers);
      assertEquals(headers.get("apikey"), "sb_publishable_test");
      assertEquals(headers.get("Authorization"), "Bearer valid-user-jwt");
      return new Response(JSON.stringify({ id: "user-123" }), { status: 200 });
    };
    const req = new Request("https://eatae.xyz/functions/v1/export-menu", {
      headers: { Authorization: "Bearer valid-user-jwt" },
    });
    assertEquals(
      await verifiedViewer(req, "https://example.invalid", "sb_publishable_test", okTransport),
      "user-123"
    );

    const rejectTransport: typeof fetch = async () => new Response("{}", { status: 401 });
    assertEquals(
      await verifiedViewer(req, "https://example.invalid", "sb_publishable_test", rejectTransport),
      null
    );
  }
);

Deno.test(
  "R8 verifyCronSecret: accepts x-cron-secret or Bearer secret in constant time, rejects all else",
  async () => {
    const expected = "cron-secret-synthetic-999";
    assert(
      await verifyCronSecret(
        new Request("https://eatae.xyz", {
          headers: { apikey: "sb_publishable_test", "x-cron-secret": expected },
        }),
        expected
      )
    );
    assert(
      await verifyCronSecret(
        new Request("https://eatae.xyz", {
          headers: { Authorization: `Bearer ${expected}` },
        }),
        expected
      )
    );
    assertFalse(
      await verifyCronSecret(
        new Request("https://eatae.xyz", {
          headers: { apikey: "sb_publishable_test" },
        }),
        expected
      )
    );
    assertFalse(
      await verifyCronSecret(
        new Request("https://eatae.xyz", {
          headers: { "x-cron-secret": "wrong" },
        }),
        expected
      )
    );
    assertFalse(
      await verifyCronSecret(
        new Request("https://eatae.xyz", {
          headers: { "x-cron-secret": expected },
        }),
        ""
      )
    );
  }
);

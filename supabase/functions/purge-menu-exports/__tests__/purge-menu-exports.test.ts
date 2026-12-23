/**
 * R8 negative security tests for `purge-menu-exports` single-use cleanup authorization.
 * Proves cron calls with new `apikey: sb_publishable_*` (no JWT!) + single-use DB code succeed
 * once, while missing/replayed/forged codes and missing credentials fail closed.
 */
import { assert, assertEquals, assertFalse } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { cleanupCodeAuthorized } from "../../_shared/menu-export-cleanup.ts";

const VALID_CODE = "a".repeat(64);
const FORGED_CODE = "b".repeat(64);

Deno.test(
  "R8 purge-menu-exports: accepts apikey (sb_publishable_*) + single-use code once without JWT",
  async () => {
    const issued = new Set([VALID_CODE]);
    let consumeCalls = 0;
    const consume = async (code: string) => {
      consumeCalls += 1;
      return issued.delete(code);
    };

    assert(
      await cleanupCodeAuthorized({
        auth: null,
        apiKey: "sb_publishable_synthetic_key_123",
        code: VALID_CODE,
        consume,
      })
    );
    assertEquals(consumeCalls, 1);

    // Replay of the same code must fail.
    assertFalse(
      await cleanupCodeAuthorized({
        auth: null,
        apiKey: "sb_publishable_synthetic_key_123",
        code: VALID_CODE,
        consume,
      })
    );
    assertEquals(consumeCalls, 2);
  }
);

Deno.test(
  "R8 purge-menu-exports: rejects missing, malformed, or forged cleanup codes even with apikey",
  async () => {
    let consumeCalls = 0;
    const consume = async () => {
      consumeCalls += 1;
      return false;
    };

    assertFalse(
      await cleanupCodeAuthorized({
        auth: null,
        apiKey: "sb_publishable_synthetic_key_123",
        code: null,
        consume,
      })
    );
    assertFalse(
      await cleanupCodeAuthorized({
        auth: null,
        apiKey: "sb_publishable_synthetic_key_123",
        code: "too-short",
        consume,
      })
    );
    assertEquals(consumeCalls, 0);

    assertFalse(
      await cleanupCodeAuthorized({
        auth: null,
        apiKey: "sb_publishable_synthetic_key_123",
        code: FORGED_CODE,
        consume,
      })
    );
    assertEquals(consumeCalls, 1);
  }
);

Deno.test(
  "R8 purge-menu-exports: rejects valid code without apikey or Bearer header, and fails closed on RPC error",
  async () => {
    let consumeCalls = 0;
    assertFalse(
      await cleanupCodeAuthorized({
        auth: null,
        apiKey: null,
        code: VALID_CODE,
        consume: async () => {
          consumeCalls += 1;
          return true;
        },
      })
    );
    assertFalse(
      await cleanupCodeAuthorized({
        auth: "",
        apiKey: "   ",
        code: VALID_CODE,
        consume: async () => {
          consumeCalls += 1;
          return true;
        },
      })
    );
    assertEquals(consumeCalls, 0);

    assertFalse(
      await cleanupCodeAuthorized({
        auth: null,
        apiKey: "sb_publishable_synthetic_key_123",
        code: VALID_CODE,
        consume: async () => {
          throw new Error("db_unavailable");
        },
      })
    );
  }
);

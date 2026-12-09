import { assert, assertEquals, assertFalse } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { constantTimeEqual, verifyBearerSecret } from "../constant-time.ts";

Deno.test("constantTimeEqual: returns true for identical non-empty secrets", async () => {
  assert(await constantTimeEqual("my-secret-value-123", "my-secret-value-123"));
  assert(await constantTimeEqual("a", "a"));
  assert(await constantTimeEqual("unicode-秘密-🔑", "unicode-秘密-🔑"));
});

Deno.test("constantTimeEqual: returns false for unequal secrets of same length", async () => {
  assertFalse(await constantTimeEqual("Xbcdefgh", "abcdefgh"));
  assertFalse(await constantTimeEqual("abcdXfgh", "abcdefgh"));
  assertFalse(await constantTimeEqual("abcdefgX", "abcdefgh"));
});

Deno.test("constantTimeEqual: returns false for different lengths and prefixes", async () => {
  assertFalse(await constantTimeEqual("short", "much-longer-secret"));
  assertFalse(await constantTimeEqual("much-longer-secret", "short"));
  assertFalse(await constantTimeEqual("secret", "secret1"));
  assertFalse(await constantTimeEqual("secret1", "secret"));
});

Deno.test("constantTimeEqual: returns false for empty, null, or undefined inputs", async () => {
  assertFalse(await constantTimeEqual("", "expected"));
  assertFalse(await constantTimeEqual("provided", ""));
  assertFalse(await constantTimeEqual("", ""));
  assertFalse(await constantTimeEqual(null, "expected"));
  assertFalse(await constantTimeEqual(undefined, "expected"));
  assertFalse(await constantTimeEqual("provided", null));
  assertFalse(await constantTimeEqual("provided", undefined));
  assertFalse(await constantTimeEqual(null, null));
});

Deno.test(
  "constantTimeEqual: hashes both inputs via SHA-256 even on length mismatch (no early-return length leak)",
  async () => {
    const originalDigest = crypto.subtle.digest.bind(crypto.subtle);
    const algorithms: string[] = [];
    const stubDigest: typeof crypto.subtle.digest = (algorithm, data) => {
      algorithms.push(typeof algorithm === "string" ? algorithm : algorithm.name);
      return originalDigest(algorithm, data);
    };

    crypto.subtle.digest = stubDigest;
    try {
      const result = await constantTimeEqual("x", "much-longer-secret-value");
      assertFalse(result);
      assertEquals(algorithms, ["SHA-256", "SHA-256"]);

      algorithms.length = 0;
      const emptyResult = await constantTimeEqual("", "expected-secret");
      assertFalse(emptyResult);
      assertEquals(algorithms, ["SHA-256", "SHA-256"]);
    } finally {
      crypto.subtle.digest = originalDigest;
    }
  }
);

Deno.test("verifyBearerSecret: validates Bearer header in constant time", async () => {
  assert(await verifyBearerSecret("Bearer top-secret-42", "top-secret-42"));
  assertFalse(await verifyBearerSecret("Bearer wrong-secret", "top-secret-42"));
  assertFalse(await verifyBearerSecret("Bearer top-secret-4", "top-secret-42"));
  assertFalse(await verifyBearerSecret("top-secret-42", "top-secret-42"));
  assertFalse(await verifyBearerSecret("Basic top-secret-42", "top-secret-42"));
  assertFalse(await verifyBearerSecret("", "top-secret-42"));
  assertFalse(await verifyBearerSecret(null, "top-secret-42"));
  assertFalse(await verifyBearerSecret("Bearer ", ""));
  assertFalse(await verifyBearerSecret("Bearer top-secret-42", ""));
  assertFalse(await verifyBearerSecret("Bearer top-secret-42", null));
});

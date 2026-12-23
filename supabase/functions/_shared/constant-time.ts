/**
 * ## Modification Guide
 * Policy: Constant-time secret comparison shared across cron and operational Edge Functions.
 * Both inputs are hashed with SHA-256 before a full 32-byte XOR comparison so differing lengths
 * never trigger an early return or leak secret length via timing side-channels.
 */

const textEncoder = new TextEncoder();

/**
 * Compares two secrets in constant time without leaking secret length.
 *
 * Hashing both UTF-8 strings with SHA-256 maps arbitrary-length inputs to fixed
 * 32-byte digests, eliminating the early-return length leak present in naive
 * `a.length !== b.length` loops. Returns `false` if either input is empty,
 * `null`, or `undefined`.
 */
export async function constantTimeEqual(
  provided: string | null | undefined,
  expected: string | null | undefined
): Promise<boolean> {
  const a = typeof provided === "string" ? provided : "";
  const b = typeof expected === "string" ? expected : "";

  const [digestA, digestB] = await Promise.all([
    crypto.subtle.digest("SHA-256", textEncoder.encode(a)),
    crypto.subtle.digest("SHA-256", textEncoder.encode(b)),
  ]);

  const bytesA = new Uint8Array(digestA);
  const bytesB = new Uint8Array(digestB);

  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }

  return diff === 0 && a.length > 0 && b.length > 0;
}

/**
 * Verifies an `Authorization: Bearer <secret>` header against an expected secret
 * in constant time without leaking secret length.
 */
export async function verifyBearerSecret(
  authHeader: string | null | undefined,
  expectedSecret: string | null | undefined
): Promise<boolean> {
  if (typeof expectedSecret !== "string" || expectedSecret.length === 0) {
    return false;
  }
  return constantTimeEqual(authHeader, `Bearer ${expectedSecret}`);
}

/**
 * Verifies cron caller authorization in constant time via either `x-cron-secret`
 * (preferred under R8 alongside `apikey: sb_publishable_*`) or legacy
 * `Authorization: Bearer <secret>`.
 */
export async function verifyCronSecret(
  req: Request,
  expectedSecret: string | null | undefined
): Promise<boolean> {
  if (typeof expectedSecret !== "string" || expectedSecret.length === 0) {
    return false;
  }
  const [headerOk, bearerOk] = await Promise.all([
    constantTimeEqual(req.headers.get("x-cron-secret"), expectedSecret),
    verifyBearerSecret(req.headers.get("Authorization"), expectedSecret),
  ]);
  return headerOk || bearerOk;
}

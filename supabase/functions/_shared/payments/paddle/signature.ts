/**
 * Paddle Webhook Signature Verification (Web Crypto HMAC-SHA256)
 *
 * Implements verification of the `Paddle-Signature` header (`ts=...;h1=...`)
 * using Web Crypto API in Deno, with constant-time comparison and
 * configurable timestamp tolerance.
 *
 * No external dependencies outside Web Crypto.
 */

export const DEFAULT_PADDLE_SIGNATURE_TOLERANCE_SECONDS = 30;

export interface VerifySignatureResult {
  ok: boolean;
  reason?:
    | "missing_header"
    | "malformed_header"
    | "stale_timestamp"
    | "invalid_signature"
    | "missing_secret";
  timestamp?: number;
}

export interface VerifySignatureOptions {
  toleranceSeconds?: number;
  nowSeconds?: number;
}

/**
 * Constant-time comparison of two byte arrays to prevent timing attacks.
 */
export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

/**
 * Convert a hex string to Uint8Array.
 * Returns null if the hex string is invalid (odd length or non-hex chars).
 */
export function hexToBytes(hex: string): Uint8Array | null {
  const cleanHex = hex.trim().toLowerCase();
  if (cleanHex.length % 2 !== 0 || !/^[0-9a-f]+$/.test(cleanHex)) {
    return null;
  }
  const bytes = new Uint8Array(cleanHex.length / 2);
  for (let i = 0; i < cleanHex.length; i += 2) {
    bytes[i / 2] = parseInt(cleanHex.slice(i, i + 2), 16);
  }
  return bytes;
}

/**
 * Parse the `Paddle-Signature` header into timestamp and hash components.
 * Header format: `ts=<unix_timestamp>;h1=<hex_hash>[;h1=<hex_hash>...]`
 */
export function parsePaddleSignatureHeader(header: string | null | undefined): {
  timestamp: number | null;
  h1: string | null;
  h1s: string[];
} {
  if (!header || typeof header !== "string") {
    return { timestamp: null, h1: null, h1s: [] };
  }

  const parts = header.split(";");
  let ts: number | null = null;
  const h1s: string[] = [];

  for (const part of parts) {
    const trimmed = part.trim();
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;

    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim();

    if (key === "ts") {
      const parsed = parseInt(val, 10);
      if (!isNaN(parsed) && String(parsed) === val) {
        ts = parsed;
      }
    } else if (key === "h1") {
      if (val.length > 0) {
        h1s.push(val);
      }
    }
  }

  return { timestamp: ts, h1: h1s.length > 0 ? h1s[h1s.length - 1] : null, h1s };
}

/**
 * Compute the HMAC-SHA256 signature over `ts:rawBody` using Web Crypto.
 */
export async function computePaddleSignature(
  rawBody: string | Uint8Array,
  timestamp: number,
  secret: string
): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const secretBytes = encoder.encode(secret);
  const key = await crypto.subtle.importKey(
    "raw",
    secretBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const prefixBytes = encoder.encode(`${timestamp}:`);
  const bodyBytes = typeof rawBody === "string" ? encoder.encode(rawBody) : rawBody;

  const payload = new Uint8Array(prefixBytes.length + bodyBytes.length);
  payload.set(prefixBytes, 0);
  payload.set(bodyBytes, prefixBytes.length);

  const sigBuffer = await crypto.subtle.sign("HMAC", key, payload);
  return new Uint8Array(sigBuffer);
}

/**
 * Helper to compute hex string signature (useful for generating test signatures/fixtures).
 */
export async function computePaddleSignatureHex(
  rawBody: string | Uint8Array,
  timestamp: number,
  secret: string
): Promise<string> {
  const bytes = await computePaddleSignature(rawBody, timestamp, secret);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Verify a Paddle webhook payload against the `Paddle-Signature` header.
 *
 * Checks:
 * 1. Header presence and format (`ts=...;h1=...`)
 * 2. Timestamp within tolerance (default 30 seconds)
 * 3. HMAC-SHA256 constant-time comparison
 */
export async function verifyPaddleWebhookSignature(
  rawBody: string | Uint8Array,
  signatureHeader: string | null | undefined,
  secret: string | null | undefined,
  options?: VerifySignatureOptions
): Promise<VerifySignatureResult> {
  if (!signatureHeader || signatureHeader.trim() === "") {
    return { ok: false, reason: "missing_header" };
  }

  if (!secret || secret.trim() === "") {
    return { ok: false, reason: "missing_secret" };
  }

  const { timestamp, h1s } = parsePaddleSignatureHeader(signatureHeader);
  if (timestamp === null || h1s.length === 0) {
    return { ok: false, reason: "malformed_header" };
  }

  const candidateBytesList: Uint8Array[] = [];
  for (const candidate of h1s) {
    const decoded = hexToBytes(candidate);
    if (decoded && decoded.length === 32) {
      candidateBytesList.push(decoded);
    }
  }
  if (candidateBytesList.length === 0) {
    return { ok: false, reason: "malformed_header", timestamp };
  }

  const tolerance = options?.toleranceSeconds ?? DEFAULT_PADDLE_SIGNATURE_TOLERANCE_SECONDS;
  const now = options?.nowSeconds ?? Math.floor(Date.now() / 1000);

  if (Math.abs(now - timestamp) > tolerance) {
    return { ok: false, reason: "stale_timestamp", timestamp };
  }

  const actualBytes = await computePaddleSignature(rawBody, timestamp, secret);

  let matched = false;
  for (const expectedBytes of candidateBytesList) {
    if (constantTimeEqual(expectedBytes, actualBytes)) {
      matched = true;
    }
  }
  if (!matched) {
    return { ok: false, reason: "invalid_signature", timestamp };
  }

  return { ok: true, timestamp };
}

/** ## Modification Guide: P1-WP06 Contract Freeze Guard verifying sha256 hashes of frozen neutral payment core contract.ts and types.ts. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export const FROZEN_CONTRACT_HASHES: Record<string, string> = {
  "supabase/functions/_shared/payments/core/contract.ts":
    "6aabcfb3415493cdcd446f53f45c8806e8d7e519078c01113947c97860eb369e",
  "supabase/functions/_shared/payments/core/types.ts":
    "5ab733db4c2d1d12a7e2c54edc750f9c782fe37c75757dc542b977d20b2b5d56",
};

export function computeSha256(filePath: string): string {
  const content = readFileSync(filePath);
  return createHash("sha256").update(content).digest("hex");
}

export function checkFrozenContracts(
  expectedHashes: Record<string, string> = FROZEN_CONTRACT_HASHES
): { checkedFiles: number } {
  let count = 0;

  for (const [relativePath, expectedHash] of Object.entries(expectedHashes)) {
    const fullPath = resolve(relativePath);
    const actualHash = computeSha256(fullPath);
    count++;

    if (actualHash !== expectedHash) {
      throw new Error(
        `Contract freeze violation in ${relativePath} (PAYMENT_CONTRACT_VERSION = 1):\n` +
          `  Expected: ${expectedHash}\n` +
          `  Actual:   ${actualHash}\n` +
          `Modifying a frozen contract requires:\n` +
          `  1. Bumping numeric PAYMENT_CONTRACT_VERSION in contract.ts\n` +
          `  2. Recording an entry in docs/work-packages/payment-architecture/p0-wp01-decision-log.md\n` +
          `  3. Explicit Product Owner sign-off before unfreezing.`
      );
    }
  }

  return { checkedFiles: count };
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve("scripts/monetization/checkFrozenContracts.ts")
) {
  const start = performance.now();
  const res = checkFrozenContracts();
  const duration = (performance.now() - start).toFixed(2);
  console.log(
    `Contract freeze guard PASS: ${res.checkedFiles} core contract files verified against frozen v1 hashes (${duration}ms)`
  );
}

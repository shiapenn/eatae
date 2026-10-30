/** ## Modification Guide: read-only CI parity check; never regenerate or overwrite operator data. */
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { buildSeeds } from "./sourceSeeds";
export function checkSeedParity(snapshot: unknown): void {
  if (!isDeepStrictEqual(snapshot, buildSeeds()))
    throw new Error(
      "Monetization seed drift: review code constants and explicitly regenerate the snapshot."
    );
}
if (import.meta.main) {
  checkSeedParity(
    JSON.parse(
      readFileSync(
        new URL("../../src/__tests__/fixtures/monetization-seeds.json", import.meta.url),
        "utf8"
      )
    )
  );
  console.log("Seed parity PASS: checked-in values match current code constants");
}

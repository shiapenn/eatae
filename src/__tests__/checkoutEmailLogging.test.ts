/** ## Modification Guide: guards the payment functions against logging or returning a user's email (scan finding re-check). */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const FILES = [
  "supabase/functions/create-checkout/index.ts",
  "supabase/functions/get-payment-status/index.ts",
  "supabase/functions/get-billing-status/index.ts",
  "supabase/functions/manage-subscription/index.ts",
];
// Every log call or response body, captured up to its closing parenthesis on the same statement.
const SINKS = /(logStep|console\.(?:log|warn|error|info)|JSON\.stringify)\(([\s\S]*?)\);/g;

describe("payment functions never log or return a user's email", () => {
  for (const file of FILES)
    it(file, () => {
      const src = readFileSync(file, "utf8");
      const offenders = [...src.matchAll(SINKS)].filter((m) => /email/i.test(m[2]));
      expect(offenders.map((m) => m[0].slice(0, 120))).toEqual([]);
    });
});

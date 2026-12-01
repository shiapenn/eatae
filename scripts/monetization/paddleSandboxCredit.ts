/**
 * ## Modification Guide: owner-run Paddle SANDBOX-ONLY CREDIT adjustment (credit-covered renewal test).
 * Thin wrapper over paddleSandboxAdjustment.ts (see it for the request shapes and [UNVERIFIED] notes).
 * Requires --yes to send; dry run by default.
 */
import { resolve } from "node:path";
import { runAdjustmentCli } from "./paddleSandboxAdjustment";
import type { Env, RunDeps } from "./paddleSandboxCommon";

export function runSandboxCreditCli(argv: readonly string[], env: Env, deps: RunDeps = {}) {
  return runAdjustmentCli("credit", "paddleSandboxCredit.ts", argv, env, deps);
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve("scripts/monetization/paddleSandboxCredit.ts")
) {
  try {
    await runSandboxCreditCli(process.argv.slice(2), process.env);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}

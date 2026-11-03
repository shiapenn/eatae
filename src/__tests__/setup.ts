import "@testing-library/jest-dom";
import { afterEach, expect } from "vitest";

if (typeof window !== "undefined")
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });

// Every test file renders through React's act(); declare the environment once so no file
// can forget it (the source of the act-environment warnings). Files may still set it locally.
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Guard: the unit suite must print zero act warnings of EITHER variant (environment not
// configured, or a state update not wrapped in act). Any test that triggers one fails here.
export const ACT_WARNING_PATTERNS = ["not configured to support act", "not wrapped in act"];
export const isActWarning = (args: unknown[]) =>
  args.some((a) => ACT_WARNING_PATTERNS.some((p) => String(a).includes(p)));
let actWarnings = 0;
const originalError = console.error;
let print: (...args: unknown[]) => void = originalError;
console.error = (...args: unknown[]) => {
  if (isActWarning(args)) actWarnings++;
  print(...args);
};
/**
 * Only for actWarningGuard.test.tsx: run a block whose act warnings are deliberate, still
 * counted by the guard, but not printed, so CI logs show zero act warnings. Never use elsewhere.
 */
export async function withDeliberateActWarnings(run: () => Promise<void>) {
  print = () => {};
  try {
    await run();
  } finally {
    print = originalError;
  }
}
/** Test hook: read and reset the counter (used by actWarningGuard.test.tsx). */
export const takeActWarnings = () => {
  const c = actWarnings;
  actWarnings = 0;
  return c;
};
afterEach(() => {
  const count = takeActWarnings();
  expect(count, "act warnings printed by this test").toBe(0);
});

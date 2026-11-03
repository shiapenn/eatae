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

// Guard: the unit suite must print zero act-environment warnings. Any test that triggers one
// fails here, so a setup regression shows up as a red test rather than log noise.
const ACT_WARNING = "not configured to support act";
let actWarnings = 0;
const originalError = console.error;
console.error = (...args: unknown[]) => {
  if (args.some((a) => String(a).includes(ACT_WARNING))) actWarnings++;
  originalError(...args);
};
afterEach(() => {
  const count = actWarnings;
  actWarnings = 0;
  expect(count, "act-environment warnings printed by this test").toBe(0);
});

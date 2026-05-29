import * as React from "react";

const MOBILE_BREAKPOINT = 768;

/**
 * ## Modification Guide
 * - State is seeded synchronously from `window.innerWidth` so the first
 *   render already reflects the real viewport. This avoids a one-frame
 *   "desktop nav → mobile drawer" flash on phones, which previously caused
 *   `AppHeader` to flicker on every page mount.
 * - The matchMedia listener keeps the value in sync on resize / rotate.
 */
export function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = React.useState<boolean>(() =>
    typeof window !== "undefined"
      ? window.innerWidth < MOBILE_BREAKPOINT
      : false
  );

  React.useEffect(() => {
    const mql = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`);
    const onChange = () => setIsMobile(window.innerWidth < MOBILE_BREAKPOINT);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);

  return isMobile;
}

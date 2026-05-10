/**
 * useEventTheme — System A / System B bridge.
 *
 * @TODO Wire this hook at MenuView / MenuOutput once the cultural-event
 *   feature is released. The hook currently has zero call sites by design;
 *   it is the documented integration point for the festival theme bridge.
 *   Do not delete as dead code — track via the cultural-events feature ticket.
 *
 * Looks up a cultural color palette by event id (festival or solar term)
 * and writes its HSL values onto a scoped element's CSS custom properties,
 * overriding `--primary`, `--accent`, `--background`, `--foreground` etc.
 * for that subtree only.
 *
 * ## Modification guide
 * - **Add a palette**: append to `COLOR_PALETTES` in
 *   `src/data/design-tokens/colors.ts`. No changes here required.
 * - **Override more semantic tokens**: extend `applyPaletteVars` below.
 * - **Logic swap**: this hook is purely client-side; the palette lookup
 *   may be moved to an Edge Function later without changing the contract.
 *
 * @example
 * const ref = useEventTheme("spring-festival-red");
 * return <section ref={ref}>...</section>;
 */
import { useEffect, useRef } from "react";
import { COLOR_PALETTES, type ColorPalette } from "@/data/design-tokens/colors";

const SEMANTIC_KEYS = [
  "--primary",
  "--accent",
  "--ring",
  "--gold",
  "--background",
  "--foreground",
  "--secondary",
] as const;

function applyPaletteVars(el: HTMLElement, palette: ColorPalette, isDark: boolean) {
  el.style.setProperty("--primary", palette.primary);
  el.style.setProperty("--accent", palette.accent);
  el.style.setProperty("--ring", palette.primary);
  el.style.setProperty("--gold", palette.primary);
  el.style.setProperty("--secondary", palette.secondary);
  el.style.setProperty(
    "--background",
    isDark ? palette.background.dark : palette.background.light,
  );
  el.style.setProperty(
    "--foreground",
    isDark ? palette.text.dark : palette.text.light,
  );
}

function clearPaletteVars(el: HTMLElement) {
  for (const key of SEMANTIC_KEYS) {
    el.style.removeProperty(key);
  }
}

export function useEventTheme<T extends HTMLElement = HTMLDivElement>(
  paletteId: string | null | undefined,
) {
  const ref = useRef<T | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (!paletteId) {
      clearPaletteVars(el);
      return;
    }

    const palette = COLOR_PALETTES[paletteId];
    if (!palette) {
      // Graceful degradation: unknown palette → fall back to default theme.
      clearPaletteVars(el);
      return;
    }

    const isDark =
      typeof document !== "undefined" &&
      document.documentElement.classList.contains("dark");

    applyPaletteVars(el, palette, isDark);

    return () => clearPaletteVars(el);
  }, [paletteId]);

  return ref;
}

/**
 * MouseGlow
 *
 * Viewport-filling radial gradient that follows the cursor with rAF lerp,
 * giving the focal point a sense of mass — the faster the mouse, the further
 * behind the glow trails; as the mouse slows, the glow catches up.
 *
 * ## Modification Guide
 *  - Tune feel: edit GLOW_CONFIG below. Don't scatter values into JSX.
 *  - Recolor: change --gold in src/tokens/primitives.css. Color is read at
 *    runtime via getGlowColor(), so theme changes propagate without rebuild.
 *  - Disable: render nothing on touch (mousemove never fires; component is
 *    visually inert by design — no special-case needed).
 */

import { useEffect, useRef } from "react";

const GLOW_CONFIG = {
  /** Fraction of remaining distance to close per frame. 0.04 dreamy → 0.15 snappy. */
  lerpFactor: 0.07,
  /** Outer gradient radius (px). */
  radiusPx: 550,
  /** Opacity at gradient centre (0–1). Keep <0.12 to avoid foreground clash. */
  centerOpacity: 0.08,
  /** Mid-stop opacity as fraction of centerOpacity. */
  midOpacityRatio: 0.4,
  /** Mid-stop radial position as fraction of radiusPx. */
  midStopFraction: 0.4,
  /** Where gradient becomes fully transparent, as fraction of radiusPx. */
  fadeOutFraction: 0.75,
  /** Off-screen initial position so nothing flashes on mount. */
  initialPosition: { x: -1000, y: -1000 },
} as const;

/** Reads --gold from <html> and wraps it in hsl() if it's a raw HSL triplet. */
function getGlowColor(): string {
  if (typeof window === "undefined") return "hsl(42 42% 59%)";
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue("--gold")
    .trim();
  if (!raw) return "hsl(42 42% 59%)";
  if (raw.startsWith("hsl") || raw.startsWith("#") || raw.startsWith("rgb")) return raw;
  return `hsl(${raw})`;
}

/** Feature-detect color-mix once at module load (Chrome 111+, FF 113+, Safari 16.2+). */
const supportsColorMix =
  typeof window !== "undefined" &&
  typeof CSS !== "undefined" &&
  CSS.supports?.("background", "color-mix(in srgb, red 50%, transparent)");

export function MouseGlow() {
  const glowRef = useRef<HTMLDivElement>(null);
  const target = useRef<{ x: number; y: number }>({ ...GLOW_CONFIG.initialPosition });
  const current = useRef<{ x: number; y: number }>({ ...GLOW_CONFIG.initialPosition });
  const rafId = useRef<number>(0);
  const colorRef = useRef<string>("");

  useEffect(() => {
    const resolveColor = () => {
      colorRef.current = getGlowColor();
    };
    resolveColor();

    const themeObserver = new MutationObserver(resolveColor);
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme"],
    });

    const handleMouseMove = (e: MouseEvent) => {
      target.current = { x: e.clientX, y: e.clientY };
    };
    window.addEventListener("mousemove", handleMouseMove, { passive: true });

    const {
      lerpFactor,
      radiusPx,
      centerOpacity,
      midOpacityRatio,
      midStopFraction,
      fadeOutFraction,
    } = GLOW_CONFIG;

    const midOpacity = centerOpacity * midOpacityRatio;
    const midStop = Math.round(radiusPx * midStopFraction);
    const fadeStop = Math.round(radiusPx * fadeOutFraction);

    const animate = () => {
      current.current.x += (target.current.x - current.current.x) * lerpFactor;
      current.current.y += (target.current.y - current.current.y) * lerpFactor;

      if (glowRef.current) {
        const { x, y } = current.current;
        const c = colorRef.current;

        const centerStop = supportsColorMix
          ? `color-mix(in srgb, ${c} ${centerOpacity * 100}%, transparent)`
          : c;
        const midStopColor = supportsColorMix
          ? `color-mix(in srgb, ${c} ${midOpacity * 100}%, transparent)`
          : c;

        glowRef.current.style.background =
          `radial-gradient(${radiusPx}px circle at ${x}px ${y}px, ` +
          `${centerStop} 0%, ` +
          `${midStopColor} ${midStop}px, ` +
          `transparent ${fadeStop}px)`;

        // Fallback opacity when color-mix unsupported.
        if (!supportsColorMix) {
          glowRef.current.style.opacity = String(centerOpacity);
        }
      }

      rafId.current = requestAnimationFrame(animate);
    };

    rafId.current = requestAnimationFrame(animate);

    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      cancelAnimationFrame(rafId.current);
      themeObserver.disconnect();
    };
  }, []);

  return (
    <div
      ref={glowRef}
      className="absolute inset-0 pointer-events-none"
      aria-hidden="true"
    />
  );
}

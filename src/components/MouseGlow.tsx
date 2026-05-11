/**
 * MouseGlow — viewport-filling radial gradient that follows the cursor with
 * physically damped (lerp) interpolation via requestAnimationFrame.
 *
 * ## Modification Guide
 *
 * 1. **Design Tweak:** Edit `GLOW_CONFIG` constants below. Color is read from
 *    the `--gold` CSS variable at runtime — change the token, not this file.
 * 2. **Logic Swap:** The lerp loop is the only animation primitive. Replace
 *    with a different smoothing (e.g. spring) by swapping the body of `animate`.
 * 3. **Data Source:** Pure-client, no API. Listens to `mousemove` on `window`.
 */

import { useEffect, useRef } from "react";

// All interaction geometry / physics constants live here.
const GLOW_CONFIG = {
  lerpFactor: 0.07,
  radiusPx: 550,
  centerOpacity: 0.08,
  midOpacityRatio: 0.4,
  midStopFraction: 0.4,
  fadeOutFraction: 0.75,
  initialPosition: { x: -1000, y: -1000 },
} as const;

function getGlowColor(): string {
  if (typeof window === "undefined") return "hsl(42 42% 59%)";
  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue("--gold")
    .trim();
  if (!raw) return "hsl(42 42% 59%)";
  if (raw.startsWith("hsl") || raw.startsWith("#") || raw.startsWith("rgb")) return raw;
  return `hsl(${raw})`;
}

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

        glowRef.current.style.background = `radial-gradient(${radiusPx}px circle at ${x}px ${y}px, color-mix(in srgb, ${c} ${centerOpacity * 100}%, transparent) 0%, color-mix(in srgb, ${c} ${midOpacity * 100}%, transparent) ${midStop}px, transparent ${fadeStop}px)`;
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

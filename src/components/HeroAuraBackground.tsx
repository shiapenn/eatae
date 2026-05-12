import { useEffect, useRef, useState } from "react";

/**
 * Cursor-following radial aura for the hero background.
 *
 * - Tracks pointer via rAF-throttled `pointermove` and writes positions to
 *   CSS variables so React never re-renders per frame.
 * - Colors come exclusively from semantic tokens (`--gold`, `--primary`).
 * - Honors `prefers-reduced-motion` with a static centered gradient.
 */
export function HeroAuraBackground() {
  const ref = useRef<HTMLDivElement>(null);
  const frame = useRef<number | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  useEffect(() => {
    if (reducedMotion) return;
    const el = ref.current;
    if (!el) return;

    const onMove = (e: PointerEvent) => {
      if (frame.current !== null) return;
      frame.current = requestAnimationFrame(() => {
        frame.current = null;
        const rect = el.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width) * 100;
        const y = ((e.clientY - rect.top) / rect.height) * 100;
        el.style.setProperty("--aura-x", `${x}%`);
        el.style.setProperty("--aura-y", `${y}%`);
      });
    };

    const parent = el.parentElement ?? el;
    parent.addEventListener("pointermove", onMove);
    return () => {
      parent.removeEventListener("pointermove", onMove);
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    };
  }, [reducedMotion]);

  return (
    <div
      ref={ref}
      aria-hidden
      className="absolute inset-0 pointer-events-none transition-[background-position] duration-[600ms] ease-out"
      style={{
        ["--aura-x" as string]: "50%",
        ["--aura-y" as string]: "50%",
        backgroundImage: `
          radial-gradient(circle at var(--aura-x) var(--aura-y), hsl(var(--gold) / 0.18), hsl(var(--gold) / 0.06) 25%, transparent 60%),
          radial-gradient(circle at var(--aura-x) var(--aura-y), hsl(var(--primary) / 0.08), transparent 55%)
        `,
      }}
    />
  );
}

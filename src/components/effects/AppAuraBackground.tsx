/**
AppAuraBackground — Global cursor-following ambient layer.
Modification Guide
Design Tweak: All visual constants are declared at the top of this file
(`AURA_TOKENS`). Adjust gradient stops, alpha, or token references there
without touching layout/event logic. Colors must reference semantic CSS
variables from `index.css` (`--gold`, `--primary`, etc.) — never hex.
Logic Swap: To replace the implementation (e.g. WebGL/shader, Three.js,
Lottie), keep the same export name and props contract (none) and replace
only the body of this file. The single mount-point in `src/App.tsx` stays
untouched.
Mount-point: Mounted once at the top of `<App>` in `src/App.tsx`. It is
`position: fixed; inset: 0; z-index: -1; pointer-events: none;` so it sits
beneath every route and never intercepts clicks. Pages must not paint an
opaque background over the body if they want the aura to show through.
Performance:`pointermove` is throttled to one update per animation
frame and writes only CSS variables (no React re-renders). Honors
`prefers-reduced-motion` with a static centered gradient.
*/
import { useEffect, useRef, useState } from "react";

const AURA_TOKENS = {
  // Primary (Gold) - Soft, contained glow that does not wash out body text
  primaryCore: "hsl(var(--gold) / 0.12)",
  primaryMid: "hsl(var(--gold) / 0.06)",
  primarySoft: "hsl(var(--gold) / 0.02)",
  primaryEdgePct: "65%",

  // Secondary (Primary color) - Reduced for legibility under text
  secondaryCore: "hsl(var(--primary) / 0.06)",
  secondaryMid: "hsl(var(--primary) / 0.03)",
  secondaryEdgePct: "60%",
};

export function AppAuraBackground() {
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
        const x = (e.clientX / window.innerWidth) * 100;
        const y = (e.clientY / window.innerHeight) * 100;
        el.style.setProperty("--aura-x", `${x}%`);
        el.style.setProperty("--aura-y", `${y}%`);
      });
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    };
  }, [reducedMotion]);

  return (
    <div
      ref={ref}
      aria-hidden
      style={{
        position: "fixed",
        inset: 0,
        zIndex: -1,
        pointerEvents: "none",
        ["--aura-x" as string]: "50%",
        ["--aura-y" as string]: "50%",
        filter: "blur(40px)",
        backgroundImage: `
          radial-gradient(circle at var(--aura-x) var(--aura-y),
            ${AURA_TOKENS.primaryCore} 0%,
            ${AURA_TOKENS.primaryCore} 15%,
            ${AURA_TOKENS.primaryMid} 40%,
            ${AURA_TOKENS.primarySoft} 60%,
            transparent ${AURA_TOKENS.primaryEdgePct}
          ),
          radial-gradient(circle at var(--aura-x) var(--aura-y),
            ${AURA_TOKENS.secondaryCore} 0%,
            ${AURA_TOKENS.secondaryMid} 30%,
            transparent ${AURA_TOKENS.secondaryEdgePct}
          )
        `,
      }}
    />
  );
}

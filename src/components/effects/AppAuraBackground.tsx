/**
AppAuraBackground — Cursor-centered golden particle halo (Google Stitch style).
Particles emit from cursor and diffuse outward with smooth falloff.
Design Tweak: All visual constants in `AURA_TOKENS` — adjust alpha/percentages only.
Logic: Canvas + requestAnimationFrame, honors prefers-reduced-motion.
Mount-point: Fixed inset layer at top of <App>, z-index: -1, pointer-events: none.
*/
import { useEffect, useRef, useState } from "react";

const AURA_TOKENS = {
  // Token format: hsl(var(--xxx) / alpha) — parse to extract values
  primaryStop: "hsl(var(--gold) / 0.12)",
  primaryStopFalloff: "hsl(var(--gold) / 0.03)",
  secondaryStop: "hsl(var(--primary) / 0.04)",
  primaryFalloffPct: "25%",
  primaryEdgePct: "60%",
  secondaryEdgePct: "55%",
  // Particle tuning (golden-only mode)
  particleCount: 70,
  spawnRate: 2,
  baseSpeed: 0.08, // ✅ Very slow diffusion
  maxLifespan: 120, // Frames (~2s at 60fps)
  minSize: 0.8,
  maxSize: 2.5,
};

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  baseAlpha: number;
}

// Parse token: "hsl(var(--gold) / 0.12)" → { cssVar: "--gold", alpha: 0.12 }
const parseToken = (token: string) => {
  const match = token.match(/hsl\(var\((--[\w-]+)\)\s*\/\s*([\d.]+)\)/);
  return match ? { cssVar: match[1], alpha: parseFloat(match[2]) } : { cssVar: "--gold", alpha: 0.1 };
};

// Read CSS variable values: "--gold" → [hue, saturation, lightness]
const getHSLFromCSS = (varName: string): [number, number, number] => {
  const val = getComputedStyle(document.documentElement).getPropertyValue(varName).trim(); // e.g. "45 85% 60%"
  const parts = val.split(/[\s%]+/).map(Number);
  return [parts[0] || 45, parts[1] || 85, parts[2] || 60];
};

export function AppAuraBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mouseRef = useRef({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
  const particlesRef = useRef<Particle[]>([]);
  const frameRef = useRef<number | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  const goldHSL = useRef<[number, number, number]>([45, 85, 60]);

  // 1. Listen for prefers-reduced-motion + read CSS vars
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", handler);

    // Read --gold values once at mount
    goldHSL.current = getHSLFromCSS("--gold");

    return () => mq.removeEventListener("change", handler);
  }, []);

  // 2. Mouse tracking (rAF throttled + CSS var sync for fallback)
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (frameRef.current !== null) return;
      frameRef.current = requestAnimationFrame(() => {
        frameRef.current = null;
        mouseRef.current = { x: e.clientX, y: e.clientY };
        canvasRef.current?.style.setProperty("--aura-x", `${(e.clientX / window.innerWidth) * 100}%`);
        canvasRef.current?.style.setProperty("--aura-y", `${(e.clientY / window.innerHeight) * 100}%`);
      });
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

  // 3. Canvas particle engine
  useEffect(() => {
    if (reducedMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let w = (canvas.width = window.innerWidth);
    let h = (canvas.height = window.innerHeight);
    const [h, s, l] = goldHSL.current;
    const { alpha: baseAlpha } = parseToken(AURA_TOKENS.primaryStop);
    const maxRadius = Math.min(w, h) * (parseFloat(AURA_TOKENS.primaryEdgePct) / 100);

    const resize = () => {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
      particlesRef.current = [];
    };
    window.addEventListener("resize", resize);

    const spawnParticle = (): Particle => {
      const angle = Math.random() * Math.PI * 2;
      // Spawn near cursor (small initial offset for natural spread)
      const offset = Math.random() * 15;
      return {
        x: mouseRef.current.x + Math.cos(angle) * offset,
        y: mouseRef.current.y + Math.sin(angle) * offset,
        // ✅ Very slow outward diffusion
        vx: Math.cos(angle) * (Math.random() * AURA_TOKENS.baseSpeed),
        vy: Math.sin(angle) * (Math.random() * AURA_TOKENS.baseSpeed),
        life: 0,
        maxLife: Math.random() * AURA_TOKENS.maxLifespan + 60,
        size: Math.random() * (AURA_TOKENS.maxSize - AURA_TOKENS.minSize) + AURA_TOKENS.minSize,
        baseAlpha,
      };
    };

    // Smoothstep for natural falloff (no hard edges)
    const smoothstep = (t: number) => t * t * (3 - 2 * t);

    const animate = () => {
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter"; // ✅ Key for glow effect

      const cx = mouseRef.current.x;
      const cy = mouseRef.current.y;
      const particles = particlesRef.current;

      // Spawn new particles at cursor
      if (particles.length < AURA_TOKENS.particleCount) {
        for (let i = 0; i < AURA_TOKENS.spawnRate; i++) {
          if (particles.length < AURA_TOKENS.particleCount) {
            particles.push(spawnParticle());
          }
        }
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life++;
        if (p.life >= p.maxLife) {
          particles.splice(i, 1);
          continue;
        }

        // Move outward
        p.x += p.vx;
        p.y += p.vy;

        // 🌟 Dual falloff: distance + lifespan → smooth halo
        const dist = Math.hypot(p.x - cx, p.y - cy);
        const distFactor = Math.max(0, 1 - dist / maxRadius);
        const lifeFactor = 1 - p.life / p.maxLife;
        const smoothFactor = smoothstep(distFactor) * smoothstep(lifeFactor);
        const opacity = p.baseAlpha * smoothFactor * 1.2; // Boost visibility

        if (opacity > 0.015) {
          ctx.beginPath();
          // Size shrinks slightly with distance for depth
          const renderSize = p.size * (0.5 + distFactor * 0.8);
          ctx.arc(p.x, p.y, renderSize, 0, Math.PI * 2);
          // ✅ Compatible HSLA syntax (no nested var() issues)
          ctx.fillStyle = `hsla(${h}, ${s}%, ${l}%, ${opacity})`;
          ctx.fill();
        }
      }

      frameRef.current = requestAnimationFrame(animate);
    };

    animate();
    return () => {
      window.removeEventListener("resize", resize);
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    };
  }, [reducedMotion]);

  // Fallback: static CSS gradient when motion reduced
  const staticGradient = reducedMotion
    ? `radial-gradient(circle at 50% 50%, ${AURA_TOKENS.primaryStop}, ${AURA_TOKENS.primaryStopFalloff} ${AURA_TOKENS.primaryFalloffPct}, transparent ${AURA_TOKENS.primaryEdgePct})`
    : "none";

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      style={{
        position: "fixed",
        inset: 0,
        zIndex: -1, // ✅ Correct: behind all content
        pointerEvents: "none",
        backgroundImage: staticGradient,
        background: "transparent",
      }}
    />
  );
}

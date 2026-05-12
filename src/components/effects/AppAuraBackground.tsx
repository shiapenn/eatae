/**
AppAuraBackground — Global cursor-following ambient layer with diffusing particles.
Modification Guide
Design Tweak: All visual constants are declared at the top of this file
(`AURA_TOKENS`). Adjust particle count, lifespan, or expansion speed there.
Colors reference semantic CSS variables from `index.css` (`--gold`, `--primary`).
Logic Swap: Particles are spawned at the cursor position and move outward
to create a "light source" diffusion effect.
Mount-point: Mounted once at the top of `<App>` in `src/App.tsx`.
Performance: Uses requestAnimationFrame and an off-screen spawning logic.
Honors `prefers-reduced-motion` with a static centered state.
*/
import { useEffect, useRef, useState } from "react";

const AURA_TOKENS = {
  particleCount: 50,
  spawnRate: 2, // Particles per frame
  baseSpeed: 0.4,
  maxLifespan: 100, // Frames
  // Primary (Gold)
  primaryColor: "var(--gold)",
  // Secondary (Primary color)
  // secondaryColor: "var(--primary)",
};

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
}

export function AppAuraBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mouseRef = useRef({ x: 0, y: 0, active: false });
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animationFrameId: number;
    let particles: Particle[] = [];

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      if (!mouseRef.current.active) {
        mouseRef.current.x = canvas.width / 2;
        mouseRef.current.y = canvas.height / 2;
      }
    };

    window.addEventListener("resize", resize);
    resize();

    const onMove = (e: PointerEvent) => {
      mouseRef.current = { x: e.clientX, y: e.clientY, active: true };
    };

    if (!reducedMotion) {
      window.addEventListener("pointermove", onMove, { passive: true });
    }

    const createParticle = (): Particle => {
      const angle = Math.random() * Math.PI * 2;
      const speed = Math.random() * AURA_TOKENS.baseSpeed + 0.5;
      return {
        x: mouseRef.current.x,
        y: mouseRef.current.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0,
        maxLife: Math.random() * AURA_TOKENS.maxLifespan + 50,
        size: Math.random() * 2 + 1,
        color: Math.random() > 0.5 ? AURA_TOKENS.primaryColor : AURA_TOKENS.secondaryColor,
      };
    };

    const draw = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (!reducedMotion) {
        // Spawn new particles at cursor
        for (let i = 0; i < AURA_TOKENS.spawnRate; i++) {
          if (particles.length < AURA_TOKENS.particleCount) {
            particles.push(createParticle());
          }
        }
      }

      particles = particles.filter((p) => {
        p.life++;
        if (p.life >= p.maxLife) return false;

        // Move outward from source
        p.x += p.vx;
        p.y += p.vy;

        // Calculate opacity based on lifespan (fading away)
        const opacity = Math.max(0, 1 - p.life / p.maxLife);

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = `hsla(var(--${p.color.includes("gold") ? "gold" : "primary"}), ${opacity * 0.4})`;
        ctx.fill();

        return true;
      });

      animationFrameId = requestAnimationFrame(draw);
    };

    draw();

    return () => {
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(animationFrameId);
    };
  }, [reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      style={{
        position: "fixed",
        inset: 0,
        zIndex: -1,
        pointerEvents: "none",
        background: "transparent",
      }}
    />
  );
}

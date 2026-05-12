/**
AppAuraBackground — Global cursor-following ambient particle layer.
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
  primaryStop: "hsl(var(--gold) / 0.1)",
  primaryStopFalloff: "hsl(var(--gold) / 0.02)",
  secondaryStop: "hsl(var(--primary) / 0.04)",
  primaryFalloffPct: "25%",
  primaryEdgePct: "60%",
  secondaryEdgePct: "55%",
};

// 辅助解析 Token 中的透明度与 CSS 变量名
const parseAlpha = (token: string) => parseFloat(token.split("/")[1]?.replace(/[)\s]/g, "") || "0.05");
const PRIMARY_ALPHA = parseAlpha(AURA_TOKENS.primaryStop);
const SECONDARY_ALPHA = parseAlpha(AURA_TOKENS.secondaryStop);
const EDGE_RATIO = parseFloat(AURA_TOKENS.primaryEdgePct) / 100;

export function AppAuraBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const particlesRef = useRef<
    Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      size: number;
      life: number;
      decay: number;
      type: "primary" | "secondary";
      baseOpacity: number;
    }>
  >([]);
  const frameRef = useRef<number | null>(null);
  const centerRef = useRef({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
  const [reducedMotion, setReducedMotion] = useState(false);
  const cssVarsRef = useRef({ gold: "45 85% 60%", primary: "210 70% 60%" });

  // 1. 监听系统动效偏好 & 读取 CSS 语义变量
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", handler);

    const doc = document.documentElement;
    cssVarsRef.current = {
      gold: getComputedStyle(doc).getPropertyValue("--gold").trim() || cssVarsRef.current.gold,
      primary: getComputedStyle(doc).getPropertyValue("--primary").trim() || cssVarsRef.current.primary,
    };
    return () => mq.removeEventListener("change", handler);
  }, []);

  // 2. 鼠标追踪（保持与原设计一致的 rAF 节流 & CSS 变量写入）
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (frameRef.current !== null) return;
      frameRef.current = requestAnimationFrame(() => {
        frameRef.current = null;
        centerRef.current = { x: e.clientX, y: e.clientY };
        const el = canvasRef.current;
        if (el) {
          el.style.setProperty("--aura-x", `${(e.clientX / window.innerWidth) * 100}%`);
          el.style.setProperty("--aura-y", `${(e.clientY / window.innerHeight) * 100}%`);
        }
      });
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

  // 3. Canvas 粒子引擎
  useEffect(() => {
    if (reducedMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let w = (canvas.width = window.innerWidth);
    let h = (canvas.height = window.innerHeight);
    const maxRadius = Math.max(w, h) * EDGE_RATIO;
    const TARGET_COUNT = Math.floor((w * h) / 7000); // 屏幕自适应粒子密度

    const resize = () => {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
      particlesRef.current = []; // 窗口变化时重置避免错位
    };
    window.addEventListener("resize", resize);

    const spawn = () => {
      const angle = Math.random() * Math.PI * 2;
      // 核心区域高概率生成，模拟光环密度
      const dist = Math.random() * maxRadius * 0.25;
      const cx = centerRef.current.x;
      const cy = centerRef.current.y;
      const type = Math.random() > 0.65 ? "primary" : "secondary";
      return {
        x: cx + Math.cos(angle) * dist,
        y: cy + Math.sin(angle) * dist,
        vx: (Math.random() - 0.5) * 0.4,
        vy: (Math.random() - 0.5) * 0.4,
        size: Math.random() * 1.8 + 0.4,
        type,
        baseOpacity: type === "primary" ? PRIMARY_ALPHA : SECONDARY_ALPHA,
        life: 1,
        decay: 0.003 + Math.random() * 0.004,
      };
    };

    const animate = () => {
      ctx.clearRect(0, 0, w, h);
      const cx = centerRef.current.x;
      const cy = centerRef.current.y;

      // 动态补充粒子
      const particles = particlesRef.current;
      if (particles.length < TARGET_COUNT) {
        for (let i = 0; i < 3; i++) particles.push(spawn());
      }

      ctx.globalCompositeOperation = "lighter"; // 叠加混合实现光晕辉光

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.life -= p.decay;

        if (p.life <= 0) {
          particles.splice(i, 1);
          continue;
        }

        // 🌟 核心：距离衰减模拟“由中心向四周平滑过渡”
        const dist = Math.hypot(p.x - cx, p.y - cy);
        const distFactor = Math.max(0, 1 - dist / maxRadius);
        const smoothFactor = distFactor * distFactor * (3 - 2 * distFactor); // smoothstep 消除生硬断层

        const opacity = p.baseOpacity * p.life * smoothFactor;
        const hsl = p.type === "primary" ? cssVarsRef.current.gold : cssVarsRef.current.primary;

        ctx.fillStyle = `hsla(${hsl}, ${opacity})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }

      frameRef.current = requestAnimationFrame(animate);
    };

    animate();
    return () => {
      window.removeEventListener("resize", resize);
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    };
  }, [reducedMotion]);

  // 降级方案：关闭动效时回退为原始平滑渐变（修复原代码模板字符串断裂问题）
  const staticFallback = reducedMotion
    ? `radial-gradient(circle at 50% 50%, ${AURA_TOKENS.primaryStop}, ${AURA_TOKENS.primaryStopFalloff} ${AURA_TOKENS.primaryFalloffPct}, transparent ${AURA_TOKENS.primaryEdgePct}), radial-gradient(circle at 50% 50%, ${AURA_TOKENS.secondaryStop}, transparent ${AURA_TOKENS.secondaryEdgePct})`
    : "none";

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      style={{
        position: "fixed",
        inset: 0,
        zIndex: -1,
        pointerEvents: "none",
        backgroundImage: staticFallback,
      }}
    />
  );
}

/**
AppAuraBackground — Cursor-centered particle halo (Google Stitch style).
Particles emit from cursor and fade smoothly outward.
Design Tweak: All visual constants in `AURA_TOKENS` — adjust alpha/percentages only.
Logic: Canvas + requestAnimationFrame, honors prefers-reduced-motion.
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

// 解析 token: hsl(var(--gold) / 0.1) → { cssVar: "--gold", baseAlpha: 0.1 }
const parseToken = (token: string) => {
  const match = token.match(/hsl\(var\((--[\w-]+)\)\s*\/\s*([\d.]+)\)/);
  return match ? { cssVar: match[1], baseAlpha: parseFloat(match[2]) } : { cssVar: "--gold", baseAlpha: 0.1 };
};

interface Particle {
  x: number;
  y: number; // 当前世界坐标
  vx: number;
  vy: number; // 扩散速度（远离光标）
  size: number;
  cssVar: "--gold" | "--primary";
  baseAlpha: number;
  birth: number; // 生成时间戳
  life: number; // 存活时长 (ms)
}

export function AppAuraBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mouseRef = useRef({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
  const particlesRef = useRef<Particle[]>([]);
  const frameRef = useRef<number | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);

  // 1. 监听 prefers-reduced-motion
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  // 2. 鼠标追踪（rAF 节流 + CSS 变量写入，保持与原方案一致）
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

  // 3. Canvas 粒子引擎：光标中心发射 + 平滑扩散衰减
  useEffect(() => {
    if (reducedMotion) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let w = (canvas.width = window.innerWidth);
    let h = (canvas.height = window.innerHeight);
    const { cssVar: primaryVar, baseAlpha: primaryAlpha } = parseToken(AURA_TOKENS.primaryStop);
    const { cssVar: secondaryVar, baseAlpha: secondaryAlpha } = parseToken(AURA_TOKENS.secondaryStop);
    const maxRadius = Math.min(w, h) * parseFloat(AURA_TOKENS.primaryEdgePct);

    // 粒子密度自适应屏幕面积
    const TARGET_DENSITY = 1 / 8000; // 每 8000px² 一个粒子
    const getTargetCount = () => Math.floor(w * h * TARGET_DENSITY);

    const resize = () => {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
      particlesRef.current = []; // 重置避免错位
    };
    window.addEventListener("resize", resize);

    const spawnParticle = (): Particle => {
      const angle = Math.random() * Math.PI * 2;
      // 核心区域高概率生成（模拟光晕密度）
      const dist = Math.random() * maxRadius * 0.3;
      const cx = mouseRef.current.x;
      const cy = mouseRef.current.y;
      const isPrimary = Math.random() > 0.4; // 60% 金色粒子

      return {
        x: cx + Math.cos(angle) * dist,
        y: cy + Math.sin(angle) * dist,
        // 速度方向：远离光标 + 轻微随机扰动
        vx: Math.cos(angle) * 0.3 + (Math.random() - 0.5) * 0.1,
        vy: Math.sin(angle) * 0.3 + (Math.random() - 0.5) * 0.1,
        size: Math.random() * 2.5 + 0.8,
        cssVar: isPrimary ? primaryVar : secondaryVar,
        baseAlpha: isPrimary ? primaryAlpha : secondaryAlpha,
        birth: performance.now(),
        life: 800 + Math.random() * 1200, // 0.8~2s 生命周期
      };
    };

    // smoothstep: 消除线性衰减的硬边
    const smoothstep = (t: number) => t * t * (3 - 2 * t);

    const animate = () => {
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter"; // ✅ 叠加混合 = 光晕感关键

      const now = performance.now();
      const cx = mouseRef.current.x;
      const cy = mouseRef.current.y;
      const particles = particlesRef.current;

      // 动态补充粒子（保持密度）
      const targetCount = getTargetCount();
      while (particles.length < targetCount) {
        particles.push(spawnParticle());
      }

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        const age = now - p.birth;

        // 生命周期衰减
        if (age > p.life) {
          particles.splice(i, 1);
          continue;
        }
        const lifeFactor = 1 - age / p.life;

        // 更新位置：向外扩散
        p.x += p.vx;
        p.y += p.vy;

        // 🌟 核心：距离光标越远，透明度越低（smoothstep 平滑过渡）
        const dist = Math.hypot(p.x - cx, p.y - cy);
        const distFactor = Math.max(0, 1 - dist / maxRadius);
        const smoothFactor = smoothstep(distFactor);

        // 最终 opacity = 基础alpha × 生命周期 × 距离衰减
        const opacity = p.baseAlpha * lifeFactor * smoothFactor;

        if (opacity > 0.02) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          // ✅ 正确语法：hsl(var(--xxx) / alpha)
          ctx.fillStyle = `hsl(var(${p.cssVar}) / ${opacity})`;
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

  // 降级：关闭动效时回退到原始 CSS 渐变（修复原文件模板字符串断裂）
  const staticGradient = reducedMotion
    ? `radial-gradient(circle at 50% 50%, ${AURA_TOKENS.primaryStop}, ${AURA_TOKENS.primaryStopFalloff} ${AURA_TOKENS.primaryFalloffPct}, transparent ${AURA_TOKENS.primaryEdgePct}), radial-gradient(circle at 50% 50%, ${AURA_TOKENS.secondaryStop}, transparent ${AURA_TOKENS.secondaryEdgePct})`
    : "none";

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      style={{
        position: "fixed",
        inset: 0,
        zIndex: -1, // ✅ 修复：原文件 zIndex: 0 会遮挡内容
        pointerEvents: "none",
        backgroundImage: staticGradient,
      }}
    />
  );
}

import { useEffect, useRef, useCallback } from 'react';
import type { VisualIdentity } from '@/data/lunisolarCalendar';

interface WebMotionLayerProps {
  config: VisualIdentity['webMotion'] | undefined;
  accentColor: string;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rotation: number;
  rotationSpeed: number;
  size: number;
  opacity: number;
}

const speedMap = {
  slow: 0.5,
  medium: 1,
  fast: 1.8,
};

/**
 * WebMotionLayer - Renders animated atmospheric effects for web preview only
 * Returns null if config is undefined or type is 'none'
 * NOT included in PDF export
 */
export function WebMotionLayer({ config, accentColor }: WebMotionLayerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const particlesRef = useRef<Particle[]>([]);
  const animationRef = useRef<number>();

  // Return null immediately if no motion config or type is none
  if (!config || config.type === 'none') {
    return null;
  }

  const parseHslColor = useCallback((hsl: string): { h: number; s: number; l: number } => {
    const parts = hsl.split(' ').map(p => parseFloat(p));
    return { h: parts[0] || 40, s: parts[1] || 50, l: parts[2] || 50 };
  }, []);

  const initParticles = useCallback((width: number, height: number, count: number, type: string) => {
    const particles: Particle[] = [];
    
    for (let i = 0; i < count; i++) {
      const particle: Particle = {
        x: Math.random() * width,
        y: Math.random() * height,
        vx: 0,
        vy: 0,
        rotation: Math.random() * 360,
        rotationSpeed: (Math.random() - 0.5) * 2,
        size: 8 + Math.random() * 12,
        opacity: 0.3 + Math.random() * 0.4,
      };

      // Set velocity based on motion type
      switch (type) {
        case 'falling-petals':
          particle.vy = 0.5 + Math.random() * 0.5;
          particle.vx = (Math.random() - 0.5) * 0.3;
          break;
        case 'drifting-snow':
          particle.vy = 0.3 + Math.random() * 0.4;
          particle.vx = (Math.random() - 0.5) * 0.5;
          particle.size = 3 + Math.random() * 5;
          break;
        case 'floating-lanterns':
          particle.vy = -(0.3 + Math.random() * 0.3); // Rise upward
          particle.vx = (Math.random() - 0.5) * 0.2;
          particle.size = 15 + Math.random() * 10;
          break;
        case 'gentle-sway':
          particle.vy = 0;
          particle.vx = 0;
          particle.size = 10 + Math.random() * 15;
          break;
        case 'rain':
          particle.vy = 3 + Math.random() * 2;
          particle.vx = 0.5 + Math.random() * 0.3;
          particle.size = 15 + Math.random() * 10;
          particle.opacity = 0.15 + Math.random() * 0.2;
          break;
      }

      particles.push(particle);
    }

    return particles;
  }, []);

  const drawParticle = useCallback((
    ctx: CanvasRenderingContext2D,
    particle: Particle,
    type: string,
    color: { h: number; s: number; l: number },
    time: number
  ) => {
    ctx.save();
    ctx.translate(particle.x, particle.y);
    ctx.rotate((particle.rotation * Math.PI) / 180);
    ctx.globalAlpha = particle.opacity;

    const hslColor = `hsl(${color.h}, ${color.s}%, ${color.l}%)`;

    switch (type) {
      case 'falling-petals':
        // Draw petal (ellipse)
        ctx.beginPath();
        ctx.ellipse(0, 0, particle.size * 0.4, particle.size, 0, 0, Math.PI * 2);
        ctx.fillStyle = hslColor;
        ctx.fill();
        break;

      case 'drifting-snow':
        // Draw snowflake (six-pointed)
        ctx.strokeStyle = `hsl(${color.h}, ${Math.min(color.s, 20)}%, 95%)`;
        ctx.lineWidth = 1;
        for (let i = 0; i < 6; i++) {
          ctx.beginPath();
          ctx.moveTo(0, 0);
          const angle = (i * 60 * Math.PI) / 180;
          ctx.lineTo(Math.cos(angle) * particle.size, Math.sin(angle) * particle.size);
          ctx.stroke();
        }
        break;

      case 'floating-lanterns':
        // Draw lantern (rectangle with decorations)
        ctx.fillStyle = hslColor;
        ctx.beginPath();
        ctx.ellipse(0, 0, particle.size * 0.5, particle.size * 0.7, 0, 0, Math.PI * 2);
        ctx.fill();
        // Top cap
        ctx.fillRect(-particle.size * 0.3, -particle.size * 0.85, particle.size * 0.6, particle.size * 0.2);
        // Tassel
        ctx.strokeStyle = hslColor;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, particle.size * 0.7);
        ctx.lineTo(0, particle.size);
        ctx.stroke();
        break;

      case 'gentle-sway':
        // Floating element with sine wave motion
        const swayX = Math.sin(time * 0.001 + particle.rotation) * 20;
        ctx.translate(swayX, Math.sin(time * 0.0005 + particle.x) * 10);
        ctx.beginPath();
        ctx.arc(0, 0, particle.size * 0.5, 0, Math.PI * 2);
        ctx.fillStyle = hslColor;
        ctx.globalAlpha = particle.opacity * 0.5;
        ctx.fill();
        break;

      case 'rain':
        // Draw raindrop (thin line)
        ctx.strokeStyle = `hsl(${color.h}, ${color.s}%, ${Math.min(color.l + 20, 80)}%)`;
        ctx.lineWidth = 1;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(particle.size * 0.15, particle.size);
        ctx.stroke();
        break;
    }

    ctx.restore();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !config) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resizeCanvas = () => {
      const parent = canvas.parentElement;
      if (parent) {
        canvas.width = parent.clientWidth;
        canvas.height = parent.clientHeight;
        particlesRef.current = initParticles(
          canvas.width,
          canvas.height,
          config.density,
          config.type
        );
      }
    };

    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    const color = parseHslColor(accentColor);
    const speed = speedMap[config.speed] || 1;

    const animate = (time: number) => {
      if (!canvas || !ctx) return;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      particlesRef.current.forEach((particle) => {
        // Update position
        particle.x += particle.vx * speed;
        particle.y += particle.vy * speed;
        particle.rotation += particle.rotationSpeed * speed;

        // Reset particles that leave the screen
        if (config.type === 'floating-lanterns') {
          if (particle.y < -particle.size * 2) {
            particle.y = canvas.height + particle.size;
            particle.x = Math.random() * canvas.width;
          }
        } else {
          if (particle.y > canvas.height + particle.size) {
            particle.y = -particle.size;
            particle.x = Math.random() * canvas.width;
          }
        }

        if (particle.x > canvas.width + particle.size) {
          particle.x = -particle.size;
        } else if (particle.x < -particle.size) {
          particle.x = canvas.width + particle.size;
        }

        drawParticle(ctx, particle, config.type, color, time);
      });

      animationRef.current = requestAnimationFrame(animate);
    };

    animationRef.current = requestAnimationFrame(animate);

    return () => {
      window.removeEventListener('resize', resizeCanvas);
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [config, accentColor, initParticles, drawParticle, parseHslColor]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 pointer-events-none z-10"
      style={{ mixBlendMode: 'multiply' }}
    />
  );
}

export default WebMotionLayer;

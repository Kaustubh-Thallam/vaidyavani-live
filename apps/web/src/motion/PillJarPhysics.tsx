import { useEffect, useRef } from 'react';
import Matter from 'matter-js';
import { RotateCcw } from 'lucide-react';
import { useShouldReduceMotion } from './tokens';
import { Button } from '../components/Button';

interface PillBodyItem {
  body: Matter.Body;
  color: string;
  capsule: boolean;
  r: number;
  w: number;
  h: number;
}

const PILL_COLORS = ['#0B4F44', '#5FD4C0', '#FF6B4A', '#FFB547', '#E9D5FF', '#38BDF8'];

/**
 * Interactive 404 / empty-state physics medicine jar powered by Matter.js.
 * Renders a static accessible SVG jar when Calm Mode or prefers-reduced-motion is active.
 */
export default function PillJarPhysics({ className = '' }: { className?: string }) {
  const reduced = useShouldReduceMotion();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pillsRef = useRef<PillBodyItem[]>([]);

  useEffect(() => {
    if (reduced) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = 320;
    const height = 220;
    const engine = Matter.Engine.create({ gravity: { x: 0, y: 0.7, scale: 0.001 } });

    // Jar enclosure walls (bottom, left, right, angled neck shoulders)
    const walls = [
      Matter.Bodies.rectangle(160, 212, 210, 18, { isStatic: true }),
      Matter.Bodies.rectangle(58, 125, 16, 175, { isStatic: true }),
      Matter.Bodies.rectangle(262, 125, 16, 175, { isStatic: true }),
      Matter.Bodies.rectangle(160, 12, 160, 14, { isStatic: true }),
    ];
    Matter.Composite.add(engine.world, walls);

    const pills: PillBodyItem[] = [];
    for (let i = 0; i < 14; i++) {
      const x = 90 + (i % 5) * 34;
      const y = 42 + Math.floor(i / 5) * 32;
      const isCapsule = i % 2 === 0;
      const body = isCapsule
        ? Matter.Bodies.rectangle(x, y, 30, 14, {
            restitution: 0.45,
            friction: 0.25,
            chamfer: { radius: 7 },
          })
        : Matter.Bodies.circle(x, y, 11, {
            restitution: 0.55,
            friction: 0.2,
          });
      Matter.Composite.add(engine.world, body);
      pills.push({
        body,
        color: PILL_COLORS[i % PILL_COLORS.length],
        capsule: isCapsule,
        r: 11,
        w: 30,
        h: 14,
      });
    }
    pillsRef.current = pills;

    let rafId = 0;
    const tick = () => {
      if (document.hidden) return;
      Matter.Engine.update(engine, 1000 / 60);
      ctx.clearRect(0, 0, width, height);

      // Draw apothecary glass jar outline
      ctx.save();
      ctx.strokeStyle = '#0B4F44';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(64, 24, 192, 182, [12, 12, 26, 26]);
      ctx.stroke();
      ctx.fillStyle = 'rgba(11, 79, 68, 0.06)';
      ctx.fill();
      ctx.fillStyle = '#0B4F44';
      ctx.beginPath();
      ctx.roundRect(96, 10, 128, 16, 6);
      ctx.fill();
      ctx.restore();

      // Draw physics tablets and capsules
      for (const p of pills) {
        ctx.save();
        ctx.translate(p.body.position.x, p.body.position.y);
        ctx.rotate(p.body.angle);
        ctx.strokeStyle = '#17201D';
        ctx.lineWidth = 1.6;
        if (p.capsule) {
          ctx.beginPath();
          ctx.roundRect(-p.w / 2, -p.h / 2, p.w, p.h, 7);
          ctx.fillStyle = p.color;
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(0, -p.h / 2);
          ctx.lineTo(0, p.h / 2);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, p.r, 0, Math.PI * 2);
          ctx.fillStyle = p.color;
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const onVisibility = () => {
      if (document.hidden && rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (!document.hidden && !rafId) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    if (!document.hidden) rafId = window.requestAnimationFrame(tick);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
      Matter.Composite.clear(engine.world, false);
      Matter.Engine.clear(engine);
    };
  }, [reduced]);

  function handleStir() {
    if (reduced) return;
    for (const p of pillsRef.current) {
      Matter.Body.setVelocity(p.body, {
        x: (Math.random() - 0.5) * 8,
        y: -5 - Math.random() * 5,
      });
    }
  }

  return (
    <div
      data-motion-pilljar={reduced ? 'static-svg' : 'matter-physics'}
      className={`flex flex-col items-center gap-3 ${className}`}
    >
      {reduced ? (
        <svg width="240" height="170" viewBox="0 0 240 170" role="img" aria-label="Medicine jar illustration">
          <rect x="75" y="14" width="90" height="14" rx="5" fill="#0B4F44" />
          <rect x="46" y="28" width="148" height="132" rx="20" fill="#0B4F44" fillOpacity="0.08" stroke="#0B4F44" strokeWidth="3" />
          <circle cx="92" cy="128" r="11" fill="#FFB547" stroke="#17201D" strokeWidth="1.5" />
          <circle cx="145" cy="130" r="11" fill="#5FD4C0" stroke="#17201D" strokeWidth="1.5" />
          <rect x="102" y="102" width="32" height="14" rx="7" fill="#FF6B4A" stroke="#17201D" strokeWidth="1.5" />
        </svg>
      ) : (
        <>
          <canvas
            ref={canvasRef}
            width={320}
            height={220}
            onClick={handleStir}
            aria-label="Interactive physics medicine jar — click to stir pills"
            className="cursor-pointer rounded-2xl border border-border/60 dark:border-dark-border/60 bg-white/60 dark:bg-dark-card/60"
          />
          <Button type="button" size="sm" variant="secondary" icon={<RotateCcw size={13} />} onClick={handleStir}>
            Stir pills
          </Button>
        </>
      )}
    </div>
  );
}

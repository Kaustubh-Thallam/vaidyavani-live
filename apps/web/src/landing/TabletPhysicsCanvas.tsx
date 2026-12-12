import { useEffect, useRef } from 'react';
import Matter from 'matter-js';

const PILL_SPECS = [
  { color: '#F59E0B', w: 28, h: 12, capsule: true },
  { color: '#FFFFFF', w: 18, h: 18, capsule: false },
  { color: '#14B89A', w: 26, h: 12, capsule: true },
  { color: '#FF6B4A', w: 28, h: 12, capsule: true },
  { color: '#FFFFFF', w: 16, h: 16, capsule: false },
  { color: '#4F46E5', w: 24, h: 12, capsule: true },
  { color: '#F59E0B', w: 16, h: 16, capsule: false },
  { color: '#14B89A', w: 20, h: 20, capsule: false },
];

/**
 * Lazy-loaded Matter.js physics pill tray for Landing S1 Beat 2.
 */
export default function TabletPhysicsCanvas({ dropTrigger }: { dropTrigger: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = 320;
    const height = 132;
    const engine = Matter.Engine.create({ gravity: { x: 0, y: 0.75, scale: 0.001 } });

    const walls = [
      Matter.Bodies.rectangle(160, height - 4, width, 12, { isStatic: true }),
      Matter.Bodies.rectangle(4, height / 2, 10, height, { isStatic: true }),
      Matter.Bodies.rectangle(width - 4, height / 2, 10, height, { isStatic: true }),
    ];
    Matter.Composite.add(engine.world, walls);

    const pills = PILL_SPECS.map((spec, idx) => {
      const x = 44 + (idx % 4) * 68 + (idx % 2) * 14;
      const y = 14 + Math.floor(idx / 4) * 20;
      const body = spec.capsule
        ? Matter.Bodies.rectangle(x, y, spec.w, spec.h, {
            restitution: 0.42,
            friction: 0.28,
            chamfer: { radius: 6 },
          })
        : Matter.Bodies.circle(x, y, spec.w / 2, {
            restitution: 0.5,
            friction: 0.2,
          });
      Matter.Body.setAngularVelocity(body, (idx % 2 === 0 ? 1 : -1) * 0.04);
      Matter.Composite.add(engine.world, body);
      return { body, ...spec };
    });

    let rafId = 0;
    const tick = () => {
      if (!document.hidden) {
        Matter.Engine.update(engine, 1000 / 60);
        ctx.clearRect(0, 0, width, height);
        for (const p of pills) {
          ctx.save();
          ctx.translate(p.body.position.x, p.body.position.y);
          ctx.rotate(p.body.angle);
          ctx.strokeStyle = 'rgba(23, 32, 29, 0.25)';
          ctx.lineWidth = 1.25;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          if (p.capsule) {
            ctx.roundRect(-p.w / 2, -p.h / 2, p.w, p.h, p.h / 2);
          } else {
            ctx.arc(0, 0, p.w / 2, 0, Math.PI * 2);
          }
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      Matter.World.clear(engine.world, false);
      Matter.Engine.clear(engine);
    };
  }, [dropTrigger]);

  return (
    <canvas
      ref={canvasRef}
      width={320}
      height={132}
      aria-hidden="true"
      className="h-[110px] w-full rounded-2xl border border-[#EAE4D3]/80 bg-[#FBF9F1]/75 dark:border-[#233B34] dark:bg-[#0D1815]/75"
    />
  );
}

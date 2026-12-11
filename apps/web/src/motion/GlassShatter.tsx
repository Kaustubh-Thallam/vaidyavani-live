import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { MOTION_TOKENS, useShouldReduceMotion } from './tokens';

interface ShardSpec {
  id: number;
  clip: string;
  dx: number;
  dy: number;
  rotate: number;
}

// Pre-computed Voronoi-like angular shard polygons (zero runtime geometry cost)
const VORONOI_SHARDS: ShardSpec[] = [
  { id: 0, clip: 'polygon(0% 0%, 42% 0%, 28% 45%, 0% 38%)', dx: -24, dy: -20, rotate: -11 },
  { id: 1, clip: 'polygon(42% 0%, 76% 0%, 54% 48%, 28% 45%)', dx: 6, dy: -26, rotate: 7 },
  { id: 2, clip: 'polygon(76% 0%, 100% 0%, 100% 42%, 54% 48%)', dx: 28, dy: -18, rotate: 12 },
  { id: 3, clip: 'polygon(0% 38%, 28% 45%, 36% 100%, 0% 100%)', dx: -28, dy: 22, rotate: -9 },
  { id: 4, clip: 'polygon(28% 45%, 54% 48%, 68% 100%, 36% 100%)', dx: -4, dy: 28, rotate: 5 },
  { id: 5, clip: 'polygon(54% 48%, 100% 42%, 100% 100%, 68% 100%)', dx: 26, dy: 24, rotate: 10 },
];

interface GlassShatterProps {
  /** Increment or change key to trigger a brief 720ms non-blocking shatter overlay */
  triggerKey: number | string | null | undefined;
  tone?: 'danger' | 'primary' | 'amber';
  voiceCapturing?: boolean;
  className?: string;
}

const SHARD_TINTS = {
  danger: 'bg-danger/20 border-danger/35',
  primary: 'bg-primary/20 dark:bg-dark-primary/20 border-primary/35',
  amber: 'bg-amber/25 border-amber/40',
};

/**
 * Sparse high-meaning Voronoi glass-shatter overlay (600–850 ms).
 * Strictly pointer-events: none; automatically disabled during active voice
 * capture, Calm Mode, or prefers-reduced-motion.
 */
export function GlassShatter({
  triggerKey,
  tone = 'primary',
  voiceCapturing = false,
  className = '',
}: GlassShatterProps) {
  const reduced = useShouldReduceMotion(voiceCapturing, { suppressDuringVoice: true });
  const [activeId, setActiveId] = useState<string | number | null>(null);

  useEffect(() => {
    if (reduced || !triggerKey) {
      setActiveId(null);
      return;
    }
    setActiveId(triggerKey);
    const t = window.setTimeout(
      () => setActiveId(null),
      MOTION_TOKENS.shatterDurationSec * 1000,
    );
    return () => window.clearTimeout(t);
  }, [triggerKey, reduced]);

  if (reduced || !activeId) return null;

  return (
    <AnimatePresence>
      <div
        key={`shatter-${activeId}`}
        aria-hidden="true"
        data-motion-shatter={tone}
        className={`pointer-events-none absolute inset-0 z-20 overflow-hidden rounded-inherit ${className}`}
      >
        {VORONOI_SHARDS.map((shard) => (
          <motion.span
            key={shard.id}
            style={{ clipPath: shard.clip }}
            initial={{ x: 0, y: 0, rotate: 0, opacity: 0.9 }}
            animate={{ x: shard.dx, y: shard.dy, rotate: shard.rotate, opacity: 0 }}
            transition={{ duration: MOTION_TOKENS.shatterDurationSec, ease: MOTION_TOKENS.easeShatter }}
            className={`absolute inset-0 border ${SHARD_TINTS[tone]}`}
          />
        ))}
      </div>
    </AnimatePresence>
  );
}

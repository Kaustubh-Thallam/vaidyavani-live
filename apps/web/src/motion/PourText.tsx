import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useShouldReduceMotion } from './tokens';

export type PourTone = 'primary' | 'morning' | 'afternoon' | 'night';

const TONE_CLASSES: Record<PourTone, string> = {
  primary: 'bg-primary/12 dark:bg-dark-primary/16',
  morning: 'bg-amber-400/15 dark:bg-amber-400/18',
  afternoon: 'bg-coral/15 dark:bg-coral/18',
  night: 'bg-indigo-500/14 dark:bg-indigo-400/18',
};

const TONE_HEX: Record<PourTone, string> = {
  primary: '#0B4F44',
  morning: '#D97706',
  afternoon: '#FF6B4A',
  night: '#4F46E5',
};

interface PourTextProps {
  children: ReactNode;
  tone?: PourTone;
  className?: string;
  progressOverride?: number;
}

/**
 * Scroll-follow liquid level wash behind headings and slot dividers.
 * Uses subtle 0.08–0.18 backdrop tint so WCAG 2.2 AA foreground contrast stays locked.
 */
export function PourText({
  children,
  tone = 'primary',
  className = '',
  progressOverride,
}: PourTextProps) {
  const reduced = useShouldReduceMotion();
  const containerRef = useRef<HTMLDivElement>(null);
  const maskId = useId().replace(/:/g, '');
  const [fillPct, setFillPct] = useState<number>(() =>
    progressOverride !== undefined ? progressOverride : 35,
  );

  useEffect(() => {
    if (progressOverride !== undefined) {
      setFillPct(Math.max(10, Math.min(100, progressOverride)));
      return;
    }
    if (reduced || typeof window === 'undefined') {
      setFillPct(100);
      return;
    }

    const updateProgress = () => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      const ratio = 1 - Math.max(0, Math.min(1, rect.top / (vh * 0.85)));
      setFillPct(Math.round(28 + ratio * 72));
    };

    updateProgress();
    window.addEventListener('scroll', updateProgress, { passive: true });
    window.addEventListener('resize', updateProgress, { passive: true });
    return () => {
      window.removeEventListener('scroll', updateProgress);
      window.removeEventListener('resize', updateProgress);
    };
  }, [reduced, progressOverride]);

  if (reduced) {
    return (
      <div
        ref={containerRef}
        data-motion-pour="static"
        className={`relative rounded-xl px-3 py-1.5 ${TONE_CLASSES[tone]} ${className}`}
      >
        <div className="relative z-10">{children}</div>
      </div>
    );
  }

  const waveY = 100 - fillPct;
  const fillHex = TONE_HEX[tone];

  return (
    <div
      ref={containerRef}
      data-motion-pour="active"
      className={`relative overflow-hidden rounded-xl px-3 py-1.5 ${className}`}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 400 100"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <defs>
          <clipPath id={`pour-wave-${maskId}`}>
            <path
              d={`M 0 ${waveY + 4} Q 100 ${waveY - 6}, 200 ${waveY + 2} T 400 ${waveY + 2} V 100 H 0 Z`}
            />
          </clipPath>
        </defs>
        <rect
          width="400"
          height="100"
          fill={fillHex}
          fillOpacity="0.13"
          clipPath={`url(#pour-wave-${maskId})`}
        />
      </svg>
      <div className="relative z-10">{children}</div>
    </div>
  );
}

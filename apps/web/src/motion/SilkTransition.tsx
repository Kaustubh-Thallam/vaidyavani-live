import { useEffect, useState, type ReactNode } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { MOTION_TOKENS, useShouldReduceMotion } from './tokens';

interface SilkTransitionProps {
  routeKey: string;
  children: ReactNode;
  className?: string;
}

/**
 * Interruptible silk-fabric route reveal (250–350 ms).
 * Content stays pointer-interactive from frame 0 while a lightweight translucent
 * SVG-filtered veil sweeps cleanly across the viewport.
 */
export function SilkTransition({ routeKey, children, className = '' }: SilkTransitionProps) {
  const reduced = useShouldReduceMotion();
  const [sweepKey, setSweepKey] = useState(routeKey);
  const [sweeping, setSweeping] = useState(false);

  useEffect(() => {
    if (reduced) {
      setSweeping(false);
      return;
    }
    setSweepKey(routeKey);
    setSweeping(true);
    const timer = window.setTimeout(
      () => setSweeping(false),
      MOTION_TOKENS.silkRouteDurationSec * 1000,
    );
    return () => window.clearTimeout(timer);
  }, [routeKey, reduced]);

  return (
    <div data-motion-silk={reduced ? 'static' : 'active'} className={`relative ${className}`}>
      <motion.div
        key={routeKey}
        initial={reduced ? false : { opacity: 0.72, y: 5 }}
        animate={{ opacity: 1, y: 0 }}
        transition={
          reduced
            ? { duration: 0 }
            : { duration: MOTION_TOKENS.silkRouteDurationSec, ease: MOTION_TOKENS.easeSilk }
        }
      >
        {children}
      </motion.div>

      <AnimatePresence>
        {sweeping && !reduced && (
          <motion.div
            key={`veil-${sweepKey}`}
            aria-hidden="true"
            initial={{ x: '-20%', opacity: 0.55 }}
            animate={{ x: '115%', opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: MOTION_TOKENS.silkRouteDurationSec, ease: MOTION_TOKENS.easeSilk }}
            className="pointer-events-none fixed inset-0 z-30 overflow-hidden"
          >
            <div
              className="h-full w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-primary/15 to-transparent dark:via-dark-primary/20"
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * Hero curtain silk reveal for sign-in / landing hero (<= 600 ms, interruptible).
 */
export function SilkHeroReveal({ children, className = '' }: { children: ReactNode; className?: string }) {
  const reduced = useShouldReduceMotion();

  return (
    <motion.div
      data-motion-silk-hero={reduced ? 'static' : 'active'}
      initial={reduced ? false : { opacity: 0, y: 12, filter: 'blur(3px)' }}
      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      transition={
        reduced
          ? { duration: 0 }
          : { duration: MOTION_TOKENS.silkHeroDurationSec, ease: MOTION_TOKENS.easeSilk }
      }
      className={className}
    >
      {children}
    </motion.div>
  );
}

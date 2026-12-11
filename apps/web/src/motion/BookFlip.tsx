import { useEffect, useRef, useState, type ReactNode } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronLeft, ChevronRight, BookOpen, AlignJustify } from 'lucide-react';
import { MOTION_TOKENS, useIsCompactViewport, useShouldReduceMotion } from './tokens';

export interface BookPageItem {
  id: string;
  title: string;
  subtitle?: string;
  badge?: string;
  content: ReactNode;
}

interface BookFlipProps {
  pages: BookPageItem[];
  largeText?: boolean;
  defaultMode?: 'book' | 'vertical';
  className?: string;
  label?: string;
}

function SheetSlot({
  isActive,
  page,
  direction,
  animateFlip,
}: {
  isActive: boolean;
  page: BookPageItem;
  direction: number;
  animateFlip: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (ref.current) {
      // React 18 safe DOM inert toggle keeps keyboard Tab and screen readers on active page only
      (ref.current as HTMLElement & { inert: boolean }).inert = !isActive;
    }
  }, [isActive]);

  if (!isActive) return null;

  return (
    <motion.section
      ref={ref}
      key={page.id}
      aria-label={page.title}
      aria-hidden={!isActive}
      initial={
        animateFlip
          ? { opacity: 0.92, rotateY: direction >= 0 ? 18 : -18, scale: 0.985 }
          : false
      }
      animate={{ opacity: 1, rotateY: 0, scale: 1 }}
      exit={
        animateFlip
          ? { opacity: 0.88, rotateY: direction >= 0 ? -18 : 18, scale: 0.985 }
          : undefined
      }
      transition={{ duration: MOTION_TOKENS.flipDurationSec, ease: MOTION_TOKENS.easeFlip }}
      style={{ transformStyle: 'preserve-3d', backfaceVisibility: 'hidden' }}
      className="relative rounded-card border border-border dark:border-dark-border bg-white dark:bg-dark-card shadow-card p-5 space-y-4"
    >
      {/* Page-curl spine sheen */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-3 rounded-l-card bg-gradient-to-r from-ink/[0.05] to-transparent dark:from-black/25"
      />
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 dark:border-dark-border/60 pb-3">
        <div>
          <h3 className="font-display text-lg font-bold text-ink dark:text-dark-ink">{page.title}</h3>
          {page.subtitle && (
            <p className="text-xs text-ink/75 dark:text-dark-ink/75">{page.subtitle}</p>
          )}
        </div>
        {page.badge && (
          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary/10 text-primary dark:bg-dark-primary/15 dark:text-teal-200">
            {page.badge}
          </span>
        )}
      </header>
      <div>{page.content}</div>
    </motion.section>
  );
}

/**
 * 4-page CSS 3D flip book with tap, swipe, and Left/Right arrow navigation.
 * Automatically degrades to vertical stacked scroll on compact phones (<480px),
 * large-text mode, Calm Mode, or prefers-reduced-motion.
 */
export function BookFlip({
  pages,
  largeText = false,
  defaultMode = 'book',
  className = '',
  label = 'Interactive booklet',
}: BookFlipProps) {
  const reduced = useShouldReduceMotion();
  const isCompactPhone = useIsCompactViewport(479);
  const [userPrefVertical, setUserPrefVertical] = useState(defaultMode === 'vertical');
  const [activeIndex, setActiveIndex] = useState(0);
  const [direction, setDirection] = useState(1);
  const touchStartX = useRef<number | null>(null);

  const forcedVertical = largeText || isCompactPhone || reduced;
  const showVertical = forcedVertical || userPrefVertical;

  const safeIdx = Math.min(activeIndex, Math.max(0, pages.length - 1));

  function goTo(next: number) {
    if (pages.length === 0) return;
    const bounded = Math.max(0, Math.min(pages.length - 1, next));
    if (bounded === safeIdx) return;
    setDirection(bounded > safeIdx ? 1 : -1);
    setActiveIndex(bounded);
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (showVertical) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      goTo(safeIdx + 1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goTo(safeIdx - 1);
    } else if (e.key === 'Home') {
      e.preventDefault();
      goTo(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      goTo(pages.length - 1);
    }
  }

  if (pages.length === 0) return null;

  return (
    <div
      data-book-mode={showVertical ? 'vertical' : 'flip'}
      aria-label={label}
      onKeyDown={handleKeyDown}
      className={`space-y-3 ${className}`}
    >
      {/* Controls bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {!showVertical ? (
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Booklet pages">
            {pages.map((p, idx) => (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={safeIdx === idx}
                onClick={() => goTo(idx)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors min-h-[36px] ${
                  safeIdx === idx
                    ? 'bg-primary text-cream dark:bg-dark-primary dark:text-dark-bg'
                    : 'bg-ink/5 dark:bg-dark-ink/10 text-ink/80 dark:text-dark-ink/80 hover:bg-ink/10'
                }`}
              >
                {idx + 1}. {p.title}
              </button>
            ))}
          </div>
        ) : (
          <span className="text-xs font-semibold text-ink/75 dark:text-dark-ink/75">
            {forcedVertical ? 'Accessible vertical booklet view' : 'Vertical view'}
          </span>
        )}

        {!forcedVertical && (
          <button
            type="button"
            onClick={() => setUserPrefVertical((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border border-border dark:border-dark-border hover:border-primary/40 min-h-[36px]"
          >
            {showVertical ? <BookOpen size={13} /> : <AlignJustify size={13} />}
            <span>{showVertical ? 'Flip book view' : 'Scroll all pages'}</span>
          </button>
        )}
      </div>

      {showVertical ? (
        <div className="space-y-4">
          {pages.map((p, idx) => (
            <section
              key={p.id}
              aria-label={p.title}
              className="rounded-card border border-border dark:border-dark-border bg-white dark:bg-dark-card shadow-card p-5 space-y-3"
            >
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 dark:border-dark-border/60 pb-2.5">
                <div>
                  <h3 className="font-display text-base font-bold text-ink dark:text-dark-ink">
                    {idx + 1}. {p.title}
                  </h3>
                  {p.subtitle && <p className="text-xs text-ink/75 dark:text-dark-ink/75">{p.subtitle}</p>}
                </div>
                {p.badge && (
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary/10 text-primary dark:bg-dark-primary/15 dark:text-teal-200">
                    {p.badge}
                  </span>
                )}
              </header>
              <div>{p.content}</div>
            </section>
          ))}
        </div>
      ) : (
        <div
          style={{ perspective: '1400px' }}
          onTouchStart={(e) => {
            touchStartX.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={(e) => {
            if (touchStartX.current === null) return;
            const dx = (e.changedTouches[0]?.clientX ?? touchStartX.current) - touchStartX.current;
            touchStartX.current = null;
            if (dx < -45) goTo(safeIdx + 1);
            else if (dx > 45) goTo(safeIdx - 1);
          }}
          className="relative"
        >
          <AnimatePresence mode="wait">
            <SheetSlot
              key={pages[safeIdx].id}
              isActive
              page={pages[safeIdx]}
              direction={direction}
              animateFlip={!reduced}
            />
          </AnimatePresence>

          <div className="mt-3 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => goTo(safeIdx - 1)}
              disabled={safeIdx === 0}
              aria-label="Previous page"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-border dark:border-dark-border text-xs font-semibold disabled:opacity-40 min-h-[38px]"
            >
              <ChevronLeft size={14} /> Prev page
            </button>
            <span className="text-xs font-mono text-ink/75 dark:text-dark-ink/75">
              Page {safeIdx + 1} of {pages.length} · Arrow keys supported
            </span>
            <button
              type="button"
              onClick={() => goTo(safeIdx + 1)}
              disabled={safeIdx >= pages.length - 1}
              aria-label="Next page"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-border dark:border-dark-border text-xs font-semibold disabled:opacity-40 min-h-[38px]"
            >
              Next page <ChevronRight size={14} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

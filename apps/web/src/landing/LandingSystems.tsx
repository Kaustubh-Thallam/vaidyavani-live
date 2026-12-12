import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { clsx } from 'clsx';
import { Sun, Moon, Monitor, Menu, X, Eye, EyeOff, ArrowRight, Droplets } from 'lucide-react';
import { useCalmMode, usePrefersReducedMotion, MOTION_TOKENS } from '../motion/tokens';
import { useTheme } from '../hooks/useTheme';
import { LANDING_COPY, type LandingLang } from './landingI18n';

const INTRO_SESSION_KEY = 'vv-landing-intro-seen';

export function useLandingDegradeState() {
  const calmMode = useCalmMode((s) => s.calmMode);
  const toggleCalmMode = useCalmMode((s) => s.toggleCalmMode);
  const osReduced = usePrefersReducedMotion();
  const [lowEnd, setLowEnd] = useState(false);
  const [perfDegraded, setPerfDegraded] = useState(false);

  useEffect(() => {
    if (typeof navigator === 'undefined') return;
    const cores = navigator.hardwareConcurrency || 8;
    const saveData = Boolean((navigator as unknown as { connection?: { saveData?: boolean } }).connection?.saveData);
    if (cores <= 4 || saveData) {
      setLowEnd(true);
    }
  }, []);

  useEffect(() => {
    if (calmMode || osReduced || lowEnd || typeof window === 'undefined') return;
    let rafId = 0;
    let lastTs = performance.now();
    const mountAt = lastTs;
    const samples: Array<{ ts: number; dt: number }> = [];

    const checkFrame = (now: number) => {
      const dt = now - lastTs;
      lastTs = now;
      // Ignore first 3s of load/scroll settle and degrade gracefully only on sustained heavy stalls
      if (!document.hidden && now - mountAt > 3000 && dt > 0 && dt < 450) {
        samples.push({ ts: now, dt });
        while (samples.length > 0 && now - samples[0].ts > 2600) samples.shift();
        if (samples.length >= 45 && now - samples[0].ts >= 2400) {
          const avg = samples.reduce((acc, s) => acc + s.dt, 0) / samples.length;
          if (avg > 30) {
            setPerfDegraded(true);
            return;
          }
        }
      }
      rafId = window.requestAnimationFrame(checkFrame);
    };

    rafId = window.requestAnimationFrame(checkFrame);
    return () => window.cancelAnimationFrame(rafId);
  }, [calmMode, osReduced, lowEnd]);

  const shouldSimplify = calmMode || osReduced || lowEnd || perfDegraded;
  return { calmMode, toggleCalmMode, osReduced, lowEnd, perfDegraded, shouldSimplify };
}

/**
 * 1.6s once-per-session forest silk reveal with mint droplet ripples (skippable + Esc).
 */
export function LandingIntroVeil({ disabled }: { disabled: boolean }) {
  const [visible, setVisible] = useState(() => {
    if (disabled || typeof window === 'undefined') return false;
    try {
      return sessionStorage.getItem(INTRO_SESSION_KEY) !== '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!visible) return;
    try {
      sessionStorage.setItem(INTRO_SESSION_KEY, '1');
    } catch { /* ignore */ }
    const timer = window.setTimeout(() => setVisible(false), 1550);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setVisible(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
    };
  }, [visible]);

  return (
    <AnimatePresence>
      {visible && !disabled && (
        <motion.div
          role="dialog"
          aria-label="VaidyaVani intro"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, y: -24 }}
          transition={{ duration: 0.45, ease: MOTION_TOKENS.easeSilk }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0B4F44] text-white"
        >
          <div className="relative flex flex-col items-center">
            <motion.div
              initial={{ y: -42, scale: 0.7, opacity: 0 }}
              animate={{ y: 0, scale: 1, opacity: 1 }}
              transition={{ duration: 0.55, ease: MOTION_TOKENS.easeSilk }}
              className="relative flex h-16 w-16 items-center justify-center rounded-full bg-[#14B89A]/25 ring-2 ring-[#14B89A]"
            >
              <Droplets size={28} className="text-[#5FD4C0]" />
              <span className="absolute inset-0 rounded-full border-2 border-[#14B89A] animate-ping opacity-40" />
            </motion.div>
            <motion.p
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.25, duration: 0.45 }}
              className="mt-4 font-display text-3xl font-bold tracking-tight"
            >
              VaidyaVani
            </motion.p>
            <p className="mt-1 text-xs uppercase tracking-[0.2em] text-[#5FD4C0]">Speak Once · Care Safely</p>
          </div>
          <button
            type="button"
            onClick={() => setVisible(false)}
            className="mt-8 rounded-full border border-white/25 px-4 py-1.5 text-xs font-medium text-white/90 hover:bg-white/10"
          >
            Skip intro (Esc)
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Sticky glass header with EN/HI/TE switcher, Light/Evening toggle & drawer.
 */
export function LandingNavbar({
  lang,
  onLangChange,
  onEnterDemo,
  scrolled,
}: {
  lang: LandingLang;
  onLangChange: (next: LandingLang) => void;
  onEnterDemo: () => void;
  scrolled: boolean;
}) {
  const t = LANDING_COPY[lang];
  const { theme, setTheme } = useTheme();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const cycleTheme = () => {
    setTheme(theme === 'dark' ? 'light' : 'dark');
  };

  const navLinks = [
    { href: '#problem', label: t.nav.problem },
    { href: '#desks', label: t.nav.voice },
    { href: '#tracker', label: t.nav.tracker },
    { href: '#medicine', label: t.nav.medicine },
    { href: '#doctor', label: t.nav.doctor },
    { href: '#proof', label: t.nav.proof },
  ];

  return (
    <header
      className={clsx(
        'fixed inset-x-0 top-0 z-40 transition-all duration-300',
        scrolled
          ? 'border-b border-[#EAE4D3] bg-[#FBF9F1]/95 py-2.5 shadow-sm backdrop-blur-xl dark:border-[#233B34] dark:bg-[#0D1815]/95'
          : 'bg-gradient-to-b from-[#FBF9F1]/95 via-[#FBF9F1]/75 to-transparent py-4 dark:from-[#0D1815]/95 dark:via-[#0D1815]/75',
      )}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-10">
        <a href="#hero" className="flex items-center gap-2 font-display text-lg font-bold text-[#0B4F44] dark:text-[#5FD4C0]">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0B4F44] text-white shadow-sm dark:bg-[#14B89A] dark:text-[#0D1815]">
            <Droplets size={16} />
          </span>
          <span>VaidyaVani</span>
        </a>

        <nav className="hidden items-center gap-5 lg:flex" aria-label="Landing sections">
          {navLinks.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="text-xs font-semibold text-ink/80 transition-colors hover:text-[#0B4F44] dark:text-dark-ink/85 dark:hover:text-[#5FD4C0]"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <div role="group" aria-label="Language switch" className="hidden items-center rounded-full border border-[#EAE4D3] bg-white/85 p-0.5 shadow-sm dark:border-[#233B34] dark:bg-[#142420] sm:flex">
            {(['en', 'hi', 'te'] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => onLangChange(code)}
                aria-pressed={lang === code}
                className={clsx(
                  'rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors',
                  lang === code
                    ? 'bg-[#0B4F44] text-white dark:bg-[#14B89A] dark:text-[#0D1815]'
                    : 'text-ink/75 hover:text-ink dark:text-dark-ink/80',
                )}
              >
                {LANDING_COPY[code].langLabel}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={cycleTheme}
            aria-label={`Switch theme (${theme})`}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[#EAE4D3] bg-white/85 text-ink/80 shadow-sm hover:border-[#0B4F44]/40 dark:border-[#233B34] dark:bg-[#142420] dark:text-dark-ink"
          >
            {theme === 'dark' ? <Sun size={15} /> : theme === 'light' ? <Moon size={15} /> : <Monitor size={15} />}
          </button>

          <Link
            to="/login"
            onClick={onEnterDemo}
            className="hidden items-center gap-1.5 rounded-full bg-[#0B4F44] px-4 py-2 text-xs font-semibold text-white shadow-sm transition-transform hover:-translate-y-0.5 hover:bg-[#073B33] dark:bg-[#14B89A] dark:text-[#0D1815] dark:hover:bg-[#5FD4C0] sm:inline-flex"
          >
            <span>{t.nav.enterDemo}</span>
            <ArrowRight size={13} />
          </Link>

          <button
            type="button"
            onClick={() => setDrawerOpen((o) => !o)}
            aria-label={t.nav.menu}
            aria-expanded={drawerOpen}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-[#EAE4D3] bg-white/85 text-ink dark:border-[#233B34] dark:bg-[#142420] dark:text-dark-ink lg:hidden"
          >
            {drawerOpen ? <X size={16} /> : <Menu size={16} />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="border-t border-[#EAE4D3] bg-[#FBF9F1] px-4 py-4 shadow-lg dark:border-[#233B34] dark:bg-[#0D1815] lg:hidden">
          <div className="mb-3 flex flex-wrap gap-1.5 sm:hidden">
            {(['en', 'hi', 'te'] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => onLangChange(code)}
                className={clsx(
                  'rounded-full px-3 py-1 text-xs font-semibold border',
                  lang === code
                    ? 'border-[#0B4F44] bg-[#0B4F44] text-white dark:bg-[#14B89A] dark:text-[#0D1815]'
                    : 'border-[#EAE4D3] dark:border-[#233B34] text-ink/80 dark:text-dark-ink',
                )}
              >
                {LANDING_COPY[code].langLabel}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {navLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setDrawerOpen(false)}
                className="rounded-xl border border-[#EAE4D3] bg-white/85 px-3 py-2 text-xs font-semibold text-ink dark:border-[#233B34] dark:bg-[#142420] dark:text-dark-ink"
              >
                {item.label}
              </a>
            ))}
          </div>
          <Link
            to="/login"
            onClick={() => setDrawerOpen(false)}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-full bg-[#0B4F44] py-2.5 text-sm font-semibold text-white dark:bg-[#14B89A] dark:text-[#0D1815]"
          >
            <span>{t.nav.enterDemo}</span>
            <ArrowRight size={14} />
          </Link>
        </div>
      )}
    </header>
  );
}

/**
 * Liquid Day Timeline: fixed left glass tube (desktop) + slim top bar (mobile).
 */
export function LiquidTimelineRail({
  lang,
  progress,
  activeActIdx,
}: {
  lang: LandingLang;
  progress: number;
  activeActIdx: number;
}) {
  const t = LANDING_COPY[lang];
  const currentAct = t.acts[activeActIdx] || t.acts[0];

  // Interpolate Turmeric -> Amber -> Indigo gradient smoothly based on scroll
  const colorStop =
    progress < 0.4
      ? '#F59E0B'
      : progress < 0.72
        ? '#14B89A'
        : '#4F46E5';

  return (
    <>
      {/* Desktop vertical liquid timeline */}
      <aside
        aria-label="Patient day timeline"
        className="fixed left-3 top-1/2 z-30 hidden -translate-y-1/2 flex-col items-center gap-2 rounded-full border border-[#EAE4D3] bg-white/80 px-1.5 py-3 shadow-sm backdrop-blur-md dark:border-[#233B34] dark:bg-[#142420]/80 xl:flex"
      >
        <span className="font-mono text-[10px] font-bold text-[#0B4F44] dark:text-[#5FD4C0]">{currentAct.time}</span>
        <div className="relative h-52 w-2 overflow-hidden rounded-full bg-ink/10 dark:bg-dark-ink/15">
          <div
            className="absolute inset-x-0 top-0 rounded-full transition-all duration-150"
            style={{
              height: `${Math.round(Math.max(8, progress * 100))}%`,
              backgroundColor: colorStop,
            }}
          />
        </div>
        <div className="flex flex-col gap-1.5 pt-1">
          {t.acts.map((act, idx) => (
            <a
              key={act.id}
              href={`#${act.id}`}
              title={`${act.time} · ${act.label}`}
              aria-label={`Jump to ${act.time} ${act.label}`}
              className={clsx(
                'h-2 w-2 rounded-full transition-transform',
                idx === activeActIdx ? 'scale-125 bg-[#0B4F44] dark:bg-[#14B89A]' : 'bg-ink/25 hover:bg-ink/50 dark:bg-dark-ink/30',
              )}
            />
          ))}
        </div>
      </aside>

      {/* Mobile compact slim bar */}
      <div
        aria-hidden="true"
        className="fixed inset-x-0 top-[57px] z-30 h-1 bg-ink/5 dark:bg-dark-ink/10 xl:hidden"
      >
        <div
          className="h-full transition-all duration-150"
          style={{ width: `${Math.round(progress * 100)}%`, backgroundColor: colorStop }}
        />
      </div>
    </>
  );
}

/**
 * Fine-pointer magnetic button wrapper + soft desktop cursor spotlight.
 */
export function LandingCursorFX({ disabled, children }: { disabled: boolean; children: ReactNode }) {
  const spotRef = useRef<HTMLDivElement>(null);
  const [ripple, setRipple] = useState<{ x: number; y: number; key: number } | null>(null);

  useEffect(() => {
    if (disabled || typeof window === 'undefined') return;
    if (window.matchMedia('(hover: none), (pointer: coarse)').matches) return;

    const onMove = (e: PointerEvent) => {
      if (spotRef.current) {
        spotRef.current.style.transform = `translate3d(${e.clientX - 180}px, ${e.clientY - 180}px, 0)`;
      }
    };
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      setRipple({ x: e.clientX, y: e.clientY, key: Date.now() });
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
    };
  }, [disabled]);

  useEffect(() => {
    if (!ripple) return;
    const t = window.setTimeout(() => setRipple(null), 700);
    return () => window.clearTimeout(t);
  }, [ripple]);

  return (
    <div className="relative">
      {!disabled && (
        <>
          <div
            ref={spotRef}
            aria-hidden="true"
            className="pointer-events-none fixed left-0 top-0 z-10 hidden h-[360px] w-[360px] rounded-full bg-[radial-gradient(circle,rgba(20,184,154,0.11)_0%,transparent_70%)] transition-transform duration-75 md:block"
          />
          {ripple && (
            <span
              key={ripple.key}
              aria-hidden="true"
              className="pointer-events-none fixed z-50 h-12 w-12 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#14B89A]/60 animate-ping"
              style={{ left: ripple.x, top: ripple.y }}
            />
          )}
        </>
      )}
      {children}
    </div>
  );
}

export function CalmFooterControl({
  calmMode,
  onToggle,
  label,
}: {
  calmMode: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={calmMode}
      className="inline-flex items-center gap-1.5 rounded-full border border-[#EAE4D3] bg-white/85 px-3 py-1.5 text-xs font-semibold text-ink shadow-sm hover:border-[#0B4F44]/40 dark:border-[#233B34] dark:bg-[#142420] dark:text-dark-ink"
    >
      {calmMode ? <Eye size={13} /> : <EyeOff size={13} />}
      <span>{label}: {calmMode ? 'ON' : 'OFF'}</span>
    </button>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { clsx } from 'clsx';
import {
  Mic,
  Sparkles,
  ArrowRight,
  ArrowDown,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Play,
  Pause,
  RotateCcw,
  Droplets,
} from 'lucide-react';
import { MOTION_TOKENS } from '../motion';
import { LANDING_COPY, LANDING_HERO_HEADLINES, type LandingLang } from './landingI18n';

interface HeroSectionProps {
  lang: LandingLang;
  onLangChange: (lang: LandingLang) => void;
  reduced: boolean;
}

type FieldKey = 'name' | 'age' | 'sex' | 'phone' | 'allergy' | 'complaint';
const FIELD_ORDER: FieldKey[] = ['name', 'age', 'sex', 'phone', 'allergy', 'complaint'];

// Calibrated percentage hotspots matching `landing-journey-path` (1024x683) isometric sculptures
const STATION_COORDS: Array<{ x: number; y: number; tone: string; snapshot: string }> = [
  { x: 18.2, y: 54.0, tone: '#14B89A', snapshot: 'Booking call slot confirmed · Enqueue SMS QR pass (Prototype)' },
  { x: 34.4, y: 59.5, tone: '#14B89A', snapshot: 'Arrival scan verified -> Token OP 19 issued' },
  { x: 36.6, y: 34.5, tone: '#0B4F44', snapshot: '1 voice utterance -> 6 structured fields + DPDP consent' },
  { x: 54.8, y: 57.0, tone: '#F59E0B', snapshot: 'Zero-PII Turn Tracker (/t/:code) · ETA 11:40–12:00' },
  { x: 48.6, y: 26.8, tone: '#EA580C', snapshot: 'SpO2 98% · BP 124/80 -> Deterministic P3 priority' },
  { x: 59.4, y: 36.2, tone: '#DC2626', snapshot: 'Deterministic Rules Engine -> HTTP 422 Sulfa risk guarded' },
  { x: 73.2, y: 28.0, tone: '#4F46E5', snapshot: 'FEFO pickup -> Morning / Noon / Night pouches + /m/:code' },
  { x: 82.6, y: 32.0, tone: '#0B4F44', snapshot: 'Tariff waiver + 80mm thermal slip + SHA-256 AuditLog' },
];

// Elevated translucent glass bridge centerline on `landing-journey-path`
const S_CURVE_PATH =
  'M 29.8 74.0 C 37.5 76.2 46.8 71.0 44.0 62.0 C 40.5 55.5 31.8 53.0 30.8 43.2 C 30.0 38.5 38.0 38.0 45.0 42.8 C 53.0 48.0 63.5 53.5 70.5 47.0 C 75.0 42.0 66.0 34.5 58.8 30.0 C 54.5 27.0 56.5 19.5 64.5 18.0 C 69.0 17.5 72.0 19.5 74.2 22.0';

export function HeroSection({ lang, onLangChange, reduced }: HeroSectionProps) {
  const t = LANDING_COPY[lang];
  const [cycleIdx, setCycleIdx] = useState(() => LANDING_HERO_HEADLINES.findIndex((h) => h.lang === lang));

  // Interactive Voice Extraction mini-demo state
  const [demoPhase, setDemoPhase] = useState<'idle' | 'listening' | 'done'>('done');
  const [filledCount, setFilledCount] = useState(6);
  const [flashIdx, setFlashIdx] = useState<number | null>(null);

  // Interactive 3D End-to-End Hospital Diorama state (auto-plays station-to-station on desktop, pauses cleanly on interact)
  const [activeStationIdx, setActiveStationIdx] = useState(2); // Start spotlight near Reception Arch
  const [tourPlaying, setTourPlaying] = useState(() => !reduced);

  const stageWrapRef = useRef<HTMLDivElement>(null);
  const tiltLayerRef = useRef<HTMLDivElement>(null);

  // Sync cycle index if user manually switches language
  useEffect(() => {
    const idx = LANDING_HERO_HEADLINES.findIndex((h) => h.lang === lang);
    if (idx >= 0) setCycleIdx(idx);
  }, [lang]);

  // Cycle hero headline EN -> HI -> TE every 4.5s
  useEffect(() => {
    if (reduced) return;
    const id = window.setInterval(() => {
      setCycleIdx((i) => (i + 1) % LANDING_HERO_HEADLINES.length);
    }, 4500);
    return () => window.clearInterval(id);
  }, [reduced]);

  // Pause tour automatically if user enables Calm Mode or prefers-reduced-motion
  useEffect(() => {
    if (reduced) setTourPlaying(false);
  }, [reduced]);

  // Auto-advance interactive 3D patient droplet through the 8 hospital steps
  useEffect(() => {
    if (!tourPlaying || reduced) return;
    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setActiveStationIdx((i) => (i + 1) % STATION_COORDS.length);
    }, 2400);
    return () => window.clearInterval(id);
  }, [tourPlaying, reduced]);

  // Smooth cursor 3D perspective tilt on the isometric hospital diorama
  useEffect(() => {
    if (reduced || typeof window === 'undefined') return;
    if (window.matchMedia('(hover: none), (pointer: coarse)').matches) return;

    const wrap = stageWrapRef.current;
    const tilt = tiltLayerRef.current;
    if (!wrap || !tilt) return;

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || document.hidden) return;
      const r = wrap.getBoundingClientRect();
      const nx = ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
      const ny = ((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1;
      const rx = Math.max(-4.5, Math.min(4.5, -ny * 4.5));
      const ry = Math.max(-4.5, Math.min(4.5, nx * 4.5));
      tilt.style.transform = `perspective(1200px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateZ(6px)`;
    };

    const onLeave = () => {
      tilt.style.transform = 'perspective(1200px) rotateX(0deg) rotateY(0deg) translateZ(0px)';
    };

    wrap.addEventListener('pointermove', onMove, { passive: true });
    wrap.addEventListener('pointerleave', onLeave);
    return () => {
      wrap.removeEventListener('pointermove', onMove);
      wrap.removeEventListener('pointerleave', onLeave);
    };
  }, [reduced]);

  // Triggered by "Speak sample" or "Try sample utterance" — cascades voice extraction + replays E2E diorama tour!
  function runSampleExtraction() {
    setActiveStationIdx(2); // Jump glowing droplet to Reception Arch
    if (reduced) {
      setDemoPhase('done');
      setFilledCount(6);
      setFlashIdx(null);
      return;
    }
    setTourPlaying(true);
    setDemoPhase('listening');
    setFilledCount(0);
    setFlashIdx(null);
    FIELD_ORDER.forEach((_, idx) => {
      window.setTimeout(() => {
        setFilledCount(idx + 1);
        setFlashIdx(idx);
        window.setTimeout(() => {
          setFlashIdx((cur) => (cur === idx ? null : cur));
        }, 280);
        if (idx === FIELD_ORDER.length - 1) {
          setDemoPhase('done');
        }
      }, 220 + idx * 170);
    });
  }

  const activeHeadline = LANDING_HERO_HEADLINES[cycleIdx] || LANDING_HERO_HEADLINES[0];
  const isIndicHeadline = activeHeadline.lang !== 'en';
  const activeCoord = STATION_COORDS[activeStationIdx] || STATION_COORDS[0];
  const activeStation = t.journey.stations[activeStationIdx] || t.journey.stations[0];

  return (
    <section
      id="hero"
      className="relative overflow-hidden bg-[#FBF9F1] pt-24 pb-12 dark:bg-[#0D1815] sm:pt-28 lg:flex lg:min-h-[92vh] lg:items-center"
    >
      {/* Subtle atmospheric Studio 3D aura backdrop */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -left-24 top-16 h-96 w-96 rounded-full bg-[#14B89A]/10 blur-3xl dark:bg-[#14B89A]/15" />
        <div className="absolute right-0 top-10 h-[420px] w-[420px] rounded-full bg-amber-300/10 blur-3xl dark:bg-[#0B4F44]/25" />
      </div>

      <div className="relative z-10 mx-auto grid w-full max-w-7xl grid-cols-1 items-center gap-8 px-4 sm:px-6 lg:grid-cols-12 lg:gap-10 lg:px-10">
        {/* LEFT COLUMN (5 cols desktop, order-2 mobile below diorama): Sharp Editorial Typography + Interactive Sample Voice Panel */}
        <div className="order-2 space-y-5 lg:order-1 lg:col-span-5">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#0B4F44]/20 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#0B4F44] shadow-sm dark:border-[#233B34] dark:bg-[#142420] dark:text-[#5FD4C0]">
            <Sparkles size={13} />
            <span>{t.hero.eyebrow}</span>
          </div>

          <div className="min-h-[82px] sm:min-h-[106px]">
            <AnimatePresence mode="wait">
              <motion.h1
                key={activeHeadline.lang}
                lang={activeHeadline.lang}
                initial={reduced ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? undefined : { opacity: 0, y: -8 }}
                transition={{ duration: 0.3, ease: MOTION_TOKENS.easeSilk }}
                className={clsx(
                  'font-display font-bold tracking-tight text-[#17201D] dark:text-[#FBF9F1]',
                  isIndicHeadline ? 'font-indic text-[clamp(1.9rem,3.6vw,3.1rem)] leading-[1.3]' : 'text-[clamp(2.2rem,4.2vw,3.6rem)] leading-[1.08]',
                )}
              >
                {activeHeadline.text}
              </motion.h1>
            </AnimatePresence>
            <div className="mt-2.5 flex items-center gap-1.5">
              {LANDING_HERO_HEADLINES.map((h, i) => (
                <button
                  key={h.lang}
                  type="button"
                  onClick={() => {
                    setCycleIdx(i);
                    onLangChange(h.lang);
                  }}
                  className={clsx(
                    'rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition-colors',
                    cycleIdx === i
                      ? 'bg-[#0B4F44] text-white dark:bg-[#14B89A] dark:text-[#0D1815]'
                      : 'border border-[#EAE4D3] bg-white text-ink/80 hover:border-[#0B4F44]/40 dark:border-[#233B34] dark:bg-[#142420] dark:text-dark-ink/85',
                  )}
                >
                  {h.script}
                </button>
              ))}
            </div>
          </div>

          <p className={clsx('text-sm leading-relaxed text-ink/85 dark:text-dark-ink/90 sm:text-base', lang !== 'en' && 'font-indic leading-[1.7]')}>
            {t.hero.subheadline}
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/login"
              className="inline-flex items-center gap-2 rounded-full bg-[#0B4F44] px-5 py-3 text-sm font-semibold text-white shadow-card transition-all hover:-translate-y-0.5 hover:bg-[#073B33] hover:shadow-card-hover dark:bg-[#14B89A] dark:text-[#0D1815] dark:hover:bg-[#5FD4C0]"
            >
              <span>{t.hero.primaryCta}</span>
              <ArrowRight size={15} />
            </Link>
            <a
              href="#problem"
              className="inline-flex items-center gap-2 rounded-full border border-[#0B4F44]/25 bg-white px-4 py-3 text-sm font-semibold text-[#0B4F44] transition-colors hover:border-[#0B4F44] dark:border-[#233B34] dark:bg-[#142420] dark:text-[#5FD4C0]"
            >
              <span>{t.hero.secondaryCta}</span>
              <ArrowDown size={14} />
            </a>
          </div>

          {/* Interactive Voice Sample Card (`Demo with sample data`) */}
          <div className="rounded-[22px] border border-[#EAE4D3] bg-white/95 p-4 shadow-lg backdrop-blur-md dark:border-[#233B34] dark:bg-[#142420]/95">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E6F5F2] px-2.5 py-0.5 text-[11px] font-semibold text-[#0B4F44] dark:bg-[#14B89A]/15 dark:text-[#5FD4C0]">
                <span className="h-2 w-2 rounded-full bg-[#14B89A]" />
                {t.hero.demoBadge}
              </span>
              <span className="text-[11px] font-semibold text-[#0B4F44] dark:text-[#5FD4C0]">
                {demoPhase === 'listening' ? t.hero.demoListening : t.hero.demoSynced}
              </span>
            </div>

            <div className="rounded-xl border border-[#EAE4D3] bg-[#FBF9F1] p-2.5 dark:border-[#233B34] dark:bg-[#0B1411]">
              <p className="text-xs leading-relaxed text-ink/90 dark:text-dark-ink/90">{t.hero.sampleSentence}</p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={runSampleExtraction}
                  className="relative inline-flex items-center gap-1.5 rounded-full bg-[#0B4F44] px-3 py-1.5 text-xs font-semibold text-white transition-transform active:scale-95 dark:bg-[#14B89A] dark:text-[#0D1815]"
                >
                  <Mic size={12} />
                  <span>{t.hero.demoMicBtn}</span>
                  {demoPhase === 'listening' && !reduced && (
                    <span className="absolute inset-0 rounded-full border-2 border-[#14B89A] animate-ping opacity-60" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={runSampleExtraction}
                  className="rounded-full border border-[#EAE4D3] bg-white px-2.5 py-1.5 text-[11px] font-medium text-ink hover:border-[#0B4F44]/40 dark:border-[#233B34] dark:bg-[#142420] dark:text-dark-ink"
                >
                  {t.hero.demoTrySample}
                </button>
              </div>
            </div>

            <div className="mt-2.5 grid grid-cols-3 gap-1.5 text-[11px]">
              {FIELD_ORDER.map((fk, idx) => {
                const isFilled = idx < filledCount;
                const isFlashing = flashIdx === idx;
                const isAmberReview = fk === 'phone' || fk === 'allergy';
                return (
                  <div
                    key={fk}
                    className={clsx(
                      'rounded-lg border px-2 py-1.5 bg-white transition-all duration-200 dark:bg-[#0B1411]',
                      fk === 'complaint' && 'col-span-3',
                      isFlashing
                        ? 'border-[#14B89A] ring-2 ring-[#14B89A]/45'
                        : isFilled && isAmberReview
                          ? 'border-amber-500/75'
                          : 'border-[#EAE4D3] dark:border-[#233B34]',
                    )}
                  >
                    <div className="flex items-center justify-between gap-1 text-[9px] font-semibold uppercase text-ink/75 dark:text-dark-ink/75">
                      <span>{fk}</span>
                      {isFilled && isAmberReview && <AlertTriangle size={10} className="text-amber-700 dark:text-amber-300" />}
                      {isFilled && !isAmberReview && <CheckCircle2 size={10} className="text-[#14532D] dark:text-[#5FD4C0]" />}
                    </div>
                    <p className="truncate font-semibold text-ink dark:text-dark-ink">{isFilled ? t.hero.sampleFields[fk] : '—'}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN (7 cols desktop, order-1 above-the-fold mobile): Interactive 3D End-to-End Hospital Workflow Diorama Stage */}
        <div ref={stageWrapRef} className="order-1 lg:order-2 lg:col-span-7">
          <div className="rounded-[28px] border border-[#EAE4D3] bg-white/95 p-3 shadow-2xl backdrop-blur-xl dark:border-[#233B34] dark:bg-[#142420]/95 sm:p-4">
            {/* Stage Toolbar: End-to-End Controls */}
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#0B4F44] text-white dark:bg-[#14B89A] dark:text-[#0D1815]">
                  <Droplets size={13} />
                </span>
                <span className="text-xs font-bold text-ink dark:text-dark-ink">
                  End-to-End Hospital 3D Flow · <span className="font-mono text-[#0B4F44] dark:text-[#5FD4C0]">OP 19</span>
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {!reduced && (
                  <button
                    type="button"
                    onClick={() => setTourPlaying((p) => !p)}
                    className="inline-flex items-center gap-1 rounded-full border border-[#EAE4D3] bg-[#FBF9F1] px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-[#0B4F44]/40 dark:border-[#233B34] dark:bg-[#0B1411] dark:text-dark-ink"
                  >
                    {tourPlaying ? <Pause size={11} /> : <Play size={11} />}
                    <span>{tourPlaying ? 'Pause tour' : 'Play tour'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActiveStationIdx(0);
                    if (!reduced) setTourPlaying(true);
                  }}
                  aria-label="Restart 3D workflow tour"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#EAE4D3] bg-[#FBF9F1] text-ink hover:border-[#0B4F44]/40 dark:border-[#233B34] dark:bg-[#0B1411] dark:text-dark-ink"
                >
                  <RotateCcw size={12} />
                </button>
              </div>
            </div>

            {/* Pointer-Reactive 3D Perspective Stage */}
            <div
              ref={tiltLayerRef}
              className="relative overflow-hidden rounded-[22px] border border-[#EAE4D3] bg-[#F6F2E7] transition-transform duration-150 will-change-transform dark:border-[#233B34] dark:bg-[#0B1613]"
              style={{ transformStyle: 'preserve-3d' }}
            >
              <img
                src="/landing/landing-journey-path-1024.webp"
                srcSet="/landing/landing-journey-path-640.webp 640w, /landing/landing-journey-path-1024.webp 1024w, /landing/landing-journey-path-1536.webp 1536w"
                sizes="(max-width: 1024px) 100vw, 58vw"
                width={1024}
                height={683}
                decoding="sync"
                alt="Interactive 3D isometric hospital diorama from Phone and Check-in Kiosk through Reception, Queue, Vitals, Doctor, Pharmacy pouches, and Billing"
                className="aspect-[3/2] w-full object-cover dark:brightness-[0.82] dark:contrast-[1.06] dark:saturate-[0.9]"
              />

              {/* Dark Evening Dusk Atmospheric Tint */}
              <div
                className="pointer-events-none hidden dark:block absolute inset-0"
                style={{
                  background:
                    'radial-gradient(ellipse 90% 85% at 50% 50%, rgba(13,24,21,0.18) 45%, rgba(11,22,19,0.58) 100%)',
                }}
              />

              {/* Animated S-Curve Energy Stream Tracing the Glass Track */}
              {!reduced && (
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  aria-hidden="true"
                >
                  <path
                    d={S_CURVE_PATH}
                    fill="none"
                    stroke="#14B89A"
                    strokeWidth="0.65"
                    strokeDasharray="2.5 2.0"
                    strokeLinecap="round"
                    opacity="0.72"
                  >
                    <animate attributeName="stroke-dashoffset" from="18" to="0" dur="2.8s" repeatCount="indefinite" />
                  </path>
                </svg>
              )}

              {/* Smoothly Gliding Glowing 3D Liquid Token Orb (`OP 19`) */}
              <motion.div
                aria-hidden="true"
                animate={{ left: `${activeCoord.x}%`, top: `${activeCoord.y}%` }}
                transition={
                  reduced
                    ? { duration: 0 }
                    : { type: 'spring', stiffness: 150, damping: 20 }
                }
                className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-1/2"
              >
                {!reduced && (
                  <span
                    className="absolute left-1/2 top-1/2 h-11 w-11 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#14B89A]/75"
                    style={{ animation: 'vv-mic-ring 1.5s ease-out infinite' }}
                  />
                )}
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#14B89A] shadow-[0_0_16px_rgba(20,184,154,0.85)] ring-2 ring-white dark:ring-[#0D1815]" />
              </motion.div>

              {/* Clickable Calibrated 3D Station Pins (`01` .. `08`) */}
              {t.journey.stations.map((st, idx) => {
                const pt = STATION_COORDS[idx];
                const isActive = idx === activeStationIdx;
                return (
                  <button
                    key={st.step}
                    type="button"
                    onClick={() => {
                      setActiveStationIdx(idx);
                      setTourPlaying(false);
                    }}
                    aria-label={`Inspect step ${st.step}: ${st.title}`}
                    aria-pressed={isActive}
                    className={clsx(
                      'absolute z-20 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center rounded-full font-mono text-[10px] font-bold shadow-md transition-all focus-visible:outline-2',
                      isActive
                        ? 'h-7 w-7 scale-110 bg-[#0B4F44] text-white ring-2 ring-white dark:bg-[#14B89A] dark:text-[#0D1815] dark:ring-[#0D1815]'
                        : 'h-6 w-6 bg-white/95 text-[#0B4F44] border border-[#0B4F44]/35 hover:scale-110 dark:bg-[#142420]/95 dark:text-[#5FD4C0] dark:border-[#14B89A]/45',
                    )}
                    style={{ left: `${pt.x}%`, top: `${pt.y}%` }}
                  >
                    {st.step}
                  </button>
                );
              })}
            </div>

            {/* Live Active Station Inspector Strip + Stepper */}
            <div className="mt-3 rounded-2xl border border-[#EAE4D3] bg-[#FBF9F1] p-3.5 dark:border-[#233B34] dark:bg-[#0B1411]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-[#0B4F44] px-2.5 py-0.5 font-mono text-[11px] font-bold text-white dark:bg-[#14B89A] dark:text-[#0D1815]">
                    {activeStation.step} · {activeStation.title}
                  </span>
                  <span className="text-xs font-semibold text-ink/75 dark:text-dark-ink/80">{activeStation.actor}</span>
                </div>
                <span className="font-mono text-[11px] font-semibold text-[#0B4F44] dark:text-[#5FD4C0]">
                  {activeStation.channel}
                </span>
              </div>

              <p className="mt-1.5 text-xs font-medium text-ink dark:text-dark-ink">
                {activeCoord.snapshot}
              </p>

              {/* Interactive 8-Step Scrubber Bar */}
              <div className="mt-3 grid grid-cols-4 gap-1.5 sm:grid-cols-8">
                {t.journey.stations.map((st, idx) => (
                  <button
                    key={st.step}
                    type="button"
                    onClick={() => {
                      setActiveStationIdx(idx);
                      setTourPlaying(false);
                    }}
                    className={clsx(
                      'rounded-lg border px-1.5 py-1 text-center font-mono text-[10px] font-bold transition-colors',
                      idx === activeStationIdx
                        ? 'border-[#0B4F44] bg-[#0B4F44] text-white dark:border-[#14B89A] dark:bg-[#14B89A] dark:text-[#0D1815]'
                        : 'border-[#EAE4D3] bg-white text-ink/80 hover:border-[#0B4F44]/40 dark:border-[#233B34] dark:bg-[#142420] dark:text-dark-ink',
                    )}
                  >
                    {st.step}
                  </button>
                ))}
              </div>
            </div>

            {/* Trust Points Strip */}
            <div className="mt-3 grid grid-cols-1 gap-1.5 px-1 sm:grid-cols-2">
              {t.hero.trustItems.map((item) => (
                <div key={item} className="flex items-center gap-1.5 text-[11px] font-semibold text-ink/85 dark:text-dark-ink/85">
                  <ShieldCheck size={13} className="shrink-0 text-[#0B4F44] dark:text-[#14B89A]" />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

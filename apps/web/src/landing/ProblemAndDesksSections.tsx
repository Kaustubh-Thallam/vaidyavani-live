import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { motion, useScroll, useTransform } from 'framer-motion';
import { clsx } from 'clsx';
import { Clock, HelpCircle, Mic, Pill } from 'lucide-react';
import { LANDING_COPY, type LandingLang } from './landingI18n';
import { WebGLSilkWipe } from './WebGLSilkWipe';

const TabletPhysicsCanvas = lazy(() => import('./TabletPhysicsCanvas'));

export function ProblemAndDesksSections({
  lang,
  reduced,
  dark,
}: {
  lang: LandingLang;
  reduced: boolean;
  dark: boolean;
}) {
  const t = LANDING_COPY[lang];

  // S1 Scroll-linked beat state + IO lazy physics mount
  const problemRef = useRef<HTMLElement>(null);
  const [activeBeat, setActiveBeat] = useState<0 | 1>(0);
  const [physicsLoaded, setPhysicsLoaded] = useState(false);
  const [dropCount, setDropCount] = useState(1);

  const { scrollYProgress: probProg } = useScroll({
    target: problemRef,
    offset: ['start end', 'end start'],
  });

  useEffect(() => {
    const el = problemRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) setPhysicsLoaded(true);
      },
      { rootMargin: '420px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (reduced) return;
    return probProg.on('change', (v) => {
      setActiveBeat(v > 0.52 ? 1 : 0);
    });
  }, [probProg, reduced]);

  // S2 Horizontal Track (controlled via scroll OR clickable 6-desk switcher)
  const desksRef = useRef<HTMLElement>(null);
  const [activeDeskIdx, setActiveDeskIdx] = useState(0);
  const { scrollYProgress: deskProg } = useScroll({
    target: desksRef,
    offset: ['start center', 'end center'],
  });
  const trackX = useTransform(deskProg, [0, 1], ['0%', '-42%']);

  useEffect(() => {
    if (reduced) return;
    return deskProg.on('change', (v) => {
      const idx = Math.min(5, Math.max(0, Math.floor(v * 6)));
      setActiveDeskIdx(idx);
    });
  }, [deskProg, reduced]);

  return (
    <>
      {/* S1: THE PROBLEM */}
      <section ref={problemRef} id="problem" className="relative py-20 sm:py-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
          <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#EAE4D3] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#0B4F44] shadow-sm dark:border-[#233B34] dark:bg-[#142420] dark:text-[#5FD4C0]">
              <Clock size={13} />
              {t.problem.badge}
            </span>

            <div className="inline-flex rounded-full border border-[#EAE4D3] bg-white p-1 shadow-sm dark:border-[#233B34] dark:bg-[#142420]">
              <button
                type="button"
                onClick={() => setActiveBeat(0)}
                className={clsx(
                  'rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors',
                  activeBeat === 0 ? 'bg-[#0B4F44] text-white dark:bg-[#14B89A] dark:text-[#0D1815]' : 'text-ink/75 dark:text-dark-ink/80',
                )}
              >
                {t.problem.beat1Tab}
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveBeat(1);
                  setPhysicsLoaded(true);
                  setDropCount((c) => c + 1);
                }}
                className={clsx(
                  'rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors',
                  activeBeat === 1 ? 'bg-[#0B4F44] text-white dark:bg-[#14B89A] dark:text-[#0D1815]' : 'text-ink/75 dark:text-dark-ink/80',
                )}
              >
                {t.problem.beat2Tab}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            {/* Editorial Copy Column */}
            <div className="space-y-6 lg:col-span-5">
              <div
                onClick={() => setActiveBeat(0)}
                className={clsx(
                  'cursor-pointer rounded-3xl border p-6 transition-all',
                  activeBeat === 0
                    ? 'border-[#0B4F44]/40 bg-white shadow-card dark:border-[#14B89A]/40 dark:bg-[#142420]'
                    : 'border-[#EAE4D3] bg-[#FBF9F1] hover:border-[#0B4F44]/30 dark:border-[#233B34] dark:bg-[#142420]/70',
                )}
              >
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300">{t.problem.beat1Time}</p>
                <h2 className={clsx('mt-2 font-display text-2xl font-bold text-ink dark:text-dark-ink', lang !== 'en' && 'font-indic leading-[1.3]')}>
                  {t.problem.beat1Title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-ink/85 dark:text-dark-ink/90">{t.problem.beat1Body}</p>
              </div>

              <div
                onClick={() => {
                  setActiveBeat(1);
                  setPhysicsLoaded(true);
                  setDropCount((c) => c + 1);
                }}
                className={clsx(
                  'cursor-pointer rounded-3xl border p-6 transition-all',
                  activeBeat === 1
                    ? 'border-[#0B4F44]/40 bg-white shadow-card dark:border-[#14B89A]/40 dark:bg-[#142420]'
                    : 'border-[#EAE4D3] bg-[#FBF9F1] hover:border-[#0B4F44]/30 dark:border-[#233B34] dark:bg-[#142420]/70',
                )}
              >
                <p className="text-xs font-semibold uppercase tracking-wider text-[#B91C1C] dark:text-[#FCA5A5]">{t.problem.beat2Time}</p>
                <h2 className={clsx('mt-2 font-display text-2xl font-bold text-ink dark:text-dark-ink', lang !== 'en' && 'font-indic leading-[1.3]')}>
                  {t.problem.beat2Title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-ink/85 dark:text-dark-ink/90">{t.problem.beat2Body}</p>
              </div>
            </div>

            {/* Visual Diorama Stage */}
            <div className="lg:col-span-7">
              <div className="relative overflow-hidden rounded-[28px] border border-[#EAE4D3] bg-white p-3 shadow-xl dark:border-[#233B34] dark:bg-[#142420]">
                {activeBeat === 0 ? (
                  <div className="relative overflow-hidden rounded-[20px]">
                    <img
                      src="/landing/landing-problem-queue-1024.webp"
                      srcSet="/landing/landing-problem-queue-640.webp 640w, /landing/landing-problem-queue-1024.webp 1024w, /landing/landing-problem-queue-1536.webp 1536w"
                      sizes="(max-width: 1024px) 100vw, 60vw"
                      width={1248}
                      height={832}
                      loading="lazy"
                      decoding="async"
                      alt="Dignified patients waiting along clinic teal corridor chairs"
                      className="aspect-[3/2] w-full object-cover dark:brightness-90 dark:saturate-[0.85]"
                    />
                    {/* Grey waiting droplet beads + soft "?" cloud overlay */}
                    <div className="absolute left-4 bottom-4 flex items-center gap-1.5 rounded-full bg-white/90 px-3 py-1.5 text-xs font-medium text-ink shadow backdrop-blur-md dark:bg-[#0D1815]/90 dark:text-dark-ink">
                      {[1, 2, 3, 4, 5].map((dot) => (
                        <span key={dot} className="h-2.5 w-2.5 rounded-full bg-ink/35 dark:bg-dark-ink/40" />
                      ))}
                      <HelpCircle size={14} className="ml-1 text-amber-600 dark:text-amber-300" />
                      <span>09:40</span>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="relative overflow-hidden rounded-[20px]">
                      <img
                        src="/landing/landing-problem-envelope-1024.webp"
                        srcSet="/landing/landing-problem-envelope-640.webp 640w, /landing/landing-problem-envelope-1024.webp 1024w, /landing/landing-problem-envelope-1536.webp 1536w"
                        sizes="(max-width: 1024px) 100vw, 60vw"
                        width={1248}
                        height={832}
                        loading="lazy"
                        decoding="async"
                        alt="Elderly patient examining blank white medicine envelope with loose tablets nearby"
                        className="aspect-[3/2] w-full object-cover dark:brightness-90 dark:saturate-[0.85]"
                      />
                    </div>
                    {/* Lazy Matter.js Tablet Physics Spill Tray (skipped on Calm/Reduced) */}
                    {physicsLoaded && !reduced ? (
                      <Suspense fallback={<div className="h-[110px] rounded-2xl bg-[#FBF9F1] dark:bg-[#0B1411]" />}>
                        <TabletPhysicsCanvas dropTrigger={dropCount} />
                      </Suspense>
                    ) : (
                      <div className="flex h-[84px] items-center justify-center gap-2 rounded-2xl border border-[#EAE4D3] bg-[#FBF9F1] text-xs text-ink/75 dark:border-[#233B34] dark:bg-[#0B1411] dark:text-dark-ink/80">
                        <Pill size={16} className="text-coral" />
                        <span>Mixed tablets separated cleanly without written instructions</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Silk Act Transition 1 (Problem -> Solution) */}
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
        <WebGLSilkWipe reduced={reduced} dark={dark} />
      </div>

      {/* S2: ONE VOICE, SIX DESKS */}
      <section ref={desksRef} id="desks" className="relative overflow-hidden py-20 sm:py-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div className="max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-widest text-[#0B4F44] dark:text-[#14B89A]">
                {t.desks.eyebrow}
              </p>
              <h2 className={clsx('mt-2 font-display text-3xl font-bold text-ink dark:text-dark-ink sm:text-4xl', lang !== 'en' && 'font-indic leading-[1.25]')}>
                {t.desks.title}
              </h2>
              <p className="mt-2 text-sm text-ink/75 dark:text-dark-ink/80 sm:text-base">{t.desks.subtitle}</p>
            </div>

            {/* Interactive Desk Selector Pills + Progress Dots */}
            <div className="flex flex-wrap gap-1.5">
              {t.desks.items.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveDeskIdx(idx)}
                  className={clsx(
                    'rounded-full border px-3 py-1.5 text-xs font-semibold transition-all',
                    activeDeskIdx === idx
                      ? 'border-[#0B4F44] bg-[#0B4F44] text-white shadow-sm dark:border-[#14B89A] dark:bg-[#14B89A] dark:text-[#0D1815]'
                      : 'border-[#EAE4D3] bg-white text-ink/80 hover:border-[#0B4F44]/40 dark:border-[#233B34] dark:bg-[#142420] dark:text-dark-ink/80',
                  )}
                >
                  {idx + 1}. {item.name}
                </button>
              ))}
            </div>
          </div>

          {/* Focused Active Spotlight + Horizontal Track Strip with smooth right edge mask (no horizontal overflow) */}
          <div
            className="mt-10 overflow-hidden"
            style={!reduced ? {
              WebkitMaskImage: 'linear-gradient(to right, black 0%, black 92%, transparent 100%)',
              maskImage: 'linear-gradient(to right, black 0%, black 92%, transparent 100%)',
            } : undefined}
          >
            <motion.div
              style={!reduced ? { x: trackX } : undefined}
              className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:flex lg:w-[172%] lg:flex-nowrap"
            >
              {t.desks.items.map((desk, idx) => {
                const isCentered = idx === activeDeskIdx;
                return (
                  <article
                    key={desk.id}
                    onClick={() => setActiveDeskIdx(idx)}
                    className={clsx(
                      'group cursor-pointer rounded-[26px] border p-5 transition-all duration-300 lg:w-[460px] lg:shrink-0',
                      isCentered
                        ? 'border-[#0B4F44]/45 bg-white shadow-xl dark:border-[#14B89A]/50 dark:bg-[#142420]'
                        : 'border-[#EAE4D3] bg-white dark:border-[#233B34] dark:bg-[#142420]',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 pb-3">
                      <div className="flex items-center gap-2">
                        <span className={clsx(
                          'relative flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold',
                          isCentered ? 'bg-[#0B4F44] text-white dark:bg-[#14B89A] dark:text-[#0D1815]' : 'bg-ink/10 text-ink dark:bg-dark-ink/15 dark:text-dark-ink',
                        )}>
                          {isCentered ? <Mic size={13} /> : idx + 1}
                        </span>
                        <h3 className="font-display text-lg font-bold text-ink dark:text-dark-ink">{desk.name}</h3>
                      </div>
                      <span className="font-mono text-xs font-semibold text-[#0B4F44] dark:text-[#5FD4C0]">{desk.time}</span>
                    </div>

                    <p className="mb-4 text-xs leading-relaxed text-ink/85 dark:text-dark-ink/85">{desk.promise}</p>

                    {/* Dual pairing: 3D Clay Diorama Tile + Framed Live Product Screenshot */}
                    <div className="grid grid-cols-5 items-center gap-2.5">
                      <div className="col-span-2 overflow-hidden rounded-2xl border border-[#EAE4D3] bg-[#FBF9F1] dark:border-[#233B34] dark:bg-[#0D1815]">
                        <img
                          src={desk.claySrc}
                          width={640}
                          height={620}
                          loading="lazy"
                          decoding="async"
                          alt={`${desk.name} studio clay station miniature`}
                          className="aspect-square w-full object-cover"
                        />
                      </div>
                      <div className="col-span-3 overflow-hidden rounded-2xl border border-[#EAE4D3] bg-[#FBF9F1] shadow-sm transition-transform duration-300 group-hover:scale-[1.02] dark:border-[#233B34] dark:bg-[#0B1411]">
                        <div className="flex items-center gap-1 border-b border-[#EAE4D3] bg-white px-2.5 py-1 dark:border-[#233B34] dark:bg-[#142420]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#B91C1C]" />
                          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                          <span className="h-1.5 w-1.5 rounded-full bg-[#14B89A]" />
                          <span className="ml-1 truncate font-mono text-[10px] font-medium text-ink/80 dark:text-dark-ink/80">/{desk.id}</span>
                        </div>
                        <img
                          src={desk.shotSrc}
                          width={960}
                          height={600}
                          loading="lazy"
                          decoding="async"
                          alt={`Real captured screenshot of VaidyaVani ${desk.name} screen`}
                          className="aspect-[16/10] w-full object-cover object-top"
                        />
                      </div>
                    </div>
                  </article>
                );
              })}
            </motion.div>
          </div>
        </div>
      </section>
    </>
  );
}

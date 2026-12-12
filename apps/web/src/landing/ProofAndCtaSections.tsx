import { useState, type MouseEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { clsx } from 'clsx';
import {
  ShieldCheck,
  AlertOctagon,
  ArrowRight,
  Users,
  CheckCircle2,
  Sun,
  Moon,
  Sparkles,
  ExternalLink,
} from 'lucide-react';
import { BookFlip, GlassShatter, type BookPageItem } from '../motion';
import { QrCodeSvg } from '../components/QrCodeSvg';
import { useTheme } from '../hooks/useTheme';
import { LANDING_COPY, type LandingLang } from './landingI18n';
import { WebGLSilkWipe } from './WebGLSilkWipe';
import { CalmFooterControl } from './LandingSystems';

export function ProofAndCtaSections({
  lang,
  onLangChange,
  reduced,
  dark,
  calmMode,
  onToggleCalm,
}: {
  lang: LandingLang;
  onLangChange: (next: LandingLang) => void;
  reduced: boolean;
  dark: boolean;
  calmMode: boolean;
  onToggleCalm: () => void;
}) {
  const t = LANDING_COPY[lang];
  const { setTheme } = useTheme();
  const navigate = useNavigate();

  // S8 Doctor Rule toggle
  const [swappedSafe, setSwappedSafe] = useState(false);

  // S9 Journey station inspector
  const [activeStation, setActiveStation] = useState(0);

  // S11 Persona lens
  const [activePersona, setActivePersona] = useState(t.personas.items[0].id);

  // S13 Single GlassShatter trigger on Final CTA only
  const [shatterTrigger, setShatterTrigger] = useState(0);

  const bookPages: BookPageItem[] = t.book.pages.map((p, idx) => ({
    id: p.id,
    title: p.title,
    subtitle: p.subtitle,
    badge: p.badge,
    content: (
      <div className="space-y-3 text-sm text-ink/85 dark:text-dark-ink/90">
        <p className={clsx(lang !== 'en' && 'font-indic leading-relaxed')}>{p.body}</p>
        <div className="flex flex-wrap gap-2 pt-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
            Morning Vial
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-100 px-2.5 py-1 text-xs font-semibold text-orange-900 dark:bg-orange-900/40 dark:text-orange-200">
            Noon Vial
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-100 px-2.5 py-1 text-xs font-semibold text-indigo-900 dark:bg-indigo-900/40 dark:text-indigo-200">
            Night Vial
          </span>
          <span className="ml-auto font-mono text-xs text-[#0B4F44] dark:text-[#5FD4C0]">{idx + 1}/4</span>
        </div>
      </div>
    ),
  }));

  const currentStation = t.journey.stations[activeStation] || t.journey.stations[0];
  const currentPersona = t.personas.items.find((p) => p.id === activePersona) || t.personas.items[0];
  const demoOriginUrl = typeof window !== 'undefined' ? `${window.location.origin}/login` : 'https://vaidyavani.local/login';

  function handleFinalDemoClick(e: MouseEvent<HTMLAnchorElement>) {
    if (reduced) return; // direct link navigation immediately
    e.preventDefault();
    setShatterTrigger((c) => c + 1);
    window.setTimeout(() => navigate('/login'), 420);
  }

  return (
    <>
      {/* S7: CARE CARD BOOK */}
      <section className="py-20 sm:py-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <div className="overflow-hidden rounded-[28px] border border-[#EAE4D3] bg-white p-2 shadow-xl dark:border-[#233B34] dark:bg-[#142420]">
                <img
                  src="/landing/landing-care-book-1024.webp"
                  srcSet="/landing/landing-care-book-640.webp 640w, /landing/landing-care-book-1024.webp 1024w, /landing/landing-care-book-1536.webp 1536w"
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  width={1248}
                  height={832}
                  loading="lazy"
                  decoding="async"
                  alt="Tactile open Care Card booklet with amber/turmeric/indigo medicine vials and embossed QR card"
                  className="aspect-[3/2] w-full rounded-[22px] object-cover dark:brightness-90"
                />
              </div>
            </div>

            <div className="space-y-5 lg:col-span-6">
              <p className="text-xs font-semibold uppercase tracking-widest text-[#0B4F44] dark:text-[#14B89A]">
                {t.book.eyebrow}
              </p>
              <h2 className={clsx('font-display text-3xl font-bold text-ink dark:text-dark-ink sm:text-4xl', lang !== 'en' && 'font-indic leading-[1.25]')}>
                {t.book.title}
              </h2>
              <p className="text-sm text-ink/80 dark:text-dark-ink/85 sm:text-base">{t.book.subtitle}</p>

              <BookFlip pages={bookPages} label="Care Card sample booklet" defaultMode={reduced ? 'vertical' : 'book'} />
            </div>
          </div>
        </div>
      </section>

      {/* S8: DOCTOR SAFETY GUARDRAILS */}
      <section id="doctor" className="py-20 sm:py-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-6">
              <p className="text-xs font-semibold uppercase tracking-widest text-[#0B4F44] dark:text-[#14B89A]">
                {t.doctorSafety.eyebrow}
              </p>
              <h2 className={clsx('font-display text-3xl font-bold text-ink dark:text-dark-ink sm:text-4xl', lang !== 'en' && 'font-indic leading-[1.25]')}>
                {t.doctorSafety.title}
              </h2>
              <p className="text-sm text-ink/80 dark:text-dark-ink/85 sm:text-base">{t.doctorSafety.subtitle}</p>

              <div className="rounded-2xl border border-amber-500/35 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                {t.doctorSafety.banner}
              </div>

              <div className="space-y-3 rounded-[26px] border border-[#EAE4D3] bg-white p-5 shadow-card dark:border-[#233B34] dark:bg-[#142420]">
                {!swappedSafe ? (
                  <div className="rounded-2xl border border-[#DC2626]/45 bg-[#FEE2E2]/80 p-4 dark:bg-[#7F1D1D]/30">
                    <div className="flex items-center gap-2 font-mono text-xs font-bold text-[#991B1B] dark:text-[#FCA5A5]">
                      <AlertOctagon size={15} />
                      <span>{t.doctorSafety.blockCode}</span>
                    </div>
                    <p className="mt-2 font-semibold text-sm text-[#7F1D1D] dark:text-[#FECACA]">{t.doctorSafety.blockTitle}</p>
                    <p className="mt-1 text-xs text-[#7F1D1D]/85 dark:text-[#FECACA]/90">{t.doctorSafety.blockReason}</p>
                    <button
                      type="button"
                      onClick={() => setSwappedSafe(true)}
                      className="mt-3 rounded-full bg-[#0B4F44] px-4 py-2 text-xs font-semibold text-white dark:bg-[#14B89A] dark:text-[#0D1815]"
                    >
                      {t.doctorSafety.decideBtn}
                    </button>
                  </div>
                ) : (
                  <div className="rounded-2xl border border-[#16A34A]/45 bg-[#DCFCE7]/80 p-4 dark:bg-[#14532D]/35">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-sm text-[#14532D] dark:text-[#86EFAC]">
                        <CheckCircle2 size={16} />
                        {t.doctorSafety.safeLabel}
                      </span>
                      <button
                        type="button"
                        onClick={() => setSwappedSafe(false)}
                        className="text-xs font-semibold text-[#0B4F44] underline dark:text-[#5FD4C0]"
                      >
                        Test conflict again
                      </button>
                    </div>
                    <p className="mt-1 text-xs text-[#14532D]/90 dark:text-[#BBF7D0]">{t.doctorSafety.safeNote}</p>
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="overflow-hidden rounded-[28px] border border-[#EAE4D3] bg-white p-2 shadow-xl dark:border-[#233B34] dark:bg-[#142420]">
                <img
                  src="/landing/landing-doctor-desk-1024.webp"
                  srcSet="/landing/landing-doctor-desk-640.webp 640w, /landing/landing-doctor-desk-1024.webp 1024w, /landing/landing-doctor-desk-1536.webp 1536w"
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  width={1248}
                  height={832}
                  loading="lazy"
                  decoding="async"
                  alt="Indian clinic doctor reviewing AI clinical cards on tablet with deterministic coral safety shield"
                  className="aspect-[3/2] w-full rounded-[22px] object-cover dark:brightness-90"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* S9: ARCHITECTURE JOURNEY MAP */}
      <section className="py-16 sm:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
          <div className="rounded-[28px] border border-[#EAE4D3] bg-white p-6 shadow-card dark:border-[#233B34] dark:bg-[#142420] sm:p-8">
            <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
              <div className="lg:col-span-6 space-y-4">
                <p className="text-xs font-semibold uppercase tracking-widest text-[#0B4F44] dark:text-[#14B89A]">
                  {t.journey.eyebrow}
                </p>
                <h2 className={clsx('font-display text-2xl font-bold text-ink dark:text-dark-ink sm:text-3xl', lang !== 'en' && 'font-indic leading-[1.25]')}>
                  {t.journey.title}
                </h2>
                <p className="text-sm text-ink/80 dark:text-dark-ink/85">{t.journey.subtitle}</p>

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {t.journey.stations.map((st, idx) => (
                    <button
                      key={st.step}
                      type="button"
                      onClick={() => setActiveStation(idx)}
                      className={clsx(
                        'rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors',
                        activeStation === idx
                          ? 'border-[#0B4F44] bg-[#0B4F44] text-white dark:bg-[#14B89A] dark:text-[#0D1815]'
                          : 'border-[#EAE4D3] bg-[#FBF9F1] text-ink/80 dark:border-[#233B34] dark:bg-[#0B1411] dark:text-dark-ink',
                      )}
                    >
                      {st.step}. {st.title}
                    </button>
                  ))}
                </div>

                <div className="rounded-2xl border border-[#EAE4D3] bg-[#FBF9F1] p-4 dark:border-[#233B34] dark:bg-[#0B1411]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-base font-bold text-[#0B4F44] dark:text-[#5FD4C0]">
                      {currentStation.step} · {currentStation.title}
                    </h3>
                    <span className="font-mono text-[11px] font-semibold text-ink/70 dark:text-dark-ink/75">
                      {currentStation.channel}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-ink/75 dark:text-dark-ink/80">
                    <strong>{currentStation.actor}:</strong> {currentStation.note}
                  </p>
                </div>
              </div>

              <div className="lg:col-span-6">
                <img
                  src="/landing/landing-journey-path-1024.webp"
                  srcSet="/landing/landing-journey-path-640.webp 640w, /landing/landing-journey-path-1024.webp 1024w, /landing/landing-journey-path-1536.webp 1536w"
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  width={1248}
                  height={832}
                  loading="lazy"
                  decoding="async"
                  alt="Isometric S-curved mint path linking eight outpatient stations from phone to pharmacy and billing"
                  className="aspect-[3/2] w-full rounded-[22px] object-cover dark:brightness-90"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Silk Act Transition 2 (Solution -> Proof) */}
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
        <WebGLSilkWipe reduced={reduced} dark={dark} />
      </div>

      {/* S10: MEASURED PROOF */}
      <section id="proof" className="py-20 sm:py-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#0B4F44] dark:text-[#14B89A]">
              {t.proof.eyebrow}
            </p>
            <h2 className={clsx('mt-2 font-display text-3xl font-bold text-ink dark:text-dark-ink sm:text-4xl', lang !== 'en' && 'font-indic leading-[1.25]')}>
              {t.proof.title}
            </h2>
            <p className="mt-2 text-sm text-ink/80 dark:text-dark-ink/85 sm:text-base">{t.proof.subtitle}</p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {t.proof.cards.map((card) => (
              <div
                key={card.label}
                className="rounded-[24px] border border-[#EAE4D3] bg-white p-6 shadow-card dark:border-[#233B34] dark:bg-[#142420]"
              >
                <span className="inline-block rounded-full bg-[#E6F5F2] px-2.5 py-0.5 text-[11px] font-semibold text-[#0B4F44] dark:bg-[#14B89A]/20 dark:text-[#5FD4C0]">
                  {card.tag}
                </span>
                <p className="mt-4 font-display text-[clamp(1.65rem,2.4vw,2.15rem)] font-bold whitespace-nowrap text-[#0B4F44] dark:text-[#5FD4C0]">{card.metric}</p>
                <p className="mt-1 text-sm font-semibold text-ink dark:text-dark-ink">{card.label}</p>
                <p className="mt-3 border-t border-[#EAE4D3]/80 pt-2 font-mono text-[10px] text-ink/75 dark:border-[#233B34] dark:text-dark-ink/80">
                  {card.source}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* S11: BUILT FOR EVERY PERSON */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
          <div className="rounded-[28px] border border-[#EAE4D3] bg-white p-6 shadow-card dark:border-[#233B34] dark:bg-[#142420] sm:p-8">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-[#0B4F44] dark:text-[#14B89A]">
              <Users size={14} />
              <span>{t.personas.eyebrow}</span>
            </div>
            <h2 className={clsx('mt-2 font-display text-2xl font-bold text-ink dark:text-dark-ink sm:text-3xl', lang !== 'en' && 'font-indic leading-[1.25]')}>
              {t.personas.title}
            </h2>

            <div className="mt-5 flex flex-wrap gap-2">
              {t.personas.items.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setActivePersona(p.id)}
                  className={clsx(
                    'rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all',
                    activePersona === p.id
                      ? 'border-[#0B4F44] bg-[#0B4F44] text-white dark:bg-[#14B89A] dark:text-[#0D1815]'
                      : 'border-[#EAE4D3] bg-[#FBF9F1] text-ink/80 dark:border-[#233B34] dark:bg-[#0B1411] dark:text-dark-ink',
                  )}
                >
                  {p.role}
                </button>
              ))}
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 rounded-2xl border border-[#EAE4D3] bg-[#FBF9F1] p-5 dark:border-[#233B34] dark:bg-[#0B1411] sm:grid-cols-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#B91C1C] dark:text-[#FCA5A5]">Friction</p>
                <p className="mt-1 text-sm font-medium text-ink dark:text-dark-ink">{currentPersona.pain}</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#0B4F44] dark:text-[#14B89A]">VaidyaVani Answer</p>
                <p className="mt-1 text-sm font-semibold text-ink dark:text-dark-ink">{currentPersona.answer}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* S12: REAL VS PROTOTYPE VS SIMULATED */}
      <section className="py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
          <div className="flex flex-wrap items-end justify-between gap-4 pb-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-[#0B4F44] dark:text-[#14B89A]">
                {t.honesty.eyebrow}
              </p>
              <h2 className={clsx('mt-1 font-display text-2xl font-bold text-ink dark:text-dark-ink sm:text-3xl', lang !== 'en' && 'font-indic leading-[1.25]')}>
                {t.honesty.title}
              </h2>
            </div>
            <Link
              to="/known-limits"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B4F44] underline hover:text-[#14B89A] dark:text-[#5FD4C0]"
            >
              <span>{t.honesty.knownLimitsCta}</span>
              <ExternalLink size={13} />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            <div className="rounded-3xl border border-[#16A34A]/35 bg-white p-6 shadow-card dark:border-[#14B89A]/30 dark:bg-[#142420]">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-xs font-bold text-[#14532D] dark:bg-[#14B89A]/20 dark:text-[#5FD4C0]">
                <ShieldCheck size={12} /> {t.honesty.realTitle}
              </span>
              <ul className="mt-4 space-y-2 text-xs text-ink/85 dark:text-dark-ink/90">
                {t.honesty.realItems.map((i) => <li key={i}>• {i}</li>)}
              </ul>
            </div>

            <div className="rounded-3xl border border-amber-500/35 bg-white p-6 shadow-card dark:border-amber-400/30 dark:bg-[#142420]">
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
                <Sparkles size={12} /> {t.honesty.protoTitle}
              </span>
              <ul className="mt-4 space-y-2 text-xs text-ink/85 dark:text-dark-ink/90">
                {t.honesty.protoItems.map((i) => <li key={i}>• {i}</li>)}
              </ul>
            </div>

            <div className="rounded-3xl border border-indigo-500/30 bg-white p-6 shadow-card dark:border-indigo-400/30 dark:bg-[#142420]">
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-900 dark:bg-indigo-900/40 dark:text-indigo-200">
                {t.honesty.simTitle}
              </span>
              <ul className="mt-4 space-y-2 text-xs text-ink/85 dark:text-dark-ink/90">
                {t.honesty.simItems.map((i) => <li key={i}>• {i}</li>)}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Silk Act Transition 3 (Proof -> CTA) */}
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
        <WebGLSilkWipe reduced={reduced} dark={dark} />
      </div>

      {/* S13: FINAL CTA & FOOTER */}
      <section className="relative py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
          <div className="relative overflow-hidden rounded-[32px] border border-[#0B4F44]/25 bg-[#0B4F44] p-8 text-white shadow-2xl dark:border-[#233B34] dark:bg-[#102620] sm:p-12">
            {/* Forest silk background art */}
            <img
              src="/landing/landing-silk-1024.webp"
              srcSet="/landing/landing-silk-640.webp 640w, /landing/landing-silk-1024.webp 1024w, /landing/landing-silk-1536.webp 1536w"
              sizes="100vw"
              width={1248}
              height={832}
              loading="lazy"
              decoding="async"
              alt=""
              className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35 mix-blend-screen"
            />
            <GlassShatter triggerKey={shatterTrigger} tone="primary" />

            <div className="relative z-10 grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
              <div className="lg:col-span-8 space-y-4">
                <p className="text-xs font-semibold uppercase tracking-widest text-[#5FD4C0]">{t.cta.eyebrow}</p>
                <h2 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">{t.cta.title}</h2>
                <p className="max-w-xl text-sm text-white/90 sm:text-base">{t.cta.subtitle}</p>
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <Link
                    to="/login"
                    onClick={handleFinalDemoClick}
                    className="inline-flex items-center gap-2 rounded-full bg-white px-6 py-3.5 text-sm font-bold text-[#0B4F44] shadow-lg transition-transform hover:scale-[1.02] hover:bg-[#FFFCE8]"
                  >
                    <span>{t.cta.enterBtn}</span>
                    <ArrowRight size={16} />
                  </Link>
                  <Link
                    to="/known-limits"
                    className="inline-flex items-center gap-2 rounded-full border border-white/35 bg-white/10 px-5 py-3.5 text-xs font-semibold text-white backdrop-blur-md hover:bg-white/20"
                  >
                    {t.cta.architectureLink}
                  </Link>
                </div>
              </div>

              <div className="flex flex-col items-center rounded-2xl bg-white p-4 text-center text-ink shadow-xl lg:col-span-4">
                <QrCodeSvg value={demoOriginUrl} size={112} label="Open VaidyaVani Demo" />
                <p className="mt-2 text-xs font-bold text-[#0B4F44]">{t.cta.qrTitle}</p>
                <p className="mt-0.5 text-[11px] text-ink/70">{t.cta.qrHint}</p>
              </div>
            </div>
          </div>

          {/* Grounded Footer */}
          <footer className="mt-10 flex flex-col gap-5 border-t border-[#EAE4D3] pt-8 text-xs text-ink/75 dark:border-[#233B34] dark:text-dark-ink/75">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="font-semibold text-ink dark:text-dark-ink">{t.cta.teamLine}</p>
                <p className="text-[11px]">{t.cta.indicReviewNote}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center rounded-full border border-[#EAE4D3] bg-white p-0.5 dark:border-[#233B34] dark:bg-[#142420]">
                  {(['en', 'hi', 'te'] as const).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => onLangChange(code)}
                      className={clsx(
                        'rounded-full px-2.5 py-1 text-[11px] font-semibold',
                        lang === code ? 'bg-[#0B4F44] text-white dark:bg-[#14B89A] dark:text-[#0D1815]' : 'text-ink/70 dark:text-dark-ink/75',
                      )}
                    >
                      {LANDING_COPY[code].langLabel}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setTheme(dark ? 'light' : 'dark')}
                  className="inline-flex items-center gap-1 rounded-full border border-[#EAE4D3] bg-white px-3 py-1.5 text-xs font-semibold text-ink dark:border-[#233B34] dark:bg-[#142420] dark:text-dark-ink"
                >
                  {dark ? <Sun size={13} /> : <Moon size={13} />}
                  <span>{t.cta.themeToggle}</span>
                </button>

                <CalmFooterControl calmMode={calmMode} onToggle={onToggleCalm} label={t.cta.calmToggle} />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-[11px]">
              <Link to="/book" className="hover:underline">QR &amp; Voice OP Booking</Link>
              <Link to="/simulation" className="hover:underline">Live E2E Simulator</Link>
              <Link to="/showcase" className="hover:underline">Visual Showcase</Link>
              <Link to="/architecture" className="hover:underline">E2E Architecture</Link>
              <Link to="/known-limits" className="hover:underline">Known Limits</Link>
              <Link to="/display?token=VV-DEMO-DISPLAY" className="hover:underline">Public Lobby TV</Link>
              <Link to="/login" className="hover:underline">Staff Sign-In</Link>
            </div>
          </footer>
        </div>
      </section>
    </>
  );
}

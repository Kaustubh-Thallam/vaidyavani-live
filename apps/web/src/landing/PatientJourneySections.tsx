import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { clsx } from 'clsx';
import { PhoneCall, Volume2, RotateCcw, CheckCircle2, AlertTriangle, Sun, CloudSun, Moon, HelpCircle, ShieldAlert } from 'lucide-react';
import { LANDING_COPY, type LandingLang } from './landingI18n';

export function PatientJourneySections({
  lang,
  reduced,
}: {
  lang: LandingLang;
  reduced: boolean;
}) {
  const t = LANDING_COPY[lang];

  // S3 Call Dialogue state
  const callRef = useRef<HTMLElement>(null);
  const [visibleLines, setVisibleLines] = useState(4);
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    const el = callRef.current;
    if (!el || reduced || typeof IntersectionObserver === 'undefined') return;
    let played = false;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !played) {
          played = true;
          replayCall();
        }
      },
      { threshold: 0.45 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [reduced]);

  function replayCall() {
    if (reduced) {
      setVisibleLines(4);
      return;
    }
    setVisibleLines(1);
    [2, 3, 4].forEach((n, idx) => {
      window.setTimeout(() => setVisibleLines(n), 420 * (idx + 1));
    });
  }

  function speakDialogue() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(t.voiceAgent.lines.map((l) => l.text).join('. '));
    utter.lang = lang === 'hi' ? 'hi-IN' : lang === 'te' ? 'te-IN' : 'en-IN';
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  }

  // S4 Appointment Arrival interactive kiosk state
  const [selectedTicket, setSelectedTicket] = useState<string>('t2');

  // S5 Turn Tracker state (scroll-linked fill + interactive step-out & P1 emergency override)
  const trackerRef = useRef<HTMLElement>(null);
  const [steppedOut, setSteppedOut] = useState(false);
  const [emergencyActive, setEmergencyActive] = useState(false);

  // S6 Dawa Saathi unzipping slots & tablet matcher
  const [activeSlot, setActiveSlot] = useState<'morning' | 'afternoon' | 'night' | 'sos'>('morning');
  const [selectedShape, setSelectedShape] = useState<string>('white-round');
  const [swappedBagAlert, setSwappedBagAlert] = useState(false);

  const matchedShape = t.medicine.shapes.find((s) => s.id === selectedShape);

  return (
    <>
      {/* S3: PHONE VOICE AGENT */}
      <section ref={callRef} id="voice-agent" className="relative py-20 sm:py-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            {/* Left Orb Artwork + Controls */}
            <div className="lg:col-span-5">
              <div className="relative overflow-hidden rounded-[28px] border border-[#EAE4D3] bg-white p-6 shadow-xl dark:border-[#233B34] dark:bg-[#142420]">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-[11px] font-semibold text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
                  <PhoneCall size={12} />
                  {t.voiceAgent.statusChip}
                </span>
                <div
                  className="mt-4 overflow-hidden rounded-2xl bg-[#F4EFE4] p-2 dark:bg-[#0D1815]"
                  style={{
                    WebkitMaskImage: 'radial-gradient(circle, black 55%, transparent 96%)',
                    maskImage: 'radial-gradient(circle, black 55%, transparent 96%)',
                  }}
                >
                  <img
                    src="/landing/landing-voice-orb-640.webp"
                    srcSet="/landing/landing-voice-orb-640.webp 640w, /landing/landing-voice-orb-1024.webp 1024w"
                    sizes="(max-width: 1024px) 100vw, 40vw"
                    width={640}
                    height={640}
                    loading="lazy"
                    decoding="async"
                    alt="Clay hospital desk telephone beneath a glowing luminous mint voice orb"
                    className={clsx(
                      'mx-auto aspect-square w-full max-w-[340px] object-contain transition-transform duration-700',
                      !reduced && 'hover:scale-[1.03]',
                    )}
                  />
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={replayCall}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#EAE4D3] bg-white px-3.5 py-2 text-xs font-semibold text-ink hover:border-[#0B4F44]/40 dark:border-[#233B34] dark:bg-[#0B1411] dark:text-dark-ink"
                  >
                    <RotateCcw size={13} />
                    <span>{t.voiceAgent.replay}</span>
                  </button>
                  <button
                    type="button"
                    onClick={speakDialogue}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#0B4F44] px-3.5 py-2 text-xs font-semibold text-white dark:bg-[#14B89A] dark:text-[#0D1815]"
                  >
                    <Volume2 size={13} />
                    <span>{speaking ? t.voiceAgent.speaking : t.voiceAgent.listen}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Right Transcript & Live Slot Resolution */}
            <div className="lg:col-span-7 space-y-5">
              <p className="text-xs font-semibold uppercase tracking-widest text-[#0B4F44] dark:text-[#14B89A]">
                {t.voiceAgent.eyebrow}
              </p>
              <h2 className={clsx('font-display text-3xl font-bold text-ink dark:text-dark-ink sm:text-4xl', lang !== 'en' && 'font-indic leading-[1.25]')}>
                {t.voiceAgent.title}
              </h2>
              <p className="text-sm text-ink/80 dark:text-dark-ink/85 sm:text-base">{t.voiceAgent.subtitle}</p>

              <div className="space-y-2.5 rounded-[24px] border border-[#EAE4D3] bg-white/95 p-5 shadow-card dark:border-[#233B34] dark:bg-[#142420]">
                {t.voiceAgent.lines.slice(0, visibleLines).map((line, i) => (
                  <motion.div
                    key={i}
                    initial={reduced ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={clsx(
                      'max-w-lg rounded-2xl px-4 py-2.5 text-sm',
                      line.who === 'patient'
                        ? 'bg-[#FBF9F1] text-ink dark:bg-[#0B1411] dark:text-dark-ink'
                        : 'ml-auto bg-[#0B4F44] text-white dark:bg-[#14B89A] dark:text-[#0D1815]',
                    )}
                  >
                    {line.text}
                  </motion.div>
                ))}

                {/* Resolved Slot Chips */}
                <div className="mt-4 flex flex-wrap gap-2 border-t border-[#EAE4D3]/80 pt-4 dark:border-[#233B34]">
                  {Object.entries(t.voiceAgent.slots).map(([key, val], idx) => (
                    <span
                      key={key}
                      className={clsx(
                        'inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                        visibleLines >= (idx >= 3 ? 4 : 3)
                          ? 'border-[#16A34A]/40 bg-[#DCFCE7] text-[#14532D] dark:border-[#14B89A]/40 dark:bg-[#14B89A]/20 dark:text-[#5FD4C0]'
                          : 'border-[#EAE4D3] bg-cream text-ink/60 dark:border-[#233B34] dark:bg-[#0B1411]',
                      )}
                    >
                      <CheckCircle2 size={12} />
                      <span className="capitalize">{key}:</span> {val}
                    </span>
                  ))}
                </div>

                {visibleLines >= 4 && (
                  <div className="mt-3 rounded-xl border border-[#14B89A]/35 bg-[#E6F5F2] px-3.5 py-2.5 text-xs font-semibold text-[#0B4F44] dark:border-[#14B89A]/30 dark:bg-[#0B4F44]/40 dark:text-[#5FD4C0]">
                    {t.voiceAgent.whatsappNote}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* S4: BOOKED IS NOT PRESENT */}
      <section className="py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
          <div className="rounded-[28px] border border-[#EAE4D3] bg-white p-6 shadow-card dark:border-[#233B34] dark:bg-[#142420] sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-[#0B4F44] dark:text-[#14B89A]">
                  {t.appointment.eyebrow}
                </p>
                <h2 className={clsx('mt-1 font-display text-2xl font-bold text-ink dark:text-dark-ink sm:text-3xl', lang !== 'en' && 'font-indic leading-[1.25]')}>
                  {t.appointment.title}
                </h2>
              </div>
              <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
                {t.appointment.statusChip}
              </span>
            </div>

            <p className="mt-2 text-sm text-ink/80 dark:text-dark-ink/85">{t.appointment.subtitle}</p>
            <p className="mt-4 text-xs font-semibold text-[#0B4F44] dark:text-[#5FD4C0]">{t.appointment.tapPrompt}</p>

            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {t.appointment.tickets.map((tk) => {
                const isSelected = selectedTicket === tk.id;
                return (
                  <button
                    key={tk.id}
                    type="button"
                    onClick={() => setSelectedTicket(tk.id)}
                    className={clsx(
                      'rounded-2xl border p-4 text-left transition-all',
                      isSelected
                        ? 'border-[#14B89A] bg-[#E6F5F2] ring-2 ring-[#14B89A]/35 dark:bg-[#0B4F44]/40'
                        : 'border-[#EAE4D3] bg-[#FBF9F1] hover:border-[#0B4F44]/35 dark:border-[#233B34] dark:bg-[#0B1411]',
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className={clsx('h-3 w-3 rounded-full', isSelected ? 'bg-[#14B89A]' : 'bg-ink/35')} />
                      <span className="text-[11px] font-mono font-bold uppercase text-ink/80 dark:text-dark-ink/80">
                        {isSelected ? t.appointment.checkedInLabel : t.appointment.expiredLabel}
                      </span>
                    </div>
                    <p className="mt-2 font-semibold text-sm text-ink dark:text-dark-ink">{tk.label}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* S5: TURN TRACKER LIQUID TUMBLER + EMERGENCY CORAL OVERTAKE */}
      <section ref={trackerRef} id="tracker" className="py-20 sm:py-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#0B4F44] dark:text-[#14B89A]">
              {t.tracker.eyebrow}
            </p>
            <h2 className={clsx('mt-2 font-display text-3xl font-bold text-ink dark:text-dark-ink sm:text-4xl', lang !== 'en' && 'font-indic leading-[1.25]')}>
              {t.tracker.title}
            </h2>
            <p className="mt-2 text-sm text-ink/80 dark:text-dark-ink/85 sm:text-base">{t.tracker.subtitle}</p>
          </div>

          <div className="mt-10 grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
            {/* Phone /t/:code card */}
            <div className="rounded-[26px] border border-[#EAE4D3] bg-white p-5 shadow-card dark:border-[#233B34] dark:bg-[#142420] lg:col-span-4">
              <div className="flex items-center justify-between border-b border-[#EAE4D3]/80 pb-3 dark:border-[#233B34]">
                <span className="font-mono text-xs font-bold text-[#0B4F44] dark:text-[#5FD4C0]">OP 19 · /t/K8M2P4Q9</span>
                <span className="rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-[11px] font-semibold text-[#14532D] dark:bg-[#14B89A]/20 dark:text-[#5FD4C0]">Live P50/P80</span>
              </div>
              <p className="mt-4 text-xs text-ink/70 dark:text-dark-ink/75">{t.tracker.windowPrefix}</p>
              <p className="mt-1 font-display text-xl font-bold text-ink dark:text-dark-ink">
                {emergencyActive ? t.tracker.shiftedWindow : t.tracker.normalWindow}
              </p>
              {steppedOut && (
                <p className="mt-2 rounded-xl bg-amber-100 px-3 py-2 text-xs font-semibold text-amber-900 dark:bg-amber-900/40 dark:text-amber-200">
                  {t.tracker.steppedOutActive}
                </p>
              )}
              <button
                type="button"
                onClick={() => setSteppedOut((s) => !s)}
                className="mt-4 w-full rounded-full border border-[#0B4F44]/30 bg-[#FBF9F1] py-2.5 text-xs font-semibold text-[#0B4F44] hover:border-[#0B4F44] dark:border-[#233B34] dark:bg-[#0B1411] dark:text-[#5FD4C0]"
              >
                {t.tracker.stepOutBtn}
              </button>
            </div>

            {/* Volumetric 3D-Styled Crystal Glass Tumbler with Liquid Wave Meniscus */}
            <div className="flex flex-col items-center justify-center lg:col-span-4">
              <div className="relative h-64 w-48 drop-shadow-xl">
                <svg viewBox="0 0 180 240" className="h-full w-full" aria-hidden="true">
                  <defs>
                    <linearGradient id="glassBody" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="rgba(255,255,255,0.65)" />
                      <stop offset="25%" stopColor="rgba(255,255,255,0.18)" />
                      <stop offset="80%" stopColor="rgba(255,255,255,0.28)" />
                      <stop offset="100%" stopColor="rgba(255,255,255,0.62)" />
                    </linearGradient>
                    <linearGradient id="mintLiquid" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={emergencyActive ? '#FB923C' : '#2DD4BF'} />
                      <stop offset="100%" stopColor={emergencyActive ? '#B91C1C' : '#0B4F44'} />
                    </linearGradient>
                    <clipPath id="tumblerClip">
                      <path d="M24 28 L156 28 L142 214 Q140 226 126 226 L54 226 Q40 226 38 214 Z" />
                    </clipPath>
                  </defs>
                  {/* Liquid Fill clipped cleanly inside flared glass vessel */}
                  <g clipPath="url(#tumblerClip)">
                    <rect
                      x="20"
                      y={steppedOut ? 142 : emergencyActive ? 92 : 58}
                      width="140"
                      height="180"
                      fill="url(#mintLiquid)"
                      style={{ transition: 'y 600ms cubic-bezier(0.22, 1, 0.36, 1)' }}
                    />
                    <ellipse
                      cx="90"
                      cy={steppedOut ? 142 : emergencyActive ? 92 : 58}
                      rx="65"
                      ry="8"
                      fill={emergencyActive ? '#FDBA74' : '#5FD4C0'}
                      opacity="0.85"
                      style={{ transition: 'cy 600ms cubic-bezier(0.22, 1, 0.36, 1)' }}
                    />
                  </g>
                  {/* Outer Glass Vessel + Steel Rim */}
                  <path d="M24 28 L156 28 L142 214 Q140 226 126 226 L54 226 Q40 226 38 214 Z" fill="url(#glassBody)" stroke="rgba(11,79,68,0.28)" strokeWidth="2.5" />
                  <ellipse cx="90" cy="28" rx="66" ry="9" fill="rgba(255,255,255,0.35)" stroke="#94A3B8" strokeWidth="3" />
                  {/* Vertical specular reflection streak */}
                  <path d="M40 46 L50 206" stroke="rgba(255,255,255,0.65)" strokeWidth="5" strokeLinecap="round" />
                </svg>
                <span className="pointer-events-none absolute inset-x-0 bottom-8 text-center font-mono text-xs font-bold text-white drop-shadow">
                  {steppedOut ? '+3 deferred' : emergencyActive ? 'P1 Ahead' : 'Turn soon'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setEmergencyActive((e) => !e)}
                className={clsx(
                  'mt-3 rounded-full border px-4 py-1.5 text-xs font-semibold transition-colors',
                  emergencyActive
                    ? 'border-[#B91C1C] bg-[#B91C1C] text-white'
                    : 'border-[#EAE4D3] bg-white text-ink hover:border-[#B91C1C]/50 dark:border-[#233B34] dark:bg-[#142420] dark:text-dark-ink',
                )}
              >
                {emergencyActive ? 'Reset Priority View' : 'Simulate P1 Coral Overtake'}
              </button>
            </div>

            {/* Lobby TV Zero-PII Mock Board */}
            <div className="rounded-[26px] border border-[#233B34] bg-[#0D1815] p-5 text-[#E8E2C4] shadow-xl lg:col-span-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5FD4C0]">{t.tracker.queueTvLabel}</p>
              {emergencyActive && (
                <div className="mt-2 rounded-xl border border-[#F87171]/40 bg-[#DC2626]/20 px-3 py-2 text-xs font-semibold text-[#FECACA]">
                  {t.tracker.emergencyBanner}
                </div>
              )}
              <div className="mt-4 space-y-2 font-mono text-sm">
                <div className={clsx('flex items-center justify-between rounded-xl px-3 py-2', emergencyActive ? 'bg-[#DC2626]/25 border border-[#F87171]/60' : 'bg-[#142420]')}>
                  <span>{emergencyActive ? 'OP 24 · Room 2' : 'OP 17 · Room 2'}</span>
                  <span className="rounded-full bg-[#B91C1C] px-2 py-0.5 text-[10px] font-bold text-white">P1</span>
                </div>
                <div className="flex items-center justify-between rounded-xl bg-[#142420] px-3 py-2">
                  <span>OP 18 · Next</span>
                  <span className="text-xs text-[#5FD4C0]">P3</span>
                </div>
                <div className="flex items-center justify-between rounded-xl bg-[#142420] px-3 py-2 opacity-85">
                  <span>OP 19 · {steppedOut ? 'Stepped Out' : 'Waiting'}</span>
                  <span className="text-xs text-amber-300">P3</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* S6: MEDICINE THAT EXPLAINS ITSELF (DAWA SAATHI) */}
      <section id="medicine" className="py-20 sm:py-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
          <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-12">
            {/* Left Art & Slot Bag Selector */}
            <div className="lg:col-span-6 space-y-5">
              <p className="text-xs font-semibold uppercase tracking-widest text-[#0B4F44] dark:text-[#14B89A]">
                {t.medicine.eyebrow}
              </p>
              <h2 className={clsx('font-display text-3xl font-bold text-ink dark:text-dark-ink sm:text-4xl', lang !== 'en' && 'font-indic leading-[1.25]')}>
                {t.medicine.title}
              </h2>
              <p className="text-sm text-ink/80 dark:text-dark-ink/85 sm:text-base">{t.medicine.subtitle}</p>

              <div className="overflow-hidden rounded-[26px] border border-[#EAE4D3] bg-white p-2 shadow-card dark:border-[#233B34] dark:bg-[#142420]">
                <img
                  src="/landing/landing-slot-bags-1024.webp"
                  srcSet="/landing/landing-slot-bags-640.webp 640w, /landing/landing-slot-bags-1024.webp 1024w, /landing/landing-slot-bags-1536.webp 1536w"
                  sizes="(max-width: 1024px) 100vw, 50vw"
                  width={1248}
                  height={832}
                  loading="lazy"
                  decoding="async"
                  alt="Four color-coded frosted translucent dose zip bags for Morning, Noon, Night, and SOS"
                  className="aspect-[3/2] w-full rounded-[20px] object-cover dark:brightness-90"
                />
              </div>
            </div>

            {/* Right Interactive Bag Unzip Cards + Tablet Shape Matcher */}
            <div className="lg:col-span-6 space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {t.medicine.slots.map((slot) => {
                  const open = activeSlot === slot.key;
                  const Icon = slot.key === 'morning' ? Sun : slot.key === 'afternoon' ? CloudSun : slot.key === 'night' ? Moon : HelpCircle;
                  return (
                    <button
                      key={slot.key}
                      type="button"
                      onClick={() => setActiveSlot(slot.key)}
                      className={clsx(
                        'rounded-2xl border p-4 text-left transition-all',
                        slot.colorClass,
                        open && 'ring-2 ring-[#0B4F44] dark:ring-[#14B89A]',
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-sm font-bold text-ink dark:text-dark-ink">
                          <Icon size={16} />
                          {slot.title}
                        </span>
                        <span className="text-[11px] font-semibold text-ink/70 dark:text-dark-ink/75">{open ? 'Open bag' : 'Tap'}</span>
                      </div>
                      <p className="mt-1 text-xs text-ink/75 dark:text-dark-ink/75">{slot.subtitle}</p>
                      <p className="mt-2 font-semibold text-xs text-ink dark:text-dark-ink">{slot.pills}</p>
                    </button>
                  );
                })}
              </div>

              {/* Interactive "Which tablet is this?" matcher */}
              <div className="rounded-[24px] border border-[#EAE4D3] bg-white p-5 shadow-card dark:border-[#233B34] dark:bg-[#142420]">
                <h3 className="font-display text-lg font-bold text-ink dark:text-dark-ink">{t.medicine.matcherTitle}</h3>
                <p className="mt-1 text-xs text-ink/75 dark:text-dark-ink/80">{t.medicine.matcherSubtitle}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {t.medicine.shapes.map((sh) => (
                    <button
                      key={sh.id}
                      type="button"
                      onClick={() => {
                        setSelectedShape(sh.id);
                        setActiveSlot(sh.bag as typeof activeSlot);
                      }}
                      className={clsx(
                        'rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all',
                        selectedShape === sh.id
                          ? 'border-[#0B4F44] bg-[#0B4F44] text-white dark:bg-[#14B89A] dark:text-[#0D1815]'
                          : 'border-[#EAE4D3] bg-[#FBF9F1] text-ink dark:border-[#233B34] dark:bg-[#0B1411] dark:text-dark-ink',
                      )}
                    >
                      {sh.label}
                    </button>
                  ))}
                </div>
                {matchedShape && (
                  <p className="mt-3 text-xs font-semibold text-[#0B4F44] dark:text-[#5FD4C0]">
                    Matches: <span className="uppercase">{matchedShape.bag}</span> slot pouch
                  </p>
                )}

                <div className="mt-4 border-t border-[#EAE4D3]/80 pt-3 dark:border-[#233B34]">
                  <button
                    type="button"
                    onClick={() => setSwappedBagAlert((a) => !a)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B91C1C] hover:underline dark:text-[#FCA5A5]"
                  >
                    <ShieldAlert size={14} />
                    <span>{t.medicine.swappedTrigger}</span>
                  </button>
                  {swappedBagAlert && (
                    <div className="mt-2 flex items-start gap-2 rounded-xl border border-[#DC2626]/40 bg-[#FEE2E2] p-3 text-xs font-semibold text-[#7F1D1D] dark:bg-[#7F1D1D]/35 dark:text-[#FECACA]">
                      <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                      <span>{t.medicine.swappedWarning}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

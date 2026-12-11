import { useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import {
  normalizePriorityLevel,
  type Language,
  type PublicTrackerResponse,
} from '@vaidyavani/shared';
import { getPublicTracker, rejoinTracker, stepOutTracker } from '../lib/api-actions';
import { Button } from '../components/Button';
import { Badge, getPriorityBadgeInfo } from '../components/Badge';
import {
  Phone,
  Clock,
  Footprints,
  CheckCircle2,
  HelpCircle,
  AlertTriangle,
  ExternalLink,
  Type,
  X,
  ArrowRight,
  Stethoscope,
} from 'lucide-react';

const COPY: Record<Language, {
  title: string;
  aheadLabel: (n: number) => string;
  windowLabel: string;
  cabinLabel: string;
  stepOutBtn: string;
  imBackBtn: string;
  callHospital: string;
  howOrder: string;
  noShowTitle: string;
  noShowBody: string;
  delayPrefix: string;
  careCardBtn: string;
  steppedOutBanner: string;
  codePrompt: string;
}> = {
  en: {
    title: 'Live Turn Tracker',
    aheadLabel: (n) => (n === 0 ? 'You are next!' : n === 1 ? '1 patient ahead' : `${n} patients ahead`),
    windowLabel: 'Expected turn window',
    cabinLabel: 'Consultation Cabin',
    stepOutBtn: "I'm stepping out for 20 min",
    imBackBtn: "I'm back / I'm here",
    callHospital: 'Call hospital reception',
    howOrder: 'How we decide order',
    noShowTitle: 'Turn missed at cabin',
    noShowBody: 'Your token was called and marked absent. Speak with reception or the floor marshal to rejoin the queue.',
    delayPrefix: 'Schedule update:',
    careCardBtn: 'Open Digital Care Card',
    steppedOutBanner: 'Stepped out mode active — your turn is held safely until',
    codePrompt: 'Enter your 8-character slip code (e.g. from SMS or printed token slip)',
  },
  hi: {
    title: 'लाइव नंबर ट्रैकर',
    aheadLabel: (n) => (n === 0 ? 'अब आपकी बारी है!' : `आपसे पहले ${n} मरीज़`),
    windowLabel: 'अनुमानित समय',
    cabinLabel: 'डॉक्टर कक्ष',
    stepOutBtn: 'मैं 20 मिनट के लिए बाहर जा रहा हूँ',
    imBackBtn: 'मैं वापस आ गया / यहाँ हूँ',
    callHospital: 'अस्पताल रिसेप्शन को कॉल करें',
    howOrder: 'क्रम कैसे तय होता है',
    noShowTitle: 'बारी चूक गई',
    noShowBody: 'आपका नंबर बुलाया गया था। कृपया फिर से कतार में जुड़ने के लिए रिसेप्शन या मार्शल से मिलें।',
    delayPrefix: 'समय अपडेट:',
    careCardBtn: 'डिजिटल केयर कार्ड खोलें',
    steppedOutBanner: 'बाहर जाने का समय सक्रिय — आपकी बारी सुरक्षित है:',
    codePrompt: 'अपना 8-अक्षर का ट्रैकर कोड दर्ज करें',
  },
  te: {
    title: 'లైవ్ టర్న్ ట్రాకర్',
    aheadLabel: (n) => (n === 0 ? 'తర్వాత మీ వంతు!' : `మీ ముందు ${n} మంది ఉన్నారు`),
    windowLabel: 'అంచనా సమయం',
    cabinLabel: 'డాక్టర్ గది',
    stepOutBtn: 'నేను 20 నిమిషాలు బయటకు వెళ్తున్నాను',
    imBackBtn: 'నేను తిరిగి వచ్చాను / ఇక్కడే ఉన్నాను',
    callHospital: 'ఆసుపత్రి రిసెప్షన్‌కు కాల్ చేయండి',
    howOrder: 'వరుస క్రమం ఎలా నిర్ణయిస్తాం',
    noShowTitle: 'మీ వంతు మిస్ అయింది',
    noShowBody: 'మీ నంబర్ పిలవబడింది. దయచేసి రిసెప్షన్ లేదా ఫ్లోర్ మార్షల్‌ను కలవండి.',
    delayPrefix: 'సమయం అప్‌డేట్:',
    careCardBtn: 'డిజిటల్ కేర్ కార్డ్ తెరవండి',
    steppedOutBanner: 'బయటకు వెళ్లిన మోడ్ యాక్టివ్ — మీ వంతు సురక్షితంగా ఉంది:',
    codePrompt: 'మీ 8-అక్షరాల ట్రాకర్ కోడ్ నమోదు చేయండి',
  },
};

function fmtIstTime(iso?: string): string {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return '—';
  }
}

export function TrackerPage() {
  const { code: routeCode } = useParams<{ code?: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [manualCode, setManualCode] = useState('');
  const [lang, setLang] = useState<Language>('en');
  const [largeText, setLargeText] = useState(false);
  const [explainerOpen, setExplainerOpen] = useState(false);
  const [actionMsg, setActionMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const normalizedCode = (routeCode || '').trim().toUpperCase().replace(/[\s-]/g, '');

  const trackerQ = useQuery({
    queryKey: ['public-tracker', normalizedCode],
    queryFn: () => getPublicTracker(normalizedCode) as Promise<PublicTrackerResponse>,
    enabled: normalizedCode.length >= 6,
    refetchInterval: 8000,
    retry: 1,
  });

  useEffect(() => {
    if (!normalizedCode || normalizedCode.length < 6) return;
    const socket = io(import.meta.env.VITE_SOCKET_URL || '/', {
      transports: ['websocket', 'polling'],
      auth: { trackerCode: normalizedCode },
    });
    socket.on('tracker:update', () => {
      queryClient.invalidateQueries({ queryKey: ['public-tracker', normalizedCode] });
    });
    return () => {
      socket.disconnect();
    };
  }, [normalizedCode, queryClient]);

  const stepOutMut = useMutation({
    mutationFn: () => stepOutTracker(normalizedCode, 20),
    onSuccess: (res) => {
      queryClient.setQueryData(['public-tracker', normalizedCode], res);
      setActionMsg({ kind: 'ok', text: 'Your turn is held safely for up to 20 minutes. Tap "I\'m back" when you return.' });
    },
    onError: (err: any) => setActionMsg({ kind: 'err', text: err.message || 'Unable to hold turn.' }),
  });

  const rejoinMut = useMutation({
    mutationFn: () => rejoinTracker(normalizedCode),
    onSuccess: (res) => {
      queryClient.setQueryData(['public-tracker', normalizedCode], res);
      setActionMsg({ kind: 'ok', text: 'Welcome back! You are active in the waiting queue again.' });
    },
    onError: (err: any) => setActionMsg({ kind: 'err', text: err.message || 'Unable to resume.' }),
  });

  const data = trackerQ.data;
  const t = COPY[lang];

  const fillPct = useMemo(() => {
    if (!data) return 15;
    if (data.state === 'WITH_DOCTOR' || data.state === 'COMPLETED') return 100;
    if (data.state === 'LAB_PENDING' || data.state === 'DOCTOR_REVIEW' || data.state === 'PHARMACY' || data.state === 'BILLING') return 85;
    return Math.max(12, Math.min(96, Math.round(100 - data.positionAhead * 11)));
  }, [data]);

  if (!normalizedCode) {
    return (
      <div className="min-h-screen bg-cream dark:bg-dark-bg text-ink dark:text-dark-ink flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white dark:bg-dark-card border border-border dark:border-dark-border rounded-2xl p-6 shadow-md space-y-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-primary dark:text-dark-primary">VaidyaVani OPD</span>
            <div className="flex gap-1">
              {(['en', 'hi', 'te'] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => setLang(l)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                    lang === l ? 'bg-primary text-white border-primary' : 'border-border dark:border-dark-border text-ink/75 dark:text-dark-ink/75'
                  }`}
                >
                  {l.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          <h1 className="font-display text-2xl font-bold">{t.title}</h1>
          <p className="text-sm text-ink/75 dark:text-dark-ink/75">{t.codePrompt}</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const cleaned = manualCode.trim().toUpperCase().replace(/[\s-]/g, '');
              if (cleaned) navigate(`/t/${cleaned}`);
            }}
            className="space-y-3"
          >
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value.toUpperCase())}
              placeholder="e.g. 9K4P7M2Q"
              maxLength={12}
              aria-label="Turn tracker code"
              className="w-full px-4 py-3 rounded-xl border border-border dark:border-dark-border bg-cream/60 dark:bg-dark-bg font-mono text-lg tracking-widest uppercase text-center"
            />
            <Button type="submit" fullWidth size="lg" icon={<ArrowRight size={18} />}>
              Check Live Turn
            </Button>
          </form>
        </div>
      </div>
    );
  }

  const prio = data ? getPriorityBadgeInfo(undefined, normalizePriorityLevel(data.priorityLevel)) : null;
  const canStepOut = Boolean(data && (data.state === 'REGISTERED' || data.state === 'TRIAGED'));
  const waveY = Math.round(88 - (fillPct / 100) * 68);

  return (
    <div className={`min-h-screen bg-cream dark:bg-dark-bg text-ink dark:text-dark-ink py-5 px-4 ${largeText ? 'text-lg' : ''}`}>
      <div className="max-w-lg mx-auto space-y-4">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-dark-card border border-border dark:border-dark-border rounded-2xl px-4 py-3">
          <div>
            <p className="text-xs font-semibold text-primary dark:text-dark-primary">
              {data?.hospitalName || 'VaidyaVani OPD'}
            </p>
            <h1 className="font-display text-base font-bold">{t.title}</h1>
          </div>
          <div className="flex items-center gap-1.5">
            {(['en', 'hi', 'te'] as const).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setLang(l)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border min-h-[36px] ${
                  lang === l
                    ? 'bg-primary text-white border-primary dark:bg-dark-primary dark:text-dark-bg'
                    : 'border-border dark:border-dark-border text-ink/75 dark:text-dark-ink/75'
                }`}
              >
                {l.toUpperCase()}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setLargeText((v) => !v)}
              aria-pressed={largeText}
              aria-label="A+ (Toggle large text)"
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border min-h-[36px] inline-flex items-center gap-1 ${
                largeText
                  ? 'bg-ink text-white border-ink dark:bg-dark-ink dark:text-dark-bg'
                  : 'border-border dark:border-dark-border text-ink/75 dark:text-dark-ink/75'
              }`}
            >
              <Type size={14} aria-hidden="true" /> A+
            </button>
          </div>
        </header>

        <main className="space-y-4">
        {trackerQ.isLoading && (
          <div className="bg-white dark:bg-dark-card rounded-2xl border border-border dark:border-dark-border p-8 text-center">
            <p className="text-sm text-ink/75 dark:text-dark-ink/75">Checking your queue status…</p>
          </div>
        )}

        {trackerQ.isError && (
          <div className="bg-white dark:bg-dark-card rounded-2xl border border-danger/40 p-6 text-center space-y-3">
            <AlertTriangle size={28} className="text-danger mx-auto" />
            <p className="font-semibold text-danger-dark dark:text-red-300">
              {(trackerQ.error as Error)?.message || 'Tracker code unavailable or expired.'}
            </p>
            <Button variant="secondary" onClick={() => navigate('/t')}>Try another code</Button>
          </div>
        )}

        {data && (
          <>
            {/* Hero Turn Card + Liquid Fill Vessel */}
            <section className="bg-white dark:bg-dark-card border border-border dark:border-dark-border rounded-2xl p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`font-mono font-bold text-primary dark:text-dark-primary ${largeText ? 'text-4xl' : 'text-3xl'}`}>
                      {data.shortToken}
                    </span>
                    {prio && <Badge variant={prio.variant}>{prio.label}</Badge>}
                  </div>
                  <p className="text-xs font-mono text-ink/75 dark:text-dark-ink/75">
                    Code: {data.trackerCode} · Initials: {data.initials}
                  </p>
                  <p className={`font-semibold ${largeText ? 'text-xl' : 'text-base'}`}>
                    {data.state === 'WITH_DOCTOR'
                      ? `Now called to ${data.roomNumber || 'Doctor Cabin'}`
                      : data.state === 'NO_SHOW'
                        ? t.noShowTitle
                        : t.aheadLabel(data.positionAhead)}
                  </p>
                </div>

                {/* Accessible Liquid Fill Progress Glass SVG + Numeric Percentage */}
                <div className="shrink-0 flex flex-col items-center">
                  <svg width="68" height="86" viewBox="0 0 80 100" aria-label={`Queue readiness ${fillPct}%`} className="drop-shadow-sm">
                    <defs>
                      <clipPath id="tracker-vessel-clip">
                        <rect x="8" y="8" width="64" height="84" rx="16" />
                      </clipPath>
                    </defs>
                    <rect x="8" y="8" width="64" height="84" rx="16" fill="currentColor" className="text-primary/10 dark:text-dark-primary/15" />
                    <g clipPath="url(#tracker-vessel-clip)">
                      <path
                        d={`M 0 ${waveY} Q 20 ${waveY - 6} 40 ${waveY} T 80 ${waveY} L 80 100 L 0 100 Z`}
                        className="fill-primary/80 dark:fill-dark-primary/80 transition-all duration-700"
                      />
                    </g>
                    <rect x="8" y="8" width="64" height="84" rx="16" fill="none" stroke="currentColor" strokeWidth="2.5" className="text-primary dark:text-dark-primary" />
                  </svg>
                  <span className="text-xs font-mono font-bold text-ink/75 dark:text-dark-ink/75 mt-1">{fillPct}%</span>
                </div>
              </div>

              {/* Cabin + Window Grid */}
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-border/60 dark:border-dark-border/60">
                <div className="rounded-xl bg-cream/70 dark:bg-dark-bg p-3">
                  <p className="text-xs text-ink/75 dark:text-dark-ink/75 flex items-center gap-1">
                    <Stethoscope size={13} /> {t.cabinLabel}
                  </p>
                  <p className="font-semibold mt-0.5">{data.roomNumber || 'OPD Cabin'}</p>
                  {data.assignedDoctorName && (
                    <p className="text-xs text-ink/75 dark:text-dark-ink/75">{data.assignedDoctorName}</p>
                  )}
                </div>

                <div className="rounded-xl bg-cream/70 dark:bg-dark-bg p-3">
                  <p className="text-xs text-ink/75 dark:text-dark-ink/75 flex items-center gap-1">
                    <Clock size={13} /> {t.windowLabel}
                  </p>
                  <p className="font-semibold mt-0.5 tabular-nums">
                    {fmtIstTime(data.windowStartIso)} – {fmtIstTime(data.windowEndIso)}
                  </p>
                  <p className="text-xs text-ink/75 dark:text-dark-ink/75">
                    {data.p50Minutes}–{data.p80Minutes} min · {data.confidenceReason}
                  </p>
                </div>
              </div>

              {/* Delay or Stepped Out or NO_SHOW notices */}
              {(data.lastDelayReason || data.runningLateMinutes >= 5) && (
                <div className="rounded-xl border border-amber/50 bg-amber/15 px-3.5 py-2.5 text-sm">
                  <p className="font-semibold text-amber-900 dark:text-amber-200">
                    {t.delayPrefix} {data.lastDelayReason || `Doctor running ~${data.runningLateMinutes}m behind schedule`}
                  </p>
                </div>
              )}

              {data.steppedOut.active && (
                <div className="rounded-xl border border-primary/40 bg-primary/10 px-3.5 py-3 text-sm space-y-2">
                  <p className="font-semibold text-primary dark:text-dark-primary">
                    {t.steppedOutBanner} {fmtIstTime(data.steppedOut.untilAt)}.
                  </p>
                  <Button
                    type="button"
                    fullWidth
                    size="md"
                    loading={rejoinMut.isPending}
                    onClick={() => rejoinMut.mutate()}
                    icon={<CheckCircle2 size={16} />}
                  >
                    {t.imBackBtn}
                  </Button>
                </div>
              )}

              {data.state === 'NO_SHOW' && (
                <div className="rounded-xl border border-danger/50 bg-danger/10 px-3.5 py-3 text-sm space-y-1">
                  <p className="font-bold text-danger-dark dark:text-red-300">{t.noShowTitle}</p>
                  <p className="text-ink/80 dark:text-dark-ink/80">{t.noShowBody}</p>
                </div>
              )}

              {actionMsg && (
                <div
                  role="status"
                  className={`rounded-xl px-3.5 py-2.5 text-xs font-medium ${
                    actionMsg.kind === 'ok'
                      ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900/30 dark:text-emerald-200'
                      : 'bg-danger-light text-danger-dark dark:bg-danger/20 dark:text-red-300'
                  }`}
                >
                  {actionMsg.text}
                </div>
              )}
            </section>

            {/* Patient Actions */}
            <section className="flex flex-col sm:flex-row gap-2.5">
              {canStepOut && !data.steppedOut.active && (
                <Button
                  type="button"
                  variant="secondary"
                  fullWidth
                  disabled={data.steppedOut.deferralsUsed >= data.steppedOut.maxDeferrals}
                  loading={stepOutMut.isPending}
                  onClick={() => stepOutMut.mutate()}
                  icon={<Footprints size={16} />}
                >
                  {t.stepOutBtn} ({data.steppedOut.deferralsUsed}/{data.steppedOut.maxDeferrals})
                </Button>
              )}

              {data.hospitalPhone && (
                <a
                  href={`tel:${data.hospitalPhone.replace(/[^+\d]/g, '')}`}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-card text-sm font-semibold hover:border-primary/40 min-h-[44px] w-full"
                >
                  <Phone size={15} /> {t.callHospital}
                </a>
              )}
            </section>

            {data.careCardUrl && (
              <a
                href={data.careCardUrl}
                className="flex items-center justify-between px-4 py-3 rounded-2xl bg-white dark:bg-dark-card border border-border dark:border-dark-border text-sm font-semibold hover:border-primary/40"
              >
                <span>{t.careCardBtn}</span>
                <ExternalLink size={15} className="text-primary dark:text-dark-primary" />
              </a>
            )}

            {/* Single-line Journey Bar */}
            <section className="bg-white dark:bg-dark-card border border-border dark:border-dark-border rounded-2xl p-4">
              <div
                tabIndex={0}
                role="region"
                aria-label="Visit journey steps"
                className="flex items-center justify-between gap-1 overflow-x-auto pb-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded-lg"
              >
                {data.journeySteps.map((step, i) => (
                  <div key={step.key} className="flex items-center shrink-0">
                    <div className="flex flex-col items-center gap-1 px-1.5">
                      <span
                        className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center ${
                          step.status === 'done'
                            ? 'bg-emerald-600 text-white'
                            : step.status === 'current'
                              ? 'bg-primary text-white ring-2 ring-primary/30'
                              : 'bg-ink/10 dark:bg-dark-ink/15 text-ink/75 dark:text-dark-ink/75'
                        }`}
                      >
                        {step.status === 'done' ? '✓' : i + 1}
                      </span>
                      <span
                        className={`text-[10px] whitespace-nowrap ${
                          step.status === 'current'
                            ? 'font-bold text-primary dark:text-dark-primary'
                            : 'text-ink/75 dark:text-dark-ink/75'
                        }`}
                      >
                        {step.label}
                      </span>
                    </div>
                    {i < data.journeySteps.length - 1 && (
                      <div className={`w-3 h-0.5 mb-4 ${step.status === 'done' ? 'bg-emerald-500' : 'bg-border dark:bg-dark-border'}`} />
                    )}
                  </div>
                ))}
              </div>
            </section>

            {/* Last Notice & Fee Estimate */}
            {data.lastNotice && (
              <div className="bg-white dark:bg-dark-card border border-border dark:border-dark-border rounded-2xl p-4 text-xs space-y-1">
                <p className="font-semibold uppercase tracking-wide text-ink/75 dark:text-dark-ink/75">
                  Latest notice · {data.lastNotice.channel.toUpperCase()} · {fmtIstTime(data.lastNotice.sentAt)}
                </p>
                <p className="text-sm text-ink dark:text-dark-ink">{data.lastNotice.message}</p>
              </div>
            )}

            <div className="flex items-center justify-between text-xs text-ink/75 dark:text-dark-ink/75 px-1">
              <span>
                {data.feeEstimate
                  ? `Estimated OPD fee: ₹${data.feeEstimate.estimatedTotal}${data.feeEstimate.followUpWaived ? ' (Follow-up waiver)' : ''}`
                  : 'Refresh auto-enabled'}
              </span>
              <button
                type="button"
                onClick={() => setExplainerOpen(true)}
                className="inline-flex items-center gap-1 font-semibold text-primary dark:text-dark-primary hover:underline min-h-[36px]"
              >
                <HelpCircle size={13} /> {t.howOrder}
              </button>
            </div>
          </>
        )}
        </main>
      </div>

      {/* How We Decide Order Explainer Modal */}
      {explainerOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={t.howOrder}>
          <div className="max-w-md w-full bg-white dark:bg-dark-card border border-border dark:border-dark-border rounded-2xl p-5 space-y-3 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold">{t.howOrder}</h2>
              <button type="button" onClick={() => setExplainerOpen(false)} aria-label="Close" className="p-2 rounded-lg hover:bg-ink/5 dark:hover:bg-dark-ink/10">
                <X size={16} />
              </button>
            </div>
            <ul className="text-sm space-y-2 text-ink/85 dark:text-dark-ink/85 list-disc pl-5">
              <li><strong>Emergencies (P1) first:</strong> Critical vital signs (low oxygen, chest pain) are seen immediately to protect safety.</li>
              <li><strong>Urgency &amp; arrival fairness:</strong> Within each urgency level, longer wait times continuously gain priority points (+2 pts/min).</li>
              <li><strong>Extra care support:</strong> Children under 5, seniors 70+, pregnant patients, and those needing mobility help receive a modest care boost.</li>
              <li><strong>Anti-starvation lock:</strong> No routine patient can be passed more than 3 times without locking near the front.</li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

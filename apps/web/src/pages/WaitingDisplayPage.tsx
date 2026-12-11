import { useEffect, useRef, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { io } from 'socket.io-client';
import { motion } from 'framer-motion';
import { formatShortOpToken, type DisplayQueueResponse, type Language } from '@vaidyavani/shared';
import { getDisplayQueue } from '../lib/api-actions';
import { useAuthStore } from '../lib/auth-store';
import { Badge, getPriorityBadgeInfo } from '../components/Badge';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { QrCodeSvg } from '../components/QrCodeSvg';
import { GlassShatter } from '../motion';
import { Tv, Volume2, VolumeX, ArrowLeft, Radio, Clock, Shield, AlertTriangle, RefreshCw } from 'lucide-react';

const STATE_ROOM_LABEL: Record<string, Record<Language, string>> = {
  WITH_DOCTOR: { en: 'Doctor Cabin', hi: 'डॉक्टर कक्ष', te: 'డాక్టర్ గది' },
  DOCTOR_REVIEW: { en: 'Doctor Review', hi: 'डॉक्टर समीक्षा', te: 'డాక్టర్ సమీక్ష' },
  LAB_PENDING: { en: 'Lab Counter', hi: 'लैब काउंटर', te: 'ల్యాబ్ కౌంటర్' },
  PHARMACY: { en: 'Pharmacy Counter', hi: 'फार्मेसी काउंटर', te: 'ఫార్మసీ కౌంటర్' },
  TRIAGED: { en: 'Waiting for Doctor', hi: 'डॉक्टर की प्रतीक्षा', te: 'డాక్టర్ కోసం వేచి ఉన్నారు' },
  REGISTERED: { en: 'Triage Counter', hi: 'ट्राइएज काउंटर', te: 'ట్రయాజ్ కౌంటర్' },
  BILLING: { en: 'Billing Desk', hi: 'बिलिंग काउंटर', te: 'బిల్లింగ్ కౌంటర్' },
};

export function WaitingDisplayPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const urlToken = searchParams.get('token') || '';

  const [tokenInput, setTokenInput] = useState(urlToken || 'VV-DEMO-DISPLAY');
  const [activeToken, setActiveToken] = useState(urlToken);
  const [data, setData] = useState<DisplayQueueResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [voiceOn, setVoiceOn] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);
  const [language, setLanguage] = useState<Language>('en');
  const [nowClock, setNowClock] = useState(() => new Date().toLocaleTimeString());
  const announcedTokensRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const t = setInterval(() => setNowClock(new Date().toLocaleTimeString()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!autoRotate) return;
    const langs: Language[] = ['en', 'hi', 'te'];
    const t = setInterval(() => {
      setLanguage((prev) => langs[(langs.indexOf(prev) + 1) % langs.length]);
    }, 10_000);
    return () => clearInterval(t);
  }, [autoRotate]);

  const fetchQueue = async () => {
    try {
      const res = (await getDisplayQueue(activeToken || undefined)) as DisplayQueueResponse;
      setData(res);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Unable to connect to lobby display feed.');
    }
  };

  useEffect(() => {
    if (!user && !activeToken) return;
    fetchQueue();
    const poll = setInterval(fetchQueue, 8000);

    const socket = io(import.meta.env.VITE_SOCKET_URL || '/', {
      withCredentials: true,
      transports: ['websocket', 'polling'],
      ...(activeToken && !user ? { auth: { displayToken: activeToken } } : {}),
    });

    socket.on('queue:update', (payload: any) => {
      fetchQueue();
      if (voiceOn && typeof window !== 'undefined' && 'speechSynthesis' in window && payload?.toState) {
        const key = `${payload.visitId}:${payload.toState}`;
        if (!announcedTokensRef.current.has(key)) {
          announcedTokensRef.current.add(key);
          const room = STATE_ROOM_LABEL[payload.toState]?.[language] || payload.toState;
          const text =
            language === 'hi'
              ? `अगला रोगी कृपया ${room} पर आएं`
              : language === 'te'
                ? `తదుపరి రోగి దయచేసి ${room} వద్దకు రండి`
                : `Next patient please proceed to ${room}`;
          const utter = new SpeechSynthesisUtterance(text);
          utter.lang = language === 'hi' ? 'hi-IN' : language === 'te' ? 'te-IN' : 'en-IN';
          window.speechSynthesis.speak(utter);
        }
      }
    });

    socket.on('queue:delay', () => {
      fetchQueue();
    });

    return () => {
      clearInterval(poll);
      socket.disconnect();
    };
  }, [user, activeToken, voiceOn, language]);

  // Token entry gate if neither logged in nor display token provided
  if (!user && !activeToken) {
    return (
      <div className="dark min-h-screen bg-dark-bg text-dark-ink flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-card bg-dark-card border border-dark-border p-8 space-y-5 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-dark-primary/15 text-dark-primary flex items-center justify-center">
              <Tv size={22} />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold">Waiting Room TV Display</h1>
              <p className="text-xs text-dark-ink/70">DPDP-safe non-PII lobby token board</p>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!tokenInput.trim()) return;
              setActiveToken(tokenInput.trim());
              setSearchParams({ token: tokenInput.trim() });
            }}
            className="space-y-4"
          >
            <Input
              label="Clinic display token"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="e.g. VV-DEMO-DISPLAY"
              required
            />
            <Button type="submit" fullWidth size="lg">
              Connect lobby display
            </Button>
          </form>

          <p className="text-xs text-dark-ink/60 text-center">
            Demo hospital display token: <code className="font-mono text-dark-primary">VV-DEMO-DISPLAY</code>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="dark min-h-screen bg-dark-bg text-dark-ink flex flex-col">
      {/* Top TV Header */}
      <header className="px-6 py-4 border-b border-dark-border bg-dark-card/80 backdrop-blur-md flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-dark-primary/15 text-dark-primary flex items-center justify-center">
            <Tv size={22} />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-dark-primary">
              {data?.hospitalName || 'VaidyaVani OPD'}
            </h1>
            <p className="text-xs text-dark-ink/75 flex items-center gap-2">
              <span className="inline-flex items-center gap-1 text-emerald-300">
                <Radio size={11} className="animate-pulse" /> Live Queue
              </span>
              <span>·</span>
              <span className="inline-flex items-center gap-1">
                <Shield size={11} /> Privacy-safe (Tokens &amp; Initials only)
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <LanguageSwitcher value={language} onChange={setLanguage} />
          <Button
            type="button"
            size="sm"
            variant={autoRotate ? 'primary' : 'outline'}
            icon={<RefreshCw size={14} />}
            onClick={() => setAutoRotate((v) => !v)}
          >
            {autoRotate ? 'Auto-Rotate EN/HI/TE' : 'Auto Rotate Off'}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={voiceOn ? 'primary' : 'outline'}
            icon={voiceOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
            onClick={() => setVoiceOn((v) => !v)}
          >
            {voiceOn ? 'Voice Callouts On' : 'Voice Callouts Off'}
          </Button>
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-dark-bg border border-dark-border text-sm font-mono tabular-nums">
            <Clock size={14} className="text-dark-primary" />
            {nowClock}
          </div>
          {user && (
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-dark-ink/10 hover:bg-dark-ink/20 transition-colors"
            >
              <ArrowLeft size={14} /> Staff View
            </Link>
          )}
        </div>
      </header>

      {(data?.emergencyActive || (data?.runningLateBanners?.length || 0) > 0) && (
        <div className="px-6 pt-4 space-y-2">
          {data?.emergencyActive && (
            <div className="relative overflow-hidden rounded-xl border border-amber/40 bg-amber/15 px-4 py-2.5 text-sm font-medium text-amber-200 flex items-center gap-2">
              <GlassShatter triggerKey={data.emergencyBanner || 'p1-emergency'} tone="amber" />
              <AlertTriangle size={16} className="shrink-0" />
              <span>{data.emergencyBanner || 'Emergency priority case in progress — wait times adjusted respectfully.'}</span>
            </div>
          )}
          {(data?.runningLateBanners || []).map((b, i) => (
            <div key={i} className="rounded-xl border border-dark-primary/30 bg-dark-card px-4 py-2 text-xs text-dark-ink/90 flex items-center justify-between gap-2">
              <span>
                <strong className="text-dark-primary">{b.doctorName}{b.roomNumber ? ` (${b.roomNumber})` : ''}</strong> running ~{b.delayMinutes}m behind schedule
              </span>
              {b.reason && <span className="text-dark-ink/75">{b.reason}</span>}
            </div>
          ))}
        </div>
      )}

      {Array.isArray((data as any)?.doctorsAvailability) && (data as any).doctorsAvailability.length > 0 && (
        <div className="px-6 pt-3 flex flex-wrap gap-2">
          {(data as any).doctorsAvailability.map((d: any) => (
            <div
              key={d.doctorId}
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${
                d.availabilityStatus === 'AVAILABLE'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                  : d.availabilityStatus === 'ON_BREAK'
                    ? 'border-amber-400/40 bg-amber-400/15 text-amber-200'
                    : 'border-rose-400/40 bg-rose-500/15 text-rose-200'
              }`}
            >
              <span className="font-semibold">{d.doctorName}</span>
              <span className="opacity-75">({d.roomNumber || d.department || 'OPD'})</span>
              <span className="font-bold uppercase tracking-wide">{d.availabilityStatus}</span>
            </div>
          ))}
        </div>
      )}

      {error && (
        <div className="m-6 p-4 rounded-xl bg-danger/20 border border-danger/40 text-red-200 text-sm flex items-center justify-between">
          <span>{error}</span>
          <Button size="sm" variant="secondary" onClick={fetchQueue}>Retry</Button>
        </div>
      )}

      {/* Main Split Lobby Board */}
      <main className="flex-1 p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* NOW SERVING */}
        <section className="lg:col-span-7 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-2xl font-bold tracking-tight text-dark-primary">
              Now Serving
            </h2>
            <Badge variant="success">{data?.nowServing?.length || 0} active</Badge>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {(data?.nowServing || []).length === 0 ? (
              <div className="col-span-full rounded-card border border-dark-border bg-dark-card p-10 text-center text-dark-ink/60">
                No tokens currently in consultation or pharmacy.
              </div>
            ) : (
              (data?.nowServing || []).map((item) => {
                const prio = getPriorityBadgeInfo(item.priority, item.priorityLevel);
                const shortToken = item.shortToken || formatShortOpToken(item.opNumber, item.dailyToken);
                return (
                <motion.div
                  key={item.visitId}
                  layout
                  initial={{ opacity: 0, scale: 0.97 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="rounded-card border-2 border-dark-primary/40 bg-dark-card p-5 shadow-lg flex flex-col justify-between gap-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs uppercase tracking-wider text-dark-ink/75">Queue Token</p>
                      <p className="font-mono text-6xl xl:text-7xl leading-none font-bold text-dark-primary tracking-tight whitespace-nowrap mt-1">
                        {shortToken}
                      </p>
                      <p className="font-mono text-xs text-dark-ink/75 mt-1">{item.dailyToken}</p>
                    </div>
                    <Badge
                      className="shrink-0"
                      variant={prio.variant}
                      dot
                    >
                      {prio.label}
                    </Badge>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-dark-border/60 gap-2">
                    <div className="min-w-0">
                      <p className="text-lg font-semibold text-dark-ink">{item.initial}</p>
                      {(item.assignedDoctorName || item.roomNumber) && (
                        <p className="text-xs text-dark-ink/75">
                          {[item.assignedDoctorName, item.roomNumber].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <span className="inline-block px-3 py-1 rounded-xl bg-dark-primary/15 text-dark-primary text-xs font-bold">
                        {STATE_ROOM_LABEL[item.state]?.[language] || item.state}
                        {item.roomNumber ? ` · ${item.roomNumber}` : ''}
                      </span>
                    </div>
                  </div>
                </motion.div>
                );
              })
            )}
          </div>
        </section>

        {/* NEXT IN QUEUE */}
        <section className="lg:col-span-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-2xl font-bold tracking-tight text-amber">
              Next in Queue
            </h2>
            <Badge variant="warning">{data?.waiting?.length || 0} waiting</Badge>
          </div>

          <div className="rounded-card border border-dark-border bg-dark-card divide-y divide-dark-border/60 overflow-hidden">
            {(data?.waiting || []).length === 0 ? (
              <div className="p-10 text-center text-dark-ink/60">Queue is clear.</div>
            ) : (
              (data?.waiting || []).map((item, idx) => {
                const prio = getPriorityBadgeInfo(item.priority, item.priorityLevel);
                const shortToken = item.shortToken || formatShortOpToken(item.opNumber, item.dailyToken);
                return (
                <div key={item.visitId} className="px-5 py-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-7 h-7 rounded-full bg-dark-ink/10 text-xs font-mono font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2">
                        <p className="font-mono text-lg font-bold text-dark-primary">{shortToken}</p>
                        <p className="font-mono text-xs text-dark-ink/75 truncate">{item.dailyToken}</p>
                      </div>
                      <p className="text-xs text-dark-ink/75">{item.initial}</p>
                    </div>
                  </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {item.p50Minutes !== undefined && item.p80Minutes !== undefined && (
                        <span className="text-xs font-mono px-2 py-1 rounded-lg bg-dark-primary/15 text-dark-primary">
                          ~{item.p50Minutes}–{item.p80Minutes}m
                        </span>
                      )}
                      {item.steppedOutActive && (
                        <Badge variant="info">Stepped out</Badge>
                      )}
                      {prio.level !== 'P4' && prio.level !== 'P5' && (
                        <Badge variant={prio.variant}>
                          {prio.label}
                        </Badge>
                      )}
                      <span className="text-xs px-2.5 py-1 rounded-lg bg-dark-bg border border-dark-border text-dark-ink/85">
                        {STATE_ROOM_LABEL[item.state]?.[language] || item.state}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="mt-4 rounded-card border border-dark-border bg-dark-card p-4 flex items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="font-display font-semibold text-sm text-dark-primary">Track Live on Your Phone</p>
              <p className="text-xs text-dark-ink/75">
                Scan QR or open <code className="font-mono">/t</code> and enter the 8-character code printed on your slip.
              </p>
            </div>
            <QrCodeSvg value={`${typeof window !== 'undefined' ? window.location.origin : ''}/t`} size={76} label="Open Turn Tracker" />
          </div>
        </section>
      </main>
    </div>
  );
}

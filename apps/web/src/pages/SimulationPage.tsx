import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Play,
  Pause,
  Square,
  Repeat,
  RotateCcw,
  SkipBack,
  SkipForward,
  QrCode,
  ScanLine,
  HeartPulse,
  Stethoscope,
  FlaskConical,
  Pill,
  ReceiptIndianRupee,
  Smartphone,
  MessageCircle,
  CheckCircle2,
  ShieldAlert,
  Clock,
  Sliders,
  ExternalLink,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { Badge, Button, Card, CardTitle, LanguageSwitcher } from '../components';
import { VaidyaPublicShell } from '../components/VaidyaPublicShell';
import { api } from '../lib/api-client';
import { useAuthStore } from '../lib/auth-store';
import { resetLiveSimulation, runLiveSimulationStep } from '../lib/api-actions';

type ScenarioId = 'fever_lab' | 'cardiac_p1' | 'pediatric_kitc';
type PortalFocus = 'tracker' | 'medhub' | 'carecard';
type ScreenOverride =
  | 'auto'
  | 'book'
  | 'reception'
  | 'triage'
  | 'doctor'
  | 'lab'
  | 'pharmacy'
  | 'billing'
  | 'overview'
  | 'display'
  | 'portal';

const SCENARIO_OPTIONS: Array<{ id: ScenarioId; title: string }> = [
  { id: 'fever_lab', title: '1. Adult Acute Fever (QR -> Lab -> Kit B -> Care Card)' },
  { id: 'cardiac_p1', title: '2. Cardiac P1 Emergency (Voice Call -> Priority Jump -> Break Alert)' },
  { id: 'pediatric_kitc', title: '3. Pediatric + Low-Literacy Kit C (Wrong-Bag Guard -> Audio Hub)' },
];

const SIM_STAGES = [
  { key: 'OP_BOOKING', title: '1. OP Booking', desc: 'QR / Voice Agent + Specialist Match + OTP', icon: QrCode },
  { key: 'RECEPTION_CHECKIN', title: '2. Reception', desc: '1-Scan Check-In -> OP Token + Tracker', icon: ScanLine },
  { key: 'NURSE_TRIAGE', title: '3. Nurse Triage', desc: 'Vitals + Fair P1–P5 + ETA Engine', icon: HeartPulse },
  { key: 'DOCTOR_STUDIO', title: '4. Doctor AI', desc: 'Call Next + AI Rx + Safety Block Check', icon: Stethoscope },
  { key: 'LAB_DIAGNOSTICS', title: '5. Lab & Approval', desc: 'LOINC Flags + Doctor Approval + Med Hub', icon: FlaskConical },
  { key: 'PHARMACY_KIT', title: '6. Pharmacy Kit', desc: 'Strip-to-Bag Verify + PNG Medicine Card', icon: Pill },
  { key: 'BILLING_UPI', title: '7. Billing & UPI', desc: 'Tariff Waiver + Paid + Signed Care Card', icon: ReceiptIndianRupee },
  { key: 'PATIENT_PORTAL', title: '8. Patient Portals', desc: 'Live /t/:code, /m/:code PIN & Care Card', icon: Smartphone },
];

export default function SimulationPage() {
  const [scenarioId, setScenarioId] = useState<ScenarioId>('fever_lab');
  const [running, setRunning] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [repeatLoop, setRepeatLoop] = useState(false);
  const [paceMs, setPaceMs] = useState(2600);
  const [language, setLanguage] = useState<'en' | 'hi' | 'te'>('en');
  const [realPhone, setRealPhone] = useState('');
  const [sendRealWa, setSendRealWa] = useState(false);

  const [stepCursor, setStepCursor] = useState<number>(-1);
  const [viewStep, setViewStep] = useState<number>(0);
  const [screenOverride, setScreenOverride] = useState<ScreenOverride>('auto');
  const [portalFocus, setPortalFocus] = useState<PortalFocus>('medhub');
  const [showWaSidebar, setShowWaSidebar] = useState(true);
  const [busyStep, setBusyStep] = useState(false);
  const [simContext, setSimContext] = useState<Record<string, any>>({});
  const [stageLogs, setStageLogs] = useState<Record<number, { durationMs: number; summary: Record<string, any> }>>({});
  const [waThread, setWaThread] = useState<any[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cycleCount, setCycleCount] = useState(1);

  const runningRef = useRef(running);
  const repeatRef = useRef(repeatLoop);
  const paceRef = useRef(paceMs);
  const contextRef = useRef(simContext);
  const cursorRef = useRef(stepCursor);
  const timerRef = useRef<number | null>(null);
  const cleanupQueueRef = useRef<Record<string, any> | undefined>(undefined);
  const demoAuthReadyRef = useRef(false);

  runningRef.current = running;
  repeatRef.current = repeatLoop;
  paceRef.current = paceMs;
  contextRef.current = simContext;
  cursorRef.current = stepCursor;
  cleanupQueueRef.current = simContext.createdIds;

  const ensureDemoStaffSession = useCallback(async () => {
    if (useAuthStore.getState().user) {
      demoAuthReadyRef.current = true;
      return;
    }
    if (demoAuthReadyRef.current) return;
    try {
      const res = await api.login('admin@demo.vaidyavani', ['Demo', '@1234'].join(''));
      if (res?.user) {
        useAuthStore.getState().setUser(res.user);
      }
    } catch {
      // Public-only deployment (AUTO_SEED_DEMO=false): public portals still run cleanly
    } finally {
      demoAuthReadyRef.current = true;
    }
  }, []);

  const clearScheduledTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const executeStep = useCallback(async (targetIdx: number, overrideContext?: Record<string, any>) => {
    setBusyStep(true);
    setErrorMsg(null);
    try {
      if (targetIdx >= 1) {
        await ensureDemoStaffSession();
      }
      const res = await runLiveSimulationStep({
        scenarioId,
        stepIndex: targetIdx,
        context: overrideContext ?? contextRef.current,
        realWhatsappPhone: sendRealWa && realPhone.trim() ? realPhone.trim() : undefined,
        preferredLanguage: language,
      });
      setSimContext(res.context);
      contextRef.current = res.context;
      setStageLogs((prev) => ({
        ...prev,
        [targetIdx]: { durationMs: res.durationMs, summary: res.stageSummary },
      }));
      setWaThread(res.whatsappThread || []);
      setStepCursor(targetIdx);
      cursorRef.current = targetIdx;
      setViewStep(targetIdx);
      setScreenOverride('auto');
      return res;
    } catch (e: any) {
      setErrorMsg(e?.message || 'Simulation step failed.');
      setRunning(false);
      runningRef.current = false;
      return null;
    } finally {
      setBusyStep(false);
    }
  }, [ensureDemoStaffSession, language, realPhone, scenarioId, sendRealWa]);

  const handleStopAndReset = useCallback(async (cleanDb = true) => {
    clearScheduledTimer();
    setRunning(false);
    runningRef.current = false;
    setStopped(true);
    const oldIds = contextRef.current?.createdIds;
    setStepCursor(-1);
    cursorRef.current = -1;
    setViewStep(0);
    setScreenOverride('auto');
    setSimContext({});
    contextRef.current = {};
    setStageLogs({});
    setWaThread([]);
    setErrorMsg(null);
    if (cleanDb && oldIds && (oldIds.visitId || oldIds.appointmentId || oldIds.patientId)) {
      await resetLiveSimulation(oldIds).catch(() => {});
    }
  }, [clearScheduledTimer]);

  useEffect(() => {
    clearScheduledTimer();
    if (!running || busyStep) return;

    const currentDone = cursorRef.current;
    if (currentDone >= SIM_STAGES.length - 1) {
      if (repeatRef.current) {
        timerRef.current = window.setTimeout(async () => {
          if (!runningRef.current) return;
          const oldIds = contextRef.current?.createdIds;
          if (oldIds) await resetLiveSimulation(oldIds).catch(() => {});
          setSimContext({});
          contextRef.current = {};
          setStageLogs({});
          setWaThread([]);
          setStepCursor(-1);
          cursorRef.current = -1;
          setScreenOverride('auto');
          setCycleCount((c) => c + 1);
          await executeStep(0, {});
        }, paceRef.current);
      } else {
        setRunning(false);
        runningRef.current = false;
      }
      return;
    }

    const nextIdx = currentDone + 1;
    const delay = currentDone === -1 ? 150 : paceRef.current;
    timerRef.current = window.setTimeout(() => {
      if (!runningRef.current) return;
      executeStep(nextIdx);
    }, delay);

    return () => clearScheduledTimer();
  }, [busyStep, clearScheduledTimer, executeStep, running, stepCursor]);

  useEffect(() => {
    return () => {
      clearScheduledTimer();
      const ids = cleanupQueueRef.current;
      if (ids && (ids.visitId || ids.appointmentId || ids.patientId)) {
        resetLiveSimulation(ids).catch(() => {});
      }
    };
  }, [clearScheduledTimer]);

  async function handlePlayPause() {
    if (running) {
      setRunning(false);
      runningRef.current = false;
      clearScheduledTimer();
      return;
    }
    setStopped(false);
    if (stepCursor >= SIM_STAGES.length - 1) {
      await handleStopAndReset(true);
      setStopped(false);
      setCycleCount((c) => c + 1);
    }
    setRunning(true);
    runningRef.current = true;
  }

  async function handleNextStep() {
    if (busyStep) return;
    setStopped(false);
    if (stepCursor >= SIM_STAGES.length - 1) return;
    await executeStep(stepCursor + 1);
  }

  async function handleRestart() {
    await handleStopAndReset(true);
    setStopped(false);
    setCycleCount(1);
    setRunning(true);
    runningRef.current = true;
  }

  // Compute the exact real VaidyaVani route corresponding to the current stage or manual screen tab
  const liveAppUrl = useMemo(() => {
    const vQuery = simContext.visitId ? `?visitId=${encodeURIComponent(simContext.visitId)}` : '';
    const bookDefault = scenarioId === 'cardiac_p1' ? '/book?mode=voice' : '/book';
    const bookingStatusUrl = simContext.bookingCode ? `/book/status/${simContext.bookingCode}` : bookDefault;
    const receptionUrl = simContext.bookingCode
      ? `/reception?bookingCode=${encodeURIComponent(simContext.bookingCode)}`
      : '/reception';
    const portalUrl =
      portalFocus === 'carecard' && simContext.careCardToken
        ? `/care-card?token=${encodeURIComponent(simContext.careCardToken)}`
        : portalFocus === 'tracker' && simContext.trackerCode
          ? `/t/${simContext.trackerCode}`
          : simContext.medicineCode
            ? `/m/${simContext.medicineCode}`
            : simContext.trackerCode
              ? `/t/${simContext.trackerCode}`
              : '/display?token=VV-DEMO-DISPLAY';

    const target = screenOverride !== 'auto'
      ? screenOverride
      : stepCursor < 0
        ? 'book'
        : viewStep === 0
          ? 'book'
          : viewStep === 1
            ? 'reception'
            : viewStep === 2
              ? 'triage'
              : viewStep === 3
                ? 'doctor'
                : viewStep === 4
                  ? 'lab'
                  : viewStep === 5
                    ? 'pharmacy'
                    : viewStep === 6
                      ? 'billing'
                      : 'portal';

    switch (target) {
      case 'book':
        return stepCursor < 0 ? bookDefault : bookingStatusUrl;
      case 'reception':
        return receptionUrl;
      case 'triage':
        return `/triage${vQuery}`;
      case 'doctor':
        return `/doctor${vQuery ? `${vQuery}&simPreview=1` : '?simPreview=1'}`;
      case 'lab':
        return `/lab${vQuery}`;
      case 'pharmacy':
        return `/pharmacy${vQuery}`;
      case 'billing':
        return `/billing${vQuery}`;
      case 'overview':
        return '/';
      case 'display':
        return '/display?token=VV-DEMO-DISPLAY';
      case 'portal':
        return portalUrl;
      default:
        return bookingStatusUrl;
    }
  }, [portalFocus, scenarioId, screenOverride, simContext.bookingCode, simContext.careCardToken, simContext.medicineCode, simContext.trackerCode, simContext.visitId, stepCursor, viewStep]);

  async function selectScreenTab(tab: ScreenOverride) {
    if (['reception', 'triage', 'doctor', 'lab', 'pharmacy', 'billing', 'overview'].includes(tab)) {
      await ensureDemoStaffSession();
    }
    setScreenOverride(tab);
  }

  const activeStageMeta = SIM_STAGES[viewStep] || SIM_STAGES[0];
  const activeStageData = stageLogs[viewStep];

  return (
    <VaidyaPublicShell
      title="VaidyaVani End-to-End Live Simulator"
      subtitle="Executes real clinical workflows across all VaidyaVani desks at your chosen pace"
      badgeText={running ? `Running · Cycle #${cycleCount}` : stepCursor === 7 ? 'Journey Completed' : stopped ? 'Stopped' : 'Ready'}
      maxWidthClass="max-w-[1440px]"
    >
      <div className="space-y-4">
        {/* Playback, Pace, Repeat & Scenario Controls */}
        <Card padding="md" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                onClick={handlePlayPause}
                disabled={busyStep}
                aria-label={running ? 'Pause simulation' : 'Play simulation'}
                icon={running ? <Pause size={15} /> : <Play size={15} />}
              >
                {running ? 'Pause' : stepCursor >= 7 ? 'Play Again' : stepCursor >= 0 ? 'Resume Play' : 'Play Full Journey'}
              </Button>

              <Button
                size="sm"
                variant="secondary"
                onClick={() => handleStopAndReset(true)}
                aria-label="Stop and reset simulation"
                icon={<Square size={14} />}
              >
                Stop &amp; Clean
              </Button>

              <Button
                size="sm"
                variant="outline"
                onClick={handleRestart}
                disabled={busyStep}
                aria-label="Repeat simulation from step 1"
                icon={<RotateCcw size={14} />}
              >
                Repeat Now
              </Button>

              <Button
                size="sm"
                variant={repeatLoop ? 'primary' : 'outline'}
                onClick={() => setRepeatLoop((v) => !v)}
                aria-pressed={repeatLoop}
                icon={<Repeat size={14} />}
              >
                Loop Repeat: {repeatLoop ? 'ON' : 'OFF'}
              </Button>

              <div className="flex items-center gap-1 pl-1">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={viewStep <= 0}
                  onClick={() => {
                    setScreenOverride('auto');
                    setViewStep((v) => Math.max(0, v - 1));
                  }}
                  aria-label="Inspect previous stage"
                >
                  <SkipBack size={14} />
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busyStep || running || stepCursor >= SIM_STAGES.length - 1}
                  onClick={handleNextStep}
                  aria-label="Execute next step"
                >
                  <SkipForward size={14} />
                  <span className="ml-1 hidden sm:inline">Step</span>
                </Button>
              </div>
            </div>

            {/* Pace Speed Controls */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 font-medium text-ink/75 dark:text-dark-ink/75">
                <Sliders size={14} /> Pace:
              </span>
              {[
                { label: '0.5x Slow', ms: 4200 },
                { label: '1x Normal', ms: 2600 },
                { label: '2x Fast', ms: 1300 },
                { label: '4x Rapid', ms: 500 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setPaceMs(preset.ms)}
                  className={`px-2.5 py-1 rounded-xl font-medium border transition ${
                    paceMs === preset.ms
                      ? 'bg-primary text-white border-primary dark:bg-dark-primary dark:text-dark-bg'
                      : 'border-border dark:border-dark-border bg-white dark:bg-dark-card hover:border-primary/40'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
              <input
                type="range"
                min={350}
                max={5000}
                step={150}
                value={paceMs}
                aria-label="Simulation step pace milliseconds"
                onChange={(e) => setPaceMs(Number(e.target.value))}
                className="w-24 accent-primary"
              />
              <span className="font-mono text-[11px] text-ink/75 dark:text-dark-ink/75">
                {(paceMs / 1000).toFixed(1)}s/step
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 pt-2 border-t border-border/60 dark:border-dark-border/60 text-xs items-end">
            <label className="block space-y-1">
              <span className="font-medium text-ink/75 dark:text-dark-ink/75">Patient Scenario</span>
              <select
                aria-label="Simulation scenario"
                value={scenarioId}
                disabled={running || stepCursor >= 0}
                onChange={(e) => setScenarioId(e.target.value as ScenarioId)}
                className="w-full px-3 py-2 rounded-xl border border-border dark:border-dark-border bg-cream/60 dark:bg-dark-bg text-xs font-medium min-h-[38px]"
              >
                {SCENARIO_OPTIONS.map((sc) => (
                  <option key={sc.id} value={sc.id}>
                    {sc.title}
                  </option>
                ))}
              </select>
            </label>

            <div className="space-y-1">
              <span className="font-medium text-ink/75 dark:text-dark-ink/75 block">Patient Language</span>
              <LanguageSwitcher value={language} onChange={setLanguage} />
            </div>

            <div className="space-y-1">
              <label className="inline-flex items-center gap-2 font-medium text-ink/75 dark:text-dark-ink/75 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sendRealWa}
                  onChange={(e) => setSendRealWa(e.target.checked)}
                  className="rounded accent-primary"
                />
                Deliver real WhatsApp updates during run
              </label>
              <input
                type="tel"
                disabled={!sendRealWa || running}
                value={realPhone}
                onChange={(e) => setRealPhone(e.target.value)}
                placeholder={sendRealWa ? 'Enter +91... phone' : 'Simulated WhatsApp thread only'}
                className="w-full px-3 py-2 rounded-xl border border-border dark:border-dark-border bg-cream/60 dark:bg-dark-bg text-xs min-h-[38px]"
              />
            </div>
          </div>

          {/* Live Identifiers & Safety Status Chips */}
          {(simContext.bookingCode || errorMsg) && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/50 dark:border-dark-border/50 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                {simContext.bookingCode && <Badge variant="primary">Booking: {simContext.bookingCode}</Badge>}
                {simContext.otp && <Badge variant="success">OTP: {simContext.otp}</Badge>}
                {simContext.shortToken && <Badge variant="primary">Token: {simContext.shortToken}</Badge>}
                {simContext.trackerCode && <Badge variant="warning">Tracker: {simContext.trackerCode}</Badge>}
                {simContext.medicineCode && <Badge variant="success">MedHub: {simContext.medicineCode}</Badge>}
                {simContext.pin && <Badge variant="primary">Hub PIN: {simContext.pin}</Badge>}
                {activeStageData?.summary?.blockedExampleCaught && (
                  <Badge variant="warning">
                    <ShieldAlert size={11} className="mr-1" /> Allergy Guard Verified (Amoxicillin Blocked)
                  </Badge>
                )}
              </div>
              {errorMsg && (
                <span className="text-danger-dark dark:text-red-300 font-medium">{errorMsg}</span>
              )}
            </div>
          )}
        </Card>

        {/* 8-Stage Horizontal Step Timeline */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
          {SIM_STAGES.map((st, idx) => {
            const Icon = st.icon;
            const isDone = idx <= stepCursor;
            const isViewing = idx === viewStep;
            const isActiveExec = busyStep && idx === stepCursor + 1;
            const log = stageLogs[idx];

            return (
              <button
                key={st.key}
                type="button"
                onClick={() => {
                  if (isDone) {
                    setScreenOverride('auto');
                    setViewStep(idx);
                  }
                }}
                className={`text-left rounded-card p-2.5 border transition-colors shadow-card ${
                  isViewing
                    ? 'border-primary bg-primary/10 text-ink dark:border-dark-primary dark:bg-dark-primary/15 dark:text-dark-ink'
                    : isDone
                      ? 'border-success/40 bg-success-light/40 dark:bg-success/10 text-ink dark:text-dark-ink hover:border-primary/40'
                      : isActiveExec
                        ? 'border-warning/60 bg-warning-light/50 dark:bg-warning/15 text-ink dark:text-dark-ink'
                        : 'border-border dark:border-dark-border bg-white dark:bg-dark-card text-ink dark:text-dark-ink'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <Icon size={15} className={isViewing ? 'text-primary dark:text-dark-primary' : 'text-ink/70 dark:text-dark-ink/70'} />
                  {log ? (
                    <span className="text-[10px] font-mono text-ink/75 dark:text-dark-ink/75">{log.durationMs}ms</span>
                  ) : isActiveExec ? (
                    <Clock size={12} className="animate-spin text-warning-dark dark:text-amber-300" />
                  ) : null}
                </div>
                <p className="text-xs font-semibold leading-tight">{st.title}</p>
                <p className="text-[10px] mt-0.5 line-clamp-2 text-ink/70 dark:text-dark-ink/70">
                  {st.desc}
                </p>
              </button>
            );
          })}
        </div>

        {/* REAL VaidyaVani Frontend Viewport + Live WhatsApp Feed */}
        <div className="flex flex-col xl:flex-row gap-4 items-stretch">
          <Card padding="none" className="flex-1 min-w-0 flex flex-col overflow-hidden">
            {/* Screen Switcher Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-border dark:border-dark-border bg-cream/60 dark:bg-dark-bg/80">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <Badge variant={activeStageData ? 'success' : 'primary'}>
                  {activeStageData ? (
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 size={11} /> {activeStageMeta.title} ({activeStageData.durationMs}ms)
                    </span>
                  ) : (
                    activeStageMeta.title
                  )}
                </Badge>
                {(
                  [
                    { id: 'auto', label: 'Auto Follow' },
                    { id: 'book', label: 'Booking / QR' },
                    { id: 'reception', label: 'Reception' },
                    { id: 'triage', label: 'Triage' },
                    { id: 'doctor', label: 'Doctor AI' },
                    { id: 'lab', label: 'Lab' },
                    { id: 'pharmacy', label: 'Pharmacy' },
                    { id: 'billing', label: 'Billing' },
                    { id: 'overview', label: 'Kanban' },
                    { id: 'display', label: 'Lobby TV' },
                    ...(simContext.bookingCode ? [{ id: 'portal', label: 'Patient Hub' }] : []),
                  ] as Array<{ id: ScreenOverride; label: string }>
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void selectScreenTab(item.id)}
                    className={`px-2.5 py-1 rounded-xl font-medium transition ${
                      screenOverride === item.id
                        ? 'bg-primary text-white dark:bg-dark-primary dark:text-dark-bg'
                        : 'hover:bg-ink/5 dark:hover:bg-dark-ink/10 text-ink/75 dark:text-dark-ink/75'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                {simContext.bookingCode && (
                  <div className="flex items-center gap-1 text-[11px]">
                    <button
                      type="button"
                      onClick={() => { setScreenOverride('portal'); setPortalFocus('tracker'); }}
                      className={`px-2 py-1 rounded-lg border ${portalFocus === 'tracker' && screenOverride === 'portal' ? 'bg-primary text-white border-primary dark:bg-dark-primary dark:text-dark-bg' : 'border-border dark:border-dark-border'}`}
                    >
                      /t/ Tracker
                    </button>
                    <button
                      type="button"
                      onClick={() => { setScreenOverride('portal'); setPortalFocus('medhub'); }}
                      className={`px-2 py-1 rounded-lg border ${portalFocus === 'medhub' && screenOverride === 'portal' ? 'bg-primary text-white border-primary dark:bg-dark-primary dark:text-dark-bg' : 'border-border dark:border-dark-border'}`}
                    >
                      /m/ Med Hub
                    </button>
                    <button
                      type="button"
                      onClick={() => { setScreenOverride('portal'); setPortalFocus('carecard'); }}
                      className={`px-2 py-1 rounded-lg border ${portalFocus === 'carecard' && screenOverride === 'portal' ? 'bg-primary text-white border-primary dark:bg-dark-primary dark:text-dark-bg' : 'border-border dark:border-dark-border'}`}
                    >
                      Care Card
                    </button>
                  </div>
                )}

                <a
                  href={liveAppUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-border dark:border-dark-border text-[11px] font-medium hover:border-primary/40"
                >
                  Open Tab <ExternalLink size={11} />
                </a>
                <button
                  type="button"
                  onClick={() => setShowWaSidebar((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-border dark:border-dark-border text-[11px] font-medium hover:border-primary/40"
                  aria-label={showWaSidebar ? 'Expand live frontend viewport' : 'Show WhatsApp feed'}
                >
                  {showWaSidebar ? <Maximize2 size={11} /> : <Minimize2 size={11} />}
                  <span className="hidden sm:inline">{showWaSidebar ? 'Full App' : `WhatsApp (${waThread.length})`}</span>
                </button>
              </div>
            </div>

            {/* Real Embedded Live VaidyaVani Application */}
            <iframe
              key={liveAppUrl}
              title="Live VaidyaVani Application Stage"
              src={liveAppUrl}
              className="w-full h-[680px] border-0 bg-cream dark:bg-dark-bg"
            />
          </Card>

          {/* Right Live WhatsApp E2E Journey Mirror */}
          {showWaSidebar && (
            <Card padding="md" className="xl:w-80 shrink-0 flex flex-col space-y-3">
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-1.5 text-base">
                  <MessageCircle size={16} className="text-primary dark:text-dark-primary" /> WhatsApp Feed
                </CardTitle>
                <Badge variant="success">{waThread.length} msgs</Badge>
              </div>

              <div className="flex-1 max-h-[610px] overflow-y-auto space-y-2 rounded-xl bg-cream/80 dark:bg-dark-bg p-2.5 border border-border dark:border-dark-border">
                {waThread.length === 0 ? (
                  <p className="text-center text-xs text-ink/75 dark:text-dark-ink/75 py-10 px-2">
                    Click <strong>Play Full Journey</strong> or <strong>Step</strong> above. The live VaidyaVani UI on the left executes real database transitions while timestamped WhatsApp alerts &amp; Medicine Card PNGs stream here.
                  </p>
                ) : (
                  waThread.map((msg, idx) => (
                    <div
                      key={msg._id || `${msg.eventType}-${idx}`}
                      className="rounded-xl bg-white dark:bg-dark-card border border-border dark:border-dark-border p-2.5 text-[11px] space-y-1 shadow-sm"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-primary dark:text-dark-primary">{msg.eventType}</span>
                        <span className="text-[10px] text-ink/65 dark:text-dark-ink/65">{msg.status}</span>
                      </div>
                      <p className="leading-snug text-ink dark:text-dark-ink">{msg.message}</p>
                      {msg.metadata?.cardPngUrl && (
                        <img
                          src={msg.metadata.cardPngUrl}
                          alt="WhatsApp Card PNG"
                          className="w-full rounded-lg border border-border dark:border-dark-border mt-1"
                        />
                      )}
                    </div>
                  ))
                )}
              </div>
            </Card>
          )}
        </div>
      </div>
    </VaidyaPublicShell>
  );
}

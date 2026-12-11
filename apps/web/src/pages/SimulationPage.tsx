import { useCallback, useEffect, useRef, useState } from 'react';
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
} from 'lucide-react';
import { Badge, Button, Card } from '../components';
import { QrCodeSvg } from '../components/QrCodeSvg';
import { BarcodeSvg } from '../components/BarcodeSvg';
import { resetLiveSimulation, runLiveSimulationStep } from '../lib/api-actions';

type ScenarioId = 'fever_lab' | 'cardiac_p1' | 'pediatric_kitc';

const SCENARIO_OPTIONS: Array<{ id: ScenarioId; title: string; tag: string }> = [
  { id: 'fever_lab', title: '1. Adult Acute Fever (QR -> Lab -> Kit B -> Care Card)', tag: 'Standard Full Path' },
  { id: 'cardiac_p1', title: '2. Cardiac P1 Emergency (Voice Call -> Priority Jump -> Break Alert)', tag: 'P1 Fast-Track' },
  { id: 'pediatric_kitc', title: '3. Pediatric + Low-Literacy Kit C (Wrong-Bag Guard -> Audio Hub)', tag: 'Safety + Literacy' },
];

const SIM_STAGES = [
  { key: 'OP_BOOKING', title: '1. OP Booking', desc: 'QR / Voice Agent + Specialist Match + OTP', icon: QrCode },
  { key: 'RECEPTION_CHECKIN', title: '2. Reception', desc: '1-Scan Check-In -> OP Token + Tracker', icon: ScanLine },
  { key: 'NURSE_TRIAGE', title: '3. Nurse Triage', desc: 'Vitals + Fair P1–P5 + ETA Engine', icon: HeartPulse },
  { key: 'DOCTOR_STUDIO', title: '4. Doctor AI', desc: 'Call Next + AI Rx + Safety Block Check', icon: Stethoscope },
  { key: 'LAB_DIAGNOSTICS', title: '5. Lab & Approval', desc: 'LOINC Flags + Doctor Approval + Med Hub Code', icon: FlaskConical },
  { key: 'PHARMACY_KIT', title: '6. Pharmacy Kit', desc: 'Strip-to-Bag Verify + PNG Medicine Card', icon: Pill },
  { key: 'BILLING_UPI', title: '7. Billing & UPI', desc: 'Tariff Waiver + Paid + Signed Care Card', icon: ReceiptIndianRupee },
  { key: 'PATIENT_PORTAL', title: '8. Patient Portals', desc: 'Live /t/:code, /m/:code PIN & Care Card PNG', icon: Smartphone },
];

export default function SimulationPage() {
  const [scenarioId, setScenarioId] = useState<ScenarioId>('fever_lab');
  const [running, setRunning] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [repeatLoop, setRepeatLoop] = useState(false);
  const [paceMs, setPaceMs] = useState(2200);
  const [language, setLanguage] = useState<'en' | 'hi' | 'te'>('en');
  const [realPhone, setRealPhone] = useState('');
  const [sendRealWa, setSendRealWa] = useState(false);

  const [stepCursor, setStepCursor] = useState<number>(-1); // last completed stage (-1..7)
  const [viewStep, setViewStep] = useState<number>(0);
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

  runningRef.current = running;
  repeatRef.current = repeatLoop;
  paceRef.current = paceMs;
  contextRef.current = simContext;
  cursorRef.current = stepCursor;
  cleanupQueueRef.current = simContext.createdIds;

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
      return res;
    } catch (e: any) {
      setErrorMsg(e?.message || 'Simulation step failed.');
      setRunning(false);
      runningRef.current = false;
      return null;
    } finally {
      setBusyStep(false);
    }
  }, [language, realPhone, scenarioId, sendRealWa]);

  const handleStopAndReset = useCallback(async (cleanDb = true) => {
    clearScheduledTimer();
    setRunning(false);
    runningRef.current = false;
    setStopped(true);
    const oldIds = contextRef.current?.createdIds;
    setStepCursor(-1);
    cursorRef.current = -1;
    setViewStep(0);
    setSimContext({});
    contextRef.current = {};
    setStageLogs({});
    setWaThread([]);
    setErrorMsg(null);
    if (cleanDb && oldIds && (oldIds.visitId || oldIds.appointmentId || oldIds.patientId)) {
      await resetLiveSimulation(oldIds).catch(() => {});
    }
  }, [clearScheduledTimer]);

  // Orchestrate automatic Play / Pause / Repeat loop cleanly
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
    const delay = currentDone === -1 ? 120 : paceRef.current;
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

  const activeStageMeta = SIM_STAGES[viewStep] || SIM_STAGES[0];
  const activeStageData = stageLogs[viewStep];
  const latestCardPngUrl =
    activeStageData?.summary?.careCardPngUrl ||
    simContext?.careCardPngUrl ||
    [...waThread].reverse().find((m) => m?.metadata?.cardPngUrl)?.metadata?.cardPngUrl ||
    '';

  return (
    <div className="min-h-screen bg-cream dark:bg-dark-bg text-ink dark:text-dark-ink">
      {/* Top Simulation Control Header */}
      <header className="sticky top-0 z-30 border-b border-border dark:border-dark-border bg-white/95 dark:bg-dark-card/95 backdrop-blur px-4 sm:px-6 py-3">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary dark:bg-dark-primary text-white dark:text-[#0F1A17] flex items-center justify-center font-display font-bold">
              VV
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-display text-lg font-bold text-primary dark:text-dark-primary">
                  VaidyaVani End-to-End Live Simulator
                </h1>
                <Badge variant={running ? 'success' : stopped ? 'warning' : 'primary'}>
                  {running ? `Running · Cycle #${cycleCount}` : stepCursor === 7 ? 'Journey Completed' : stopped ? 'Stopped' : 'Ready'}
                </Badge>
              </div>
              <p className="text-xs text-ink/75 dark:text-dark-ink/75">
                Executes real MongoDB + Queue + Safety Engine + Pharmacy PNG + Care Card + WhatsApp Outbox workflows at your chosen pace
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Link to="/showcase" className="text-xs font-medium px-3 py-1.5 rounded-lg border border-border dark:border-dark-border hover:border-primary/40">
              Visual Showcase
            </Link>
            <Link to="/architecture" className="text-xs font-medium px-3 py-1.5 rounded-lg border border-border dark:border-dark-border hover:border-primary/40">
              Architecture
            </Link>
            <Link to="/login" className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-primary text-white dark:bg-dark-primary dark:text-[#0F1A17]">
              Staff Portal
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-5 space-y-5">
        {/* Playback, Pace, Repeat & Scenario Controls */}
        <Card padding="lg" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Transport Buttons */}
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
                variant="secondary"
                onClick={handleRestart}
                disabled={busyStep}
                aria-label="Repeat simulation from step 1"
                icon={<RotateCcw size={14} />}
              >
                Repeat Now
              </Button>

              <button
                type="button"
                onClick={() => setRepeatLoop((v) => !v)}
                aria-pressed={repeatLoop}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition ${
                  repeatLoop
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-white dark:bg-dark-card border-border dark:border-dark-border text-ink dark:text-dark-ink'
                }`}
              >
                <Repeat size={14} />
                Loop Repeat: {repeatLoop ? 'ON' : 'OFF'}
              </button>

              <div className="flex items-center gap-1 pl-1">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={viewStep <= 0}
                  onClick={() => setViewStep((v) => Math.max(0, v - 1))}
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

            {/* Pace / Speed Control */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 font-semibold text-ink/75 dark:text-dark-ink/75">
                <Sliders size={14} /> Pace:
              </span>
              {[
                { label: '0.5x Slow', ms: 4200 },
                { label: '1x Normal', ms: 2200 },
                { label: '2x Fast', ms: 1100 },
                { label: '4x Rapid', ms: 500 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setPaceMs(preset.ms)}
                  className={`px-2.5 py-1 rounded-lg font-semibold border transition ${
                    paceMs === preset.ms
                      ? 'bg-primary text-white border-primary dark:bg-dark-primary dark:text-[#0F1A17]'
                      : 'border-border dark:border-dark-border hover:border-primary/40'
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

          {/* Scenario, Language & Optional Live WhatsApp Phone */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 pt-2 border-t border-border/60 dark:border-dark-border/60 text-xs">
            <label className="block space-y-1">
              <span className="font-semibold text-ink/75 dark:text-dark-ink/75">Patient Scenario</span>
              <select
                aria-label="Simulation scenario"
                value={scenarioId}
                disabled={running || stepCursor >= 0}
                onChange={(e) => setScenarioId(e.target.value as ScenarioId)}
                className="w-full px-3 py-2 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-card text-xs font-medium"
              >
                {SCENARIO_OPTIONS.map((sc) => (
                  <option key={sc.id} value={sc.id}>
                    {sc.title}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="font-semibold text-ink/75 dark:text-dark-ink/75">Patient Language</span>
              <div className="flex gap-1.5">
                {(['en', 'hi', 'te'] as const).map((lng) => (
                  <button
                    key={lng}
                    type="button"
                    disabled={running}
                    onClick={() => setLanguage(lng)}
                    className={`flex-1 py-2 rounded-xl font-semibold border transition ${
                      language === lng
                        ? 'bg-primary text-white border-primary dark:bg-dark-primary dark:text-[#0F1A17]'
                        : 'border-border dark:border-dark-border bg-white dark:bg-dark-card'
                    }`}
                  >
                    {lng === 'en' ? 'English' : lng === 'hi' ? 'हिन्दी' : 'తెలుగు'}
                  </button>
                ))}
              </div>
            </label>

            <div className="space-y-1">
              <label className="inline-flex items-center gap-2 font-semibold text-ink/75 dark:text-dark-ink/75 cursor-pointer">
                <input
                  type="checkbox"
                  checked={sendRealWa}
                  onChange={(e) => setSendRealWa(e.target.checked)}
                  className="rounded accent-primary"
                />
                Also deliver real WhatsApp alerts to my number during run
              </label>
              <input
                type="tel"
                disabled={!sendRealWa || running}
                value={realPhone}
                onChange={(e) => setRealPhone(e.target.value)}
                placeholder={sendRealWa ? 'Enter +91... phone for live WhatsApp delivery' : 'Simulated outbox only (toggle box above for handset)'}
                className="w-full px-3 py-2 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-card text-xs"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-300 px-3 py-2 text-xs text-rose-800 dark:text-rose-200">
              {errorMsg}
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
                onClick={() => isDone && setViewStep(idx)}
                className={`text-left rounded-2xl p-3 border transition ${
                  isViewing
                    ? 'border-primary bg-primary text-white dark:bg-dark-primary dark:text-[#0F1A17] shadow-md'
                    : isDone
                      ? 'border-emerald-600/50 bg-emerald-50 dark:bg-emerald-950/35 text-ink dark:text-dark-ink hover:border-primary/50'
                      : isActiveExec
                        ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/25 text-ink dark:text-dark-ink animate-pulse'
                        : 'border-border dark:border-dark-border bg-white dark:bg-dark-card text-ink dark:text-dark-ink'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5">
                  <Icon size={16} />
                  {log ? (
                    <span className="text-[10px] font-mono">{log.durationMs}ms</span>
                  ) : isActiveExec ? (
                    <Clock size={12} className="animate-spin" />
                  ) : null}
                </div>
                <p className="text-xs font-bold leading-tight">{st.title}</p>
                <p className={`text-[10px] mt-0.5 line-clamp-2 ${isViewing ? 'text-white/95 dark:text-[#0F1A17]' : 'text-ink/80 dark:text-dark-ink/80'}`}>{st.desc}</p>
              </button>
            );
          })}
        </div>

        {/* Live Telemetry Inspector (Desk Execution + Patient View + WhatsApp Outbox) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Real Executed Backend Step Payload */}
          <Card padding="lg" className="lg:col-span-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <activeStageMeta.icon className="w-5 h-5 text-primary dark:text-dark-primary" />
                <h2 className="font-display text-base font-bold">{activeStageMeta.title}</h2>
              </div>
              {activeStageData ? (
                <Badge variant="success">
                  <CheckCircle2 size={12} className="mr-1" /> Executed in {activeStageData.durationMs}ms
                </Badge>
              ) : (
                <Badge variant="warning">Pending</Badge>
              )}
            </div>

            {!activeStageData ? (
              <div className="rounded-xl border border-dashed border-border dark:border-dark-border p-6 text-center text-xs text-ink/70 dark:text-dark-ink/70 space-y-2">
                <p>Click <strong>Play Full Journey</strong> or <strong>Step</strong> above to execute real VaidyaVani backend workflows into MongoDB.</p>
                <p>Every token, priority score, AI plan, lab flag, pharmacy Medicine Card PNG, and Care Card is generated genuinely.</p>
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                {/* Highlight chips for key outputs */}
                <div className="flex flex-wrap gap-1.5">
                  {simContext.bookingCode && <Badge variant="primary">Booking: {simContext.bookingCode}</Badge>}
                  {simContext.otp && <Badge variant="success">OTP: {simContext.otp}</Badge>}
                  {simContext.shortToken && <Badge variant="primary">Token: {simContext.shortToken}</Badge>}
                  {simContext.trackerCode && <Badge variant="warning">Tracker: {simContext.trackerCode}</Badge>}
                  {simContext.medicineCode && <Badge variant="success">MedHub: {simContext.medicineCode}</Badge>}
                </div>

                {activeStageData.summary.blockedExampleCaught && (
                  <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 p-2.5 space-y-1">
                    <p className="font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1">
                      <ShieldAlert size={14} /> Safety Guard Verified (Penicillin Allergy Catch)
                    </p>
                    <p className="text-[11px] text-amber-800 dark:text-amber-300">
                      Amoxicillin test draft triggered deterministic BLOCK; system switched to allergy-safe formulary medications.
                    </p>
                  </div>
                )}

                <pre className="max-h-72 overflow-auto rounded-xl bg-cream dark:bg-dark-bg border border-border dark:border-dark-border p-3 text-[11px] font-mono leading-relaxed">
                  {JSON.stringify(activeStageData.summary, null, 2)}
                </pre>
              </div>
            )}
          </Card>

          {/* Center: Live Patient Portals & Generated Cards */}
          <Card padding="lg" className="lg:col-span-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold">Patient Live Cards &amp; QR</h2>
              {simContext.pin && <Badge variant="primary">Hub PIN: {simContext.pin}</Badge>}
            </div>

            {simContext.bookingCode ? (
              <div className="space-y-3">
                <div className="rounded-xl bg-white p-3 border border-border text-center space-y-2 text-[#17201D]">
                  <div className="flex items-center justify-center gap-3">
                    <QrCodeSvg value={`${window.location.origin}/book/status/${simContext.bookingCode}`} size={92} label="Booking QR" />
                    <div className="text-left text-xs space-y-1">
                      <p className="font-bold">{simContext.shortToken || simContext.bookingCode}</p>
                      <p className="text-[11px] opacity-80">{simContext.doctorName} · {simContext.roomNumber}</p>
                      {simContext.uhid && <p className="font-mono text-[11px]">UHID: {simContext.uhid}</p>}
                    </div>
                  </div>
                  {simContext.barcodeValue && <BarcodeSvg value={simContext.barcodeValue} height={36} />}
                </div>

                {latestCardPngUrl && (
                  <div className="space-y-1">
                    <p className="text-[11px] font-bold text-primary dark:text-dark-primary">
                      Live Raster PNG WhatsApp Attachment:
                    </p>
                    <img
                      src={latestCardPngUrl}
                      alt="Generated Care or Medicine Card PNG"
                      className="w-full rounded-xl border border-border dark:border-dark-border bg-white"
                    />
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5">
                  {simContext.trackerCode && (
                    <a
                      href={`/t/${simContext.trackerCode}`}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2.5 py-1.5 rounded-lg bg-primary text-white text-[11px] font-semibold"
                    >
                      Open /t/{simContext.trackerCode}
                    </a>
                  )}
                  {simContext.medicineCode && (
                    <a
                      href={`/m/${simContext.medicineCode}`}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-700 text-white text-[11px] font-semibold"
                    >
                      Open /m/{simContext.medicineCode}
                    </a>
                  )}
                  {simContext.careCardToken && (
                    <a
                      href={`/care-card?token=${encodeURIComponent(simContext.careCardToken)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2.5 py-1.5 rounded-lg border border-primary/40 text-primary dark:text-dark-primary text-[11px] font-semibold"
                    >
                      Open Care Card
                    </a>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-border dark:border-dark-border p-6 text-center text-xs text-ink/70 dark:text-dark-ink/70">
                Patient QR pass, Code128 Barcode, Live Turn Tracker link, and PNG Care Cards appear here immediately once Step 1 executes.
              </div>
            )}
          </Card>

          {/* Right: Live End-to-End WhatsApp Journey Thread */}
          <Card padding="lg" className="lg:col-span-3 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold flex items-center gap-1.5">
                <MessageCircle size={16} className="text-emerald-600" /> WhatsApp Feed
              </h2>
              <Badge variant="success">{waThread.length} msgs</Badge>
            </div>

            <div className="max-h-96 overflow-y-auto space-y-2 rounded-xl bg-[#EFEAE2] dark:bg-[#0B141A] p-2.5">
              {waThread.length === 0 ? (
                <p className="text-center text-xs text-ink/70 dark:text-dark-ink/70 py-8">
                  Every real stage transition pushes timestamped WhatsApp updates here automatically.
                </p>
              ) : (
                waThread.map((msg, idx) => (
                  <div
                    key={msg._id || `${msg.eventType}-${idx}`}
                    className="rounded-xl bg-white dark:bg-dark-card border border-border dark:border-dark-border p-2.5 text-[11px] space-y-1 shadow-sm"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-bold text-primary dark:text-dark-primary">{msg.eventType}</span>
                      <span className="text-[10px] opacity-70">{msg.status}</span>
                    </div>
                    <p className="leading-snug">{msg.message}</p>
                    {msg.metadata?.cardPngUrl && (
                      <img
                        src={msg.metadata.cardPngUrl}
                        alt="WhatsApp Card PNG"
                        className="w-full rounded-lg border border-border mt-1"
                      />
                    )}
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      </main>
    </div>
  );
}

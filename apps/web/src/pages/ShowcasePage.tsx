import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  QrCode,
  PhoneCall,
  ScanLine,
  HeartPulse,
  Monitor,
  Stethoscope,
  Pill,
  ReceiptIndianRupee,
  MessageCircle,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  Clock,
  Volume2,
  ShieldCheck,
} from 'lucide-react';
import { Badge, Button, Card } from '../components';
import { QrCodeSvg } from '../components/QrCodeSvg';
import { BarcodeSvg } from '../components/BarcodeSvg';
import { PillTileSvg } from '../components/meds/PillTileSvg';

interface ShowcaseStage {
  id: string;
  stepNumber: string;
  title: string;
  subtitle: string;
  weightLabel: string;
  durationMs: number;
  icon: typeof QrCode;
  highlights: string[];
}

// Weighted dwell allocation: lightweight UI slices = 4.5-5.5s; multi-panel clinical workflows = 6.5-7.5s
const SHOWCASE_STAGES: ShowcaseStage[] = [
  {
    id: 'qr-booking',
    stepNumber: '01',
    title: 'QR OP Pre-Arrival Booking & Pass',
    subtitle: 'Patient scans clinic entrance QR, gets specialist recommendation & 4-digit OTP pass.',
    weightLabel: '6.0s · Patient Entry',
    durationMs: 6000,
    icon: QrCode,
    highlights: ['EN / HI / TE symptom tags', 'Auto-picks Pediatrics vs General', 'Generates QR + Code128 Barcode'],
  },
  {
    id: 'voice-agent',
    stepNumber: '02',
    title: 'Automated Voice Calling Agent',
    subtitle: 'Natural phone-call slot capture for elderly & busy callers without typing.',
    weightLabel: '6.5s · Conversational IVR',
    durationMs: 6500,
    icon: PhoneCall,
    highlights: ['Captures Name, Phone, Age & Symptoms', 'Verbal consent -> auto-books slot', 'Dispatches WhatsApp OTP + QR Pass'],
  },
  {
    id: 'reception-scan',
    stepNumber: '03',
    title: 'Reception 1-Scan Check-In & Confirmation',
    subtitle: 'Scanner reads patient QR/Barcode, shows editable details, prevents double-scan OP duplicates.',
    weightLabel: '7.0s · Zero-Typing Desk',
    durationMs: 7000,
    icon: ScanLine,
    highlights: ['Matches returning UHID automatically', 'Modify / Approve / Reject controls', 'Atomic 409 lock blocks double OP tokens'],
  },
  {
    id: 'triage-eta',
    stepNumber: '04',
    title: 'Nurse Triage & Fair Queue Engine',
    subtitle: 'Vitals + P1–P5 urgency scoring computes real P50–P80 wait windows automatically.',
    weightLabel: '5.0s · Clinical Priority',
    durationMs: 5000,
    icon: HeartPulse,
    highlights: ['Age-aware vitals checks', 'Anti-starvation aging score', 'Auto triggers WhatsApp TRIAGED alert'],
  },
  {
    id: 'display-marshal',
    stepNumber: '05',
    title: 'Waiting Hall TV & Attendant Marshal',
    subtitle: 'Displays Doctor Cabin states (Available / Break / Stopped) without leaking patient PHI.',
    weightLabel: '5.5s · Hall Transparency',
    durationMs: 5500,
    icon: Monitor,
    highlights: ['Initials + short OP token only', 'Break countdown & delay banners', 'Step-Out / Rejoin marshal handling'],
  },
  {
    id: 'doctor-ai',
    stepNumber: '06',
    title: 'Doctor Interface, Controls & AI Advisor',
    subtitle: 'Streaming Ollama/rule diagnosis + Rx suggestions with Break/Stop & Queue Broadcast.',
    weightLabel: '7.5s · Flagship Clinical Studio',
    durationMs: 7500,
    icon: Stethoscope,
    highlights: ['Available / Short Break / Stop buttons', 'Broadcast message to Triage Queue', 'Allergy-safe AI draft + 422 SAFETY_BLOCK'],
  },
  {
    id: 'pharmacy-guard',
    stepNumber: '07',
    title: 'Pharmacy Strip-to-Bag & Picture Guide',
    subtitle: '1-tap verification catches misplaced drug strips before packing Low-Literacy/Elderly kits.',
    weightLabel: '7.5s · Zero Wrong-Bag Errors',
    durationMs: 7500,
    icon: Pill,
    highlights: ['FEFO expiry batch selection', 'Visual + Audio wrong-bag mismatch alert', 'Morning / Afternoon / Night picture bags'],
  },
  {
    id: 'billing-upi',
    stepNumber: '08',
    title: 'Itemized Billing & Instant UPI QR',
    subtitle: 'Transparent fee breakdown with follow-up waiver calculation and webhook settlement.',
    weightLabel: '4.5s · Transparent Checkout',
    durationMs: 4500,
    icon: ReceiptIndianRupee,
    highlights: ['Auto 7-day follow-up fee waiver', 'Zero-confusion UPI payment QR', 'Triggers COMPLETED WhatsApp receipt'],
  },
  {
    id: 'whatsapp-e2e',
    stepNumber: '09',
    title: 'E2E WhatsApp Journey & Medicine Cards',
    subtitle: 'Every stage timestamp, turn link, and visual Medicine Card delivered to WhatsApp.',
    weightLabel: '6.5s · Continuous Patient Loop',
    durationMs: 6500,
    icon: MessageCircle,
    highlights: ['Timestamps across every OPD stage', 'Pictorial SVG Medicine Card attachment', 'PIN-locked /m/:code voice medicine guide'],
  },
];

export default function ShowcasePage() {
  const [activeIdx, setActiveIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<0.75 | 1 | 1.5>(1);
  const [progressPct, setProgressPct] = useState(0);

  const stage = SHOWCASE_STAGES[activeIdx];
  const effectiveDuration = Math.round(stage.durationMs / speed);

  useEffect(() => {
    setProgressPct(0);
    if (!playing) return;

    const tickMs = 80;
    let elapsed = 0;
    const timer = window.setInterval(() => {
      elapsed += tickMs;
      const pct = Math.min(100, (elapsed / effectiveDuration) * 100);
      setProgressPct(pct);
      if (elapsed >= effectiveDuration) {
        window.clearInterval(timer);
        setActiveIdx((prev) => (prev + 1) % SHOWCASE_STAGES.length);
      }
    }, tickMs);

    return () => window.clearInterval(timer);
  }, [activeIdx, playing, effectiveDuration]);

  return (
    <div className="min-h-screen bg-[#FFFCE8] dark:bg-[#0F1A17] text-[#17201D] dark:text-[#ECF5F1] px-4 py-6 sm:px-8">
      <div className="max-w-6xl mx-auto space-y-5">
        {/* Showcase Top Controls */}
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#0B4F44]/15 dark:border-[#5FD4C0]/20 bg-white/95 dark:bg-[#172521] px-5 py-4 shadow-sm">
          <div>
            <div className="flex items-center gap-2">
              <Badge variant="info">Read-Only Paced Walkthrough · Zero DB Mutations</Badge>
              <span className="text-xs font-mono text-ink/75 dark:text-dark-ink/75">
                Stage {activeIdx + 1} / {SHOWCASE_STAGES.length}
              </span>
            </div>
            <h1 className="font-display text-2xl font-bold text-[#0B4F44] dark:text-[#5FD4C0] mt-1">
              VaidyaVani Component-Weighted Live Product Showcase
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setActiveIdx((p) => (p - 1 + SHOWCASE_STAGES.length) % SHOWCASE_STAGES.length)}
              aria-label="Previous showcase stage"
            >
              <SkipBack className="w-4 h-4" />
            </Button>
            <Button size="sm" onClick={() => setPlaying((p) => !p)}>
              {playing ? <Pause className="w-4 h-4 mr-1.5" /> : <Play className="w-4 h-4 mr-1.5" />}
              {playing ? 'Pause' : 'Play'}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setActiveIdx((p) => (p + 1) % SHOWCASE_STAGES.length)}
              aria-label="Next showcase stage"
            >
              <SkipForward className="w-4 h-4" />
            </Button>
            <div className="flex rounded-xl border border-border dark:border-dark-border overflow-hidden text-xs font-bold">
              {([0.75, 1, 1.5] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSpeed(s)}
                  className={`px-2.5 py-1.5 ${
                    speed === s
                      ? 'bg-[#0B4F44] text-white dark:bg-[#5FD4C0] dark:text-[#0F1A17]'
                      : 'bg-white dark:bg-dark-card'
                  }`}
                >
                  {s}x
                </button>
              ))}
            </div>
            <Link
              to="/book"
              className="rounded-xl bg-[#0B4F44] text-white dark:bg-[#5FD4C0] dark:text-[#0F1A17] px-3.5 py-2 text-xs font-bold"
            >
              Try Live Prototype
            </Link>
          </div>
        </header>

        {/* Paced Stage Timeline Strip */}
        <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-9 gap-1.5">
          {SHOWCASE_STAGES.map((st, idx) => {
            const Icon = st.icon;
            const active = idx === activeIdx;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => {
                  setActiveIdx(idx);
                  setProgressPct(0);
                }}
                className={`rounded-xl border p-2 text-left transition ${
                  active
                    ? 'border-[#0B4F44] bg-[#0B4F44] text-white dark:border-[#5FD4C0] dark:bg-[#5FD4C0] dark:text-[#0F1A17]'
                    : 'border-border dark:border-dark-border bg-white/80 dark:bg-[#172521] hover:border-[#0B4F44]/50'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] font-mono opacity-80">
                  <span>{st.stepNumber}</span>
                  <Icon className="w-3.5 h-3.5" />
                </div>
                <p className="text-[11px] font-bold truncate mt-1">{st.title.split(' ')[0]} {st.title.split(' ')[1]}</p>
              </button>
            );
          })}
        </div>

        {/* Active Progress Bar */}
        <div className="h-1.5 w-full rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
          <div
            className="h-full bg-[#0B4F44] dark:bg-[#5FD4C0] transition-[width] duration-75"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Main Component Preview + Annotated Highlights */}
        <div className="grid gap-6 lg:grid-cols-[0.9fr_1.35fr]">
          <Card className="p-6 space-y-4">
            <div className="flex items-center justify-between">
              <Badge variant="success">Stage {stage.stepNumber}</Badge>
              <span className="text-xs font-mono text-ink/75 dark:text-dark-ink/75">{stage.weightLabel}</span>
            </div>
            <div>
              <h2 className="font-display text-2xl font-bold text-[#0B4F44] dark:text-[#5FD4C0]">{stage.title}</h2>
              <p className="text-sm text-ink/75 dark:text-dark-ink/75 mt-1">{stage.subtitle}</p>
            </div>
            <ul className="space-y-2.5 pt-2">
              {stage.highlights.map((h) => (
                <li
                  key={h}
                  className="flex items-start gap-2 rounded-xl border border-border dark:border-dark-border bg-[#FFFCE8]/70 dark:bg-dark-bg/60 px-3 py-2.5 text-xs font-medium"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{h}</span>
                </li>
              ))}
            </ul>
            <p className="text-[11px] text-ink/75 dark:text-dark-ink/75 pt-2">
              Note: This showcase uses isolated static mock states only &mdash; navigating here never alters hospital queue data.
            </p>
          </Card>

          {/* Static Realistic UI Component Preview */}
          <Card className="p-6 border-2 border-[#0B4F44]/20 dark:border-[#5FD4C0]/25 bg-white dark:bg-[#172521]">
            {stage.id === 'qr-booking' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#0B4F44] dark:text-[#5FD4C0]">
                    Static Preview · Patient Booking Pass
                  </span>
                  <Badge variant="success">BOOKED · OTP Verified</Badge>
                </div>
                <div className="flex flex-wrap items-center gap-5 rounded-2xl bg-[#FFFCE8] dark:bg-dark-bg p-4 border border-border dark:border-dark-border">
                  <div className="bg-white p-2 rounded-xl border border-black/10">
                    <QrCodeSvg value="https://vaidyavani.local/book/status/QRBK2026" size={128} />
                  </div>
                  <div className="space-y-2 flex-1 min-w-[210px]">
                    <BarcodeSvg value="VV-BK-QRBK2026" height={42} />
                    <p className="text-xs">
                      <strong>Ananya V. (4y/F)</strong> · Pediatrics Recommended
                    </p>
                    <p className="text-xs text-ink/75 dark:text-dark-ink/75">
                      Dr. Arjun Reddy · Cabin 2 · Today Morning Slot
                    </p>
                  </div>
                </div>
              </div>
            )}

            {stage.id === 'voice-agent' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between rounded-xl bg-[#0B4F44] text-white px-4 py-2.5 text-xs font-bold">
                  <span className="flex items-center gap-2"><PhoneCall className="w-4 h-4" /> EN / HI / TE Voice Call Active</span>
                  <span>00:28</span>
                </div>
                <div className="space-y-2 text-xs">
                  <div className="rounded-xl bg-[#FFFCE8] dark:bg-dark-bg p-3 border border-border">
                    <strong>Caller (HI):</strong> &ldquo;मेरा नाम रमेश नायर है, उम्र 52 साल, फोन 9876543210, तेज बुखार और खांसी है, हाँ बुकिंग करें।&rdquo;
                  </div>
                  <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 p-3 border border-emerald-400/40">
                    <strong>AI Voice Agent:</strong> Extracted Name, Age 52, Phone, Symptoms → Routed to <strong>Dr. Kavitha Rao (Cabin 1)</strong>. Code <code>VCBK2026</code> + OTP sent on WhatsApp.
                  </div>
                </div>
              </div>
            )}

            {stage.id === 'reception-scan' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span>Scanned Code: VV-BK-QRBK2026</span>
                  <Badge variant="info">Returning UHID Matched</Badge>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs rounded-xl bg-[#FFFCE8] dark:bg-dark-bg p-4 border border-border">
                  <div>
                    <span className="text-ink/75">Patient Name</span>
                    <p className="font-bold">Ramesh Nair (52y M)</p>
                  </div>
                  <div>
                    <span className="text-ink/75">Assigned Doctor</span>
                    <p className="font-bold">Dr. Kavitha Rao · Cabin 1</p>
                  </div>
                  <div>
                    <span className="text-ink/75">Complaint</span>
                    <p className="font-bold">High fever &amp; cough</p>
                  </div>
                  <div>
                    <span className="text-ink/75">Issued Live Token</span>
                    <p className="font-bold text-emerald-700 dark:text-emerald-300">OP 14 (REGISTERED)</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <span className="rounded-lg bg-emerald-600 text-white px-3 py-1.5 text-xs font-bold">Approve &amp; Issue OP Token</span>
                  <span className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold">Modify Doctor</span>
                  <span className="rounded-lg border border-rose-300 text-rose-600 px-3 py-1.5 text-xs font-semibold">Reject</span>
                </div>
              </div>
            )}

            {stage.id === 'triage-eta' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-sm">OP 14 · Triaged &amp; Prioritized</span>
                  <Badge variant="warning">P2 Priority · ~12–18 min ETA</Badge>
                </div>
                <div className="grid grid-cols-4 gap-2 text-center text-xs">
                  {[
                    { label: 'BP', val: '128/82' },
                    { label: 'Temp', val: '101.4°F' },
                    { label: 'SpO2', val: '97%' },
                    { label: 'Weight', val: '68 kg' },
                  ].map((v) => (
                    <div key={v.label} className="rounded-xl bg-[#FFFCE8] dark:bg-dark-bg p-3 border border-border">
                      <p className="text-[10px] text-ink/75">{v.label}</p>
                      <p className="font-bold text-sm mt-0.5">{v.val}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {stage.id === 'display-marshal' && (
              <div className="space-y-3">
                <p className="text-xs font-bold uppercase tracking-wider text-ink/75">Waiting Hall Display (Zero-PHI)</p>
                <div className="grid gap-2 sm:grid-cols-2 text-xs">
                  <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 p-3">
                    <div className="flex justify-between font-bold">
                      <span>Dr. Kavitha Rao (Cabin 1)</span>
                      <Badge variant="warning">ON_BREAK · 10m</Badge>
                    </div>
                    <p className="text-[11px] mt-1">Tea / Emergency round · 4 waiting</p>
                  </div>
                  <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-300 p-3">
                    <div className="flex justify-between font-bold">
                      <span>Dr. Arjun Reddy (Cabin 2)</span>
                      <Badge variant="success">AVAILABLE</Badge>
                    </div>
                    <p className="text-[11px] mt-1">Now Serving: OP 12 · 2 waiting</p>
                  </div>
                </div>
              </div>
            )}

            {stage.id === 'doctor-ai' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-sm flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[#0B4F44] dark:text-[#5FD4C0]" />
                    Doctor Cabin 1 · Streaming AI Assistant
                  </span>
                  <div className="flex gap-1 text-[11px] font-bold">
                    <span className="rounded bg-emerald-600 text-white px-2 py-0.5">Available</span>
                    <span className="rounded bg-amber-100 text-amber-800 px-2 py-0.5">Break 15m</span>
                    <span className="rounded bg-rose-100 text-rose-800 px-2 py-0.5">Stop</span>
                  </div>
                </div>
                <div className="rounded-xl bg-[#FFFCE8] dark:bg-dark-bg p-3.5 border border-border text-xs space-y-1.5">
                  <p><strong>AI Differential:</strong> Acute Viral Pyrexia (82%) · Suggested Labs: CBC</p>
                  <p><strong>Inventory-Grounded Draft:</strong> Paracetamol 500mg (1-1-1 × 3d, After Food)</p>
                  <p className="text-emerald-700 dark:text-emerald-300 font-semibold flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5" /> Penicillin excluded automatically (Patient allergy flagged)
                  </p>
                </div>
              </div>
            )}

            {stage.id === 'pharmacy-guard' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-sm">Dawa Saathi Strip-to-Bag Guard</span>
                  <Badge variant="success">100% Bag Match Verified</Badge>
                </div>
                <div className="rounded-xl border border-amber-400 bg-amber-50 dark:bg-amber-950/30 p-2.5 flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>If Cetirizine (Night bag) is placed in Morning bag &rarr; Instant Red + Voice Warning blocks pack!</span>
                </div>
                <div className="flex flex-wrap items-center gap-4 rounded-xl bg-[#FFFCE8] dark:bg-dark-bg p-3 border border-border">
                  <PillTileSvg shape="oval" colour="white" size={44} />
                  <div className="text-xs">
                    <p className="font-bold">Paracetamol 500mg · Morning / Afternoon / Night</p>
                    <p className="text-ink/75 dark:text-dark-ink/75 flex items-center gap-1">
                      <Volume2 className="w-3.5 h-3.5" /> Simple EN / HI / TE Picture Card + Audio Readout
                    </p>
                  </div>
                </div>
              </div>
            )}

            {stage.id === 'billing-upi' && (
              <div className="space-y-3 text-xs">
                <div className="flex justify-between items-center font-bold text-sm">
                  <span>Bill #VV-BL-2026-014</span>
                  <Badge variant="success">SETTLED via UPI</Badge>
                </div>
                <div className="rounded-xl bg-[#FFFCE8] dark:bg-dark-bg p-4 border border-border space-y-1.5">
                  <div className="flex justify-between"><span>Consultation Fee</span><span>₹150</span></div>
                  <div className="flex justify-between"><span>Medicines (9 × Paracetamol + 5 × Cetirizine)</span><span>₹25</span></div>
                  <div className="flex justify-between font-bold text-sm border-t border-border pt-2"><span>Total Paid</span><span>₹175</span></div>
                </div>
              </div>
            )}

            {stage.id === 'whatsapp-e2e' && (
              <div className="space-y-2.5">
                <div className="rounded-xl bg-[#075E54] text-white px-4 py-2 text-xs font-bold flex items-center justify-between">
                  <span>WhatsApp Business · VaidyaVani Clinic Desk</span>
                  <Clock className="w-3.5 h-3.5" />
                </div>
                <div className="rounded-xl bg-[#EFEAE2] dark:bg-[#0B141A] p-3 space-y-2 text-xs">
                  <div className="rounded-lg bg-white dark:bg-[#1F2C34] p-2.5 shadow-sm">
                    <strong>REGISTERED (09:14 AM):</strong> Checked in as OP 14 · Cabin 1 · Est 12–18m · /t/K8M2N4P9
                  </div>
                  <div className="rounded-lg bg-white dark:bg-[#1F2C34] p-2.5 shadow-sm">
                    <strong>MEDICINE_CARD (09:36 AM):</strong> Visual Morning / Afternoon / Night Picture Card ready · PIN-locked /m/M9P4R2T7
                  </div>
                  <div className="rounded-lg bg-white dark:bg-[#1F2C34] p-2.5 shadow-sm">
                    <strong>COMPLETED (09:40 AM):</strong> OPD Visit completed · Paid ₹175 (UPI) · Get well soon!
                  </div>
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

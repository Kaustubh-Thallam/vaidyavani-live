import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  QrCode,
  PhoneCall,
  ScanLine,
  Stethoscope,
  Brain,
  Pill,
  MessageCircle,
  ShieldCheck,
  Zap,
  Smartphone,
  Server,
  Database,
  CheckCircle2,
  ArrowRight,
  Layers,
} from 'lucide-react';
import { Badge, Card } from '../components';

interface ArchStage {
  id: string;
  step: string;
  title: string;
  actor: string;
  subtitle: string;
  techBadge: string;
  icon: typeof QrCode;
  highlights: string[];
  route: string;
}

const E2E_STAGES: ArchStage[] = [
  {
    id: 'booking',
    step: '01',
    title: 'QR & Voice Calling Pre-Booking',
    actor: 'Patient / Caregiver',
    subtitle: 'Book OP in EN / HI / TE before reaching clinic',
    techBadge: 'QR + Code128B Barcode · 4-digit OTP · EN/HI/TE Voice Agent',
    icon: QrCode,
    highlights: [
      'Hospital entrance QR or home mobile self-registration (/book)',
      'Conversational Voice Calling Agent extracts Name, Phone, Age, Symptoms & Verbal Consent',
      'Deterministic Specialist Recommender maps age & symptoms to department + fastest available Doctor',
      'Issues Crockford Booking Code, scannable QR, and Code128B Barcode Pass',
    ],
    route: '/book',
  },
  {
    id: 'reception',
    step: '02',
    title: '1-Scan Reception Check-In & Triage',
    actor: 'Receptionist & Triage Nurse',
    subtitle: 'Zero-retyping arrival confirmation -> live OP Token',
    techBadge: 'Atomic findOneAndUpdate 409 Lock · USB/Camera Scanner',
    icon: ScanLine,
    highlights: [
      'Barcode / QR scan auto-hydrates patient details in <1s with Approve / Modify / Reject controls',
      'Matches returning patients safely via HMAC-SHA256 blind-indexed phone lookup',
      'Prevents duplicate OP tokens under simultaneous double-scans with atomic 409 lock',
      'Immediately emits Socket.IO queue updates, ETA recompute & WhatsApp REGISTERED timestamp',
    ],
    route: '/reception',
  },
  {
    id: 'doctor-controls',
    step: '03',
    title: 'Doctor Availability & Triage Queue Controls',
    actor: 'Doctor & Attendant Marshal',
    subtitle: 'Live cabin state + instant queue communication',
    techBadge: 'AVAILABLE / ON_BREAK / STOPPED · Queue Broadcast · Batch Reassign',
    icon: Stethoscope,
    highlights: [
      'One-tap Available, Short Break (with countdown timer) or Stop Consultation controls',
      'Server enforces 409 block if Doctor attempts call-next while On Break or Stopped',
      'Broadcast Message to Triage Queue updates Nurses + waiting patients via WhatsApp simultaneously',
      'Batch Reassign transfers waiting queue to an open colleague cabin with updated ETAs',
    ],
    route: '/doctor',
  },
  {
    id: 'ai-clinical',
    step: '04',
    title: 'Doctor Interface & AI Clinical Advisor',
    actor: 'Licensed Doctor + Local Ollama / Rules',
    subtitle: 'Streaming decision support grounded against allergies & stock',
    techBadge: 'Ollama SSE Streaming · Deterministic Fallback · 422 SAFETY_BLOCK',
    icon: Brain,
    highlights: [
      'Streams differential diagnoses, suggested lab orders, stock-verified medications & advice',
      'Auto-discovers local Ollama models (127.0.0.1:11434) with instant zero-key rule fallback',
      'Excludes known patient allergies and enforces pediatric mg/kg & max-dose checks',
      'Licensed doctor must review and sign; final Rx still passes deterministic 422 SAFETY_BLOCK',
    ],
    route: '/doctor',
  },
  {
    id: 'pharmacy',
    step: '05',
    title: 'Pharmacy Strip-to-Bag & Picture Medicine Cards',
    actor: 'Pharmacist & Elderly / Low-Literacy Patient',
    subtitle: 'Eliminates wrong-bag misplacement & complex dosing confusion',
    techBadge: '1-Tap Strip-to-Bag Guard · Kit A/B/C · Pictorial SVG Card + Voice',
    icon: Pill,
    highlights: [
      'FEFO batch dispensing prevents expired stock or oversell via atomic transactions',
      'Mandatory Strip-to-Bag verification alerts visually + audibly if a strip targets the wrong slot bag',
      'Generates bilingual Visual Pictorial Medicine Card SVG (Morning / Afternoon / Night / SOS + food icons)',
      'Unlocks Audio & Picture Medicine Hub (/m/:code) via 4-digit birth-year PIN',
    ],
    route: '/pharmacy',
  },
  {
    id: 'whatsapp',
    step: '06',
    title: 'End-to-End WhatsApp Patient Journey',
    actor: 'Patient & Caregiver WhatsApp',
    subtitle: 'Every transition, cabin, timestamp & Medicine Card delivered',
    techBadge: 'NotificationOutbox Idempotency · Meta Cloud v21.0 Ready',
    icon: MessageCircle,
    highlights: [
      'Fires timestamped updates across BOOKING_OTP -> BOOKED -> REGISTERED -> TRIAGED -> WITH_DOCTOR -> PHARMACY -> BILLING -> COMPLETED',
      'Delivers Visual Pictorial Medicine Card on dispense to eliminate lost paper slips',
      'Supports two-way replies: "1" to rejoin missed turn, "TRACK <CODE>", "STOP" for DPDP opt-out',
      'Strict zero-PHI hygiene: clinic messages omit sensitive diagnoses unless PIN-unlocked',
    ],
    route: '/admin/outbox',
  },
];

const FEATURE_CATEGORIES: Array<{
  role: string;
  accent: string;
  items: string[];
}> = [
  {
    role: 'Patient & Caregiver Self-Service',
    accent: 'border-[#0B4F44]/30',
    items: [
      'Entrance QR Self-Registration (/book) in EN / HI / TE',
      'Voice Calling Agent phone booking with conversational slot extraction & verbal consent',
      '4-digit OTP lock verification (5-try brute-force lockout) + Self-Check-In option',
      'QR + Code128B Express Booking Pass (/book/status/:code)',
      'Zero-PHI Live Turn Tracker (/t/:code) with 20m Step-Out & Absent Rejoin',
      'PIN-Locked Audio & Picture Medicine Hub (/m/:code) with pill shape/colour finder & voice readout',
      'Full E2E WhatsApp status & Visual Medicine Card thread',
    ],
  },
  {
    role: 'Reception & Registration Desk',
    accent: 'border-sky-500/30',
    items: [
      '1-Scan QR/Barcode Lookup & Approve/Modify/Reject modal (atomic double-scan protection)',
      'Printable Clinic Entrance QR Booking Poster',
      'Voice intake extractor (browser STT + deterministic EN/HI/TE + Ollama LLM)',
      'Automated Specialist Recommendation + live per-doctor queue wait comparison',
      'Upfront transparent OP fee estimator & returning patient UHID lookup',
    ],
  },
  {
    role: 'Nurse, Triage & Attendant Marshal',
    accent: 'border-amber-500/30',
    items: [
      'Fast vitals entry (BP, Temp, SpO2, Pulse, Weight) with pediatric ageMonths validation',
      'P1-P5 Triage Priority assignment with mandatory audit trail on overrides',
      'Attendant Marshal Board tracking Doctor Break/Stop states, Stepped-Out & No-Show patients',
      'Real-time Public Waiting Room TV Display (/display) without PHI exposure',
    ],
  },
  {
    role: 'Doctor Cabin & Clinical AI',
    accent: 'border-emerald-500/30',
    items: [
      '1-click Available / Short Break (10-30m countdown) / Stop Consultation toggle',
      'Broadcast custom message to Triage Nurse & Waiting Queue via WhatsApp',
      'Batch Reassign queue to active colleague doctors',
      'Streaming AI Clinical Advisor (Ollama local models + instant deterministic fallback)',
      'Deterministic Clinical Safety Engine (422 SAFETY_BLOCK for allergy, pediatric mg/kg, max dose, interactions)',
      'Lab order tracking, structured Rx builder, consultation templates & FHIR R4 export',
    ],
  },
  {
    role: 'Pharmacy, Billing & Admin Governance',
    accent: 'border-purple-500/30',
    items: [
      'Strip-to-Bag Slot Mismatch Guard with visual/audio warning',
      'FEFO batch dispensing, Kit A/B/C counter Teach-Back & Visual Picture Card print + WhatsApp dispatch',
      'Transparent itemized billing with UPI QR generator & signed webhook settlement',
      'WhatsApp & SMS Notification Outbox viewer, inbound reply simulator, DPDP export/erasure',
      'Tamper-evident hash-chained AuditLog + Insights + Read-Only /showcase + RUM Web Vitals',
    ],
  },
];

export default function ArchitecturePage() {
  const [selectedId, setSelectedId] = useState<string>(E2E_STAGES[0].id);
  const selected = E2E_STAGES.find((s) => s.id === selectedId) || E2E_STAGES[0];

  return (
    <div className="min-h-screen bg-[#FFFCE8] dark:bg-[#0F1A17] text-[#17201D] dark:text-[#ECF5F1] px-4 py-6 sm:px-8">
      <div className="max-w-6xl mx-auto space-y-8">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#0B4F44]/15 dark:border-[#5FD4C0]/20 bg-white/90 dark:bg-[#172521] p-6 shadow-sm">
          <div>
            <Badge variant="info">Judge Walkthrough · Complete E2E Blueprint</Badge>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B4F44] dark:text-[#5FD4C0] mt-2">
              VaidyaVani V2.1 End-to-End Architecture &amp; Feature Catalog
            </h1>
            <p className="text-sm text-ink/70 dark:text-dark-ink/70 mt-1 max-w-2xl">
              Built for automated OPD flow from patient pre-arrival voice/QR booking through safety-checked clinical AI, error-proof pharmacy bags, and WhatsApp visual guidance.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              to="/showcase"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B4F44] text-white dark:bg-[#5FD4C0] dark:text-[#0F1A17] px-4 py-2 text-xs font-bold shadow-sm hover:opacity-90"
            >
              Open Read-Only Showcase <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              to="/book"
              className="inline-flex items-center gap-1.5 rounded-xl border border-border dark:border-dark-border px-4 py-2 text-xs font-bold hover:bg-black/5 dark:hover:bg-white/5"
            >
              Try Patient Booking
            </Link>
          </div>
        </header>

        {/* Visual Interactive E2E Flow Diagram */}
        <section aria-labelledby="e2e-flow-heading" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="e2e-flow-heading" className="font-display text-xl font-bold flex items-center gap-2">
              <Layers className="w-5 h-5 text-[#0B4F44] dark:text-[#5FD4C0]" />
              6-Stage Automated OPD Pipeline (Click Any Stage to Inspect)
            </h2>
            <span className="text-xs text-ink/75 dark:text-dark-ink/75">
              Socket.IO real-time sync + WhatsApp updates triggered at every arrow
            </span>
          </div>

          <div className="grid gap-3 md:grid-cols-3 lg:grid-cols-6">
            {E2E_STAGES.map((stage, idx) => {
              const Icon = stage.icon;
              const isSelected = stage.id === selectedId;
              return (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() => setSelectedId(stage.id)}
                  className={`relative text-left rounded-2xl border p-4 transition-all ${
                    isSelected
                      ? 'border-[#0B4F44] bg-[#0B4F44] text-white dark:border-[#5FD4C0] dark:bg-[#5FD4C0] dark:text-[#0F1A17] shadow-md -translate-y-0.5'
                      : 'border-border dark:border-dark-border bg-white dark:bg-[#172521] hover:border-[#0B4F44]/50'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-mono text-xs font-bold opacity-75">STAGE {stage.step}</span>
                    <Icon className="w-4 h-4" />
                  </div>
                  <p className="font-bold text-sm leading-snug">{stage.title}</p>
                  <p className={`text-[11px] mt-1 ${isSelected ? 'opacity-90' : 'text-ink/75 dark:text-dark-ink/75'}`}>
                    {stage.actor}
                  </p>
                  {idx < E2E_STAGES.length - 1 && (
                    <ArrowRight
                      className="hidden lg:block absolute -right-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#0B4F44] dark:text-[#5FD4C0] bg-[#FFFCE8] dark:bg-[#0F1A17] rounded-full"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Selected Stage Detail Inspector */}
          <Card className="p-6 border-2 border-[#0B4F44]/20 dark:border-[#5FD4C0]/25 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-xs font-mono font-bold text-[#0B4F44] dark:text-[#5FD4C0]">
                  STAGE {selected.step} · {selected.actor.toUpperCase()}
                </span>
                <h3 className="font-display text-xl font-bold mt-0.5">{selected.title}</h3>
                <p className="text-xs text-ink/70 dark:text-dark-ink/70">{selected.subtitle}</p>
              </div>
              <Badge variant="success">{selected.techBadge}</Badge>
            </div>
            <ul className="grid gap-2 sm:grid-cols-2">
              {selected.highlights.map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-2 rounded-xl border border-border dark:border-dark-border bg-[#FFFCE8]/70 dark:bg-dark-bg/60 p-3 text-xs leading-relaxed"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <div className="flex justify-end">
              <Link
                to={selected.route}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#0B4F44] dark:text-[#5FD4C0] hover:underline"
              >
                Open Live Module ({selected.route}) &rarr;
              </Link>
            </div>
          </Card>
        </section>

        {/* System Stack & Resilience Layers Diagram */}
        <section className="space-y-3">
          <h2 className="font-display text-xl font-bold">System Stack, Automation &amp; Security Diagram</h2>
          <div className="grid gap-4 md:grid-cols-4">
            <Card className="p-4 space-y-2">
              <div className="flex items-center gap-2 font-bold text-sm text-[#0B4F44] dark:text-[#5FD4C0]">
                <Smartphone className="w-4 h-4" />
                <span>Edge &amp; Mobile Clients</span>
              </div>
              <p className="text-xs text-ink/75 dark:text-dark-ink/75 leading-relaxed">
                React 19 + Vite lazy route chunks + Service Worker + Single-File Mobile APK HTML (<code>vaidyavani-mobile.html</code>) using Bearer JWT + Web Speech API + Code128B SVG.
              </p>
            </Card>
            <Card className="p-4 space-y-2">
              <div className="flex items-center gap-2 font-bold text-sm text-[#0B4F44] dark:text-[#5FD4C0]">
                <Server className="w-4 h-4" />
                <span>Stateless Express API Tier</span>
              </div>
              <p className="text-xs text-ink/75 dark:text-dark-ink/75 leading-relaxed">
                Node 24 TypeScript API with Brotli/Gzip compression, Redis/TTL response caching, Socket.IO real-time sync, Helmet CSP, RBAC + CSRF, and W3C <code>traceparent</code> telemetry.
              </p>
            </Card>
            <Card className="p-4 space-y-2">
              <div className="flex items-center gap-2 font-bold text-sm text-[#0B4F44] dark:text-[#5FD4C0]">
                <Brain className="w-4 h-4" />
                <span>Hybrid AI + Safety Gate</span>
              </div>
              <p className="text-xs text-ink/75 dark:text-dark-ink/75 leading-relaxed">
                Local Ollama SSE streaming (auto-discovered models) + zero-key deterministic EN/HI/TE voice &amp; clinical rules. Every Rx passes mandatory deterministic <code>422 SAFETY_BLOCK</code>.
              </p>
            </Card>
            <Card className="p-4 space-y-2">
              <div className="flex items-center gap-2 font-bold text-sm text-[#0B4F44] dark:text-[#5FD4C0]">
                <Database className="w-4 h-4" />
                <span>Encrypted Persistence</span>
              </div>
              <p className="text-xs text-ink/75 dark:text-dark-ink/75 leading-relaxed">
                MongoDB 8 with pooled connections, AES-256-GCM field PII encryption + HMAC blind indexes, hash-chained <code>AuditLog</code>, atomic FEFO stock &amp; <code>NotificationOutbox</code>.
              </p>
            </Card>
          </div>
        </section>

        {/* Complete Feature Matrix */}
        <section aria-labelledby="feature-catalog-heading" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="feature-catalog-heading" className="font-display text-xl font-bold flex items-center gap-2">
              <Zap className="w-5 h-5 text-[#0B4F44] dark:text-[#5FD4C0]" />
              Complete Application Feature List
            </h2>
            <div className="flex items-center gap-2 text-xs text-ink/75 dark:text-dark-ink/75">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>DPDP Consent &amp; Role-Based Access Across All Desks</span>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {FEATURE_CATEGORIES.map((cat) => (
              <Card key={cat.role} className={`p-5 border-t-4 ${cat.accent} space-y-3`}>
                <h3 className="font-display text-base font-bold text-[#0B4F44] dark:text-[#5FD4C0]">
                  {cat.role}
                </h3>
                <ul className="space-y-2">
                  {cat.items.map((feat) => (
                    <li key={feat} className="flex items-start gap-2 text-xs leading-relaxed text-ink/85 dark:text-dark-ink/85">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

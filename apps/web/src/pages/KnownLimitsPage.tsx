import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { FlagBanner } from '../components/FlagBanner';
import { useAuthStore } from '../lib/auth-store';
import { useTheme } from '../hooks/useTheme';
import {
  AlertTriangle,
  ArrowLeft,
  Cpu,
  Database,
  FileWarning,
  Lock,
  Mic,
  Moon,
  ShieldAlert,
  Sun,
} from 'lucide-react';

const LIMIT_CARDS = [
  {
    icon: ShieldAlert,
    badge: 'Not SaMD / CDSCO Uncertified',
    title: 'Clinical Decision Support Only — Never Autonomous Diagnosis',
    points: [
      'AI extraction populates candidate fields with confidence scores; a licensed clinician must inspect and sign every consultation, triage urgency override, lab interpretation, and pharmacy dispense.',
      'Out-of-scope dosage forms (injectables, insulin units, tapering regimens) and high-alert drug classes are flagged for mandatory pharmacist in-person verification.',
      'This system is NOT certified under CDSCO Medical Device Rules (2017) as Software as a Medical Device (SaMD).',
    ],
  },
  {
    icon: FileWarning,
    badge: 'Requires Pharmacist Sign-Off',
    title: 'Synthetic Seed & CSV Formulary Data',
    points: [
      'Seeded medications, dosing ceilings, pediatric mg/kg limits, drug-drug interactions, and prices are synthetic demo reference values marked demo_unverified.',
      'Hospital pharmacists and clinical leads must verify and sign each formulary item under Admin Settings -> Formulary Governance before printing clinical kits.',
    ],
  },
  {
    icon: Cpu,
    badge: 'Default Simulated Gateways',
    title: 'External Messaging, Ollama AI, ABHA & Payment Gateways',
    points: [
      'Out-of-the-box deployments run MESSAGING_PROVIDER=simulated, ABHA_PROVIDER=simulated, and PAYMENT_PROVIDER=simulated with zero external credentials — Meta Cloud WhatsApp v21.0 payloads and Medicine Cards simulate seamlessly in the in-app WhatsApp Thread Viewer.',
      'Local Ollama AI Clinical Advisor (127.0.0.1:11434) automatically falls back to deterministic zero-key clinical rules whenever Ollama is unavailable or slow, while final Rx approval still enforces deterministic 422 SAFETY_BLOCK.',
      'Patient care, ABHA bundles, and DPDP workflows align conceptually with NHA ABDM and India DPDP Act 2023 principles but hold zero official ABDM M1–M3 or DPDP audit certification.',
    ],
  },
  {
    icon: Mic,
    badge: 'Audio & Redaction Constraints',
    title: 'Multilingual Voice Accuracy & Redaction',
    points: [
      'Browser Web Speech availability depends on Chrome/Edge speech engines; offline rule parsing and Wispr Flow dictation remain zero-key fallbacks in noisy clinic waiting halls.',
      'When external LLM fallback is enabled (EXTRACTION_PROVIDER=llm), regex-based redaction replaces phone numbers, ABHA IDs, and patient names with placeholders prior to outbound transfer.',
    ],
  },
  {
    icon: Database,
    badge: 'Deployment Topology',
    title: 'Standalone MongoDB, Socket Adapter & Local Key Fallback',
    points: [
      'Single-node Docker Compose runs standalone MongoDB (optimistic_fallback using version checks and atomic findOneAndUpdate) rather than multi-document replica-set ACID transactions.',
      'Realtime Socket.IO uses an in-memory adapter unless REDIS_URL is provisioned; production environments must disable ALLOW_DEMO_SECRETS and supply KMS-backed PII_ENCRYPTION_KEY and PII_HMAC_KEY.',
    ],
  },
  {
    icon: Lock,
    badge: 'Pilot Evaluation Honesty',
    title: 'Measured Metrics vs. Prospective Adherence Hypotheses',
    points: [
      'Metrics below statistical minimum sample guards (n < 30 settled ETA snapshots; n < 10 teach-back/reminder samples; zero paper baseline) strictly display "Needs more data".',
      'Medication adherence improvement from Kit A/B/C and teach-back is a prospective pilot hypothesis to be measured clinically, not a pre-proven trial outcome.',
    ],
  },
] as const;

export function KnownLimitsPage() {
  const user = useAuthStore((s) => s.user);
  const { theme, setTheme } = useTheme();
  const isDark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const healthQ = useQuery({
    queryKey: ['public-health-known-limits'],
    queryFn: async () => {
      const res = await fetch('/api/v1/health');
      return res.json();
    },
  });

  const health = healthQ.data;

  return (
    <div className="min-h-screen bg-cream dark:bg-dark-bg text-ink dark:text-dark-ink px-4 py-8">
      <main className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Badge variant="warning" className="gap-1.5 mb-2">
              <AlertTriangle size={12} /> Honest Architecture &amp; Scope Disclosure
            </Badge>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-primary dark:text-dark-primary">
              VaidyaVani · Known Limits &amp; Assumptions
            </h1>
            <p className="text-sm text-ink/80 dark:text-dark-ink/80 mt-1">
              Transparent runtime boundaries for hospital owners, clinicians, compliance reviewers, and judges.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setTheme(isDark ? 'light' : 'dark')}
              aria-label={isDark ? 'Light theme' : 'Dark theme'}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-card text-xs font-medium min-h-[44px]"
            >
              {isDark ? <Sun size={14} /> : <Moon size={14} />}
              {isDark ? 'Light' : 'Dark'}
            </button>
            <Link
              to={user ? '/' : '/login'}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-card text-sm font-medium hover:border-primary/40 min-h-[44px]"
            >
              <ArrowLeft size={15} />
              {user ? 'Back to Overview' : 'Back to Sign In'}
            </Link>
          </div>
        </div>

        <FlagBanner variant="info" title="Zero certification claim statement">
          VaidyaVani does NOT claim regulatory clearance (CDSCO, ABDM production certification, or formal DPDP audit sign-off). All seeded patients and prescriptions are 100% synthetic.
        </FlagBanner>

        {health && (
          <Card padding="md">
            <h2 className="font-display text-lg font-semibold text-ink dark:text-dark-ink">Live Instance Runtime Posture (/api/v1/health)</h2>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mt-3 text-xs">
              <div className="p-3 rounded-xl bg-ink/5 dark:bg-dark-ink/5">
                <p className="text-ink/75 dark:text-dark-ink/75">Database Mode</p>
                <p className="font-mono font-semibold mt-0.5">{health.transactionMode || 'unknown'}</p>
              </div>
              <div className="p-3 rounded-xl bg-ink/5 dark:bg-dark-ink/5">
                <p className="text-ink/75 dark:text-dark-ink/75">Socket Adapter</p>
                <p className="font-mono font-semibold mt-0.5">{health.socketAdapter || 'in-memory'}</p>
              </div>
              <div className="p-3 rounded-xl bg-ink/5 dark:bg-dark-ink/5">
                <p className="text-ink/75 dark:text-dark-ink/75">PII Encryption</p>
                <p className="font-semibold mt-0.5">{health.encryption?.enabled ? 'AES-256-GCM' : 'Disabled'}</p>
              </div>
              <div className="p-3 rounded-xl bg-ink/5 dark:bg-dark-ink/5">
                <p className="text-ink/75 dark:text-dark-ink/75">Clinic-Edge LAN</p>
                <p className="font-semibold mt-0.5">{health.clinicEdgeMode ? 'Buffered Offline' : 'Online'}</p>
              </div>
              <div className="p-3 rounded-xl bg-ink/5 dark:bg-dark-ink/5">
                <p className="text-ink/75 dark:text-dark-ink/75">Adapters</p>
                <p className="font-mono font-semibold mt-0.5">
                  {health.adapters?.messaging?.provider}/{health.adapters?.payment?.provider}
                </p>
              </div>
            </div>
          </Card>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {LIMIT_CARDS.map((card) => {
            const Icon = card.icon;
            return (
              <Card key={card.title} padding="lg">
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <Icon size={18} className="text-primary dark:text-dark-primary shrink-0" />
                    <h2 className="font-display text-lg font-semibold text-ink dark:text-dark-ink">{card.title}</h2>
                  </div>
                </div>
                <Badge variant="default" className="mb-3">{card.badge}</Badge>
                <ul className="space-y-2 text-xs leading-relaxed text-ink/85 dark:text-dark-ink/85 list-disc pl-4">
                  {card.points.map((pt, idx) => (
                    <li key={idx}>{pt}</li>
                  ))}
                </ul>
              </Card>
            );
          })}
        </div>
      </main>
    </div>
  );
}

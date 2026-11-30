import { Modal } from './Modal';
import { Badge } from './Badge';
import { Mic, ShieldCheck, Sparkles, ArrowRight, HeartHandshake, Keyboard } from 'lucide-react';

interface WisprArchitectureModalProps {
  open: boolean;
  onClose: () => void;
}

const LAYERS = [
  {
    step: '01',
    title: 'Ambient Speech Capture (Wispr Flow + Mic)',
    badge: 'Caps Lock / W',
    icon: Mic,
    description:
      'Staff hold Caps Lock (Wispr Flow) or tap Mic and speak naturally in English, हिन्दी, తెలుగు, or Hinglish/Tenglish — replacing 25+ clicks & form fields across 6 clinic desks.',
  },
  {
    step: '02',
    title: 'PII Redaction & Indic Multi-Field Extraction',
    badge: 'EN · HI · TE',
    icon: Sparkles,
    description:
      'Phone numbers, ABHA IDs, and names are redacted before optional LLM calls. Native Devanagari/Telugu dictionaries + Indic numerals map 1 sentence into Zod-validated JSON with field confidence.',
  },
  {
    step: '03',
    title: 'Deterministic Clinical Safety Guard',
    badge: 'Zero-Hallucination',
    icon: ShieldCheck,
    description:
      'Pure TypeScript clinical rules inspect allergies, adult + pediatric mg/kg limits, drug interactions, formulary governance, and atomic FEFO pharmacy stock — voice never bypasses clinician safety.',
  },
  {
    step: '04',
    title: 'Speak-to-Execute & Bilingual Patient Care Card',
    badge: 'End-to-End Loop',
    icon: HeartHandshake,
    description:
      'Trailing spoken commands advance visits across Reception → Triage → Doctor → Lab → Pharmacy → Billing, update the lobby /display TV, and issue an audio Care Card with voice Teach-Back.',
  },
];

export function WisprArchitectureModal({ open, onClose }: WisprArchitectureModalProps) {
  return (
    <Modal open={open} onClose={onClose} title="How Wispr Flow Powers VaidyaVani" size="lg">
      <div className="space-y-4">
        <div className="rounded-xl p-3.5 bg-primary/5 dark:bg-dark-primary/10 border border-primary/20 dark:border-dark-primary/25 text-sm">
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <Badge variant="primary">Scaler × Wispr Flow · Build for Bharat</Badge>
            <span className="inline-flex items-center gap-1 text-xs text-ink/75 dark:text-dark-ink/75">
              <Keyboard size={12} /> Eliminates manual OPD form-filling
            </span>
          </div>
          <p className="text-ink/85 dark:text-dark-ink/85 leading-relaxed">
            In Indian outpatient clinics, staff spend ~4 minutes per patient typing across 6 separate forms.
            <strong> Wispr Flow</strong> provides accurate, noise-resilient multilingual dictation directly into VaidyaVani’s armed voice canvas, while deterministic rules keep clinical decisions safe.
          </p>
        </div>

        <div className="space-y-2.5">
          {LAYERS.map((layer) => (
            <div
              key={layer.step}
              className="flex items-start gap-3 p-3.5 rounded-xl border border-border dark:border-dark-border bg-cream/60 dark:bg-dark-bg/60"
            >
              <div className="w-9 h-9 rounded-xl bg-primary/10 dark:bg-dark-primary/15 text-primary dark:text-dark-primary flex items-center justify-center shrink-0">
                <layer.icon size={18} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-mono font-bold text-primary dark:text-dark-primary">
                    LAYER {layer.step}
                  </span>
                  <h3 className="text-sm font-semibold text-ink dark:text-dark-ink">{layer.title}</h3>
                  <Badge variant="default" className="text-[10px]">{layer.badge}</Badge>
                </div>
                <p className="text-xs text-ink/75 dark:text-dark-ink/75 mt-1 leading-relaxed">
                  {layer.description}
                </p>
              </div>
            </div>
          ))}
        </div>

        <div className="rounded-xl p-3 border border-border dark:border-dark-border bg-ink/[0.03] dark:bg-dark-ink/[0.04] text-xs space-y-1.5">
          <p className="font-semibold text-ink dark:text-dark-ink flex items-center gap-1.5">
            <ArrowRight size={13} className="text-primary dark:text-dark-primary" />
            Try in 5 seconds on any desk
          </p>
          <p className="text-ink/75 dark:text-dark-ink/75">
            Press <kbd className="px-1.5 py-0.5 rounded bg-ink/10 dark:bg-dark-ink/10 font-mono">W</kbd> to arm Wispr Flow, hold <kbd className="px-1.5 py-0.5 rounded bg-ink/10 dark:bg-dark-ink/10 font-mono">Caps Lock</kbd> and speak (or click any EN/HI/TE sample chip inside Voice Console) to watch multi-field extraction + tap savings update live.
          </p>
        </div>
      </div>
    </Modal>
  );
}

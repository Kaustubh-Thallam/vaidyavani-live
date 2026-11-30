import { useState, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Card, CardTitle } from '../components/Card';
import { Button } from '../components/Button';
import { Badge } from '../components/Badge';
import { toast } from '../components/Toast';
import {
  registerPatient, recordVitals, transitionVisit, saveConsultation,
  approveConsultation, dispenseItems, createBill, settleBill, generateCareCardLink,
} from '../lib/api-actions';
import { Play, Square, ExternalLink, CheckCircle2, Sparkles } from 'lucide-react';

interface DemoStep {
  title: string;
  detail: string;
}

const STEPS: DemoStep[] = [
  { title: 'Reception (Voice intake)', detail: '"patient name is Kavya Rao age 28 female fever headache allergic to penicillin"' },
  { title: 'Triage (Vitals + Priority)', detail: '"BP 142/90 pulse 102 temp 101.4 F spo2 96" -> computes URGENT priority' },
  { title: 'Doctor (Consult + Safety)', detail: 'Prescribes Paracetamol 500mg BD × 5d (no allergy conflict, lab-skip to Pharmacy)' },
  { title: 'Pharmacy (Dispense)', detail: 'Dispenses 10 tablets of Paracetamol 500mg and updates stock' },
  { title: 'Billing (UPI Simulated)', detail: 'Creates itemized ₹370 bill and settles via simulated UPI QR' },
  { title: 'Patient Care Card', detail: 'Issues signed expiring bilingual Care Card with audio & teach-back' },
];

export function GuidedDemoRunner() {
  const queryClient = useQueryClient();
  const [running, setRunning] = useState(false);
  const [currentStep, setCurrentStep] = useState(-1);
  const [careCardUrl, setCareCardUrl] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);
  const cancelledRef = useRef(false);

  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  async function runGuidedDemo() {
    cancelledRef.current = false;
    setRunning(true);
    setFinished(false);
    setCareCardUrl(null);
    setCurrentStep(0);

    try {
      // Step 1: Reception
      const reg = await registerPatient({
        name: `Kavya Rao (Demo)`,
        age: 28,
        sex: 'female',
        phone: '+919876500123',
        preferredLanguage: 'en',
        allergies: ['penicillin'],
        complaint: 'Fever, Headache',
        consent: { givenAt: new Date().toISOString(), method: 'digital', version: '1.0' },
      }) as any;
      queryClient.invalidateQueries({ queryKey: ['pipeline'] });
      if (cancelledRef.current) return;
      await sleep(700);

      // Step 2: Triage
      setCurrentStep(1);
      await recordVitals({
        visitId: reg.visit._id,
        systolic: 142,
        diastolic: 90,
        pulse: 102,
        temperatureF: 101.4,
        spo2: 96,
        weightKg: 58,
        source: 'voice',
      });
      queryClient.invalidateQueries({ queryKey: ['pipeline'] });
      if (cancelledRef.current) return;
      await sleep(700);

      // Step 3: Doctor consult + approve (visit version is now 1 after REGISTERED -> TRIAGED)
      setCurrentStep(2);
      await transitionVisit(reg.visit._id, 'WITH_DOCTOR', 1, 'TRIAGED');
      const consult = await saveConsultation({
        visitId: reg.visit._id,
        complaint: 'Fever and headache for 3 days',
        diagnosis: 'Acute Viral Fever',
        medications: [
          { drugCode: 'PARA500', name: 'Paracetamol 500mg', doseMg: 500, frequency: 'BD', days: 5, instructions: 'After food' },
        ],
        labOrders: [],
        followUpDays: 5,
      }) as any;
      await approveConsultation(consult.consultation._id, 0);
      queryClient.invalidateQueries({ queryKey: ['pipeline'] });
      if (cancelledRef.current) return;
      await sleep(700);

      // Step 4: Pharmacy dispense
      setCurrentStep(3);
      await dispenseItems({
        visitId: reg.visit._id,
        items: [{ drugCode: 'PARA500', name: 'Paracetamol 500mg', qty: 10 }],
      });
      queryClient.invalidateQueries({ queryKey: ['pipeline'] });
      if (cancelledRef.current) return;
      await sleep(700);

      // Step 5: Billing settle
      setCurrentStep(4);
      const bill = await createBill({
        visitId: reg.visit._id,
        items: [
          { description: 'Consultation fee', amount: 300, qty: 1 },
          { description: 'Vitals recording', amount: 50, qty: 1 },
          { description: 'Paracetamol 500mg × 10', amount: 20, qty: 1 },
        ],
        total: 370,
        status: 'PENDING',
      }) as any;
      await settleBill(bill._id, 'upi', 0);
      queryClient.invalidateQueries({ queryKey: ['pipeline'] });
      if (cancelledRef.current) return;
      await sleep(500);

      // Step 6: Care Card
      setCurrentStep(5);
      const link = await generateCareCardLink(reg.visit._id);
      setCareCardUrl(link.url);
      setFinished(true);
      toast.success('Guided demo completed a full visit from Reception to Care Card.');
    } catch (err: any) {
      toast.error(err?.message || 'Guided demo requires Admin permissions or signed-in access for all desks.');
    } finally {
      setRunning(false);
    }
  }

  function stopDemo() {
    cancelledRef.current = true;
    setRunning(false);
    toast.info('Guided demo skipped.');
  }

  return (
    <Card padding="md" className="mb-6 border-primary/25 bg-primary/5 dark:bg-primary/10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles size={16} className="text-primary dark:text-dark-primary" />
            <CardTitle>Guided demo walkthrough</CardTitle>
            <Badge variant="primary">6 desks end-to-end</Badge>
          </div>
          <p className="text-xs text-ink/75 dark:text-dark-ink/75 mt-1">
            Automatically executes a live visit across Reception, Triage, Doctor, Pharmacy, Billing, and Care Card on real APIs.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!running ? (
            <Button size="sm" onClick={runGuidedDemo} icon={<Play size={14} />}>
              {finished ? 'Run demo again' : 'Play guided demo'}
            </Button>
          ) : (
            <Button size="sm" variant="danger" onClick={stopDemo} icon={<Square size={14} />}>
              Skip demo
            </Button>
          )}
          {careCardUrl && (
            <Button
              size="sm"
              variant="secondary"
              icon={<ExternalLink size={14} />}
              onClick={() => window.open(careCardUrl, '_blank', 'noopener,noreferrer')}
            >
              Open Care Card
            </Button>
          )}
        </div>
      </div>

      {currentStep >= 0 && (
        <div className="mt-4 space-y-2">
          <div className="h-2 rounded-full bg-ink/10 dark:bg-dark-ink/10 overflow-hidden">
            <div
              className="h-full bg-primary dark:bg-dark-primary transition-all duration-500"
              style={{ width: `${Math.round(((currentStep + (finished ? 1 : 0.5)) / STEPS.length) * 100)}%` }}
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-2">
            {STEPS.map((s, idx) => {
              const done = finished || idx < currentStep;
              const active = running && idx === currentStep;
              return (
                <div
                  key={s.title}
                  className={`p-2.5 rounded-xl border text-xs ${
                    active ? 'border-primary bg-white dark:bg-dark-card font-medium'
                      : done ? 'border-success/30 bg-success/5'
                        : 'border-border dark:border-dark-border bg-white/80 dark:bg-dark-card/80'
                  }`}
                >
                  <div className="flex items-center gap-1 font-semibold">
                    {done && <CheckCircle2 size={12} className="text-success shrink-0" />}
                    <span className="truncate">{s.title}</span>
                  </div>
                  <p className="text-[11px] text-ink/75 dark:text-dark-ink/75 mt-0.5 line-clamp-2">{s.detail}</p>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </Card>
  );
}


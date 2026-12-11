import { useState, useEffect, useCallback, useMemo, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  PRIORITY_LEVELS,
  PRIORITY_META,
  formatPatientAge,
  formatShortOpToken,
  type Language,
  type PriorityLevel,
} from '@vaidyavani/shared';
import { AppLayout } from '../components/AppLayout';
import { Card, CardTitle } from '../components/Card';
import { Button } from '../components/Button';
import { Badge } from '../components/Badge';
import { Input } from '../components/Input';
import { EmptyState } from '../components/EmptyState';
import { FlagBanner } from '../components/FlagBanner';
import { toast } from '../components/Toast';
import { VoiceConsole } from '../components/VoiceConsole';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { FieldRow } from '../components/FieldRow';
import { LowConfidenceGate } from '../components/LowConfidenceGate';
import { QueuePatientItem } from '../components/QueuePatientItem';
import { ConflictModal, isVersionConflictError } from '../components/ConflictModal';
import { useVoiceFields } from '../hooks/useVoiceFields';
import { useSimVisitFocus } from '../hooks/useSimVisitFocus';
import { handleDeskVoiceCommand } from '../lib/voice-commands';
import { saveDraft, loadDraft, clearDraft, enqueueOfflineAction } from '../lib/offline-queue';
import { getQueue, getVitals, recordVitals, undoVisitTransition } from '../lib/api-actions';
import { HeartPulse } from 'lucide-react';

const EMPTY_VITALS = {
  systolic: '', diastolic: '', pulse: '', weightKg: '', temperatureF: '', spo2: '',
};

export function TriagePage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [language, setLanguage] = useState<Language>('en');
  const [selectedVisit, setSelectedVisit] = useState<any>(null);
  const [vitals, setVitals] = useState(EMPTY_VITALS);
  const [priorityOverride, setPriorityOverride] = useState<PriorityLevel | 'auto'>('auto');
  const [priorityReason, setPriorityReason] = useState('');
  const [conflictOpen, setConflictOpen] = useState(false);
  const vf = useVoiceFields();

  const queue = useQuery({ queryKey: ['queue', 'REGISTERED'], queryFn: () => getQueue('REGISTERED'), refetchInterval: 5000 });

  useEffect(() => {
    if (!selectedVisit?._id) return;
    loadDraft<typeof EMPTY_VITALS>(`triage-${selectedVisit._id}`).then((saved) => {
      if (saved) setVitals(saved);
    });
  }, [selectedVisit?._id]);

  useEffect(() => {
    if (selectedVisit?._id && Object.values(vitals).some(Boolean)) {
      saveDraft(`triage-${selectedVisit._id}`, vitals);
    }
  }, [selectedVisit?._id, vitals]);

  const plausibilityWarnings = useMemo(() => {
    const warns: string[] = [];
    const sys = Number(vitals.systolic);
    const dia = Number(vitals.diastolic);
    const spo2 = Number(vitals.spo2);
    const temp = Number(vitals.temperatureF);
    const wt = Number(vitals.weightKg);
    if (vitals.systolic && (sys > 250 || sys < 50)) warns.push(`Systolic BP (${sys} mmHg) looks unusual — check for dictation typo.`);
    if (vitals.diastolic && (dia > 150 || dia < 30)) warns.push(`Diastolic BP (${dia} mmHg) looks unusual.`);
    if (vitals.spo2 && (spo2 > 100 || spo2 < 75)) warns.push(`SpO2 (${spo2}%) looks unusual — verify pulse oximeter.`);
    if (vitals.temperatureF && (temp > 110 || temp < 92)) warns.push(`Temperature (${temp}°F) looks unusual.`);
    if (vitals.weightKg && (wt > 250 || wt < 1.5)) warns.push(`Weight (${wt} kg) looks unusual.`);
    return warns;
  }, [vitals]);

  const mutation = useMutation({
    mutationFn: (data: any) => recordVitals(data),
    onSuccess: async (res: any, variables: any) => {
      await vf.syncVoiceEvent(vitals);
      const submittedVisitId = variables?.visitId;
      if (submittedVisitId) clearDraft(`triage-${submittedVisitId}`);
      const undoFn = async () => {
        if (!submittedVisitId) return;
        try {
          await undoVisitTransition(submittedVisitId);
          queryClient.invalidateQueries({ queryKey: ['queue'] });
          toast.info('Triage transition undone.');
        } catch (err: any) {
          toast.error(err.message || 'Could not undo triage.');
        }
      };
      vf.registerUndo(undoFn);
      toast.undo(`Vitals recorded. Priority: ${res.priorityLevel || res.priority}`, undoFn);

      setSelectedVisit((curr: any) => {
        if (curr && curr._id !== submittedVisitId) return curr;
        setVitals(EMPTY_VITALS);
        setPriorityOverride('auto');
        setPriorityReason('');
        vf.resetVoiceFields();
        return null;
      });
      queryClient.invalidateQueries({ queryKey: ['queue'] });
    },
    onError: (err: any) => {
      if (isVersionConflictError(err)) {
        setConflictOpen(true);
        return;
      }
      toast.error(err.message || 'Failed to record vitals.');
    },
  });

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!selectedVisit) return;
    if (vf.needsReview) {
      toast.warning('Please review low-confidence vitals before confirming.');
      return;
    }
    if (priorityOverride !== 'auto' && priorityReason.trim().length < 3) {
      toast.warning('Please enter a short clinical reason when overriding automatic priority.');
      return;
    }
    const usedVoice = Object.keys(vf.aiFilled).length > 0;
    const payload = {
      visitId: selectedVisit._id,
      systolic: vitals.systolic ? Number(vitals.systolic) : undefined,
      diastolic: vitals.diastolic ? Number(vitals.diastolic) : undefined,
      pulse: vitals.pulse ? Number(vitals.pulse) : undefined,
      weightKg: vitals.weightKg ? Number(vitals.weightKg) : undefined,
      temperatureF: vitals.temperatureF ? Number(vitals.temperatureF) : undefined,
      spo2: vitals.spo2 ? Number(vitals.spo2) : undefined,
      source: usedVoice ? 'voice' : 'typed',
      ...(priorityOverride !== 'auto'
        ? { priorityLevel: priorityOverride, priorityConfirmReason: priorityReason.trim() }
        : {}),
    };
    if (!navigator.onLine) {
      await enqueueOfflineAction('vitals:record', payload);
      window.dispatchEvent(new Event('vv-offline-updated'));
      clearDraft(`triage-${selectedVisit._id}`);
      toast.info('Offline: vitals queued locally and will sync when reconnected.');
      setSelectedVisit(null);
      setVitals(EMPTY_VITALS);
      vf.resetVoiceFields();
      return;
    }
    mutation.mutate(payload);
  }

  const handleVoiceExtracted = useCallback((
    data: Record<string, unknown>,
    confidence: Record<string, number>,
    voiceEventId: string | null,
  ) => {
    const filledKeys: string[] = [];
    setVitals((prev) => {
      const next = { ...prev };
      if (data.systolic != null) { next.systolic = String(data.systolic); filledKeys.push('systolic'); }
      if (data.diastolic != null) { next.diastolic = String(data.diastolic); filledKeys.push('diastolic'); }
      if (data.pulse != null) { next.pulse = String(data.pulse); filledKeys.push('pulse'); }
      if (data.weightKg != null) { next.weightKg = String(data.weightKg); filledKeys.push('weightKg'); }
      if (data.temperatureF != null) { next.temperatureF = String(data.temperatureF); filledKeys.push('temperatureF'); }
      if (data.spo2 != null) { next.spo2 = String(data.spo2); filledKeys.push('spo2'); }
      return next;
    });
    vf.applyExtraction(confidence, voiceEventId, filledKeys);
    toast.success('Voice vitals applied.');
  }, [vf]);

  const handleCommand = useCallback((cmd: string) => {
    handleDeskVoiceCommand(cmd, navigate, {
      onConfirm: () => document.querySelector<HTMLButtonElement>('button[type="submit"]')?.click(),
      onCancel: () => {
        setSelectedVisit(null);
        setVitals(EMPTY_VITALS);
        vf.resetVoiceFields();
        toast.info('Form cleared.');
      },
      onUndo: async () => {
        const ran = await vf.triggerUndo();
        if (!ran) toast.info('Nothing recent to undo.');
      },
      onNextPatient: () => {
        const qData = (queue.data || []) as any[];
        if (qData.length > 0) setSelectedVisit(qData[0]);
      },
    });
  }, [navigate, queue.data, vf]);

  const queueData = (queue.data || []) as any[];

  const selectTriageVisit = useCallback(async (v: any) => {
    setSelectedVisit(v);
    setVitals(EMPTY_VITALS);
    setPriorityOverride('auto');
    setPriorityReason('');
    vf.resetVoiceFields();
    if (v?._id && v.state !== 'REGISTERED') {
      try {
        const rec = await getVitals(v._id) as any;
        if (rec) {
          setVitals({
            systolic: rec.bp?.systolic != null ? String(rec.bp.systolic) : '',
            diastolic: rec.bp?.diastolic != null ? String(rec.bp.diastolic) : '',
            pulse: rec.pulse != null ? String(rec.pulse) : '',
            weightKg: rec.weightKg != null ? String(rec.weightKg) : '',
            temperatureF: rec.temperature != null ? String(rec.temperature) : '',
            spo2: rec.spo2 != null ? String(rec.spo2) : '',
          });
        }
      } catch { /* optional recorded vitals */ }
    }
  }, [vf]);

  useSimVisitFocus(queueData, selectTriageVisit);

  return (
    <AppLayout title="Triage" subtitle="Record vitals and assign priority">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div>
          <Card padding="md" className="lg:sticky lg:top-20">
            <CardTitle>Waiting for triage</CardTitle>
            <div className="mt-4 space-y-2.5 max-h-[68vh] overflow-y-auto pr-0.5">
              {queueData.length === 0 ? (
                <p className="text-sm text-ink/75 dark:text-dark-ink/75">No patients waiting.</p>
              ) : (
                queueData.map((v: any) => (
                  <QueuePatientItem
                    key={v._id}
                    visit={v}
                    selected={selectedVisit?._id === v._id}
                    onClick={() => {
                      setSelectedVisit(v);
                      setVitals(EMPTY_VITALS);
                      setPriorityOverride('auto');
                      setPriorityReason('');
                      vf.resetVoiceFields();
                    }}
                  />
                ))
              )}
            </div>
          </Card>
        </div>

        <div className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <LanguageSwitcher value={language} onChange={setLanguage} />
          </div>
          <VoiceConsole
            desk="triage"
            language={language}
            visitId={selectedVisit?._id}
            patientName={selectedVisit?.patientId?.name}
            onExtracted={handleVoiceExtracted}
            onCommand={handleCommand}
          />

          <LowConfidenceGate
            fields={vf.unreviewedLowFields}
            onConfirmReviewed={vf.markAllReviewed}
          />

          {selectedVisit ? (
            <Card padding="lg">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>Vitals for {selectedVisit.patientId?.name}</CardTitle>
                  <p className="text-xs text-ink/70 dark:text-dark-ink/70 mt-0.5 font-mono">
                    {selectedVisit.shortToken || formatShortOpToken(selectedVisit.opNumber, selectedVisit.dailyToken || selectedVisit.patientId?.token)}
                    {' · '}
                    {formatPatientAge(selectedVisit.patientId?.age, selectedVisit.patientId?.ageMonths)}
                    {selectedVisit.patientId?.sex ? ` ${String(selectedVisit.patientId.sex).toUpperCase()}` : ''}
                  </p>
                </div>
                {selectedVisit.patientId?.readingHelp && selectedVisit.patientId.readingHelp !== 'no' && (
                  <Badge variant="info">Needs reading help</Badge>
                )}
              </div>
              <form onSubmit={handleSubmit} className="mt-4 grid grid-cols-2 md:grid-cols-3 gap-4">
                <FieldRow label="Systolic (mmHg)" field="systolic" type="number" min={40} max={300} placeholder="120"
                  value={vitals.systolic} onChange={(v) => setVitals((s) => ({ ...s, systolic: v }))}
                  confidence={vf.confidence.systolic} isAiFilled={vf.aiFilled.systolic} onEdited={vf.markEdited} />
                <FieldRow label="Diastolic (mmHg)" field="diastolic" type="number" min={20} max={200} placeholder="80"
                  value={vitals.diastolic} onChange={(v) => setVitals((s) => ({ ...s, diastolic: v }))}
                  confidence={vf.confidence.diastolic} isAiFilled={vf.aiFilled.diastolic} onEdited={vf.markEdited} />
                <FieldRow label="Pulse (bpm)" field="pulse" type="number" min={20} max={250} placeholder="72"
                  value={vitals.pulse} onChange={(v) => setVitals((s) => ({ ...s, pulse: v }))}
                  confidence={vf.confidence.pulse} isAiFilled={vf.aiFilled.pulse} onEdited={vf.markEdited} />
                <FieldRow label="Weight (kg)" field="weightKg" type="number" min={0.5} max={500} placeholder="70"
                  value={vitals.weightKg} onChange={(v) => setVitals((s) => ({ ...s, weightKg: v }))}
                  confidence={vf.confidence.weightKg} isAiFilled={vf.aiFilled.weightKg} onEdited={vf.markEdited} />
                <FieldRow label="Temperature (°F)" field="temperatureF" type="number" step="0.1" min={85} max={115} placeholder="98.6"
                  value={vitals.temperatureF} onChange={(v) => setVitals((s) => ({ ...s, temperatureF: v }))}
                  confidence={vf.confidence.temperatureF} isAiFilled={vf.aiFilled.temperatureF} onEdited={vf.markEdited} />
                <FieldRow label="SpO2 (%)" field="spo2" type="number" min={50} max={100} placeholder="97"
                  value={vitals.spo2} onChange={(v) => setVitals((s) => ({ ...s, spo2: v }))}
                  confidence={vf.confidence.spo2} isAiFilled={vf.aiFilled.spo2} onEdited={vf.markEdited} />

                {plausibilityWarnings.length > 0 && (
                  <div className="col-span-full space-y-1.5">
                    {plausibilityWarnings.map((w, idx) => (
                      <FlagBanner key={idx} variant="warning">{w}</FlagBanner>
                    ))}
                  </div>
                )}

                {/* Priority Scale P1-P5 & Nurse Confirm/Override */}
                <div className="col-span-full rounded-xl border border-border/70 dark:border-dark-border p-3 bg-ink/[0.02] dark:bg-dark-ink/[0.03] grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="triage-priority-override" className="block text-xs font-medium mb-1">
                      Triage priority (P1–P5)
                    </label>
                    <select
                      id="triage-priority-override"
                      value={priorityOverride}
                      onChange={(e) => setPriorityOverride(e.target.value as PriorityLevel | 'auto')}
                      className="w-full px-3 py-2 rounded-xl border border-border dark:border-dark-border bg-cream dark:bg-dark-bg text-sm min-h-[42px]"
                    >
                      <option value="auto">Auto-compute from vitals (deterministic rule)</option>
                      {PRIORITY_LEVELS.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {lvl} · {PRIORITY_META[lvl].label} — {PRIORITY_META[lvl].description}
                        </option>
                      ))}
                    </select>
                  </div>
                  {priorityOverride !== 'auto' && (
                    <Input
                      label="Confirm/override reason (audited)"
                      placeholder="e.g. Severe acute pain, pregnant patient, red-flag history"
                      value={priorityReason}
                      onChange={(e) => setPriorityReason(e.target.value)}
                    />
                  )}
                </div>

                <div className="col-span-full flex gap-3 pt-2">
                  <Button type="submit" loading={mutation.isPending} disabled={vf.needsReview}>
                    Record vitals and send to doctor
                  </Button>
                  <Button type="button" variant="ghost" onClick={() => { setSelectedVisit(null); setPriorityOverride('auto'); setPriorityReason(''); vf.resetVoiceFields(); }}>Cancel</Button>
                </div>
              </form>
            </Card>
          ) : (
            <Card padding="lg">
              <EmptyState title="Select a patient" description="Choose a patient from the queue to record their vitals." icon={<HeartPulse size={48} strokeWidth={1.5} />} />
            </Card>
          )}
        </div>
      </div>

      <ConflictModal
        open={conflictOpen}
        onClose={() => setConflictOpen(false)}
        entityLabel={selectedVisit?.patientId?.name}
        onReloadLatest={async () => {
          await queryClient.invalidateQueries({ queryKey: ['queue'] });
          setConflictOpen(false);
          setSelectedVisit(null);
        }}
      />
    </AppLayout>
  );
}

import { useState, useEffect, useCallback, useMemo, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import type { Language } from '@vaidyavani/shared';
import { AppLayout } from '../components/AppLayout';
import { Card, CardTitle } from '../components/Card';
import { Button } from '../components/Button';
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
import { handleDeskVoiceCommand } from '../lib/voice-commands';
import { saveDraft, loadDraft, clearDraft, enqueueOfflineAction } from '../lib/offline-queue';
import { getQueue, recordVitals, undoVisitTransition } from '../lib/api-actions';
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
    onSuccess: async (res: any) => {
      await vf.syncVoiceEvent(vitals);
      const visitSnapshot = selectedVisit;
      if (visitSnapshot?._id) clearDraft(`triage-${visitSnapshot._id}`);
      const undoFn = async () => {
        if (!visitSnapshot?._id) return;
        try {
          await undoVisitTransition(visitSnapshot._id);
          queryClient.invalidateQueries({ queryKey: ['queue'] });
          toast.info(`Triage undone for ${visitSnapshot.patientId?.name}.`);
        } catch (err: any) {
          toast.error(err.message || 'Could not undo triage.');
        }
      };
      vf.registerUndo(undoFn);
      toast.undo(`Vitals recorded. Priority: ${res.priority}`, undoFn);

      setSelectedVisit(null);
      setVitals(EMPTY_VITALS);
      vf.resetVoiceFields();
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
                    onClick={() => { setSelectedVisit(v); setVitals(EMPTY_VITALS); vf.resetVoiceFields(); }}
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
              <CardTitle>Vitals for {selectedVisit.patientId?.name}</CardTitle>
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

                <div className="col-span-full flex gap-3 pt-2">
                  <Button type="submit" loading={mutation.isPending} disabled={vf.needsReview}>
                    Record vitals and send to doctor
                  </Button>
                  <Button type="button" variant="ghost" onClick={() => { setSelectedVisit(null); vf.resetVoiceFields(); }}>Cancel</Button>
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

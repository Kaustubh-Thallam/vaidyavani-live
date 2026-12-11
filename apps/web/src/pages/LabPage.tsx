import { useState, useCallback, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import type { Language } from '@vaidyavani/shared';
import { AppLayout } from '../components/AppLayout';
import { Card, CardTitle } from '../components/Card';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { Badge } from '../components/Badge';
import { FlagBanner, ClinicalDisclaimer } from '../components/FlagBanner';
import { EmptyState } from '../components/EmptyState';
import { toast } from '../components/Toast';
import { VoiceConsole } from '../components/VoiceConsole';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { FieldRow } from '../components/FieldRow';
import { LowConfidenceGate } from '../components/LowConfidenceGate';
import { useVoiceFields } from '../hooks/useVoiceFields';
import { useSimVisitFocus } from '../hooks/useSimVisitFocus';
import { handleDeskVoiceCommand } from '../lib/voice-commands';
import { QueuePatientItem } from '../components/QueuePatientItem';
import { getQueue, getConsultation, recordLabResult, getLabResults, completeLabWork, undoVisitTransition } from '../lib/api-actions';
import { FlaskConical, CheckCircle2 } from 'lucide-react';

interface PendingTest {
  test: string;
  value: string;
  unit: string;
  refLow: string;
  refHigh: string;
}

const DEFAULT_REFS: Record<string, { unit: string; refLow: number; refHigh: number }> = {
  'CBC': { unit: 'x10^3/uL', refLow: 4.5, refHigh: 11.0 },
  'Blood Sugar': { unit: 'mg/dL', refLow: 70, refHigh: 140 },
  'Hemoglobin': { unit: 'g/dL', refLow: 12.0, refHigh: 17.5 },
  'Creatinine': { unit: 'mg/dL', refLow: 0.6, refHigh: 1.2 },
  'Urine': { unit: 'pH', refLow: 4.5, refHigh: 8.0 },
  'TSH': { unit: 'mIU/L', refLow: 0.4, refHigh: 4.0 },
  'Cholesterol': { unit: 'mg/dL', refLow: 0, refHigh: 200 },
  'Triglycerides': { unit: 'mg/dL', refLow: 0, refHigh: 150 },
  'ESR': { unit: 'mm/hr', refLow: 0, refHigh: 20 },
  'Platelets': { unit: 'x10^3/uL', refLow: 150, refHigh: 400 },
};

export function LabPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [language, setLanguage] = useState<Language>('en');
  const [selectedVisit, setSelectedVisit] = useState<any>(null);
  const [tests, setTests] = useState<PendingTest[]>([]);
  const [submittedResults, setSubmittedResults] = useState<any[]>([]);
  const [consultation, setConsultation] = useState<any>(null);
  const vf = useVoiceFields();

  const queue = useQuery({
    queryKey: ['queue', 'LAB_PENDING'],
    queryFn: () => getQueue('LAB_PENDING'),
    refetchInterval: 5000,
  });

  const resultsMutation = useMutation({
    mutationFn: (data: any) => recordLabResult(data),
    onSuccess: (res: any) => {
      setSubmittedResults((prev) => [...prev, res.result]);
      toast.success(`${res.result.test}: ${res.flag === 'normal' ? 'Normal' : res.flag.toUpperCase()}`);
    },
    onError: (err: any) => toast.error(err.message || 'Failed to record result.'),
  });

  const completeMutation = useMutation({
    mutationFn: () => completeLabWork(selectedVisit._id, selectedVisit.version),
    onSuccess: async () => {
      await vf.syncVoiceEvent({ results: submittedResults });
      const visitSnapshot = selectedVisit;
      const undoFn = async () => {
        if (!visitSnapshot?._id) return;
        try {
          await undoVisitTransition(visitSnapshot._id);
          queryClient.invalidateQueries({ queryKey: ['queue'] });
          toast.info(`Lab completion undone for ${visitSnapshot.patientId?.name}.`);
        } catch (err: any) {
          toast.error(err.message || 'Could not undo lab completion.');
        }
      };
      vf.registerUndo(undoFn);
      toast.undo('Lab work completed. Visit sent to doctor review.', undoFn);

      resetForm();
      queryClient.invalidateQueries({ queryKey: ['queue'] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  async function selectPatient(visit: any) {
    setSelectedVisit(visit);
    setSubmittedResults([]);
    vf.resetVoiceFields();

    try {
      const c = await getConsultation(visit._id) as any;
      setConsultation(c);
      if (c?.labOrders?.length > 0) {
        setTests(
          c.labOrders.map((lo: any) => {
            const ref = DEFAULT_REFS[lo.test] || { unit: '', refLow: 0, refHigh: 100 };
            return { test: lo.test, value: '', unit: ref.unit, refLow: String(ref.refLow), refHigh: String(ref.refHigh) };
          }),
        );
      } else {
        setTests([]);
      }
    } catch {
      setConsultation(null);
      setTests([]);
    }

    try {
      const existing = await getLabResults(visit._id);
      if (Array.isArray(existing) && existing.length > 0) {
        setSubmittedResults(existing);
      }
    } catch { /* no prior lab results */ }
  }

  function resetForm() {
    setSelectedVisit(null);
    setTests([]);
    setSubmittedResults([]);
    setConsultation(null);
    vf.resetVoiceFields();
  }

  function handleSubmitResult(idx: number, e: FormEvent) {
    e.preventDefault();
    if (vf.needsReview) {
      toast.warning('Please review low-confidence lab value before recording.');
      return;
    }
    const t = tests[idx];
    if (!t.value) return;
    resultsMutation.mutate({
      visitId: selectedVisit._id,
      test: t.test,
      value: Number(t.value),
      unit: t.unit,
      refLow: Number(t.refLow),
      refHigh: Number(t.refHigh),
    });
  }

  function isTestSubmitted(testName: string): boolean {
    return submittedResults.some((r) => r.test === testName);
  }

  function getResultForTest(testName: string): any {
    return submittedResults.find((r) => r.test === testName);
  }

  const allTestsSubmitted = tests.length > 0 && tests.every((t) => isTestSubmitted(t.test));

  const handleVoiceExtracted = useCallback((
    data: Record<string, unknown>,
    confidence: Record<string, number>,
    voiceEventId: string | null,
  ) => {
    const testName = data.test as string | undefined;
    const testValue = data.value;
    if (testName && testValue != null) {
      setTests((prev) =>
        prev.map((t) =>
          t.test.toLowerCase() === testName.toLowerCase()
            ? { ...t, value: String(testValue) }
            : t,
        ),
      );
      const valConf = typeof confidence.value === 'number' ? { [`lab:${testName}`]: confidence.value } : {};
      vf.applyExtraction(valConf, voiceEventId, [`lab:${testName}`]);
      toast.success(`Voice: ${testName} = ${testValue}`);
    }
  }, [vf]);

  const handleCommand = useCallback((cmd: string) => {
    handleDeskVoiceCommand(cmd, navigate, {
      onConfirm: () => { if (allTestsSubmitted) completeMutation.mutate(); },
      onCancel: () => { resetForm(); toast.info('Form cleared.'); },
      onUndo: async () => {
        const ran = await vf.triggerUndo();
        if (!ran) toast.info('Nothing recent to undo.');
      },
      onNextPatient: () => {
        const qData = (queue.data || []) as any[];
        if (qData.length > 0) selectPatient(qData[0]);
      },
    });
  }, [navigate, queue.data, allTestsSubmitted, completeMutation, vf]);

  const queueData = (queue.data || []) as any[];

  useSimVisitFocus(queueData, selectPatient);

  return (
    <AppLayout title="Lab" subtitle="Enter test results and flag abnormalities">
      <ClinicalDisclaimer />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-4">
        <div className="lg:col-span-3 space-y-3">
          <Card padding="sm" className="lg:sticky lg:top-20">
            <div className="p-3"><CardTitle>Pending lab work</CardTitle></div>
            <div className="space-y-2 p-2 max-h-[68vh] overflow-y-auto">
              {queueData.length === 0 && <p className="text-sm text-ink/75 dark:text-dark-ink/75 p-2">No lab orders pending.</p>}
              {queueData.map((v: any) => (
                <QueuePatientItem
                  key={v._id}
                  visit={v}
                  selected={selectedVisit?._id === v._id}
                  onClick={() => selectPatient(v)}
                />
              ))}
            </div>
          </Card>
        </div>

        <div className="lg:col-span-9 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <LanguageSwitcher value={language} onChange={setLanguage} />
          </div>
          <VoiceConsole
            desk="lab"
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
            <div className="space-y-4">
              <Card padding="lg">
                <div className="flex items-center justify-between mb-4">
                  <CardTitle>Lab orders — {selectedVisit.patientId?.name}</CardTitle>
                  <Badge variant="info">{selectedVisit.patientId?.token}</Badge>
                </div>

                {consultation?.diagnosis && (
                  <p className="text-sm text-ink/60 dark:text-dark-ink/60 mb-4">
                    <span className="font-medium">Diagnosis:</span> {consultation.diagnosis}
                  </p>
                )}

                {tests.length === 0 ? (
                  <EmptyState title="No ordered tests" description="The consultation has no lab orders." icon={<FlaskConical size={40} strokeWidth={1.5} />} />
                ) : (
                  <div className="space-y-4">
                    {tests.map((t, idx) => {
                      const submitted = isTestSubmitted(t.test);
                      const result = getResultForTest(t.test);
                      const fieldKey = `lab:${t.test}`;
                      return (
                        <div key={t.test} className={`p-4 rounded-xl border ${submitted ? 'border-success/30 bg-success/5' : 'border-border dark:border-dark-border'}`}>
                          <div className="flex items-center justify-between mb-3">
                            <h4 className="text-sm font-semibold flex items-center gap-2">
                              {t.test}
                              {submitted && <CheckCircle2 size={16} className="text-success" />}
                            </h4>
                            {result && (
                              <Badge variant={result.flag === 'normal' ? 'success' : result.flag === 'critical' ? 'critical' : 'warning'}>
                                {result.flag?.toUpperCase()}
                              </Badge>
                            )}
                          </div>
                          {submitted ? (
                            <p className="text-sm text-ink/60 dark:text-dark-ink/60">
                              Result: <span className="font-medium">{result.value} {result.unit}</span>
                              {' '}(ref: {result.refLow}–{result.refHigh})
                            </p>
                          ) : (
                            <form onSubmit={(e) => handleSubmitResult(idx, e)} className="grid grid-cols-12 gap-3 items-end">
                              <div className="col-span-3">
                                <FieldRow label="Value" field={fieldKey} type="number" required value={t.value}
                                  onChange={(v) => { const u = [...tests]; u[idx] = { ...t, value: v }; setTests(u); }}
                                  confidence={vf.confidence[fieldKey]} isAiFilled={vf.aiFilled[fieldKey]} onEdited={vf.markEdited}
                                  placeholder="e.g. 12.5" />
                              </div>
                              <div className="col-span-2">
                                <Input label="Unit" value={t.unit}
                                  onChange={(e) => { const u = [...tests]; u[idx] = { ...t, unit: e.target.value }; setTests(u); }} placeholder="mg/dL" />
                              </div>
                              <div className="col-span-2">
                                <Input label="Ref low" type="number" step="any" value={t.refLow}
                                  onChange={(e) => { const u = [...tests]; u[idx] = { ...t, refLow: e.target.value }; setTests(u); }} />
                              </div>
                              <div className="col-span-2">
                                <Input label="Ref high" type="number" step="any" value={t.refHigh}
                                  onChange={(e) => { const u = [...tests]; u[idx] = { ...t, refHigh: e.target.value }; setTests(u); }} />
                              </div>
                              <div className="col-span-3">
                                <Button type="submit" size="sm" loading={resultsMutation.isPending} disabled={vf.needsReview}>Record result</Button>
                              </div>
                            </form>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>

              {allTestsSubmitted && (
                <Card padding="lg">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-medium text-success-dark dark:text-emerald-300">All tests completed</p>
                      <p className="text-sm text-ink/75 dark:text-dark-ink/75">
                        {submittedResults.filter((r) => r.flag !== 'normal').length > 0
                          ? `${submittedResults.filter((r) => r.flag !== 'normal').length} abnormal result(s) flagged for the doctor.`
                          : 'All results within normal range.'}
                      </p>
                    </div>
                    <Button loading={completeMutation.isPending} onClick={() => completeMutation.mutate()}>
                      Send to doctor review
                    </Button>
                  </div>
                </Card>
              )}

              {submittedResults.some((r) => r.flag === 'critical') && (
                <FlagBanner variant="danger" title="Critical lab result">
                  One or more results are critically abnormal. The doctor has been notified.
                </FlagBanner>
              )}
            </div>
          ) : (
            <Card padding="lg">
              <EmptyState
                title={queueData.length === 0 ? 'No pending lab orders' : 'Select a patient'}
                description={queueData.length === 0
                  ? 'Ordered tests will appear here after the doctor\'s consultation.'
                  : 'Choose a patient from the queue to enter their lab results.'}
                icon={<FlaskConical size={48} strokeWidth={1.5} />}
              />
            </Card>
          )}
        </div>
      </div>
    </AppLayout>
  );
}

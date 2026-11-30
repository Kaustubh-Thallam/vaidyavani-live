import { useState, useEffect, useCallback, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import type { Language } from '@vaidyavani/shared';
import { AppLayout } from '../components/AppLayout';
import { Card, CardTitle } from '../components/Card';
import { Button } from '../components/Button';
import { Badge } from '../components/Badge';
import { FlagBanner } from '../components/FlagBanner';
import { toast } from '../components/Toast';
import { VoiceConsole } from '../components/VoiceConsole';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { FieldRow } from '../components/FieldRow';
import { LowConfidenceGate } from '../components/LowConfidenceGate';
import { QueuePatientItem } from '../components/QueuePatientItem';
import { ThermalReceiptView } from '../components/print/ThermalReceiptView';
import { useVoiceFields } from '../hooks/useVoiceFields';
import { handleDeskVoiceCommand } from '../lib/voice-commands';
import { clearDraft, enqueueOfflineAction } from '../lib/offline-queue';
import {
  registerPatient,
  lookupPatients,
  createVisitForExistingPatient,
  getQueue,
  transitionVisit,
  generateCareCardLink,
  sendCareCard,
} from '../lib/api-actions';
import { QrCodeSvg } from '../components/QrCodeSvg';
import { Printer, ExternalLink, Send, UserCheck, X } from 'lucide-react';

const EMPTY_FORM = {
  name: '', age: '', sex: 'male' as 'male' | 'female' | 'other',
  phone: '', preferredLanguage: 'en' as 'en' | 'hi' | 'te',
  allergies: '', complaint: '', consentMethod: 'digital' as 'digital' | 'verbal' | 'written',
  abhaId: '',
};

const TAB_DRAFT_KEY = 'vv_reception_tab_draft';

function readTabDraft(): typeof EMPTY_FORM | null {
  try {
    const raw = sessionStorage.getItem(TAB_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as typeof EMPTY_FORM;
    return parsed && (parsed.name || parsed.complaint || parsed.phone) ? parsed : null;
  } catch {
    return null;
  }
}

function writeTabDraft(data: typeof EMPTY_FORM | null) {
  try {
    if (!data) sessionStorage.removeItem(TAB_DRAFT_KEY);
    else sessionStorage.setItem(TAB_DRAFT_KEY, JSON.stringify(data));
  } catch {}
}

export function ReceptionPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [language, setLanguage] = useState<Language>('en');
  const [form, setForm] = useState(EMPTY_FORM);
  const [pendingDraft, setPendingDraft] = useState<typeof EMPTY_FORM | null>(null);
  const [returningPatient, setReturningPatient] = useState<any>(null);
  const [matches, setMatches] = useState<any[]>([]);
  const [lastRegistered, setLastRegistered] = useState<{ patient: any; visit: any; dailyToken?: string; careCardUrl?: string } | null>(null);
  const vf = useVoiceFields();

  // Always start /reception with empty fields; wipe any legacy persisted draft cleanly
  useEffect(() => {
    void clearDraft('reception-draft');
    const existing = readTabDraft();
    if (existing) setPendingDraft(existing);
  }, []);

  // Keep in-tab draft synced while typing/dictating, and clear when empty
  useEffect(() => {
    const hasContent = Boolean(form.name || form.age || form.phone || form.allergies || form.complaint || form.abhaId);
    if (!returningPatient && hasContent) {
      writeTabDraft(form);
      setPendingDraft(null);
    } else if (!hasContent) {
      writeTabDraft(null);
    }
  }, [form, returningPatient]);

  // Debounced returning patient lookup as staff type or speak name/phone
  useEffect(() => {
    if (returningPatient) {
      setMatches([]);
      return;
    }
    const cleanPhone = form.phone.replace(/\D/g, '');
    const q = form.name.trim();
    if (cleanPhone.length < 4 && q.length < 3) {
      setMatches([]);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(() => {
      lookupPatients({
        ...(cleanPhone.length >= 4 ? { phone: cleanPhone } : {}),
        ...(q.length >= 3 ? { q } : {}),
      })
        .then((res) => {
          if (!cancelled && Array.isArray(res)) setMatches(res);
        })
        .catch(() => {
          if (!cancelled) setMatches([]);
        });
    }, 320);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [form.phone, form.name, returningPatient]);

  const queue = useQuery({ queryKey: ['queue', 'REGISTERED'], queryFn: () => getQueue('REGISTERED') });

  const resetFormState = useCallback(() => {
    setReturningPatient(null);
    setMatches([]);
    setForm(EMPTY_FORM);
    setPendingDraft(null);
    writeTabDraft(null);
    void clearDraft('reception-draft');
    vf.resetVoiceFields();
  }, [vf]);

  const onRegistrationSuccess = async (res: any, isReturning: boolean) => {
    await vf.syncVoiceEvent(form);
    let careCardUrl: string | undefined;
    if (res.visit?._id) {
      try {
        const link = await generateCareCardLink(res.visit._id);
        careCardUrl = link.url;
      } catch {}
    }
    const token = res.dailyToken || res.visit?.dailyToken || res.patient?.token;
    setLastRegistered({ patient: res.patient, visit: res.visit, dailyToken: token, careCardUrl });
    const undoFn = async () => {
      if (!res.visit?._id) return;
      try {
        await transitionVisit(res.visit._id, 'ABANDONED', res.visit.version ?? 0, 'REGISTERED');
        queryClient.invalidateQueries({ queryKey: ['queue'] });
        toast.info(`Registration for ${res.patient.name} cancelled.`);
      } catch (err: any) {
        toast.error(err.message || 'Could not undo registration.');
      }
    };
    vf.registerUndo(undoFn);
    toast.undo(
      `${isReturning ? 'New visit started' : 'Patient registered'} for ${res.patient.name}. Token: ${token}`,
      undoFn,
    );

    if (res.duplicateWarnings?.length > 0) {
      toast.warning('Possible duplicate patient detected. Please verify.');
    }
    resetFormState();
    queryClient.invalidateQueries({ queryKey: ['queue'] });
  };

  const mutation = useMutation({
    mutationFn: (data: any) => registerPatient(data),
    onSuccess: (res: any) => onRegistrationSuccess(res, false),
    onError: (err: any) => toast.error(err.message || 'Registration failed.'),
  });

  const returningMutation = useMutation({
    mutationFn: (vars: { patientId: string; payload: any }) =>
      createVisitForExistingPatient(vars.patientId, vars.payload),
    onSuccess: (res: any) => onRegistrationSuccess(res, true),
    onError: (err: any) => toast.error(err.message || 'Could not start visit for returning patient.'),
  });

  function selectReturningPatient(p: any) {
    setReturningPatient(p);
    setMatches([]);
    setForm((prev) => ({
      ...prev,
      name: p.name || '',
      age: p.age != null ? String(p.age) : '',
      sex: p.sex || 'male',
      phone: p.phone || '',
      preferredLanguage: p.preferredLanguage || 'en',
      allergies: Array.isArray(p.allergies) ? p.allergies.join(', ') : '',
      abhaId: p.abhaId || '',
    }));
    toast.info(`Loaded returning chart (${p.uhid || p.token}). Enter today's complaint.`);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (vf.needsReview) {
      toast.warning('Please review low-confidence fields before confirming.');
      return;
    }

    const allergiesArr = form.allergies ? form.allergies.split(',').map((a) => a.trim()).filter(Boolean) : [];
    const consent = { givenAt: new Date().toISOString(), method: form.consentMethod, version: '1.0' };

    if (returningPatient) {
      returningMutation.mutate({
        patientId: returningPatient._id,
        payload: {
          complaint: form.complaint || undefined,
          allergies: allergiesArr,
          consent,
        },
      });
      return;
    }

    const payload = {
      name: form.name,
      age: Number(form.age),
      sex: form.sex,
      phone: form.phone || undefined,
      preferredLanguage: form.preferredLanguage,
      allergies: allergiesArr,
      complaint: form.complaint || undefined,
      abhaId: form.abhaId || undefined,
      consent,
    };

    if (!navigator.onLine) {
      await enqueueOfflineAction('patient:register', payload);
      window.dispatchEvent(new Event('vv-offline-updated'));
      toast.info('Offline: registration queued locally and will sync when reconnected.');
      resetFormState();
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
    setForm((prev) => {
      const next = { ...prev };
      if (!returningPatient) {
        if (data.name) { next.name = String(data.name); filledKeys.push('name'); }
        if (data.age != null) { next.age = String(data.age); filledKeys.push('age'); }
        if (data.sex) { next.sex = data.sex as 'male' | 'female' | 'other'; filledKeys.push('sex'); }
        if (data.phone) { next.phone = String(data.phone); filledKeys.push('phone'); }
        if (data.preferredLanguage) {
          next.preferredLanguage = data.preferredLanguage as 'en' | 'hi' | 'te';
          filledKeys.push('preferredLanguage');
        }
      }
      if (Array.isArray(data.allergies) && data.allergies.length > 0) {
        next.allergies = data.allergies.join(', ');
        filledKeys.push('allergies');
      }
      if (data.complaint) { next.complaint = String(data.complaint); filledKeys.push('complaint'); }
      return next;
    });
    vf.applyExtraction(confidence, voiceEventId, filledKeys);
    toast.success('Voice data applied to form.');
  }, [vf, returningPatient]);

  const handleCommand = useCallback((cmd: string) => {
    handleDeskVoiceCommand(cmd, navigate, {
      onConfirm: () => document.querySelector<HTMLButtonElement>('button[type="submit"]')?.click(),
      onCancel: () => {
        resetFormState();
        toast.info('Form cleared.');
      },
      onUndo: async () => {
        const ran = await vf.triggerUndo();
        if (!ran) toast.info('Nothing recent to undo.');
      },
    });
  }, [navigate, resetFormState, vf]);

  const queueData = (queue.data || []) as any[];

  return (
    <AppLayout title="Reception" subtitle="Register patients, match returning UHIDs, and record consent">
      <div className="no-print grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <LanguageSwitcher value={language} onChange={setLanguage} />
          </div>
          <VoiceConsole
            desk="reception"
            language={language}
            patientName={form.name || undefined}
            onExtracted={handleVoiceExtracted}
            onCommand={handleCommand}
          />

          <LowConfidenceGate
            fields={vf.unreviewedLowFields}
            onConfirmReviewed={vf.markAllReviewed}
          />

          {/* Optional Opt-In Draft Recovery (never silently pre-fills empty fields) */}
          {pendingDraft && !form.name && !form.phone && !form.complaint && (
            <FlagBanner variant="info" title={`Unsaved draft from this session${pendingDraft.name ? ` (${pendingDraft.name})` : ''}`}>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    setForm(pendingDraft);
                    setPendingDraft(null);
                  }}
                >
                  Restore draft
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setPendingDraft(null);
                    writeTabDraft(null);
                  }}
                >
                  Discard
                </Button>
              </div>
            </FlagBanner>
          )}

          {/* Returning Patient Lookup Results Banner */}
          {!returningPatient && matches.length > 0 && (
            <FlagBanner variant="info" title={`Returning patient match (${matches.length})`}>
              <div className="mt-2 space-y-2">
                {matches.slice(0, 3).map((m) => (
                  <div
                    key={m._id}
                    className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-white/80 dark:bg-dark-card border border-info/20"
                  >
                    <div className="text-xs space-y-0.5">
                      <p className="font-semibold text-sm text-ink dark:text-dark-ink">
                        {m.name}{' '}
                        <span className="font-mono text-xs text-primary dark:text-dark-primary">
                          ({m.uhid || m.token})
                        </span>
                      </p>
                      <p className="text-ink/75 dark:text-dark-ink/75">
                        {m.age}y {m.sex} · {m.phone || 'No phone'}
                        {m.lastVisit?.diagnosis ? ` · Last dx: ${m.lastVisit.diagnosis}` : ''}
                      </p>
                      {Array.isArray(m.allergies) && m.allergies.length > 0 && (
                        <p className="text-danger-dark dark:text-red-300 font-semibold">
                          Allergies: {m.allergies.join(', ')}
                        </p>
                      )}
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="primary"
                      icon={<UserCheck size={14} />}
                      onClick={() => selectReturningPatient(m)}
                    >
                      Start New Visit
                    </Button>
                  </div>
                ))}
              </div>
            </FlagBanner>
          )}

          {/* Active Returning Patient Header */}
          {returningPatient && (
            <FlagBanner variant="success" title={`Returning Patient · ${returningPatient.uhid || returningPatient.token}`}>
              <div className="flex flex-wrap items-center justify-between gap-2 mt-1">
                <span>
                  Starting a new visit under existing chart for <strong>{returningPatient.name}</strong>.
                  {returningPatient.allergies?.length > 0 && (
                    <span className="ml-2 font-semibold text-danger-dark dark:text-red-300">
                      Allergies: {returningPatient.allergies.join(', ')}
                    </span>
                  )}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  icon={<X size={14} />}
                  onClick={resetFormState}
                >
                  New patient instead
                </Button>
              </div>
            </FlagBanner>
          )}

          <Card padding="lg">
            <CardTitle>{returningPatient ? 'New visit for returning patient' : 'Register new patient'}</CardTitle>
            <form onSubmit={handleSubmit} autoComplete="off" className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
              <FieldRow
                label="Full name"
                field="name"
                value={form.name}
                onChange={(v) => !returningPatient && setForm((f) => ({ ...f, name: v }))}
                confidence={vf.confidence.name}
                isAiFilled={vf.aiFilled.name}
                onEdited={vf.markEdited}
                required
                placeholder="Patient full name"
              />
              <div className="grid grid-cols-2 gap-4">
                <FieldRow
                  label="Age"
                  field="age"
                  type="number"
                  min={0}
                  max={150}
                  value={form.age}
                  onChange={(v) => !returningPatient && setForm((f) => ({ ...f, age: v }))}
                  confidence={vf.confidence.age}
                  isAiFilled={vf.aiFilled.age}
                  onEdited={vf.markEdited}
                  required
                  placeholder="Years"
                />
                <FieldRow
                  label="Sex"
                  field="sex"
                  type="select"
                  value={form.sex}
                  onChange={(v) => !returningPatient && setForm((f) => ({ ...f, sex: v as any }))}
                  confidence={vf.confidence.sex}
                  isAiFilled={vf.aiFilled.sex}
                  onEdited={vf.markEdited}
                  options={[
                    { value: 'male', label: 'Male' },
                    { value: 'female', label: 'Female' },
                    { value: 'other', label: 'Other' },
                  ]}
                />
              </div>
              <FieldRow
                label="Phone"
                field="phone"
                value={form.phone}
                onChange={(v) => !returningPatient && setForm((f) => ({ ...f, phone: v }))}
                confidence={vf.confidence.phone}
                isAiFilled={vf.aiFilled.phone}
                onEdited={vf.markEdited}
                placeholder="+91 98765 43210"
              />
              <FieldRow
                label="Language"
                field="preferredLanguage"
                type="select"
                value={form.preferredLanguage}
                onChange={(v) => !returningPatient && setForm((f) => ({ ...f, preferredLanguage: v as any }))}
                confidence={vf.confidence.preferredLanguage}
                isAiFilled={vf.aiFilled.preferredLanguage}
                onEdited={vf.markEdited}
                options={[
                  { value: 'en', label: 'English' },
                  { value: 'hi', label: 'हिन्दी' },
                  { value: 'te', label: 'తెలుగు' },
                ]}
              />
              <div className="md:col-span-2">
                <FieldRow
                  label="Allergies"
                  field="allergies"
                  value={form.allergies}
                  onChange={(v) => setForm((f) => ({ ...f, allergies: v }))}
                  confidence={vf.confidence.allergies}
                  isAiFilled={vf.aiFilled.allergies}
                  onEdited={vf.markEdited}
                  placeholder="Comma-separated: penicillin, sulfa"
                  hint="Leave blank if none known"
                />
              </div>
              <div className="md:col-span-2">
                <FieldRow
                  label="Chief complaint"
                  field="complaint"
                  value={form.complaint}
                  onChange={(v) => setForm((f) => ({ ...f, complaint: v }))}
                  confidence={vf.confidence.complaint}
                  isAiFilled={vf.aiFilled.complaint}
                  onEdited={vf.markEdited}
                  placeholder="Fever for 3 days, headache"
                />
              </div>
              <FieldRow
                label="Consent capture (DPDP v1.0)"
                field="consentMethod"
                type="select"
                value={form.consentMethod}
                onChange={(v) => setForm((f) => ({ ...f, consentMethod: v as any }))}
                options={[
                  { value: 'digital', label: 'Digital confirmation' },
                  { value: 'verbal', label: 'Verbal recorded consent' },
                  { value: 'written', label: 'Signed paper consent' },
                ]}
              />
              <FieldRow
                label="ABHA ID (optional)"
                field="abhaId"
                value={form.abhaId}
                onChange={(v) => !returningPatient && setForm((f) => ({ ...f, abhaId: v }))}
                placeholder="91-1234-5678-9012"
              />
              <div className="md:col-span-2 flex flex-wrap gap-3 pt-2">
                <Button
                  type="submit"
                  loading={mutation.isPending || returningMutation.isPending}
                  disabled={vf.needsReview}
                >
                  {returningPatient ? 'Start New Visit' : 'Register patient'}
                </Button>
                {(form.name || form.age || form.phone || form.allergies || form.complaint || form.abhaId || returningPatient) && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={resetFormState}
                  >
                    Clear form
                  </Button>
                )}
              </div>
            </form>
          </Card>

          {lastRegistered && (
            <Card padding="lg" className="border-primary/30 bg-primary/5 dark:bg-primary/10">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <CardTitle>Token issued: {lastRegistered.dailyToken || lastRegistered.patient?.token}</CardTitle>
                    {lastRegistered.patient?.uhid && (
                      <Badge variant="default" className="font-mono">{lastRegistered.patient.uhid}</Badge>
                    )}
                    <Badge variant="success">Consent recorded</Badge>
                  </div>
                  <p className="text-sm text-ink/70 dark:text-dark-ink/70">
                    {lastRegistered.patient?.name} · {lastRegistered.patient?.age}y {lastRegistered.patient?.sex}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-3">
                    <Button size="sm" variant="secondary" icon={<Printer size={14} />} onClick={() => window.print()}>
                      Print token
                    </Button>
                    {lastRegistered.careCardUrl && (
                      <Button size="sm" variant="secondary" icon={<ExternalLink size={14} />} onClick={() => window.open(lastRegistered.careCardUrl, '_blank', 'noopener,noreferrer')}>
                        Open Care Card
                      </Button>
                    )}
                    {lastRegistered.patient?.phone && lastRegistered.visit?._id && (
                      <Button
                        size="sm"
                        icon={<Send size={14} />}
                        onClick={async () => {
                          try {
                            const res = await sendCareCard(lastRegistered.visit._id, { channel: 'sms' });
                            toast.success(`Token sent via ${res.delivery.channel.toUpperCase()} (${res.delivery.badge}) to ${res.delivery.to}`);
                          } catch (err: any) {
                            toast.error(err.message);
                          }
                        }}
                      >
                        Send SMS (Simulated adapter)
                      </Button>
                    )}
                  </div>
                </div>
                {lastRegistered.careCardUrl && (
                  <QrCodeSvg value={`${window.location.origin}${lastRegistered.careCardUrl}`} size={96} label="Care Card QR" />
                )}
              </div>
            </Card>
          )}
        </div>

        <div>
          <Card padding="md" className="lg:sticky lg:top-20">
            <CardTitle>Registered today</CardTitle>
            <div className="mt-4 space-y-2.5 max-h-[68vh] overflow-y-auto pr-0.5">
              {queueData.length === 0 ? (
                <p className="text-sm text-ink/75 dark:text-dark-ink/75">No patients registered yet.</p>
              ) : (
                queueData.map((v: any) => (
                  <QueuePatientItem key={v._id} visit={v} onClick={() => {}} />
                ))
              )}
            </div>
          </Card>
        </div>
      </div>

      {/* 80mm Thermal Token Print View */}
      {lastRegistered && (
        <ThermalReceiptView
          mode="token"
          patient={lastRegistered.patient}
          visit={{ ...lastRegistered.visit, dailyToken: lastRegistered.dailyToken }}
          careCardUrl={lastRegistered.careCardUrl}
        />
      )}
    </AppLayout>
  );
}

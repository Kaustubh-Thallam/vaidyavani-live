import { useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { formatPatientAge, type Language, type ReadingHelpLevel } from '@vaidyavani/shared';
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
import { useAuthStore } from '../lib/auth-store';
import { useCalmMode, usePrefersReducedMotion, useVoiceCaptureActive } from '../motion/tokens';
import {
  registerPatient,
  lookupPatients,
  recommendBookingSpecialist,
  getPublicClinicRoster,
  getFeeEstimate,
  createVisitForExistingPatient,
  getQueue,
  transitionVisit,
  generateCareCardLink,
  sendCareCard,
} from '../lib/api-actions';
import { QrCodeSvg } from '../components/QrCodeSvg';
import { Printer, ExternalLink, Send, UserCheck, X, IndianRupee, Eye, EyeOff, ChevronUp, ChevronDown, PanelRightClose, PanelRightOpen, MessageCircle, Stethoscope, Sparkles } from 'lucide-react';
import { PreBookingScanBar } from '../components/PreBookingScanBar';
import { WhatsAppThreadModal } from '../components/WhatsAppThreadModal';
import { useDebouncedValue } from '../hooks/usePerformance';

const ReceptionStage = lazy(() => import('../motion/ReceptionStage'));
const REGISTERED_COLLAPSE_KEY = 'vv-reception-registered-collapsed';
const EMPTY_VISITS: any[] = [];

const EMPTY_FORM = {
  name: '', age: '', ageMonths: '', birthYear: '', sex: 'male' as 'male' | 'female' | 'other',
  phone: '', preferredLanguage: 'en' as 'en' | 'hi' | 'te',
  allergies: '', complaint: '', consentMethod: 'digital' as 'digital' | 'verbal' | 'written',
  abhaId: '',
  readingHelp: 'no' as ReadingHelpLevel,
  caregiverName: '', caregiverPhone: '', caregiverRelationship: '',
  notifyConsent: false, caregiverConsent: false,
  flagPregnancy: false, flagMobility: false, flagVisionHearing: false, flagLivesAlone: false,
};

function hasFormEntries(f: typeof EMPTY_FORM): boolean {
  return Boolean(
    f.name || f.age || f.ageMonths || f.birthYear || f.phone ||
    f.allergies || f.complaint || f.abhaId || f.caregiverName || f.caregiverPhone,
  );
}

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
  } catch { /* ignore storage unavailable */ }
}

export function ReceptionPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const lobby3dEnabled = user?.hospitalFeatures?.lobby3d !== false;
  const turnTrackerEnabled = user?.hospitalFeatures?.turnTracker !== false;
  const calmMode = useCalmMode((s) => s.calmMode);
  const toggleCalmMode = useCalmMode((s) => s.toggleCalmMode);
  const osReduced = usePrefersReducedMotion();
  const captureActive = useVoiceCaptureActive((s) => s.capturing);

  const [sceneCollapsed, setSceneCollapsed] = useState(false);
  const [perfDegraded, setPerfDegraded] = useState(false);
  const [registeredCollapsed, setRegisteredCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(REGISTERED_COLLAPSE_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [signalPulseCount, setSignalPulseCount] = useState(0);
  const [justRegisteredToken, setJustRegisteredToken] = useState<string | null>(null);
  const [recentFields, setRecentFields] = useState<Record<string, boolean>>({});
  const prevCaptureRef = useRef(false);
  const [language, setLanguage] = useState<Language>('en');
  const [form, setForm] = useState(EMPTY_FORM);
  const [pendingDraft, setPendingDraft] = useState<typeof EMPTY_FORM | null>(null);
  const [returningPatient, setReturningPatient] = useState<any>(null);
  const [matches, setMatches] = useState<any[]>([]);
  const [lastRegistered, setLastRegistered] = useState<{
    patient: any;
    visit: any;
    dailyToken?: string;
    careCardUrl?: string;
    trackerCode?: string;
    trackerUrl?: string;
    medicineCode?: string;
    medicineHubUrl?: string;
    pinUnlockHint?: string;
  } | null>(null);
  const vf = useVoiceFields();

  // Pulse Mic -> Monitor signal beam whenever capture activates
  useEffect(() => {
    if (captureActive && !prevCaptureRef.current) {
      setSignalPulseCount((c) => c + 1);
    }
    prevCaptureRef.current = captureActive;
  }, [captureActive]);

  const toggleRegisteredPanel = useCallback(() => {
    setRegisteredCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(REGISTERED_COLLAPSE_KEY, String(next));
      } catch {
        /* ignore storage error */
      }
      return next;
    });
  }, []);

  // Always start /reception with empty fields; wipe any legacy persisted draft cleanly
  useEffect(() => {
    void clearDraft('reception-draft');
    const existing = readTabDraft();
    if (existing) setPendingDraft(existing);
  }, []);

  // Keep in-tab draft synced while typing/dictating, and clear when empty
  useEffect(() => {
    const hasContent = hasFormEntries(form);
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

  const [waVisitId, setWaVisitId] = useState<string | null>(null);
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>('');
  const [doctorSelectMode, setDoctorSelectMode] = useState<'recommended' | 'specific'>('recommended');

  const rosterQ = useQuery({
    queryKey: ['public-clinic-roster-reception'],
    queryFn: () => getPublicClinicRoster(),
    staleTime: 15_000,
  });

  const debouncedComplaint = useDebouncedValue(form.complaint, 280);
  const debouncedAge = useDebouncedValue(form.age, 280);
  const specialistQ = useQuery({
    queryKey: ['reception-specialist-rec', rosterQ.data?.hospital?.id || '', debouncedComplaint, debouncedAge, form.sex],
    queryFn: () =>
      recommendBookingSpecialist({
        hospitalId: rosterQ.data?.hospital?.id,
        complaint: debouncedComplaint,
        age: debouncedAge ? Number(debouncedAge) : undefined,
        sex: form.sex,
        language: form.preferredLanguage,
      }),
    enabled: Boolean(rosterQ.data?.hospital?.id && debouncedComplaint.trim().length >= 2),
    staleTime: 10_000,
  });

  const queue = useQuery({ queryKey: ['queue', 'REGISTERED'], queryFn: () => getQueue('REGISTERED') });
  const feeEstimateQ = useQuery({
    queryKey: ['fee-estimate', returningPatient?._id || 'new'],
    queryFn: () => getFeeEstimate(returningPatient?._id),
  });

  const resetFormState = useCallback(() => {
    setReturningPatient(null);
    setMatches([]);
    setForm(EMPTY_FORM);
    setSelectedDoctorId('');
    setDoctorSelectMode('recommended');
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
      } catch { /* link generation non-fatal */ }
    }
    const token = res.dailyToken || res.visit?.dailyToken || res.patient?.token;
    const trackerCode = res.trackerCode || res.visit?.trackerCode;
    const trackerUrl = trackerCode ? `/t/${trackerCode}` : undefined;
    const medicineCode = res.medicineCode || res.visit?.medicineCode;
    const medicineHubUrl = res.medicineHubUrl || (medicineCode ? `/m/${medicineCode}` : undefined);
    setJustRegisteredToken(res.visit?.shortToken || token || 'Registered');
    window.setTimeout(() => setJustRegisteredToken(null), 1600);
    setLastRegistered({
      patient: res.patient,
      visit: res.visit,
      dailyToken: token,
      careCardUrl,
      trackerCode,
      trackerUrl,
      medicineCode,
      medicineHubUrl,
      pinUnlockHint: res.pinUnlockHint,
    });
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
      ageMonths: p.ageMonths != null ? String(p.ageMonths) : '',
      birthYear: p.birthYear != null ? String(p.birthYear) : '',
      sex: p.sex || 'male',
      phone: p.phone || '',
      preferredLanguage: p.preferredLanguage || 'en',
      allergies: Array.isArray(p.allergies) ? p.allergies.join(', ') : '',
      abhaId: p.abhaId || '',
      readingHelp: p.readingHelp || 'no',
      caregiverName: p.caregiver?.name || '',
      caregiverPhone: p.caregiver?.phone || '',
      caregiverRelationship: p.caregiver?.relationship || '',
      notifyConsent: Boolean(p.consents?.notifications?.granted),
      caregiverConsent: Boolean(p.consents?.caregiverSharing?.granted),
      flagPregnancy: Boolean(p.accessibilityFlags?.pregnancy),
      flagMobility: Boolean(p.accessibilityFlags?.mobilityOrSensory),
      flagVisionHearing: Boolean(p.accessibilityFlags?.visionOrHearing),
      flagLivesAlone: Boolean(p.accessibilityFlags?.livesAlone),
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
    const nowIso = new Date().toISOString();
    const consent = { givenAt: nowIso, method: form.consentMethod, version: '1.0' };
    const caregiver =
      form.caregiverName.trim() || form.caregiverPhone.trim() || form.caregiverRelationship.trim()
        ? {
            name: form.caregiverName.trim() || undefined,
            phone: form.caregiverPhone.trim() || undefined,
            relationship: form.caregiverRelationship.trim() || undefined,
          }
        : undefined;
    const consents = {
      clinical: { givenAt: nowIso, method: form.consentMethod, version: '2.0' },
      notifications: {
        granted: form.notifyConsent,
        ...(form.notifyConsent ? { givenAt: nowIso, channel: 'sms' as const } : {}),
        method: form.consentMethod,
        version: '2.0',
      },
      caregiverSharing: {
        granted: form.caregiverConsent,
        ...(form.caregiverConsent ? { givenAt: nowIso } : {}),
        method: form.consentMethod,
        version: '2.0',
      },
      voiceReminders: {
        granted: form.notifyConsent && form.readingHelp !== 'no',
        ...(form.notifyConsent && form.readingHelp !== 'no' ? { givenAt: nowIso } : {}),
        method: form.consentMethod,
        version: '2.0',
      },
    };
    const accessibilityFlags = {
      pregnancy: form.flagPregnancy,
      mobilityOrSensory: form.flagMobility,
      visionOrHearing: form.flagVisionHearing,
      livesAlone: form.flagLivesAlone,
    };

    if (returningPatient) {
      returningMutation.mutate({
        patientId: returningPatient._id,
        payload: {
          complaint: form.complaint || undefined,
          allergies: allergiesArr,
          readingHelp: form.readingHelp,
          caregiver,
          consents,
          accessibilityFlags,
          consent,
          assignedDoctor:
            doctorSelectMode === 'specific' && selectedDoctorId
              ? selectedDoctorId
              : specialistQ.data?.recommendedDoctor?._id || undefined,
        },
      });
      return;
    }

    const parsedAgeMonths = form.ageMonths !== '' ? Number(form.ageMonths) : undefined;
    const parsedBirthYear = form.birthYear !== '' ? Number(form.birthYear) : undefined;
    const payload = {
      name: form.name,
      age: Number(form.age),
      ...(parsedAgeMonths !== undefined && !Number.isNaN(parsedAgeMonths) ? { ageMonths: parsedAgeMonths } : {}),
      ...(parsedBirthYear !== undefined && !Number.isNaN(parsedBirthYear) ? { birthYear: parsedBirthYear } : {}),
      sex: form.sex,
      phone: form.phone || undefined,
      preferredLanguage: form.preferredLanguage,
      allergies: allergiesArr,
      complaint: form.complaint || undefined,
      abhaId: form.abhaId || undefined,
      readingHelp: form.readingHelp,
      caregiver,
      consents,
      accessibilityFlags,
      consent,
      assignedDoctor:
        doctorSelectMode === 'specific' && selectedDoctorId
          ? selectedDoctorId
          : specialistQ.data?.recommendedDoctor?._id || undefined,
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
    setSignalPulseCount((c) => c + 1);
    if (filledKeys.length > 0) {
      const nextHi: Record<string, boolean> = {};
      for (const k of filledKeys) nextHi[k] = true;
      setRecentFields(nextHi);
      window.setTimeout(() => setRecentFields({}), 280);
    }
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

  const queueData = (queue.data as any[] | undefined) ?? EMPTY_VISITS;
  const isStillScene = sceneCollapsed || !lobby3dEnabled || calmMode || osReduced || perfDegraded;
  const debugHotspots = searchParams.get('debugHotspots') === '1';

  const stageSnapshot = useMemo(() => ({
    name: form.name,
    age: form.age,
    sex: form.sex,
    complaint: form.complaint,
    lowConfidenceFields: vf.unreviewedLowFields,
    recentlyHighlightedFields: recentFields,
  }), [form.name, form.age, form.sex, form.complaint, vf.unreviewedLowFields, recentFields]);

  const stageNode = (
    <Suspense fallback={null}>
      <ReceptionStage
        visits={queueData}
        formSnapshot={stageSnapshot}
        captureActive={captureActive}
        signalPulseCount={signalPulseCount}
        justRegisteredToken={justRegisteredToken}
        collapsed={sceneCollapsed}
        featureEnabled={lobby3dEnabled}
        rightShowcaseOpen={registeredCollapsed}
        debugHotspots={debugHotspots}
        onPerfDegradeChange={setPerfDegraded}
      />
    </Suspense>
  );

  return (
    <AppLayout
      title="Reception"
      subtitle="Register patients, match returning UHIDs, and record consent"
      transparentStage
      stageSlot={stageNode}
    >
      {/* Top unobstructed zoomed-out scenic window (~38vh on desktop) with compact floating controls */}
      <div className="no-print min-h-[30vh] md:min-h-[38vh] flex flex-col justify-between pb-3 md:pb-4 pointer-events-none">
        <div
          aria-label="Live clinic lobby stream"
          data-lobby-renderer={sceneCollapsed ? 'collapsed' : isStillScene ? 'fallback-25d' : 'stage-parallax'}
          className="pointer-events-auto flex items-center justify-between gap-1.5 sm:gap-2"
        >
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
            <div className="reception-glass-card rounded-full border px-2.5 sm:px-3 py-1 sm:py-1.5 shadow-sm flex items-center gap-1.5 sm:gap-2 text-xs font-medium text-ink dark:text-dark-ink">
              <span className="w-2 h-2 rounded-full bg-[#14B89A] shrink-0" aria-hidden="true" />
              <span className="sm:hidden">Live</span>
              <span className="hidden sm:inline">Live Lobby View</span>
              <Badge variant="success">
                {queueData.length}
                <span className="hidden sm:inline"> registered today</span>
              </Badge>
            </div>
            {perfDegraded && (
              <div className="reception-glass-card rounded-full border px-2.5 py-1 text-[11px] font-medium text-amber-800 dark:text-amber-200 shadow-sm">
                Calm mode on (performance)
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-1 sm:gap-1.5 shrink-0">
            {registeredCollapsed && (
              <button
                type="button"
                onClick={toggleRegisteredPanel}
                aria-expanded="false"
                aria-label="Show registered today list"
                className="reception-glass-card inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full border shadow-sm text-xs font-semibold text-primary dark:text-dark-primary hover:border-primary/40 min-h-[32px] sm:min-h-[34px]"
              >
                <PanelRightOpen size={13} />
                <span className="hidden sm:inline">Registered today ({queueData.length})</span>
                <span className="sm:hidden">Today ({queueData.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={toggleCalmMode}
              aria-pressed={calmMode}
              className="reception-glass-card inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full text-xs font-medium border shadow-sm hover:border-primary/40 min-h-[32px] sm:min-h-[34px] text-ink dark:text-dark-ink"
            >
              {calmMode ? <Eye size={13} /> : <EyeOff size={13} />}
              <span className="hidden sm:inline">{calmMode ? 'Calm mode: ON' : 'Calm mode'}</span>
              <span className="sm:hidden">Calm</span>
            </button>
            <button
              type="button"
              onClick={() => setSceneCollapsed((c) => !c)}
              aria-expanded={!sceneCollapsed}
              className="reception-glass-card inline-flex items-center gap-1 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full text-xs font-medium border shadow-sm hover:border-primary/40 min-h-[32px] sm:min-h-[34px] text-ink dark:text-dark-ink"
            >
              {sceneCollapsed ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
              <span>{sceneCollapsed ? 'Show lobby' : 'Collapse'}</span>
            </button>
          </div>
        </div>

        {/* Bottom row of top open window: Language switcher */}
        <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-2 pt-3">
          <LanguageSwitcher
            value={language}
            onChange={setLanguage}
            className="reception-glass-card border border-[#EAE4D3] dark:border-[#233B34] shadow-sm"
          />
        </div>
      </div>

      <div className="no-print reception-frosted-surface grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 max-w-[740px] w-full space-y-4 transition-all duration-300">
          <PreBookingScanBar onCheckedIn={(res) => onRegistrationSuccess(res, false)} />

          <VoiceConsole
            desk="reception"
            language={language}
            patientName={form.name || undefined}
            onExtracted={handleVoiceExtracted}
            onCommand={handleCommand}
            className="reception-glass-card shadow-card"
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

          <Card padding="lg" className="reception-glass-card">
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
              <div className="grid grid-cols-3 gap-3">
                <FieldRow
                  label="Age (years)"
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
                  label="Months"
                  field="ageMonths"
                  type="number"
                  min={0}
                  max={11}
                  value={form.ageMonths}
                  onChange={(v) => !returningPatient && setForm((f) => ({ ...f, ageMonths: v }))}
                  placeholder="0-11"
                  hint="Infants <5y"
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
              <div className="md:col-span-2 rounded-xl border border-primary/20 dark:border-dark-primary/25 bg-primary/[0.03] dark:bg-dark-primary/[0.05] p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-primary dark:text-dark-primary">
                    <Stethoscope size={14} /> Doctor Selection &amp; Specialist Recommender
                  </span>
                  <div className="flex rounded-lg border border-border dark:border-dark-border overflow-hidden text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setDoctorSelectMode('recommended')}
                      className={`px-2.5 py-1 ${doctorSelectMode === 'recommended' ? 'bg-primary text-white dark:bg-dark-primary dark:text-[#0F1A17]' : 'bg-white dark:bg-dark-card'}`}
                    >
                      Auto Recommended
                    </button>
                    <button
                      type="button"
                      onClick={() => setDoctorSelectMode('specific')}
                      className={`px-2.5 py-1 ${doctorSelectMode === 'specific' ? 'bg-primary text-white dark:bg-dark-primary dark:text-[#0F1A17]' : 'bg-white dark:bg-dark-card'}`}
                    >
                      Choose Specific Doctor
                    </button>
                  </div>
                </div>
                {specialistQ.data?.recommendation && (
                  <p className="text-xs text-ink/80 dark:text-dark-ink/80 flex items-center gap-1.5">
                    <Sparkles size={13} className="text-primary dark:text-dark-primary shrink-0" />
                    <span>
                      Suggested: <strong>{specialistQ.data.recommendation.department}</strong>
                      {specialistQ.data.recommendedDoctor
                        ? ` → ${specialistQ.data.recommendedDoctor.name} (~${specialistQ.data.recommendedDoctor.p50Minutes}m wait)`
                        : ''}
                    </span>
                  </p>
                )}
                {doctorSelectMode === 'specific' && (
                  <select
                    value={selectedDoctorId}
                    onChange={(e) => setSelectedDoctorId(e.target.value)}
                    aria-label="Select assigned doctor"
                    className="w-full rounded-lg border border-border dark:border-dark-border bg-white dark:bg-dark-card px-3 py-1.5 text-xs"
                  >
                    <option value="">Auto-assign recommended doctor</option>
                    {(rosterQ.data?.doctors || []).map((doc) => (
                      <option key={doc.id} value={doc.id} disabled={doc.availabilityStatus === 'STOPPED'}>
                        {doc.name} ({doc.department} · {doc.availabilityStatus} · {doc.waitingCount} waiting)
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <FieldRow
                label="Reading & schedule help"
                field="readingHelp"
                type="select"
                value={form.readingHelp}
                onChange={(v) => setForm((f) => ({ ...f, readingHelp: v as ReadingHelpLevel }))}
                options={[
                  { value: 'no', label: 'No help needed' },
                  { value: 'some', label: 'Some reading help' },
                  { value: 'yes', label: 'Needs reading help (large print & audio)' },
                ]}
              />
              <FieldRow
                label="Birth year (optional)"
                field="birthYear"
                type="number"
                min={1900}
                max={new Date().getFullYear()}
                value={form.birthYear}
                onChange={(v) => !returningPatient && setForm((f) => ({ ...f, birthYear: v }))}
                placeholder="YYYY"
              />

              {/* Caregiver & Granular Consents */}
              <div className="md:col-span-2 rounded-xl border border-border/70 dark:border-dark-border p-3.5 bg-ink/[0.02] dark:bg-dark-ink/[0.03] space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-ink/70 dark:text-dark-ink/70">
                  Caregiver, Granular Consents &amp; Accessibility
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <FieldRow
                    label="Caregiver name"
                    field="caregiverName"
                    value={form.caregiverName}
                    onChange={(v) => setForm((f) => ({ ...f, caregiverName: v }))}
                    placeholder="Optional family/escort"
                  />
                  <FieldRow
                    label="Escort mobile"
                    field="caregiverPhone"
                    value={form.caregiverPhone}
                    onChange={(v) => setForm((f) => ({ ...f, caregiverPhone: v }))}
                    placeholder="+91 ..."
                  />
                  <FieldRow
                    label="Relationship"
                    field="caregiverRelationship"
                    value={form.caregiverRelationship}
                    onChange={(v) => setForm((f) => ({ ...f, caregiverRelationship: v }))}
                    placeholder="Spouse / Mother / Son"
                  />
                </div>

                <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-ink/85 dark:text-dark-ink/85">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.notifyConsent}
                      onChange={(e) => setForm((f) => ({ ...f, notifyConsent: e.target.checked }))}
                    />
                    Opt-in: queue &amp; follow-up SMS/WhatsApp reminders
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.caregiverConsent}
                      onChange={(e) => setForm((f) => ({ ...f, caregiverConsent: e.target.checked }))}
                    />
                    Share Care Card with caregiver
                  </label>
                </div>

                <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-ink/75 dark:text-dark-ink/75 pt-1 border-t border-border/50 dark:border-dark-border/50">
                  <span className="font-medium text-ink dark:text-dark-ink">Assistance flags:</span>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.flagPregnancy}
                      onChange={(e) => setForm((f) => ({ ...f, flagPregnancy: e.target.checked }))}
                    />
                    Pregnancy
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.flagMobility}
                      onChange={(e) => setForm((f) => ({ ...f, flagMobility: e.target.checked }))}
                    />
                    Mobility support
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.flagVisionHearing}
                      onChange={(e) => setForm((f) => ({ ...f, flagVisionHearing: e.target.checked }))}
                    />
                    Vision / hearing aid
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.flagLivesAlone}
                      onChange={(e) => setForm((f) => ({ ...f, flagLivesAlone: e.target.checked }))}
                    />
                    Lives alone
                  </label>
                </div>
              </div>

              {/* Upfront Fee Estimate */}
              {feeEstimateQ.data && (
                <div className="md:col-span-2 rounded-xl border border-primary/25 dark:border-dark-primary/30 bg-primary/5 dark:bg-dark-primary/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <IndianRupee size={16} className="text-primary dark:text-dark-primary mt-0.5 shrink-0" />
                    <div className="text-xs space-y-0.5">
                      <p className="font-semibold text-ink dark:text-dark-ink">
                        Estimated OPD fee today: ₹{feeEstimateQ.data.estimatedTotal}
                        {feeEstimateQ.data.followUpWaived && (
                          <span className="ml-2 inline-block px-2 py-0.5 rounded-full bg-success-light text-success-dark font-semibold">
                            Follow-up waiver applied (within {feeEstimateQ.data.followUpFreeDays}d)
                          </span>
                        )}
                      </p>
                      <p className="text-ink/70 dark:text-dark-ink/70">
                        Consultation ₹{feeEstimateQ.data.consultationFee} + Triage ₹{feeEstimateQ.data.triageFee}. Lab tests &amp; medicines billed separately if ordered.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              <div className="md:col-span-2 flex flex-wrap gap-3 pt-2">
                <Button
                  type="submit"
                  loading={mutation.isPending || returningMutation.isPending}
                  disabled={vf.needsReview}
                >
                  {returningPatient ? 'Start New Visit' : 'Register patient'}
                </Button>
                {(hasFormEntries(form) || returningPatient) && (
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
            <Card padding="lg" className="reception-glass-card border-primary/30">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <CardTitle>
                      Token issued: {lastRegistered.visit?.shortToken
                        ? `${lastRegistered.visit.shortToken} (${lastRegistered.dailyToken || lastRegistered.patient?.token})`
                        : (lastRegistered.dailyToken || lastRegistered.patient?.token)}
                    </CardTitle>
                    {lastRegistered.patient?.uhid && (
                      <Badge variant="default" className="font-mono">{lastRegistered.patient.uhid}</Badge>
                    )}
                    <Badge variant="success">Consent recorded</Badge>
                  </div>
                  <p className="text-sm text-ink/70 dark:text-dark-ink/70">
                    {lastRegistered.patient?.name} · {formatPatientAge(lastRegistered.patient?.age, lastRegistered.patient?.ageMonths)} {lastRegistered.patient?.sex}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-3">
                    <Button size="sm" variant="secondary" icon={<Printer size={14} />} onClick={() => window.print()}>
                      Print token
                    </Button>
                    {turnTrackerEnabled && lastRegistered.trackerUrl && (
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<ExternalLink size={14} />}
                        onClick={() => window.open(lastRegistered.trackerUrl, '_blank', 'noopener,noreferrer')}
                      >
                        Turn Tracker ({lastRegistered.trackerCode})
                      </Button>
                    )}
                    {lastRegistered.medicineHubUrl && (
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<ExternalLink size={14} />}
                        onClick={() => window.open(lastRegistered.medicineHubUrl, '_blank', 'noopener,noreferrer')}
                      >
                        Medicine Hub ({lastRegistered.medicineCode})
                      </Button>
                    )}
                    {lastRegistered.visit?._id && (
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<MessageCircle size={14} />}
                        onClick={() => setWaVisitId(lastRegistered.visit._id)}
                      >
                        WhatsApp Thread
                      </Button>
                    )}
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

        {!registeredCollapsed && (
          <div className="lg:col-span-5">
            <Card padding="md" className="reception-glass-card lg:sticky lg:top-20">
              <div className="flex items-center justify-between gap-2">
                <CardTitle>Registered today</CardTitle>
                <button
                  type="button"
                  onClick={toggleRegisteredPanel}
                  aria-expanded="true"
                  aria-label="Hide registered today list"
                  title="Hide list"
                  className="p-2 rounded-lg text-ink/70 dark:text-dark-ink/75 hover:text-primary dark:hover:text-dark-primary hover:bg-ink/5 dark:hover:bg-dark-ink/10 transition-colors min-h-[36px] min-w-[36px] flex items-center justify-center"
                >
                  <PanelRightClose size={16} />
                </button>
              </div>
              <div className="mt-4 space-y-2.5 max-h-[68vh] overflow-y-auto pr-0.5">
              {queueData.length === 0 ? (
                <p className="text-sm text-ink/75 dark:text-dark-ink/75">No patients registered yet.</p>
              ) : (
                queueData.map((v: any) => (
                  <QueuePatientItem
                    key={v._id}
                    visit={v}
                    selected={lastRegistered?.visit?._id === v._id}
                    onClick={async () => {
                      let careCardUrl: string | undefined;
                      try {
                        const link = await generateCareCardLink(v._id);
                        careCardUrl = link.url;
                      } catch { /* non-fatal */ }
                      setLastRegistered({
                        patient: v.patientId,
                        visit: v,
                        dailyToken: v.dailyToken || v.patientId?.token,
                        careCardUrl,
                        trackerCode: v.trackerCode,
                        trackerUrl: v.trackerCode ? `/t/${v.trackerCode}` : undefined,
                        medicineCode: v.medicineCode,
                        medicineHubUrl: v.medicineCode ? `/m/${v.medicineCode}` : undefined,
                      });
                    }}
                  />
                ))
              )}
              </div>
            </Card>
          </div>
        )}
      </div>

      {/* 80mm Thermal Token Print View */}
      {lastRegistered && (
        <ThermalReceiptView
          mode="token"
          patient={lastRegistered.patient}
          visit={{ ...lastRegistered.visit, dailyToken: lastRegistered.dailyToken }}
          careCardUrl={lastRegistered.careCardUrl}
          trackerUrl={turnTrackerEnabled ? lastRegistered.trackerUrl : undefined}
          medicineCode={lastRegistered.medicineCode}
          medicineHubUrl={lastRegistered.medicineHubUrl}
          pinUnlockHint={lastRegistered.pinUnlockHint}
        />
      )}
      <WhatsAppThreadModal
        open={Boolean(waVisitId)}
        onClose={() => setWaVisitId(null)}
        visitId={waVisitId || undefined}
      />
    </AppLayout>
  );
}

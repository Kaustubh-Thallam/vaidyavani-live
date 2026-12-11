import { useState, useCallback, useMemo, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  PRIORITY_LEVELS,
  PRIORITY_META,
  formatPatientAge,
  formatShortOpToken,
  normalizePriorityLevel,
  type Language,
  type PriorityLevel,
} from '@vaidyavani/shared';
import { AppLayout } from '../components/AppLayout';
import { Card, CardTitle } from '../components/Card';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { Badge, getPriorityBadgeInfo } from '../components/Badge';
import { Tabs } from '../components/Tabs';
import { FlagBanner, ClinicalDisclaimer } from '../components/FlagBanner';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';
import { toast } from '../components/Toast';
import { VoiceConsole } from '../components/VoiceConsole';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { FieldRow } from '../components/FieldRow';
import { LowConfidenceGate } from '../components/LowConfidenceGate';
import { QueuePatientItem } from '../components/QueuePatientItem';
import { ConflictModal, isVersionConflictError } from '../components/ConflictModal';
import { PrescriptionPrintView } from '../components/print/PrescriptionPrintView';
import { GlassShatter } from '../motion';
import { useAuthStore } from '../lib/auth-store';
import { useVoiceFields } from '../hooks/useVoiceFields';
import { useSimVisitFocus } from '../hooks/useSimVisitFocus';
import { handleDeskVoiceCommand } from '../lib/voice-commands';
import {
  getQueue, getVitals, getConsultation, getLabResults, getPatientTimeline,
  saveConsultation, approveConsultation, listDrugs, listTemplates, createTemplate,
  transitionVisit, undoVisitTransition, generateCareCardLink, updateVisitPriority,
  callNextPatient, markPatientAbsent, recallVisit, setDoctorDelay,
} from '../lib/api-actions';
import { Stethoscope, Plus, Trash2, ShieldAlert, Printer, History, Repeat, BookmarkPlus, ChevronDown, ChevronUp, UserX, BellRing, Clock, ArrowRight, MessageCircle } from 'lucide-react';
import { DoctorCabinControlBar } from '../components/DoctorCabinControlBar';
import { DoctorAiAdvisorCard } from '../components/DoctorAiAdvisorCard';
import { WhatsAppThreadModal } from '../components/WhatsAppThreadModal';

interface Med {
  drugCode: string;
  name: string;
  doseMg: string;
  frequency: string;
  days: string;
  instructions: string;
  dosageForm?: string;
  quantityPerDose?: string;
  unit?: string;
  foodRelation?: string;
  strengthLabel?: string;
}

export function DoctorPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const simPreview = searchParams.get('simPreview') === '1';
  const user = useAuthStore((s) => s.user);
  const [language, setLanguage] = useState<Language>('en');
  const [queueTab, setQueueTab] = useState<'waiting' | 'mine' | 'all'>('all');
  const [selectedVisit, setSelectedVisit] = useState<any>(null);
  const [complaint, setComplaint] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [meds, setMeds] = useState<Med[]>([]);
  const [labOrders, setLabOrders] = useState<string[]>([]);
  const [followUpDays, setFollowUpDays] = useState('');
  const [safetyWarnings, setSafetyWarnings] = useState<any[]>([]);
  const [overrideReason, setOverrideReason] = useState('');
  const [consultationId, setConsultationId] = useState<string | null>(null);
  const [consultationVersion, setConsultationVersion] = useState<number | undefined>(undefined);
  const [careCardUrl, setCareCardUrl] = useState<string>('');
  const [historyOpen, setHistoryOpen] = useState(true);
  const [conflictOpen, setConflictOpen] = useState(false);
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [prioEditOpen, setPrioEditOpen] = useState(false);
  const [nextPrioLevel, setNextPrioLevel] = useState<PriorityLevel>('P4');
  const [prioReason, setPrioReason] = useState('');
  const [waVisitId, setWaVisitId] = useState<string | null>(null);
  const vf = useVoiceFields();

  const triaged = useQuery({ queryKey: ['queue', 'TRIAGED'], queryFn: () => getQueue('TRIAGED'), refetchInterval: 5000 });
  const withDoc = useQuery({ queryKey: ['queue', 'WITH_DOCTOR'], queryFn: () => getQueue('WITH_DOCTOR'), refetchInterval: 5000 });
  const review = useQuery({ queryKey: ['queue', 'DOCTOR_REVIEW'], queryFn: () => getQueue('DOCTOR_REVIEW'), refetchInterval: 5000 });
  const drugs = useQuery({ queryKey: ['drugs'], queryFn: listDrugs });
  const templatesQ = useQuery({ queryKey: ['consultation-templates'], queryFn: listTemplates });
  const vitalsQ = useQuery({ queryKey: ['vitals', selectedVisit?._id], queryFn: () => getVitals(selectedVisit._id), enabled: !!selectedVisit });
  const labsQ = useQuery({ queryKey: ['labs', selectedVisit?._id], queryFn: () => getLabResults(selectedVisit._id) as Promise<any[]>, enabled: !!selectedVisit });
  const timelineQ = useQuery({
    queryKey: ['patient-timeline', selectedVisit?.patientId?._id],
    queryFn: () => getPatientTimeline(selectedVisit.patientId._id) as Promise<any>,
    enabled: !!selectedVisit?.patientId?._id,
  });

  const allQueue = useMemo(
    () => [...(triaged.data as any[] || []), ...(withDoc.data as any[] || []), ...(review.data as any[] || [])],
    [triaged.data, withDoc.data, review.data],
  );

  const visibleQueue = useMemo(() => {
    if (queueTab === 'waiting') {
      return allQueue.filter((v) => v.state === 'TRIAGED' || !v.assignedDoctor);
    }
    if (queueTab === 'mine') {
      return allQueue.filter((v) => {
        const docId = typeof v.assignedDoctor === 'object' ? v.assignedDoctor?._id : v.assignedDoctor;
        return docId && user?.id && String(docId) === String(user.id);
      });
    }
    return allQueue;
  }, [allQueue, queueTab, user?.id]);

  const drugList = (drugs.data || []) as any[];
  const templates = (templatesQ.data || []) as any[];
  const hasBlockingSafetyFlag = safetyWarnings.some((w: any) => w.severity === 'BLOCK');
  const unverifiedSelectedDrugs = useMemo(() => {
    const byCode = new Map(drugList.map((d: any) => [d.code, d]));
    return meds
      .map((m) => byCode.get(m.drugCode))
      .filter((d: any) => Boolean(d) && (d.clinicalStatus || 'demo_unverified') !== 'verified');
  }, [meds, drugList]);
  const unverifiedDrugCodes = useMemo(
    () => Array.from(new Set(unverifiedSelectedDrugs.map((d: any) => d.code))),
    [unverifiedSelectedDrugs],
  );

  const priorityMutation = useMutation({
    mutationFn: (vars: { visitId: string; priority: PriorityLevel; reason: string; version?: number }) =>
      updateVisitPriority(vars.visitId, { priority: vars.priority, reason: vars.reason, version: vars.version }),
    onSuccess: (updated: any) => {
      setSelectedVisit((prev: any) => (prev ? { ...prev, ...updated, patientId: prev.patientId } : prev));
      setPrioEditOpen(false);
      setPrioReason('');
      toast.success(`Priority updated to ${updated.priorityLevel || updated.priority}.`);
      queryClient.invalidateQueries({ queryKey: ['queue'] });
    },
    onError: (err: any) => {
      if (isVersionConflictError(err)) {
        setConflictOpen(true);
        return;
      }
      toast.error(err.message || 'Could not update priority.');
    },
  });

  const saveMutation = useMutation({
    mutationFn: (data: any) => saveConsultation(data),
    onSuccess: (res: any) => {
      setConsultationId(res.consultation._id);
      setConsultationVersion(res.consultation.version);
      setSafetyWarnings(res.safetyWarnings || []);
      setOverrideReason('');
      toast.success('Consultation saved.');
    },
    onError: (err: any) => {
      if (isVersionConflictError(err)) {
        setConflictOpen(true);
        return;
      }
      if (err.details) setSafetyWarnings(err.details);
      toast.error(err.message || 'Failed to save.');
    },
  });

  const approveMutation = useMutation({
    mutationFn: () => approveConsultation(consultationId!, consultationVersion),
    onSuccess: async () => {
      await vf.syncVoiceEvent({ complaint, diagnosis, medications: meds, labOrders, followUpDays });
      const visitSnapshot = selectedVisit;
      const undoFn = async () => {
        if (!visitSnapshot?._id) return;
        try {
          await undoVisitTransition(visitSnapshot._id);
          queryClient.invalidateQueries({ queryKey: ['queue'] });
          toast.info(`Approval undone for ${visitSnapshot.patientId?.name}.`);
        } catch (err: any) {
          toast.error(err.message || 'Could not undo consultation approval.');
        }
      };
      vf.registerUndo(undoFn);
      toast.undo('Consultation approved. Patient moved to next stage.', undoFn);

      resetForm();
      queryClient.invalidateQueries({ queryKey: ['queue'] });
    },
    onError: (err: any) => {
      if (isVersionConflictError(err)) {
        setConflictOpen(true);
        return;
      }
      toast.error(err.message);
    },
  });

  const saveTemplateMutation = useMutation({
    mutationFn: (data: any) => createTemplate(data),
    onSuccess: () => {
      toast.success('Order template saved for clinic.');
      setTemplateModalOpen(false);
      setTemplateName('');
      queryClient.invalidateQueries({ queryKey: ['consultation-templates'] });
    },
    onError: (err: any) => toast.error(err.message || 'Could not save template.'),
  });

  const callNextMut = useMutation({
    mutationFn: () => callNextPatient(),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['queue'] });
      if (res.empty || !res.visit) {
        toast.info(res.message || 'No waiting triaged patients in queue.');
        return;
      }
      toast.success(`Called ${res.visit.shortToken || 'next patient'} into cabin.`);
      void selectPatient(res.visit);
    },
    onError: (err: any) => toast.error(err.message || 'Could not call next patient.'),
  });

  const absentMut = useMutation({
    mutationFn: () => markPatientAbsent(selectedVisit._id, selectedVisit.version),
    onSuccess: () => {
      toast.info('Marked absent (NO_SHOW). Floor marshal can re-queue if patient returns.');
      resetForm();
      queryClient.invalidateQueries({ queryKey: ['queue'] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  const recallMut = useMutation({
    mutationFn: () => recallVisit(selectedVisit._id),
    onSuccess: (res) => toast.success(`Recall ping sent for ${res.shortToken}.`),
    onError: (err: any) => toast.error(err.message),
  });

  const delayMut = useMutation({
    mutationFn: (delayMinutes: number) =>
      setDoctorDelay({
        delayMinutes,
        reason: delayMinutes > 0 ? `${user?.roomNumber || 'Doctor'} running ~${delayMinutes}m behind schedule` : '',
      }),
    onSuccess: (res) => {
      toast.info(res.delayMinutes > 0 ? `Broadcasted +${res.delayMinutes}m delay to trackers & lobby TV.` : 'Schedule delay cleared.');
      queryClient.invalidateQueries({ queryKey: ['queue'] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  async function selectPatient(visit: any) {
    setSelectedVisit(visit);
    setPrioEditOpen(false);
    setPrioReason('');
    setNextPrioLevel(normalizePriorityLevel(visit.priorityLevel || visit.priority));
    setSafetyWarnings([]);
    setOverrideReason('');
    setConsultationId(null);
    setConsultationVersion(undefined);
    setCareCardUrl('');
    setComplaint(visit.complaint || visit.patientId?.complaint || '');
    setDiagnosis('');
    setMeds([]);
    setLabOrders([]);
    setFollowUpDays('');
    vf.resetVoiceFields();

    if (visit.state === 'TRIAGED' && !simPreview) {
      try {
        const claimed = (await transitionVisit(visit._id, 'WITH_DOCTOR', visit.version, 'TRIAGED')) as Record<string, any>;
        setSelectedVisit((prev: any) => (prev?._id === visit._id ? { ...prev, ...claimed, patientId: prev.patientId } : prev));
        queryClient.invalidateQueries({ queryKey: ['queue'] });
      } catch (err: any) {
        if (isVersionConflictError(err)) {
          setConflictOpen(true);
        }
      }
    }

    try {
      const [existing, link] = await Promise.all([
        getConsultation(visit._id).catch(() => null) as Promise<any>,
        generateCareCardLink(visit._id).catch(() => null) as Promise<any>,
      ]);
      if (link?.url) setCareCardUrl(link.url);
      if (existing) {
        setConsultationId(existing._id);
        setConsultationVersion(existing.version);
        setComplaint(existing.complaint || visit.complaint || '');
        setDiagnosis(existing.diagnosis || '');
        setMeds(
          (existing.medications || []).map((m: any) => ({
            drugCode: m.drugCode,
            name: m.name,
            doseMg: String(m.doseMg),
            frequency: m.frequency,
            days: String(m.days),
            instructions: m.instructions || '',
            dosageForm: m.dosageForm || 'tablet',
            quantityPerDose: m.quantityPerDose != null ? String(m.quantityPerDose) : '1',
            unit: m.unit || 'tablet',
            foodRelation: m.foodRelation || 'after_food',
            strengthLabel: m.strengthLabel || '',
          })),
        );
        setLabOrders((existing.labOrders || []).map((l: any) => l.test));
        if (existing.followUpDays != null) setFollowUpDays(String(existing.followUpDays));
      }
    } catch { /* consultation not yet started */ }
  }

  function resetForm() {
    setSelectedVisit(null);
    setComplaint('');
    setDiagnosis('');
    setMeds([]);
    setLabOrders([]);
    setFollowUpDays('');
    setSafetyWarnings([]);
    setOverrideReason('');
    setConsultationId(null);
    setConsultationVersion(undefined);
    setCareCardUrl('');
    vf.resetVoiceFields();
  }

  function applyTemplate(tmpl: any) {
    if (!tmpl) return;
    if (tmpl.complaint && !complaint) setComplaint(tmpl.complaint);
    if (tmpl.diagnosis) setDiagnosis(tmpl.diagnosis);
    if (Array.isArray(tmpl.medications)) {
      setMeds(
        tmpl.medications.map((m: any) => ({
          drugCode: m.drugCode,
          name: m.name,
          doseMg: String(m.doseMg),
          frequency: m.frequency,
          days: String(m.days),
          instructions: m.instructions || '',
        })),
      );
    }
    if (Array.isArray(tmpl.labOrders)) {
      setLabOrders(tmpl.labOrders.map((l: any) => l.test));
    }
    if (tmpl.followUpDays != null) setFollowUpDays(String(tmpl.followUpDays));
    toast.success(`Template "${tmpl.name}" applied.`);
  }

  function repeatPriorRx(priorConsultation: any) {
    if (!priorConsultation) return;
    if (priorConsultation.diagnosis && !diagnosis) setDiagnosis(priorConsultation.diagnosis);
    if (Array.isArray(priorConsultation.medications)) {
      setMeds(
        priorConsultation.medications.map((m: any) => ({
          drugCode: m.drugCode,
          name: m.name,
          doseMg: String(m.doseMg),
          frequency: m.frequency,
          days: String(m.days),
          instructions: m.instructions || '',
        })),
      );
    }
    if (priorConsultation.followUpDays != null) setFollowUpDays(String(priorConsultation.followUpDays));
    toast.success('Prior prescription copied to draft.');
  }

  function addMed() {
    setMeds([
      ...meds,
      {
        drugCode: '',
        name: '',
        doseMg: '',
        frequency: 'BD',
        days: '5',
        instructions: '',
        dosageForm: 'tablet',
        quantityPerDose: '1',
        unit: 'tablet',
        foodRelation: 'after_food',
      },
    ]);
  }
  function removeMed(i: number) {
    setMeds(meds.filter((_, idx) => idx !== i));
    vf.markEdited('medications');
  }

  function buildPayload(withOverride = false) {
    return {
      visitId: selectedVisit._id,
      complaint,
      diagnosis,
      medications: meds.filter((m) => m.drugCode).map((m) => ({
        drugCode: m.drugCode,
        name: m.name,
        doseMg: Number(m.doseMg),
        frequency: m.frequency,
        days: Number(m.days),
        instructions: m.instructions || undefined,
        dosageForm: m.dosageForm || undefined,
        quantityPerDose: m.quantityPerDose ? Number(m.quantityPerDose) : undefined,
        unit: m.unit || undefined,
        foodRelation: m.foodRelation || undefined,
        strengthLabel: m.strengthLabel || undefined,
      })),
      labOrders: labOrders.filter(Boolean).map((t) => ({ test: t })),
      followUpDays: followUpDays ? Number(followUpDays) : undefined,
      ...(withOverride ? { overrideReason: overrideReason.trim() } : {}),
    };
  }

  function handleSave(e: FormEvent) {
    e.preventDefault();
    if (vf.needsReview) {
      toast.warning('Please review low-confidence fields before saving.');
      return;
    }
    saveMutation.mutate(buildPayload(false));
  }

  async function handleAbandon() {
    if (!selectedVisit) return;
    try {
      await transitionVisit(selectedVisit._id, 'ABANDONED', selectedVisit.version, selectedVisit.state);
      toast.info(`Visit for ${selectedVisit.patientId?.name} marked abandoned.`);
      resetForm();
      queryClient.invalidateQueries({ queryKey: ['queue'] });
    } catch (err: any) {
      if (isVersionConflictError(err)) {
        setConflictOpen(true);
        return;
      }
      toast.error(err.message || 'Could not mark abandoned.');
    }
  }

  const handleVoiceExtracted = useCallback((
    data: Record<string, unknown>,
    confidence: Record<string, number>,
    voiceEventId: string | null,
  ) => {
    const filledKeys: string[] = [];
    if (data.complaint) { setComplaint(String(data.complaint)); filledKeys.push('complaint'); }
    if (data.diagnosis) { setDiagnosis(String(data.diagnosis)); filledKeys.push('diagnosis'); }
    if (data.followUpDays != null) { setFollowUpDays(String(data.followUpDays)); filledKeys.push('followUpDays'); }
    if (Array.isArray(data.labOrders)) {
      setLabOrders(data.labOrders.map((l: any) => (typeof l === 'string' ? l : l.test || '')));
      filledKeys.push('labOrders');
    }
    if (Array.isArray(data.medications) && data.medications.length > 0) {
      const newMeds: Med[] = (data.medications as any[]).map((m: any) => {
        const drug = drugList.find((d: any) =>
          d.name.toLowerCase().includes((m.name || '').toLowerCase()) ||
          d.code.toLowerCase() === (m.drugCode || '').toLowerCase(),
        );
        return {
          drugCode: drug?.code || m.drugCode || '',
          name: drug?.name || m.name || '',
          doseMg: m.doseMg != null ? String(m.doseMg) : '',
          frequency: m.frequency || 'BD',
          days: m.days != null ? String(m.days) : '5',
          instructions: m.instructions || '',
        };
      });
      setMeds((prev) => [...prev, ...newMeds]);
      filledKeys.push('medications');
    }
    vf.applyExtraction(confidence, voiceEventId, filledKeys);
    toast.success('Voice data applied to consultation.');
  }, [drugList, vf]);

  const priorHistory = useMemo(() => {
    const tl = timelineQ.data;
    if (!tl || !Array.isArray(tl.timeline)) return [];
    return tl.timeline.filter((entry: any) => entry?.visit?._id !== selectedVisit?._id && entry?.consultation);
  }, [timelineQ.data, selectedVisit?._id]);

  const handleCommand = useCallback((cmd: string) => {
    if (handleDeskVoiceCommand(cmd, navigate, {
      onConfirm: () => {
        if (consultationId) approveMutation.mutate();
        else document.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
      },
      onApprove: () => {
        if (consultationId) approveMutation.mutate();
        else document.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
      },
      onPrint: () => { if (selectedVisit) window.print(); },
      onRepeatRx: () => {
        if (priorHistory.length > 0) repeatPriorRx(priorHistory[0].consultation);
        else toast.info('No prior prescription found.');
      },
      onApplyTemplate: (query) => {
        const match = templates.find((t) => t.name.toLowerCase().includes(query.toLowerCase()));
        if (match) applyTemplate(match);
        else toast.warning(`No template matching "${query}".`);
      },
      onCancel: () => { resetForm(); toast.info('Form cleared.'); },
      onUndo: async () => {
        const ran = await vf.triggerUndo();
        if (!ran) toast.info('Nothing recent to undo.');
      },
      onNextPatient: () => { callNextMut.mutate(); },
    })) return;

    if (cmd.startsWith('remove:')) {
      const target = cmd.slice(7).toLowerCase();
      setMeds((prev) => prev.filter((m) => !m.name.toLowerCase().includes(target) && !m.drugCode.toLowerCase().includes(target)));
      vf.markEdited('medications');
      toast.info(`Removed medication matching "${target}".`);
    } else if (cmd.startsWith('change:')) {
      const [, target, newDose] = cmd.split(':');
      const needle = target.toLowerCase();
      setMeds((prev) => prev.map((m) =>
        m.name.toLowerCase().includes(needle) || m.drugCode.toLowerCase().includes(needle)
          ? { ...m, doseMg: newDose }
          : m,
      ));
      vf.markEdited('medications');
      toast.info(`Updated "${target}" dose to ${newDose} mg.`);
    } else if (cmd.startsWith('add:')) {
      const phrase = cmd.slice(4).toLowerCase();
      const doseMatch = phrase.match(/(\d+(?:\.\d+)?)\s*mg/);
      const matched = drugList.find((d: any) => phrase.includes(d.name.split(' ')[0].toLowerCase()) || phrase.includes(d.code.toLowerCase()));
      if (matched) {
        setMeds((prev) => [...prev, {
          drugCode: matched.code,
          name: matched.name,
          doseMg: doseMatch ? doseMatch[1] : String(matched.maxSingleDoseMg ? Math.min(500, matched.maxSingleDoseMg) : 500),
          frequency: phrase.includes('od') ? 'OD' : phrase.includes('tds') ? 'TDS' : 'BD',
          days: '5',
          instructions: '',
        }]);
        vf.markEdited('medications');
        toast.success(`Added ${matched.name}.`);
      } else {
        toast.warning(`Could not match medication in "${cmd.slice(4)}".`);
      }
    }
  }, [navigate, visibleQueue, consultationId, approveMutation, drugList, vf, templates, priorHistory, selectedVisit]);

  const vitalsData = vitalsQ.data as any;
  const labResultsData = labsQ.data || [];

  useSimVisitFocus(allQueue, selectPatient, Boolean(drugs.data));

  return (
    <AppLayout
      title="Doctor workspace"
      subtitle={`Consult, prescribe, review history, and approve${user?.roomNumber ? ` · ${user.roomNumber}` : ''}${user?.department ? ` (${user.department})` : ''}`}
    >
      <div className="no-print space-y-3">
        <ClinicalDisclaimer />
        <DoctorCabinControlBar currentDoctorId={user?.id} />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-4">
          {/* Left Queue */}
          <div className="lg:col-span-3 space-y-3">
            <Card padding="sm" className="lg:sticky lg:top-20 relative overflow-hidden">
              <GlassShatter
                triggerKey={allQueue.find((v) => v.priorityLevel === 'P1' || v.priority === 'CRITICAL')?._id || null}
                tone="amber"
              />
              <div className="p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle>Patient queue</CardTitle>
                  <Button
                    type="button"
                    size="sm"
                    loading={callNextMut.isPending}
                    onClick={() => callNextMut.mutate()}
                    icon={<ArrowRight size={13} />}
                  >
                    Call next
                  </Button>
                </div>
                <div className="flex flex-wrap gap-1 pt-0.5">
                  <button
                    type="button"
                    onClick={() => delayMut.mutate(10)}
                    className="px-2 py-1 rounded-lg border border-border dark:border-dark-border text-[11px] font-medium hover:border-amber text-ink/80 dark:text-dark-ink/80"
                  >
                    +10m late
                  </button>
                  <button
                    type="button"
                    onClick={() => delayMut.mutate(15)}
                    className="px-2 py-1 rounded-lg border border-border dark:border-dark-border text-[11px] font-medium hover:border-amber text-ink/80 dark:text-dark-ink/80"
                  >
                    +15m late
                  </button>
                  <button
                    type="button"
                    onClick={() => delayMut.mutate(0)}
                    className="px-2 py-1 rounded-lg border border-border dark:border-dark-border text-[11px] font-medium hover:border-primary text-ink/80 dark:text-dark-ink/80"
                  >
                    On time
                  </button>
                </div>
                <Tabs
                  layoutGroupId="doctor-queue-tabs"
                  active={queueTab}
                  onChange={(k) => setQueueTab(k as any)}
                  className="w-full"
                  tabs={[
                    { key: 'all', label: `All (${allQueue.length})` },
                    { key: 'waiting', label: 'Waiting' },
                    { key: 'mine', label: 'Mine' },
                  ]}
                />
              </div>
              <div className="space-y-2 p-2 max-h-[64vh] overflow-y-auto">
                {visibleQueue.length === 0 && (
                  <p className="text-sm text-ink/75 dark:text-dark-ink/75 p-2">No patients in this filter.</p>
                )}
                {visibleQueue.map((v: any) => (
                  <QueuePatientItem
                    key={v._id}
                    visit={v}
                    selected={selectedVisit?._id === v._id}
                    currentUserId={user?.id}
                    showState
                    onClick={() => selectPatient(v)}
                  />
                ))}
              </div>
            </Card>
          </div>

          {/* Center Consultation */}
          <div className="lg:col-span-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <LanguageSwitcher value={language} onChange={setLanguage} />
            </div>
            <VoiceConsole
              desk="doctor"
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
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="break-words">
                        {selectedVisit.state === 'DOCTOR_REVIEW' ? 'Lab review' : 'Consultation'} — {selectedVisit.patientId?.name}
                      </CardTitle>
                      {selectedVisit.patientId?.readingHelp && selectedVisit.patientId.readingHelp !== 'no' && (
                        <Badge variant="info">Needs reading help</Badge>
                      )}
                    </div>
                    <p className="text-xs text-ink/70 dark:text-dark-ink/70 mt-0.5 font-mono">
                      {selectedVisit.shortToken || formatShortOpToken(selectedVisit.opNumber, selectedVisit.dailyToken || selectedVisit.patientId?.token)}
                      {' · '}
                      {selectedVisit.dailyToken || selectedVisit.patientId?.token}
                      {selectedVisit.patientId?.uhid ? ` · ${selectedVisit.patientId.uhid}` : ''}
                      {' · '}
                      {formatPatientAge(selectedVisit.patientId?.age, selectedVisit.patientId?.ageMonths)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPrioEditOpen((o) => !o)}
                      title="Adjust triage priority"
                      className="inline-flex items-center"
                    >
                      <Badge variant={getPriorityBadgeInfo(selectedVisit.priority, selectedVisit.priorityLevel).variant} dot>
                        {getPriorityBadgeInfo(selectedVisit.priority, selectedVisit.priorityLevel).label}
                      </Badge>
                    </button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      loading={recallMut.isPending}
                      icon={<BellRing size={14} />}
                      onClick={() => recallMut.mutate()}
                    >
                      Recall
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      icon={<MessageCircle size={14} />}
                      onClick={() => setWaVisitId(selectedVisit._id)}
                    >
                      WhatsApp
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      loading={absentMut.isPending}
                      icon={<UserX size={14} />}
                      onClick={() => absentMut.mutate()}
                    >
                      Absent
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      icon={<Printer size={14} />}
                      onClick={() => window.print()}
                    >
                      Print A4 Rx
                    </Button>
                    <Button type="button" size="sm" variant="ghost" onClick={handleAbandon}>
                      Mark abandoned
                    </Button>
                  </div>
                </div>

                {/* 25m Idle Consult Watchdog & Concise Pre-Brief Strip */}
                {selectedVisit.state === 'WITH_DOCTOR' &&
                  selectedVisit.timestamps?.WITH_DOCTOR &&
                  (Date.now() - new Date(selectedVisit.timestamps.WITH_DOCTOR).getTime()) >= 25 * 60_000 && (
                    <div className="mt-3 px-3.5 py-2 rounded-xl border border-amber/50 bg-amber/15 text-xs flex items-center gap-2">
                      <Clock size={14} className="shrink-0 text-amber-800 dark:text-amber-300" />
                      <span>
                        Consultation open for{' '}
                        <strong>{Math.round((Date.now() - new Date(selectedVisit.timestamps.WITH_DOCTOR).getTime()) / 60_000)}m</strong>{' '}
                        — approve &amp; advance or update cabin delay if running long.
                      </span>
                    </div>
                  )}

                <div className="mt-3 p-3 rounded-xl bg-cream/70 dark:bg-dark-bg border border-border/60 dark:border-dark-border/60 text-xs grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <span className="font-semibold text-ink/75 dark:text-dark-ink/75">Pre-brief Vitals:</span>{' '}
                    <span>
                      {vitalsData
                        ? `BP ${vitalsData.systolic ?? '—'}/${vitalsData.diastolic ?? '—'}, SpO2 ${vitalsData.spo2 ?? '—'}%, Temp ${vitalsData.temperatureF ?? '—'}°F`
                        : 'Pending'}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-ink/75 dark:text-dark-ink/75">Allergies:</span>{' '}
                    <span className={selectedVisit.patientId?.allergies?.length ? 'font-bold text-danger-dark dark:text-red-300' : ''}>
                      {selectedVisit.patientId?.allergies?.length ? selectedVisit.patientId.allergies.join(', ') : 'None known'}
                    </span>
                  </div>
                  <div>
                    <span className="font-semibold text-ink/75 dark:text-dark-ink/75">Prior Dx / Waited:</span>{' '}
                    <span>
                      {priorHistory[0]?.consultation?.diagnosis || 'First visit'} · {selectedVisit.waitMinutes ?? 0}m
                    </span>
                  </div>
                </div>

                {prioEditOpen && (
                  <div className="mt-3 p-3 rounded-xl border border-border dark:border-dark-border bg-ink/[0.02] dark:bg-dark-ink/[0.03] flex flex-wrap items-end gap-2">
                    <div className="flex-1 min-w-[160px]">
                      <label htmlFor="doc-prio-select" className="block text-xs font-medium mb-1">Confirm/change priority</label>
                      <select
                        id="doc-prio-select"
                        value={nextPrioLevel}
                        onChange={(e) => setNextPrioLevel(e.target.value as PriorityLevel)}
                        className="w-full px-2.5 py-2 rounded-xl border border-border dark:border-dark-border bg-cream dark:bg-dark-bg text-xs min-h-[38px]"
                      >
                        {PRIORITY_LEVELS.map((lvl) => (
                          <option key={lvl} value={lvl}>{lvl} · {PRIORITY_META[lvl].label}</option>
                        ))}
                      </select>
                    </div>
                    <div className="flex-1 min-w-[180px]">
                      <Input
                        label="Clinical reason"
                        placeholder="Reason (min 3 chars)"
                        value={prioReason}
                        onChange={(e) => setPrioReason(e.target.value)}
                      />
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      loading={priorityMutation.isPending}
                      disabled={prioReason.trim().length < 3}
                      onClick={() => priorityMutation.mutate({
                        visitId: selectedVisit._id,
                        priority: nextPrioLevel,
                        reason: prioReason.trim(),
                        version: selectedVisit.version,
                      })}
                    >
                      Confirm priority
                    </Button>
                  </div>
                )}

                {/* 1-Click Order Templates Bar */}
                <div className="mt-4 pt-3 border-t border-border/60 dark:border-dark-border/60">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-ink/70 dark:text-dark-ink/70">
                      Order Templates
                    </span>
                    <button
                      type="button"
                      onClick={() => setTemplateModalOpen(true)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-primary dark:text-dark-primary hover:underline"
                    >
                      <BookmarkPlus size={13} /> Save current as template
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {templates.map((tmpl) => (
                      <button
                        key={tmpl._id}
                        type="button"
                        onClick={() => applyTemplate(tmpl)}
                        className="px-2.5 py-1 rounded-full text-xs font-medium border border-border dark:border-dark-border bg-cream/80 dark:bg-dark-bg hover:border-primary/50 hover:bg-primary/5 dark:hover:bg-dark-primary/10 transition-colors"
                      >
                        {tmpl.name}
                      </button>
                    ))}
                    {templates.length === 0 && (
                      <span className="text-xs text-ink/60 dark:text-dark-ink/60">No templates saved yet.</span>
                    )}
                  </div>
                </div>

                {safetyWarnings.length > 0 && (
                  <div className="mt-3 space-y-2 relative overflow-hidden rounded-xl">
                    <GlassShatter
                      triggerKey={hasBlockingSafetyFlag ? safetyWarnings.map((w: any) => w.rule).join('|') : null}
                      tone="danger"
                    />
                    {safetyWarnings.map((w: any, i: number) => (
                      <FlagBanner key={i} variant={w.severity === 'BLOCK' ? 'danger' : 'warning'}>{w.message}</FlagBanner>
                    ))}
                    {hasBlockingSafetyFlag && (
                      <div className="p-4 rounded-xl border border-danger/30 bg-danger/5 space-y-3">
                        <div className="flex items-center gap-2 text-sm font-semibold text-danger-dark dark:text-red-300">
                          <ShieldAlert size={16} />
                          Authorized clinician safety override
                        </div>
                        <Input
                          label="Typed override justification (audited)"
                          placeholder="e.g. Patient tolerated lower challenge previously; monitor closely"
                          value={overrideReason}
                          onChange={(e) => setOverrideReason(e.target.value)}
                        />
                        <Button
                          type="button"
                          variant="danger"
                          size="sm"
                          disabled={overrideReason.trim().length < 5}
                          loading={saveMutation.isPending}
                          onClick={() => saveMutation.mutate(buildPayload(true))}
                        >
                          Save with safety override
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                <div className="mt-4">
                  <DoctorAiAdvisorCard
                    visitId={selectedVisit._id}
                    complaint={complaint}
                    onApplyDiagnosis={(dx) => {
                      setDiagnosis(dx);
                      vf.markEdited('diagnosis');
                      toast.success(`Applied suggested diagnosis: ${dx}`);
                    }}
                    onApplyLabs={(labs) => {
                      setLabOrders((prev) => Array.from(new Set([...prev.filter(Boolean), ...labs])));
                      vf.markEdited('labOrders');
                      toast.success(`Applied ${labs.length} suggested lab order(s).`);
                    }}
                    onApplyMedications={(suggestedMeds) => {
                      const mapped: Med[] = suggestedMeds.map((m) => ({
                        drugCode: m.drugCode,
                        name: m.name,
                        doseMg: String(m.doseMg || 500),
                        frequency: m.frequency || '1-0-1',
                        days: String(m.days || 3),
                        instructions: m.instructions || '',
                        dosageForm: m.dosageForm || 'tablet',
                        quantityPerDose: m.quantityPerDose != null ? String(m.quantityPerDose) : '1',
                        unit: m.unit || 'tablet',
                        foodRelation: m.foodRelation || 'after_food',
                      }));
                      setMeds((prev) => {
                        const existingCodes = new Set(prev.map((x) => x.drugCode));
                        return [...prev, ...mapped.filter((x) => !existingCodes.has(x.drugCode))];
                      });
                      vf.markEdited('medications');
                      toast.success(`Added ${mapped.length} allergy-filtered medication(s).`);
                    }}
                  />
                </div>

                <form onSubmit={handleSave} className="mt-4 space-y-4">
                  <FieldRow label="Complaint" field="complaint" value={complaint} onChange={setComplaint}
                    confidence={vf.confidence.complaint} isAiFilled={vf.aiFilled.complaint} onEdited={vf.markEdited}
                    required placeholder="Chief complaint" />
                  <FieldRow label="Diagnosis" field="diagnosis" value={diagnosis} onChange={setDiagnosis}
                    confidence={vf.confidence.diagnosis} isAiFilled={vf.aiFilled.diagnosis} onEdited={vf.markEdited}
                    placeholder="Working diagnosis" />

                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-sm font-medium">Medications</label>
                      <Button type="button" variant="ghost" size="sm" icon={<Plus size={14} />} onClick={addMed}>Add</Button>
                    </div>
                    {unverifiedSelectedDrugs.length > 0 && (
                      <FlagBanner variant="warning" title="Unverified rules" className="mb-2">
                        {unverifiedSelectedDrugs.map((d: any) => d.name).join(', ')} — formulary safety thresholds are not yet hospital-verified. Confirm dose clinically or verify in Pharmacy / Settings.
                      </FlagBanner>
                    )}
                    {meds.map((m, i) => {
                      const drugObj = drugList.find((d: any) => d.code === m.drugCode);
                      const isUnverified = Boolean(drugObj && (drugObj.clinicalStatus || 'demo_unverified') !== 'verified');
                      return (
                      <div key={i} className="rounded-xl border border-border/60 dark:border-dark-border/60 p-2 mb-2.5 bg-ink/[0.015] dark:bg-dark-ink/[0.02]">
                        <div className="flex flex-wrap sm:flex-nowrap gap-1.5 items-center">
                          <div className="w-full sm:w-auto sm:flex-1 sm:min-w-[135px]">
                            <select aria-label="Medication drug" value={m.drugCode} onChange={(e) => {
                              const d = drugList.find((d: any) => d.code === e.target.value);
                              const updated = [...meds];
                              updated[i] = {
                                ...m,
                                drugCode: e.target.value,
                                name: d?.name || '',
                                dosageForm: d?.dosageForm || m.dosageForm || 'tablet',
                                unit: d?.unit || m.unit || 'tablet',
                                strengthLabel: d?.strengthLabel || m.strengthLabel,
                                quantityPerDose: d?.dosageForm === 'syrup' ? '5' : m.quantityPerDose || '1',
                              };
                              setMeds(updated);
                              vf.markEdited('medications');
                            }} className="w-full px-2.5 py-2 rounded-xl border border-border dark:border-dark-border bg-cream dark:bg-dark-bg text-sm min-h-[44px]">
                              <option value="">Select drug</option>
                              {drugList.map((d: any) => (
                                <option key={d.code} value={d.code}>
                                  {d.name}{(d.clinicalStatus || 'demo_unverified') !== 'verified' ? ' [Unverified rules]' : ''}
                                </option>
                              ))}
                            </select>
                          </div>
                          {isUnverified && (
                            <Badge variant="warning" className="shrink-0 text-[10px]">Unverified rules</Badge>
                          )}
                          <div className="w-[74px] shrink-0"><input aria-label="Dose mg" type="number" placeholder="mg" value={m.doseMg} onChange={(e) => { const u = [...meds]; u[i] = { ...m, doseMg: e.target.value }; setMeds(u); vf.markEdited('medications'); }} className="w-full px-2 py-2 rounded-xl border border-border dark:border-dark-border bg-cream dark:bg-dark-bg text-sm text-center min-h-[44px]" /></div>
                          <div className="w-[78px] shrink-0">
                            <select aria-label="Frequency" value={m.frequency} onChange={(e) => { const u = [...meds]; u[i] = { ...m, frequency: e.target.value }; setMeds(u); vf.markEdited('medications'); }} className="w-full px-2 py-2 rounded-xl border border-border dark:border-dark-border bg-cream dark:bg-dark-bg text-sm min-h-[44px]">
                              <option value="OD">OD</option><option value="BD">BD</option><option value="TDS">TDS</option><option value="QID">QID</option><option value="HS">HS</option><option value="SOS">SOS</option>
                            </select>
                          </div>
                          <div className="w-[62px] shrink-0"><input aria-label="Duration days" type="number" placeholder="days" value={m.days} onChange={(e) => { const u = [...meds]; u[i] = { ...m, days: e.target.value }; setMeds(u); vf.markEdited('medications'); }} className="w-full px-2 py-2 rounded-xl border border-border dark:border-dark-border bg-cream dark:bg-dark-bg text-sm text-center min-h-[44px]" /></div>
                          <div className="shrink-0"><Button type="button" variant="ghost" size="sm" aria-label="Remove medication" onClick={() => removeMed(i)}><Trash2 size={14} /></Button></div>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                          <select
                            aria-label="Dosage form"
                            value={m.dosageForm || 'tablet'}
                            onChange={(e) => {
                              const form = e.target.value;
                              const unitDefault = form === 'syrup' ? 'ml' : form === 'drops' ? 'drop' : form === 'inhaler' ? 'puff' : form === 'capsule' ? 'capsule' : 'tablet';
                              const u = [...meds];
                              u[i] = { ...m, dosageForm: form, unit: unitDefault };
                              setMeds(u);
                              vf.markEdited('medications');
                            }}
                            className="px-2 py-1 rounded-lg border border-border dark:border-dark-border bg-cream dark:bg-dark-bg text-xs min-h-[34px]"
                          >
                            <option value="tablet">Tablet</option>
                            <option value="capsule">Capsule</option>
                            <option value="syrup">Syrup (ml)</option>
                            <option value="drops">Drops</option>
                            <option value="inhaler">Inhaler (puffs)</option>
                            <option value="cream">Cream</option>
                            <option value="injection">Injection</option>
                          </select>
                          <label className="inline-flex items-center gap-1 text-ink/75 dark:text-dark-ink/75">
                            <span>Qty/dose</span>
                            <input
                              aria-label="Quantity per dose"
                              type="number"
                              step="0.25"
                              min="0.25"
                              value={m.quantityPerDose ?? '1'}
                              onChange={(e) => {
                                const u = [...meds];
                                u[i] = { ...m, quantityPerDose: e.target.value };
                                setMeds(u);
                                vf.markEdited('medications');
                              }}
                              className="w-16 px-1.5 py-1 rounded-lg border border-border dark:border-dark-border bg-cream dark:bg-dark-bg text-xs text-center min-h-[34px]"
                            />
                            <span>{m.unit || 'tablet'}</span>
                          </label>
                          <select
                            aria-label="Food timing"
                            value={m.foodRelation || 'after_food'}
                            onChange={(e) => {
                              const u = [...meds];
                              u[i] = { ...m, foodRelation: e.target.value };
                              setMeds(u);
                              vf.markEdited('medications');
                            }}
                            className="px-2 py-1 rounded-lg border border-border dark:border-dark-border bg-cream dark:bg-dark-bg text-xs min-h-[34px]"
                          >
                            <option value="after_food">After food</option>
                            <option value="before_food">Before food</option>
                            <option value="with_food">With meal</option>
                            <option value="empty_stomach">Empty stomach</option>
                            <option value="anytime">Anytime</option>
                          </select>
                        </div>
                      </div>
                      );
                    })}
                  </div>

                  <FieldRow label="Lab orders (comma-separated)" field="labOrders" value={labOrders.join(', ')}
                    onChange={(v) => setLabOrders(v.split(',').map((s) => s.trim()))}
                    confidence={vf.confidence.labOrders} isAiFilled={vf.aiFilled.labOrders} onEdited={vf.markEdited}
                    placeholder="CBC, Blood Sugar, Urine" />
                  <FieldRow label="Follow-up (days)" field="followUpDays" type="number" value={followUpDays}
                    onChange={setFollowUpDays}
                    confidence={vf.confidence.followUpDays} isAiFilled={vf.aiFilled.followUpDays} onEdited={vf.markEdited}
                    placeholder="7" />

                  <div className="flex flex-wrap gap-3 pt-2">
                    <Button type="submit" variant="secondary" loading={saveMutation.isPending} disabled={vf.needsReview}>
                      Save draft
                    </Button>
                    {consultationId && (
                      <Button type="button" loading={approveMutation.isPending} disabled={vf.needsReview} onClick={() => approveMutation.mutate()}>
                        {selectedVisit.state !== 'DOCTOR_REVIEW' && labOrders.some(Boolean)
                          ? 'Approve and send to lab'
                          : 'Approve and send to pharmacy'}
                      </Button>
                    )}
                  </div>
                </form>
              </Card>
            ) : (
              <Card padding="lg">
                <EmptyState title="Select a patient" description="Choose from the queue to begin consultation or review lab results." icon={<Stethoscope size={48} strokeWidth={1.5} />} />
              </Card>
            )}
          </div>

          {/* Right Context Column: Vitals, Labs, Allergies, Longitudinal Prior Visits */}
          <div className="lg:col-span-3 space-y-4">
            {selectedVisit && selectedVisit.patientId?.allergies?.length > 0 && (
              <FlagBanner variant="danger" title="Allergies">
                {selectedVisit.patientId.allergies.join(', ')}
              </FlagBanner>
            )}

            {selectedVisit && vitalsData && (
              <Card padding="md">
                <CardTitle>Vitals</CardTitle>
                <dl className="mt-3 space-y-2 text-sm">
                  {vitalsData.systolic && <div className="flex justify-between"><dt className="text-ink/75 dark:text-dark-ink/75">BP</dt><dd className="font-medium">{vitalsData.systolic}/{vitalsData.diastolic} mmHg</dd></div>}
                  {vitalsData.pulse && <div className="flex justify-between"><dt className="text-ink/75 dark:text-dark-ink/75">Pulse</dt><dd className="font-medium">{vitalsData.pulse} bpm</dd></div>}
                  {vitalsData.temperatureF && <div className="flex justify-between"><dt className="text-ink/75 dark:text-dark-ink/75">Temp</dt><dd className="font-medium">{vitalsData.temperatureF}°F</dd></div>}
                  {vitalsData.spo2 && <div className="flex justify-between"><dt className="text-ink/75 dark:text-dark-ink/75">SpO2</dt><dd className="font-medium">{vitalsData.spo2}%</dd></div>}
                  {vitalsData.weightKg && <div className="flex justify-between"><dt className="text-ink/75 dark:text-dark-ink/75">Weight</dt><dd className="font-medium">{vitalsData.weightKg} kg</dd></div>}
                </dl>
              </Card>
            )}

            {selectedVisit && labResultsData.length > 0 && (
              <Card padding="md">
                <CardTitle>Pinned lab results</CardTitle>
                <div className="mt-3 space-y-2 text-sm">
                  {labResultsData.map((l: any) => (
                    <div key={l._id} className="flex items-center justify-between p-2 rounded-xl bg-ink/5 dark:bg-dark-ink/5">
                      <div>
                        <p className="font-medium">{l.test}</p>
                        <p className="text-xs text-ink/75 dark:text-dark-ink/75">{l.value} {l.unit}</p>
                      </div>
                      <Badge variant={l.flag === 'normal' ? 'success' : l.flag === 'critical' ? 'critical' : 'warning'}>
                        {l.flag?.toUpperCase()}
                      </Badge>
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {selectedVisit && (
              <Card padding="md">
                <button
                  type="button"
                  onClick={() => setHistoryOpen((o) => !o)}
                  className="w-full flex items-center justify-between text-left"
                >
                  <span className="flex items-center gap-2 font-display text-base font-semibold">
                    <History size={16} className="text-primary dark:text-dark-primary" />
                    Prior visits ({priorHistory.length})
                  </span>
                  {historyOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                </button>
                {historyOpen && (
                  <div className="mt-3 space-y-2.5 max-h-72 overflow-y-auto">
                    {priorHistory.length === 0 ? (
                      <p className="text-xs text-ink/70 dark:text-dark-ink/70">First recorded visit for this patient.</p>
                    ) : (
                      priorHistory.map((hv: any) => (
                        <div key={hv.visit._id} className="p-2.5 rounded-xl bg-ink/5 dark:bg-dark-ink/5 space-y-1.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-ink dark:text-dark-ink">
                              {hv.consultation?.diagnosis || hv.visit?.complaint || 'OPD Visit'}
                            </span>
                            <span className="text-[10px] text-ink/60 dark:text-dark-ink/60">
                              {new Date(hv.visit.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                          {hv.consultation?.medications?.length > 0 && (
                            <p className="text-ink/75 dark:text-dark-ink/75">
                              {hv.consultation.medications.map((m: any) => `${m.name} (${m.frequency})`).join(', ')}
                            </p>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            icon={<Repeat size={12} />}
                            onClick={() => repeatPriorRx(hv.consultation)}
                          >
                            Repeat Rx
                          </Button>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </Card>
            )}
          </div>
        </div>
      </div>

      {/* Save Template Modal */}
      <Modal open={templateModalOpen} onClose={() => setTemplateModalOpen(false)} title="Save as clinical template" size="sm">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!templateName.trim()) return;
            saveTemplateMutation.mutate({
              name: templateName.trim(),
              complaint: complaint || undefined,
              diagnosis: diagnosis || undefined,
              medications: meds.filter((m) => m.drugCode).map((m) => ({
                drugCode: m.drugCode,
                name: m.name,
                doseMg: Number(m.doseMg) || 500,
                frequency: m.frequency,
                days: Number(m.days) || 5,
                instructions: m.instructions || undefined,
              })),
              labOrders: labOrders.filter(Boolean).map((test) => ({ test })),
              followUpDays: followUpDays ? Number(followUpDays) : undefined,
            });
          }}
          className="space-y-4"
        >
          <Input
            label="Template name"
            required
            placeholder="e.g. Pediatric Viral Fever"
            value={templateName}
            onChange={(e) => setTemplateName(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setTemplateModalOpen(false)}>Cancel</Button>
            <Button type="submit" loading={saveTemplateMutation.isPending}>Save template</Button>
          </div>
        </form>
      </Modal>

      <ConflictModal
        open={conflictOpen}
        onClose={() => setConflictOpen(false)}
        entityLabel={selectedVisit?.patientId?.name}
        onReloadLatest={async () => {
          await queryClient.invalidateQueries({ queryKey: ['queue'] });
          setConflictOpen(false);
          if (selectedVisit) await selectPatient(selectedVisit);
        }}
      />

      {/* A4 Prescription Print View */}
      {selectedVisit && (
        <PrescriptionPrintView
          patient={selectedVisit.patientId}
          visit={selectedVisit}
          vitals={vitalsData}
          complaint={complaint}
          diagnosis={diagnosis}
          medications={meds}
          labOrders={labOrders}
          followUpDays={followUpDays}
          doctorName={user?.name}
          careCardUrl={careCardUrl}
          unverifiedDrugCodes={unverifiedDrugCodes}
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

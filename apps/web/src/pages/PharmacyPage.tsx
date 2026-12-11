import { useState, useCallback } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  BAG_SLOTS,
  PILL_COLOURS,
  PILL_SHAPES,
  formatShortOpToken,
  type BagSlot,
  type Language,
  type PillColour,
  type PillShape,
} from '@vaidyavani/shared';
import { AppLayout } from '../components/AppLayout';
import { Card, CardTitle } from '../components/Card';
import { Button } from '../components/Button';
import { Badge } from '../components/Badge';
import { Modal } from '../components/Modal';
import { FlagBanner, ClinicalDisclaimer } from '../components/FlagBanner';
import { EmptyState } from '../components/EmptyState';
import { toast } from '../components/Toast';
import { VoiceConsole } from '../components/VoiceConsole';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { QueuePatientItem } from '../components/QueuePatientItem';
import { ConflictModal, isVersionConflictError } from '../components/ConflictModal';
import { PillTileSvg, FoodPictogramSvg, SLOT_VISUAL_META } from '../components/meds/PillTileSvg';
import { SlotBagPrintView } from '../components/print/SlotBagPrintView';
import { useAuthStore } from '../lib/auth-store';
import { useVoiceFields } from '../hooks/useVoiceFields';
import { useSimVisitFocus } from '../hooks/useSimVisitFocus';
import { handleDeskVoiceCommand } from '../lib/voice-commands';
import {
  getQueue,
  getConsultation,
  listDrugs,
  dispenseItems,
  generateCareCardLink,
  sendCareCard,
  reviewClinicalDrug,
  receiveDrugBatch,
  getDispensePlan,
  recordCounterTeachBack,
  printDispenseKit,
} from '../lib/api-actions';
import {
  Pill,
  ExternalLink,
  Send,
  CalendarClock,
  ShieldCheck,
  PackagePlus,
  Printer,
  CheckCircle2,
  Mic,
  Volume2,
  AlertTriangle,
  MessageCircle,
} from 'lucide-react';
import { StripToBagGuard } from '../components/StripToBagGuard';
import { WhatsAppThreadModal } from '../components/WhatsAppThreadModal';

interface DispenseItem {
  drugId?: string;
  drugCode: string;
  name: string;
  qty: number;
  prescribed: { doseMg: number; frequency: string; days: number; quantityPerDose?: number; unit?: string; dosageForm?: string };
  stock: number;
  reorderLevel: number;
  clinicalStatus?: string;
  fefoLot?: string;
  fefoExpiryDate?: string;
  daysToExpiry?: number;
  appearance?: { shape: PillShape; colour: PillColour };
}

function getFefoInfo(drug: any): {
  fefoLot?: string;
  fefoExpiryDate?: string;
  daysToExpiry?: number;
  appearance?: { shape: PillShape; colour: PillColour };
} {
  const batches = Array.isArray(drug?.batches) ? drug.batches : [];
  const now = Date.now();
  const valid = batches
    .filter((b: any) => Number(b.qty) > 0 && new Date(b.expiryDate).getTime() > now)
    .sort((a: any, b: any) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime());
  if (valid.length === 0) return {};
  const first = valid[0];
  const expMs = new Date(first.expiryDate).getTime();
  return {
    fefoLot: first.batchNumber,
    fefoExpiryDate: first.expiryDate,
    daysToExpiry: Math.ceil((expMs - now) / 86400_000),
    appearance: first.appearance,
  };
}

export function PharmacyPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const canVerifyFormulary = user?.role === 'pharmacist' || user?.role === 'admin';
  const isAdmin = user?.role === 'admin';
  const kitWorkflowEnabled = user?.hospitalFeatures?.kitWorkflow !== false;

  const [language, setLanguage] = useState<Language>('en');
  const [selectedVisit, setSelectedVisit] = useState<any>(null);
  const [consultation, setConsultation] = useState<any>(null);
  const [dispensePlan, setDispensePlan] = useState<any>(null);
  const [items, setItems] = useState<DispenseItem[]>([]);
  const [stockAlerts, setStockAlerts] = useState<string[]>([]);
  const [conflictOpen, setConflictOpen] = useState(false);

  // Dawa Saathi Pack Plan & Counter Teach-Back state
  const [confirmedSlots, setConfirmedSlots] = useState<BagSlot[]>([]);
  const [teachBackStatus, setTeachBackStatus] = useState<'passed' | 'demonstrated' | 'skipped' | 'not_required'>('not_required');
  const [teachBackAttempts, setTeachBackAttempts] = useState(0);
  const [teachBackNotes, setTeachBackNotes] = useState('');
  const [teachBackOverrideReason, setTeachBackOverrideReason] = useState('');
  const [unverifiedPrintOverrideReason, setUnverifiedPrintOverrideReason] = useState('');
  const [kitPrintData, setKitPrintData] = useState<any>(null);
  const [waVisitId, setWaVisitId] = useState<string | null>(null);

  // Receive Stock Batch modal state
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [batchDrugId, setBatchDrugId] = useState('');
  const [batchNumber, setBatchNumber] = useState('');
  const [batchExpiryDate, setBatchExpiryDate] = useState(() => {
    const d = new Date(Date.now() + 180 * 86400_000);
    return d.toISOString().slice(0, 10);
  });
  const [batchQty, setBatchQty] = useState('50');
  const [batchShape, setBatchShape] = useState<PillShape>('round');
  const [batchColour, setBatchColour] = useState<PillColour>('white');

  const vf = useVoiceFields();

  const queue = useQuery({
    queryKey: ['queue', 'PHARMACY'],
    queryFn: () => getQueue('PHARMACY'),
    refetchInterval: 5000,
  });

  const drugsQ = useQuery({ queryKey: ['drugs'], queryFn: listDrugs });
  const drugsList = (drugsQ.data || []) as any[];

  const verifyFormularyMut = useMutation({
    mutationFn: (drugId: string) =>
      reviewClinicalDrug(drugId, {
        clinicalStatus: 'verified',
        formularySource: 'Hospital P&T Pharmacist Verification',
      }),
    onSuccess: async (updatedDrug: any) => {
      toast.success(`Verified formulary rules for ${updatedDrug.name}.`);
      setItems((prev) =>
        prev.map((it) => (it.drugCode === updatedDrug.code ? { ...it, clinicalStatus: 'verified' } : it)),
      );
      queryClient.invalidateQueries({ queryKey: ['drugs'] });
      if (selectedVisit?._id) {
        getDispensePlan(selectedVisit._id).then(setDispensePlan).catch(() => {});
      }
    },
    onError: (err: any) => toast.error(err.message || 'Formulary verification failed.'),
  });

  const receiveBatchMut = useMutation({
    mutationFn: () => {
      const targetId = batchDrugId || drugsList[0]?._id;
      return receiveDrugBatch(targetId, {
        batchNumber: batchNumber.trim(),
        expiryDate: new Date(`${batchExpiryDate}T23:59:59.000Z`).toISOString(),
        qty: Math.max(1, Number(batchQty) || 1),
        appearance: { shape: batchShape, colour: batchColour },
      });
    },
    onSuccess: async (updatedDrug: any) => {
      toast.success(`Received ${batchQty} units of ${updatedDrug.name} (${batchColour} ${batchShape}).`);
      setBatchModalOpen(false);
      setBatchNumber('');
      await queryClient.invalidateQueries({ queryKey: ['drugs'] });
      if (selectedVisit?._id) {
        const refreshed = await getDispensePlan(selectedVisit._id).catch(() => null);
        if (refreshed) setDispensePlan(refreshed);
        setItems((prev) =>
          prev.map((it) =>
            it.drugCode === updatedDrug.code
              ? { ...it, stock: updatedDrug.stock, ...getFefoInfo(updatedDrug) }
              : it,
          ),
        );
      }
    },
    onError: (err: any) => toast.error(err.message || 'Failed to receive batch.'),
  });

  const teachBackMut = useMutation({
    mutationFn: (vars: { status: 'passed' | 'demonstrated' | 'skipped' | 'not_required'; attempts: number }) =>
      recordCounterTeachBack(selectedVisit._id, {
        required: dispensePlan?.risk?.kitLevel === 'C',
        status: vars.status,
        attempts: vars.attempts,
        spokenTranscript: teachBackNotes.trim() || undefined,
        overrideReason: vars.status === 'skipped' ? teachBackOverrideReason.trim() : undefined,
      }),
    onSuccess: (_res, vars) => {
      setTeachBackStatus(vars.status);
      setTeachBackAttempts(vars.attempts);
      toast.success(
        vars.status === 'skipped'
          ? 'Teach-back skip audited.'
          : `Counter teach-back recorded (${vars.status}).`,
      );
    },
    onError: (err: any) => toast.error(err.message || 'Failed to save teach-back.'),
  });

  const dispenseMutation = useMutation({
    mutationFn: (data: any) => dispenseItems(data),
    onSuccess: async (res: any) => {
      await vf.syncVoiceEvent({ items });
      const undoFn = () => { toast.info('Dispensing is logged in audit trail; adjust stock via Admin if needed.'); };
      vf.registerUndo(undoFn);
      const hubText = res?.medicineCode ? ` · Hub /m/${res.medicineCode}` : '';
      toast.undo(`Dispensed successfully (Kit ${res?.kitLevel || dispensePlan?.risk?.kitLevel || 'A'} · FEFO batch allocated${hubText}). Visit moved to billing.`, undoFn);
      resetForm();
      queryClient.invalidateQueries({ queryKey: ['queue'] });
      queryClient.invalidateQueries({ queryKey: ['drugs'] });
    },
    onError: (err: any) => {
      if (isVersionConflictError(err)) {
        setConflictOpen(true);
        return;
      }
      toast.error(err.message || 'Dispensing failed.');
    },
  });

  async function selectPatient(visit: any) {
    setSelectedVisit(visit);
    setStockAlerts([]);
    setConfirmedSlots([]);
    setTeachBackStatus('not_required');
    setTeachBackAttempts(0);
    setTeachBackNotes('');
    setTeachBackOverrideReason('');
    setUnverifiedPrintOverrideReason('');
    setKitPrintData(null);
    vf.resetVoiceFields();
    try {
      const [c, plan] = await Promise.all([
        getConsultation(visit._id) as Promise<any>,
        kitWorkflowEnabled ? getDispensePlan(visit._id).catch(() => null) : Promise.resolve(null),
      ]);
      setConsultation(c);
      setDispensePlan(plan);

      const drugList = drugsList;
      if (c?.medications?.length > 0) {
        const planItems = (plan?.schedulePlan?.items || []) as any[];
        const dispenseItemsList: DispenseItem[] = c.medications.map((med: any) => {
          const drug = drugList.find((d: any) => d.code === med.drugCode);
          const pItem = planItems.find((pi) => pi.drugCode === med.drugCode);
          const freqMultiplier: Record<string, number> = { OD: 1, BD: 2, TDS: 3, QID: 4, HS: 1, SOS: 1 };
          const totalQty = pItem?.packsRequired ?? Math.ceil((med.days || 1) * (freqMultiplier[med.frequency] || 1));
          const stock = drug?.stock ?? 0;
          const reorderLevel = drug?.reorderLevel ?? 0;
          const fefo = getFefoInfo(drug);

          if (stock < totalQty) {
            setStockAlerts((prev) => [...prev, `${med.name}: need ${totalQty}, only ${stock} in stock`]);
          }

          return {
            drugId: drug?._id,
            drugCode: med.drugCode,
            name: med.name || drug?.name || med.drugCode,
            qty: totalQty,
            prescribed: {
              doseMg: med.doseMg,
              frequency: med.frequency,
              days: med.days,
              quantityPerDose: med.quantityPerDose ?? pItem?.quantityPerDose ?? 1,
              unit: med.unit || drug?.unit || 'tablet',
              dosageForm: med.dosageForm || drug?.dosageForm || 'tablet',
            },
            stock,
            reorderLevel,
            clinicalStatus: drug?.clinicalStatus || 'demo_unverified',
            ...fefo,
          };
        });
        setItems(dispenseItemsList);
      } else {
        setItems([]);
      }
    } catch {
      setConsultation(null);
      setDispensePlan(null);
      setItems([]);
    }
  }

  function resetForm() {
    setSelectedVisit(null);
    setConsultation(null);
    setDispensePlan(null);
    setItems([]);
    setStockAlerts([]);
    setConfirmedSlots([]);
    setTeachBackStatus('not_required');
    setTeachBackAttempts(0);
    setTeachBackNotes('');
    setTeachBackOverrideReason('');
    setUnverifiedPrintOverrideReason('');
    setKitPrintData(null);
    vf.resetVoiceFields();
  }

  const kitLevel: 'A' | 'B' | 'C' = dispensePlan?.risk?.kitLevel || 'A';
  const requiresTeachBack = kitWorkflowEnabled && kitLevel === 'C';
  const teachBackSatisfied =
    !requiresTeachBack ||
    teachBackStatus === 'passed' ||
    teachBackStatus === 'demonstrated' ||
    (teachBackStatus === 'skipped' && teachBackOverrideReason.trim().length >= 5);

  function handleDispense() {
    if (!selectedVisit) return;
    const teachBackPayload =
      teachBackStatus !== 'not_required' || requiresTeachBack
        ? {
            required: requiresTeachBack,
            status: teachBackStatus,
            attempts: Math.max(1, teachBackAttempts || 1),
            spokenTranscript: teachBackNotes.trim() || undefined,
            overrideReason: teachBackStatus === 'skipped' ? teachBackOverrideReason.trim() : undefined,
          }
        : undefined;

    dispenseMutation.mutate({
      visitId: selectedVisit._id,
      items: items.map((item) => ({ drugCode: item.drugCode, name: item.name, qty: item.qty })),
      kitLevel,
      riskScore: dispensePlan?.risk?.score,
      riskReasons: dispensePlan?.risk?.reasons,
      packConfirmed: confirmedSlots.length > 0,
      packConfirmedSlots: confirmedSlots,
      teachBack: teachBackPayload,
    });
  }

  async function handlePrintSlotBags() {
    if (!selectedVisit) return;
    try {
      const res = await printDispenseKit(selectedVisit._id, {
        overrideUnverified: Boolean(isAdmin && unverifiedPrintOverrideReason.trim().length >= 5),
        overrideReason: unverifiedPrintOverrideReason.trim() || undefined,
      });
      setKitPrintData(res);
      setTimeout(() => window.print(), 120);
    } catch (err: any) {
      toast.error(err.message || 'Slot bag print blocked by formulary verification gate.');
    }
  }

  function speakCounterPrompt(lang: Language) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !dispensePlan?.schedulePlan) return;
    const firstSlotText = dispensePlan.schedulePlan.firstDoseTiming?.[lang] || '';
    const missedText = dispensePlan.schedulePlan.missedDoseAdvice?.[lang] || '';
    const msg = new SpeechSynthesisUtterance(`${firstSlotText}. ${missedText}`);
    msg.lang = lang === 'hi' ? 'hi-IN' : lang === 'te' ? 'te-IN' : 'en-IN';
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(msg);
  }

  function updateQty(idx: number, qty: number) {
    const updated = [...items];
    updated[idx] = { ...updated[idx], qty: Math.max(0, qty) };
    setItems(updated);
    vf.markEdited('items');
  }

  function toggleSlotConfirm(slot: BagSlot) {
    setConfirmedSlots((prev) =>
      prev.includes(slot) ? prev.filter((s) => s !== slot) : [...prev, slot],
    );
  }

  const queueData = (queue.data || []) as any[];
  const hasStockIssues = items.some((item) => item.stock < item.qty);
  const unverifiedItems = items.filter((it) => (it.clinicalStatus || 'demo_unverified') !== 'verified');
  const allFormularyVerified = unverifiedItems.length === 0;
  const activeScheduleSlots = BAG_SLOTS.filter((s) => (dispensePlan?.schedulePlan?.slots?.[s] || []).length > 0);

  const handleVoiceExtracted = useCallback((
    data: Record<string, unknown>,
    confidence: Record<string, number>,
    voiceEventId: string | null,
  ) => {
    vf.applyExtraction(confidence, voiceEventId);
    if (data.dispensed === true && items.length > 0 && !hasStockIssues && teachBackSatisfied) {
      handleDispense();
    } else {
      toast.info('Say "dispense all" or "confirm" to dispense.');
    }
  }, [items, hasStockIssues, teachBackSatisfied, vf]);

  const handleCommand = useCallback((cmd: string) => {
    handleDeskVoiceCommand(cmd, navigate, {
      onConfirm: () => { if (items.length > 0 && !hasStockIssues && teachBackSatisfied) handleDispense(); },
      onCustomCommand: (c) => {
        if (c === 'dispense all' && items.length > 0 && !hasStockIssues && teachBackSatisfied) handleDispense();
      },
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
  }, [navigate, queue.data, items, hasStockIssues, teachBackSatisfied, vf]);

  useSimVisitFocus(queue.data as any[], selectPatient, Boolean(drugsQ.data));

  return (
    <AppLayout title="Pharmacy" subtitle="FEFO batch appearance, Dawa Saathi slot-bag Pack Plan & counter teach-back">
      <ClinicalDisclaimer />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-4">
        <div className="lg:col-span-3 space-y-3">
          <Card padding="sm" className="lg:sticky lg:top-20">
            <div className="p-3 flex items-center justify-between gap-2">
              <CardTitle>Ready to dispense</CardTitle>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                icon={<PackagePlus size={14} />}
                onClick={() => {
                  if (!batchDrugId && drugsList.length > 0) setBatchDrugId(drugsList[0]._id);
                  setBatchModalOpen(true);
                }}
              >
                Receive batch
              </Button>
            </div>
            <div tabIndex={0} className="space-y-2 p-2 max-h-[65vh] overflow-y-auto focus:outline-none">
              {queueData.length === 0 && <p className="text-sm text-ink/75 dark:text-dark-ink/75 p-2">No prescriptions pending.</p>}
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

          {stockAlerts.length > 0 && (
            <FlagBanner variant="warning" title="Stock alerts">
              {stockAlerts.map((alert, i) => (
                <p key={i} className="text-sm">{alert}</p>
              ))}
            </FlagBanner>
          )}
        </div>

        <div className="lg:col-span-9 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <LanguageSwitcher value={language} onChange={setLanguage} />
            {dispensePlan?.medicineCode && (
              <Badge variant="info" className="font-mono">
                Hub: /m/{dispensePlan.medicineCode}
              </Badge>
            )}
          </div>
          <VoiceConsole
            desk="pharmacy"
            language={language}
            visitId={selectedVisit?._id}
            patientName={selectedVisit?.patientId?.name}
            onExtracted={handleVoiceExtracted}
            onCommand={handleCommand}
          />

          {selectedVisit ? (
            <div className="space-y-4">
              {/* Risk Stratification & Kit Assignment Banner */}
              {kitWorkflowEnabled && dispensePlan?.risk && (
                <Card padding="md" className="border-primary/25 dark:border-dark-primary/30">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <Badge variant={kitLevel === 'C' ? 'danger' : kitLevel === 'B' ? 'warning' : 'success'}>
                        Kit {kitLevel} · Score {dispensePlan.risk.score}
                      </Badge>
                      <span className="text-sm font-semibold">
                        {kitLevel === 'C'
                          ? 'High-risk: Slot Bags + Counter Teach-Back Required + Caregiver Loop'
                          : kitLevel === 'B'
                            ? 'Medium support: Pictorial Slot Bags + Dose Reminders'
                            : 'Standard: Digital Medicine Hub + Simple Guide'}
                      </span>
                    </div>
                    {dispensePlan.risk.reasons?.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {dispensePlan.risk.reasons.map((r: string, i: number) => (
                          <span key={i} className="text-xs px-2 py-0.5 rounded-full bg-ink/5 dark:bg-dark-ink/10 text-ink/80 dark:text-dark-ink/80">
                            {r}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </Card>
              )}

              <Card padding="lg">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <CardTitle>Prescription — {selectedVisit.patientId?.name}</CardTitle>
                  <div className="flex items-center gap-2">
                    <Badge variant="primary" className="font-mono font-bold">
                      {selectedVisit.shortToken || formatShortOpToken(selectedVisit.opNumber, selectedVisit.dailyToken || selectedVisit.patientId?.token)}
                    </Badge>
                    <Badge variant="info">{selectedVisit.dailyToken || selectedVisit.patientId?.token}</Badge>
                  </div>
                </div>

                {!allFormularyVerified && (
                  <FlagBanner variant="warning" title="Unverified rules" className="mb-4">
                    One or more prescribed drugs have unverified demo formulary rules. Verify clinical dosing below before printing patient slot bags.
                  </FlagBanner>
                )}

                {consultation?.diagnosis && (
                  <p className="text-sm text-ink/75 dark:text-dark-ink/75 mb-4">
                    <span className="font-medium">Diagnosis:</span> {consultation.diagnosis}
                  </p>
                )}

                {items.length === 0 ? (
                  <EmptyState title="No medications prescribed" description="This consultation has no medications to dispense." icon={<Pill size={40} strokeWidth={1.5} />} />
                ) : (
                  <div tabIndex={0} className="overflow-x-auto focus:outline-none">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-border dark:border-dark-border text-left">
                          <th className="pb-3 pr-4 font-medium text-ink/75 dark:text-dark-ink/75">Drug, Look &amp; FEFO Lot</th>
                          <th className="pb-3 pr-4 font-medium text-ink/75 dark:text-dark-ink/75">Dose</th>
                          <th className="pb-3 pr-4 font-medium text-ink/75 dark:text-dark-ink/75">Frequency</th>
                          <th className="pb-3 pr-4 font-medium text-ink/75 dark:text-dark-ink/75">Days</th>
                          <th className="pb-3 pr-4 font-medium text-ink/75 dark:text-dark-ink/75">Qty</th>
                          <th className="pb-3 pr-4 font-medium text-ink/75 dark:text-dark-ink/75">Stock</th>
                          <th className="pb-3 font-medium text-ink/75 dark:text-dark-ink/75">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {items.map((item, idx) => {
                          const lowStock = item.stock < item.qty;
                          const nearReorder = item.stock - item.qty <= item.reorderLevel;
                          const nearExpiry = item.daysToExpiry !== undefined && item.daysToExpiry <= 60;
                          const expLabel = item.fefoExpiryDate
                            ? new Date(item.fefoExpiryDate).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })
                            : null;
                          return (
                            <tr key={item.drugCode} className="border-b border-border/50 dark:border-dark-border/50">
                              <td className="py-3 pr-4">
                                <div className="flex items-start gap-2.5">
                                  <PillTileSvg
                                    shape={item.appearance?.shape || 'round'}
                                    colour={item.appearance?.colour || 'white'}
                                    size={32}
                                  />
                                  <div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <p className="font-medium">{item.name}</p>
                                      {(item.clinicalStatus || 'demo_unverified') !== 'verified' ? (
                                        <>
                                          <Badge variant="warning" className="text-[10px]">Unverified rules</Badge>
                                          {canVerifyFormulary && item.drugId && (
                                            <Button
                                              type="button"
                                              size="sm"
                                              variant="ghost"
                                              icon={<ShieldCheck size={12} />}
                                              loading={verifyFormularyMut.isPending}
                                              onClick={() => verifyFormularyMut.mutate(item.drugId!)}
                                            >
                                              Verify
                                            </Button>
                                          )}
                                        </>
                                      ) : (
                                        <Badge variant="success" className="text-[10px]">Verified</Badge>
                                      )}
                                    </div>
                                    {item.fefoLot && expLabel && (
                                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono bg-ink/5 dark:bg-dark-ink/10 text-ink/80 dark:text-dark-ink/80">
                                          <CalendarClock size={11} />
                                          {item.fefoLot} · Exp {expLabel}
                                          {item.appearance ? ` · ${item.appearance.colour} ${item.appearance.shape}` : ''}
                                        </span>
                                        {nearExpiry && (
                                          <Badge variant="warning" className="text-[10px]">
                                            Near expiry ({item.daysToExpiry}d)
                                          </Badge>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </td>
                              <td className="py-3 pr-4">
                                {item.prescribed.doseMg} mg
                                {item.prescribed.quantityPerDose && (
                                  <span className="block text-xs text-ink/75 dark:text-dark-ink/75">
                                    {item.prescribed.quantityPerDose} {item.prescribed.unit || 'tablet'}
                                  </span>
                                )}
                              </td>
                              <td className="py-3 pr-4">{item.prescribed.frequency}</td>
                              <td className="py-3 pr-4">{item.prescribed.days}</td>
                              <td className="py-3 pr-4">
                                <input type="number" min={0} aria-label={`Quantity for ${item.name}`} value={item.qty}
                                  onChange={(e) => updateQty(idx, Number(e.target.value))}
                                  className="w-20 px-2 py-1.5 rounded-lg border border-border dark:border-dark-border bg-cream dark:bg-dark-bg text-sm text-center min-h-[38px]" />
                              </td>
                              <td className="py-3 pr-4">
                                <span className={lowStock ? 'text-danger-dark dark:text-red-300 font-medium' : nearReorder ? 'text-warning-dark dark:text-amber-300 font-medium' : ''}>
                                  {item.stock}
                                </span>
                              </td>
                              <td className="py-3">
                                {lowStock ? (
                                  <Badge variant="danger">Insufficient</Badge>
                                ) : nearReorder ? (
                                  <Badge variant="warning">Low</Badge>
                                ) : (
                                  <Badge variant="success">Available</Badge>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>

              {/* Interactive Dawa Saathi Slot-Bag Pack Plan */}
              {kitWorkflowEnabled && dispensePlan?.schedulePlan && activeScheduleSlots.length > 0 && (
                <Card padding="lg">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                    <div>
                      <CardTitle>Slot-Bag Pack Plan</CardTitle>
                      <p className="text-xs text-ink/75 dark:text-dark-ink/75">
                        {dispensePlan.schedulePlan.firstDoseTiming?.[language] || 'Confirm each slot bag visually before sealing.'}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {selectedVisit?._id && (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          icon={<MessageCircle size={14} />}
                          onClick={() => setWaVisitId(selectedVisit._id)}
                        >
                          WhatsApp Card
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        icon={<Printer size={14} />}
                        onClick={handlePrintSlotBags}
                      >
                        Print Slot Bags
                      </Button>
                    </div>
                  </div>

                  {!allFormularyVerified && (
                    <div className="mb-3 p-3 rounded-xl border border-warning/40 bg-warning/10 text-xs space-y-2">
                      <p className="font-semibold text-warning-dark dark:text-amber-300">
                        Print blocked until all prescribed medicines are Verified in the formulary above{isAdmin ? ', or provide an audited Admin override' : ''}.
                      </p>
                      {isAdmin && (
                        <input
                          type="text"
                          aria-label="Admin unverified formulary print override reason"
                          value={unverifiedPrintOverrideReason}
                          onChange={(e) => setUnverifiedPrintOverrideReason(e.target.value)}
                          placeholder="Admin override reason (min 5 chars) to unlock slot-bag print"
                          className="w-full px-3 py-1.5 rounded-lg border border-border dark:border-dark-border bg-cream dark:bg-dark-bg text-xs"
                        />
                      )}
                    </div>
                  )}

                  {dispensePlan.schedulePlan.honestFit && !dispensePlan.schedulePlan.honestFit.useSlotBagsByDefault && (
                    <FlagBanner variant="warning" title="Long or complex course (>14d or >5 medicines)" className="mb-3">
                      {dispensePlan.schedulePlan.honestFit.reason}
                    </FlagBanner>
                  )}

                  <div className="mb-4">
                    <StripToBagGuard
                      slots={activeScheduleSlots.map((slot) => ({
                        slot,
                        items: dispensePlan.schedulePlan.slots[slot] || [],
                      }))}
                      onAllMatched={(matched) => {
                        setConfirmedSlots((prev) => Array.from(new Set([...prev, ...matched])));
                        toast.success('All medicine strips verified in matching dose bags!');
                      }}
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 font-indic">
                    {activeScheduleSlots.map((slot) => {
                      const meta = SLOT_VISUAL_META[slot];
                      const slotDoses = dispensePlan.schedulePlan.slots[slot] || [];
                      const isChecked = confirmedSlots.includes(slot);
                      return (
                        <div
                          key={slot}
                          className={`rounded-2xl border p-3.5 transition-all ${meta.bgClass} ${meta.borderClass}`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-2">
                            <div>
                              <p className={`text-sm font-bold ${meta.badgeTextClass}`}>
                                {meta.symbol} {meta.labels[language]}
                              </p>
                              <p className="text-[11px] text-ink/75 dark:text-dark-ink/75">{meta.timeHint[language]}</p>
                            </div>
                            <label className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer bg-white/80 dark:bg-dark-bg/80 px-2.5 py-1 rounded-full border border-border dark:border-dark-border">
                              <input
                                type="checkbox"
                                aria-label={`Packed ${slot}`}
                                checked={isChecked}
                                onChange={() => toggleSlotConfirm(slot)}
                              />
                              <span>Packed</span>
                            </label>
                          </div>
                          <ul className="space-y-2">
                            {slotDoses.map((dose: any, idx: number) => (
                              <li key={`${dose.drugCode}-${idx}`} className="flex items-start gap-2.5 bg-white/75 dark:bg-dark-bg/75 rounded-xl p-2">
                                <PillTileSvg
                                  shape={dose.appearance?.shape || 'round'}
                                  colour={dose.appearance?.colour || 'white'}
                                  size={28}
                                />
                                <div className="min-w-0 flex-1 text-xs">
                                  <p className="font-semibold truncate">{dose.name}</p>
                                  <p className="text-ink/80 dark:text-dark-ink/80">{dose.quantityDisplay} · {dose.days}d</p>
                                  <div className="mt-0.5 text-ink/75 dark:text-dark-ink/75">
                                    <FoodPictogramSvg relation={dose.foodRelation || 'after_food'} language={language} size={16} />
                                  </div>
                                  {dose.needsPharmacistCounselling && (
                                    <p className="mt-1 text-[11px] font-semibold text-warning-dark dark:text-amber-300 flex items-center gap-1">
                                      <AlertTriangle size={12} /> {dose.counsellingReason}
                                    </p>
                                  )}
                                </div>
                              </li>
                            ))}
                          </ul>
                        </div>
                      );
                    })}
                  </div>
                </Card>
              )}

              {/* Counter Teach-Back Gate (Mandatory on Kit C) */}
              {kitWorkflowEnabled && items.length > 0 && (
                <Card padding="lg" className={requiresTeachBack && !teachBackSatisfied ? 'border-danger/50' : ''}>
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                    <div className="flex items-center gap-2">
                      <Mic size={18} className="text-primary dark:text-dark-primary" />
                      <CardTitle>
                        Counter Teach-Back {requiresTeachBack ? '(Mandatory for Kit C)' : '(Optional)'}
                      </CardTitle>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      icon={<Volume2 size={14} />}
                      onClick={() => speakCounterPrompt(language)}
                    >
                      Play Audio Guide
                    </Button>
                  </div>

                  <p className="text-xs text-ink/75 dark:text-dark-ink/75 mb-3">
                    Ask patient or caregiver to repeat which colour bag is Morning vs Night and point to their high-risk tablet before sealing.
                  </p>

                  <div className="flex flex-wrap gap-2 mb-3">
                    <Button
                      type="button"
                      size="sm"
                      variant={teachBackStatus === 'passed' ? 'primary' : 'secondary'}
                      icon={<CheckCircle2 size={14} />}
                      loading={teachBackMut.isPending}
                      onClick={() => teachBackMut.mutate({ status: 'passed', attempts: teachBackAttempts + 1 })}
                    >
                      Teach-Back Passed (Voice)
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={teachBackStatus === 'demonstrated' ? 'primary' : 'secondary'}
                      loading={teachBackMut.isPending}
                      onClick={() => teachBackMut.mutate({ status: 'demonstrated', attempts: teachBackAttempts + 1 })}
                    >
                      Patient Demonstrated Slots (Tap)
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      aria-label="Teach-back counter notes"
                      value={teachBackNotes}
                      onChange={(e) => setTeachBackNotes(e.target.value)}
                      placeholder="Optional patient/caregiver teach-back notes"
                      className="px-3 py-2 rounded-xl border border-border dark:border-dark-border bg-cream dark:bg-dark-bg text-xs"
                    />
                    <div className="flex gap-2">
                      <input
                        type="text"
                        aria-label="Teach-back skip override reason"
                        value={teachBackOverrideReason}
                        onChange={(e) => setTeachBackOverrideReason(e.target.value)}
                        placeholder="Or enter skip override reason (min 5 chars)"
                        className="flex-1 px-3 py-2 rounded-xl border border-border dark:border-dark-border bg-cream dark:bg-dark-bg text-xs"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={teachBackOverrideReason.trim().length < 5 || teachBackMut.isPending}
                        onClick={() => teachBackMut.mutate({ status: 'skipped', attempts: teachBackAttempts + 1 })}
                      >
                        Audit Skip
                      </Button>
                    </div>
                  </div>
                </Card>
              )}

              {items.length > 0 && (
                <Card padding="lg">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-medium">{items.length} item(s) to dispense</p>
                      <p className="text-sm text-ink/75 dark:text-dark-ink/75">
                        Total units: {items.reduce((sum, i) => sum + i.qty, 0)} · Confirmed slots: {confirmedSlots.length}/{activeScheduleSlots.length}
                      </p>
                    </div>
                    <div className="flex gap-3">
                      <Button variant="ghost" onClick={resetForm}>Cancel</Button>
                      <Button
                        loading={dispenseMutation.isPending}
                        onClick={handleDispense}
                        disabled={hasStockIssues || items.length === 0 || !teachBackSatisfied}
                      >
                        {hasStockIssues
                          ? 'Insufficient stock'
                          : !teachBackSatisfied
                            ? 'Complete Kit C Teach-Back first'
                            : 'Dispense and send to billing'}
                      </Button>
                    </div>
                  </div>
                  {hasStockIssues && (
                    <FlagBanner variant="danger" title="Cannot dispense" className="mt-3">
                      One or more drugs do not have sufficient stock. Adjust quantities, receive a stock batch, or consult the prescribing doctor.
                    </FlagBanner>
                  )}

                  {/* Counselling & Care Card share */}
                  <div className="mt-4 pt-4 border-t border-border dark:border-dark-border flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium">Patient counselling &amp; Medicine Hub</p>
                      <p className="text-xs text-ink/75 dark:text-dark-ink/75">Share pictorial Morning / Noon / Night schedule before discharge.</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<ExternalLink size={14} />}
                        onClick={async () => {
                          try {
                            const link = await generateCareCardLink(selectedVisit._id);
                            window.open(link.url, '_blank', 'noopener,noreferrer');
                          } catch (err: any) { toast.error(err.message); }
                        }}
                      >
                        Preview Care Card
                      </Button>
                      {dispensePlan?.medicineHubUrl && (
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={<ExternalLink size={14} />}
                          onClick={() => window.open(dispensePlan.medicineHubUrl, '_blank', 'noopener,noreferrer')}
                        >
                          Open Hub (/m/{dispensePlan.medicineCode})
                        </Button>
                      )}
                      {selectedVisit.patientId?.phone && (
                        <Button
                          size="sm"
                          variant="ghost"
                          icon={<Send size={14} />}
                          onClick={async () => {
                            try {
                              const res = await sendCareCard(selectedVisit._id, { channel: 'whatsapp' });
                              toast.success(`Sent via ${res.delivery.channel.toUpperCase()} (${res.delivery.badge}) to ${res.delivery.to}`);
                            } catch (err: any) { toast.error(err.message); }
                          }}
                        >
                          Send Care Card (Simulated)
                        </Button>
                      )}
                    </div>
                  </div>
                </Card>
              )}
            </div>
          ) : (
            <Card padding="lg">
              <EmptyState
                title={queueData.length === 0 ? 'No prescriptions to dispense' : 'Select a patient'}
                description={queueData.length === 0
                  ? 'Approved prescriptions will appear here after the doctor consultation.'
                  : 'Choose a patient from the queue to dispense their prescription.'}
                icon={<Pill size={48} strokeWidth={1.5} />}
              />
            </Card>
          )}
        </div>
      </div>

      {/* Receive Stock Batch + Pill Appearance Modal */}
      <Modal
        open={batchModalOpen}
        onClose={() => setBatchModalOpen(false)}
        title="Receive Stock Batch & Batch Appearance"
        size="md"
      >
        <div className="space-y-4">
          <div>
            <label htmlFor="batch-drug-select" className="block text-xs font-medium mb-1">Medicine</label>
            <select
              id="batch-drug-select"
              value={batchDrugId || drugsList[0]?._id || ''}
              onChange={(e) => setBatchDrugId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-border dark:border-dark-border bg-cream dark:bg-dark-bg text-sm"
            >
              {drugsList.map((d: any) => (
                <option key={d._id} value={d._id}>{d.name} ({d.code}) — Stock {d.stock}</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="batch-no-input" className="block text-xs font-medium mb-1">Batch number</label>
              <input
                id="batch-no-input"
                type="text"
                value={batchNumber}
                onChange={(e) => setBatchNumber(e.target.value)}
                placeholder="LOT-NEW-01"
                className="w-full px-3 py-2 rounded-xl border border-border dark:border-dark-border bg-cream dark:bg-dark-bg text-sm"
              />
            </div>
            <div>
              <label htmlFor="batch-exp-input" className="block text-xs font-medium mb-1">Expiry date</label>
              <input
                id="batch-exp-input"
                type="date"
                value={batchExpiryDate}
                onChange={(e) => setBatchExpiryDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-border dark:border-dark-border bg-cream dark:bg-dark-bg text-sm"
              />
            </div>
            <div>
              <label htmlFor="batch-qty-input" className="block text-xs font-medium mb-1">Quantity</label>
              <input
                id="batch-qty-input"
                type="number"
                min={1}
                value={batchQty}
                onChange={(e) => setBatchQty(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-border dark:border-dark-border bg-cream dark:bg-dark-bg text-sm"
              />
            </div>
          </div>

          <div className="p-3.5 rounded-xl border border-border dark:border-dark-border bg-ink/[0.02] dark:bg-dark-ink/[0.03] flex items-center gap-4">
            <PillTileSvg shape={batchShape} colour={batchColour} size={48} />
            <div className="flex-1 grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="batch-shape-select" className="block text-xs font-medium mb-1">Pill / container shape</label>
                <select
                  id="batch-shape-select"
                  value={batchShape}
                  onChange={(e) => setBatchShape(e.target.value as PillShape)}
                  className="w-full px-2.5 py-2 rounded-xl border border-border dark:border-dark-border bg-cream dark:bg-dark-bg text-xs"
                >
                  {PILL_SHAPES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="batch-colour-select" className="block text-xs font-medium mb-1">Colour</label>
                <select
                  id="batch-colour-select"
                  value={batchColour}
                  onChange={(e) => setBatchColour(e.target.value as PillColour)}
                  className="w-full px-2.5 py-2 rounded-xl border border-border dark:border-dark-border bg-cream dark:bg-dark-bg text-xs"
                >
                  {PILL_COLOURS.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setBatchModalOpen(false)}>Cancel</Button>
            <Button
              type="button"
              loading={receiveBatchMut.isPending}
              disabled={!(batchDrugId || drugsList[0]?._id) || !batchNumber.trim()}
              onClick={() => receiveBatchMut.mutate()}
            >
              Save batch &amp; update stock
            </Button>
          </div>
        </div>
      </Modal>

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

      {kitPrintData && (
        <SlotBagPrintView
          hospital={kitPrintData.hospital}
          patient={kitPrintData.patient}
          medicineCode={kitPrintData.medicineCode}
          schedulePlan={kitPrintData.schedulePlan}
          language={language}
          printedWithUnverifiedOverride={kitPrintData.printedWithUnverifiedOverride}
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

import { useState, useCallback } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import type { Language } from '@vaidyavani/shared';
import { AppLayout } from '../components/AppLayout';
import { Card, CardTitle } from '../components/Card';
import { Button } from '../components/Button';
import { Badge } from '../components/Badge';
import { FlagBanner, ClinicalDisclaimer } from '../components/FlagBanner';
import { EmptyState } from '../components/EmptyState';
import { toast } from '../components/Toast';
import { VoiceConsole } from '../components/VoiceConsole';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { QueuePatientItem } from '../components/QueuePatientItem';
import { ConflictModal, isVersionConflictError } from '../components/ConflictModal';
import { useVoiceFields } from '../hooks/useVoiceFields';
import { handleDeskVoiceCommand } from '../lib/voice-commands';
import { getQueue, getConsultation, listDrugs, dispenseItems, generateCareCardLink, sendCareCard } from '../lib/api-actions';
import { Pill, ExternalLink, Send, CalendarClock } from 'lucide-react';

interface DispenseItem {
  drugCode: string;
  name: string;
  qty: number;
  prescribed: { doseMg: number; frequency: string; days: number };
  stock: number;
  reorderLevel: number;
  fefoLot?: string;
  fefoExpiryDate?: string;
  daysToExpiry?: number;
}

function getFefoInfo(drug: any): { fefoLot?: string; fefoExpiryDate?: string; daysToExpiry?: number } {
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
  };
}

export function PharmacyPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [language, setLanguage] = useState<Language>('en');
  const [selectedVisit, setSelectedVisit] = useState<any>(null);
  const [consultation, setConsultation] = useState<any>(null);
  const [items, setItems] = useState<DispenseItem[]>([]);
  const [stockAlerts, setStockAlerts] = useState<string[]>([]);
  const [conflictOpen, setConflictOpen] = useState(false);
  const vf = useVoiceFields();

  const queue = useQuery({
    queryKey: ['queue', 'PHARMACY'],
    queryFn: () => getQueue('PHARMACY'),
    refetchInterval: 5000,
  });

  const drugsQ = useQuery({ queryKey: ['drugs'], queryFn: listDrugs });

  const dispenseMutation = useMutation({
    mutationFn: (data: any) => dispenseItems(data),
    onSuccess: async () => {
      await vf.syncVoiceEvent({ items });
      const undoFn = () => { toast.info('Dispensing is logged in audit trail; adjust stock via Admin if needed.'); };
      vf.registerUndo(undoFn);
      toast.undo('Dispensed successfully (FEFO batch allocated). Visit moved to billing.', undoFn);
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
    vf.resetVoiceFields();
    try {
      const c = await getConsultation(visit._id) as any;
      setConsultation(c);
      const drugList = (drugsQ.data || []) as any[];

      if (c?.medications?.length > 0) {
        const dispenseItemsList: DispenseItem[] = c.medications.map((med: any) => {
          const drug = drugList.find((d: any) => d.code === med.drugCode);
          const freqMultiplier: Record<string, number> = { OD: 1, BD: 2, TDS: 3, QID: 4, SOS: 1 };
          const totalQty = Math.ceil((med.days || 1) * (freqMultiplier[med.frequency] || 1));
          const stock = drug?.stock ?? 0;
          const reorderLevel = drug?.reorderLevel ?? 0;
          const fefo = getFefoInfo(drug);

          if (stock < totalQty) {
            setStockAlerts((prev) => [...prev, `${med.name}: need ${totalQty}, only ${stock} in stock`]);
          }

          return {
            drugCode: med.drugCode,
            name: med.name || drug?.name || med.drugCode,
            qty: totalQty,
            prescribed: { doseMg: med.doseMg, frequency: med.frequency, days: med.days },
            stock,
            reorderLevel,
            ...fefo,
          };
        });
        setItems(dispenseItemsList);
      } else {
        setItems([]);
      }
    } catch {
      setConsultation(null);
      setItems([]);
    }
  }

  function resetForm() {
    setSelectedVisit(null);
    setConsultation(null);
    setItems([]);
    setStockAlerts([]);
    vf.resetVoiceFields();
  }

  function handleDispense() {
    if (!selectedVisit) return;
    dispenseMutation.mutate({
      visitId: selectedVisit._id,
      items: items.map((item) => ({ drugCode: item.drugCode, name: item.name, qty: item.qty })),
    });
  }

  function updateQty(idx: number, qty: number) {
    const updated = [...items];
    updated[idx] = { ...updated[idx], qty: Math.max(0, qty) };
    setItems(updated);
    vf.markEdited('items');
  }

  const queueData = (queue.data || []) as any[];
  const hasStockIssues = items.some((item) => item.stock < item.qty);

  const handleVoiceExtracted = useCallback((
    data: Record<string, unknown>,
    confidence: Record<string, number>,
    voiceEventId: string | null,
  ) => {
    vf.applyExtraction(confidence, voiceEventId);
    if (data.dispensed === true && items.length > 0 && !hasStockIssues) {
      handleDispense();
    } else {
      toast.info('Say "dispense all" or "confirm" to dispense.');
    }
  }, [items, hasStockIssues, vf]);

  const handleCommand = useCallback((cmd: string) => {
    handleDeskVoiceCommand(cmd, navigate, {
      onConfirm: () => { if (items.length > 0 && !hasStockIssues) handleDispense(); },
      onCustomCommand: (c) => {
        if (c === 'dispense all' && items.length > 0 && !hasStockIssues) handleDispense();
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
  }, [navigate, queue.data, items, hasStockIssues, vf]);

  return (
    <AppLayout title="Pharmacy" subtitle="Dispense prescriptions with FEFO batch & expiry control">
      <ClinicalDisclaimer />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-4">
        <div className="lg:col-span-3 space-y-3">
          <Card padding="sm" className="lg:sticky lg:top-20">
            <div className="p-3"><CardTitle>Ready to dispense</CardTitle></div>
            <div className="space-y-2 p-2 max-h-[65vh] overflow-y-auto">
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
          <div className="flex items-center justify-between gap-4">
            <LanguageSwitcher value={language} onChange={setLanguage} />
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
              <Card padding="lg">
                <div className="flex items-center justify-between mb-4">
                  <CardTitle>Prescription — {selectedVisit.patientId?.name}</CardTitle>
                  <Badge variant="info">{selectedVisit.dailyToken || selectedVisit.patientId?.token}</Badge>
                </div>

                {consultation?.diagnosis && (
                  <p className="text-sm text-ink/75 dark:text-dark-ink/75 mb-4">
                    <span className="font-medium">Diagnosis:</span> {consultation.diagnosis}
                  </p>
                )}

                {items.length === 0 ? (
                  <EmptyState title="No medications prescribed" description="This consultation has no medications to dispense." icon={<Pill size={40} strokeWidth={1.5} />} />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-border dark:border-dark-border text-left">
                          <th className="pb-3 pr-4 font-medium text-ink/75 dark:text-dark-ink/75">Drug &amp; FEFO Lot</th>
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
                                <p className="font-medium">{item.name}</p>
                                {item.fefoLot && expLabel && (
                                  <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono bg-ink/5 dark:bg-dark-ink/10 text-ink/80 dark:text-dark-ink/80">
                                      <CalendarClock size={11} />
                                      {item.fefoLot} · Exp {expLabel}
                                    </span>
                                    {nearExpiry && (
                                      <Badge variant="warning" className="text-[10px]">
                                        Near expiry ({item.daysToExpiry}d)
                                      </Badge>
                                    )}
                                  </div>
                                )}
                              </td>
                              <td className="py-3 pr-4">{item.prescribed.doseMg} mg</td>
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

              {items.length > 0 && (
                <Card padding="lg">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-medium">{items.length} item(s) to dispense</p>
                      <p className="text-sm text-ink/50 dark:text-dark-ink/50">
                        Total units: {items.reduce((sum, i) => sum + i.qty, 0)}
                      </p>
                    </div>
                    <div className="flex gap-3">
                      <Button variant="ghost" onClick={resetForm}>Cancel</Button>
                      <Button loading={dispenseMutation.isPending} onClick={handleDispense}
                        disabled={hasStockIssues || items.length === 0}>
                        {hasStockIssues ? 'Insufficient stock' : 'Dispense and send to billing'}
                      </Button>
                    </div>
                  </div>
                  {hasStockIssues && (
                    <FlagBanner variant="danger" title="Cannot dispense" className="mt-3">
                      One or more drugs do not have sufficient stock. Adjust quantities or consult the prescribing doctor.
                    </FlagBanner>
                  )}

                  {/* Counselling & Care Card share */}
                  <div className="mt-4 pt-4 border-t border-border dark:border-dark-border flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium">Patient counselling &amp; Care Card</p>
                      <p className="text-xs text-ink/50 dark:text-dark-ink/50">Share pictorial Morning / Noon / Night schedule before discharge.</p>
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

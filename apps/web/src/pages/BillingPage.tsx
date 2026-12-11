import { useState, useCallback } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import type { BillPreviewResponse, Language } from '@vaidyavani/shared';
import { AppLayout } from '../components/AppLayout';
import { Card, CardTitle } from '../components/Card';
import { Button } from '../components/Button';
import { Badge } from '../components/Badge';
import { FlagBanner, ClinicalDisclaimer } from '../components/FlagBanner';
import { EmptyState } from '../components/EmptyState';
import { toast } from '../components/Toast';
import { VoiceConsole } from '../components/VoiceConsole';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { ConfidenceMeter } from '../components/ConfidenceMeter';
import { QueuePatientItem } from '../components/QueuePatientItem';
import { ConflictModal, isVersionConflictError } from '../components/ConflictModal';
import { ThermalReceiptView } from '../components/print/ThermalReceiptView';
import { useVoiceFields } from '../hooks/useVoiceFields';
import { useSimVisitFocus } from '../hooks/useSimVisitFocus';
import { handleDeskVoiceCommand } from '../lib/voice-commands';
import {
  getQueue, getBill, previewBill, createBill, settleBill,
  getBillUpiQr, generateCareCardLink, transitionVisit,
} from '../lib/api-actions';
import { QrCodeSvg } from '../components/QrCodeSvg';
import { Receipt, CreditCard, Banknote, Smartphone, CheckCircle2, ExternalLink, Printer, Sparkles } from 'lucide-react';

interface BillLine {
  description: string;
  amount: number;
  qty?: number;
}

export function BillingPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [language, setLanguage] = useState<Language>('en');
  const [selectedVisit, setSelectedVisit] = useState<any>(null);
  const [billLines, setBillLines] = useState<BillLine[]>([]);
  const [previewMeta, setPreviewMeta] = useState<BillPreviewResponse | null>(null);
  const [existingBill, setExistingBill] = useState<any>(null);
  const [paymentMethod, setPaymentMethod] = useState<string>('cash');
  const [settled, setSettled] = useState(false);
  const [conflictOpen, setConflictOpen] = useState(false);
  const [careCardUrl, setCareCardUrl] = useState<string>('');
  const [upiPayload, setUpiPayload] = useState<{
    upiUri: string;
    vpa: string;
    referenceId: string;
    simulated?: boolean;
    badge?: string;
    webhookEndpoint?: string;
  } | null>(null);
  const vf = useVoiceFields();

  const queue = useQuery({
    queryKey: ['queue', 'BILLING'],
    queryFn: () => getQueue('BILLING'),
    refetchInterval: 5000,
  });

  const createMutation = useMutation({
    mutationFn: (data: any) => createBill(data),
    onSuccess: (res: any) => {
      setExistingBill(res);
      toast.success('Bill created from hospital tariff schedule.');
    },
    onError: (err: any) => {
      if (isVersionConflictError(err)) { setConflictOpen(true); return; }
      toast.error(err.message || 'Failed to create bill.');
    },
  });

  const settleMutation = useMutation({
    mutationFn: () => settleBill(existingBill._id, paymentMethod, existingBill.version),
    onSuccess: async (updated: any) => {
      setExistingBill(updated);
      await vf.syncVoiceEvent({ paymentMethod, total, status: 'PAID' });
      const undoFn = () => { toast.info('Paid bills are final in the audit log.'); };
      vf.registerUndo(undoFn);
      setSettled(true);
      toast.undo('Bill settled. Visit completed.', undoFn);
      queryClient.invalidateQueries({ queryKey: ['queue'] });
    },
    onError: (err: any) => {
      if (isVersionConflictError(err)) { setConflictOpen(true); return; }
      toast.error(err.message || 'Settlement failed.');
    },
  });

  async function selectPatient(visit: any) {
    setSelectedVisit(visit);
    setSettled(false);
    setExistingBill(null);
    setPreviewMeta(null);
    setPaymentMethod('cash');
    setUpiPayload(null);
    setCareCardUrl('');
    vf.resetVoiceFields();

    try {
      const link = await generateCareCardLink(visit._id).catch(() => null) as any;
      if (link?.url) setCareCardUrl(link.url);
    } catch { /* optional pre-fetch */ }

    try {
      const bill = await getBill(visit._id) as any;
      if (bill) {
        setExistingBill(bill);
        setBillLines(bill.items || []);
        if (bill.status === 'PAID') setSettled(true);
        return;
      }
    } catch { /* fall through to tariff preview */ }

    try {
      const preview = await previewBill(visit._id) as BillPreviewResponse;
      setPreviewMeta(preview);
      setBillLines(preview.items || []);
    } catch {
      setBillLines([{ description: 'OPD Consultation fee', amount: 300, qty: 1 }]);
    }
  }

  function handleCreateBill() {
    if (!selectedVisit) return;
    const totalAmount = billLines.reduce((sum, l) => sum + l.amount, 0);
    createMutation.mutate({
      visitId: selectedVisit._id,
      items: billLines.map((l) => ({ description: l.description, amount: l.amount, qty: l.qty || 1 })),
      total: totalAmount,
      useServerTariff: true,
      status: 'PENDING',
    });
  }

  function resetForm() {
    setSelectedVisit(null);
    setBillLines([]);
    setPreviewMeta(null);
    setExistingBill(null);
    setSettled(false);
    setUpiPayload(null);
    setCareCardUrl('');
    vf.resetVoiceFields();
  }

  const handleVoiceExtracted = useCallback((
    data: Record<string, unknown>,
    confidence: Record<string, number>,
    voiceEventId: string | null,
  ) => {
    vf.applyExtraction(confidence, voiceEventId);
    if (data.paymentMethod) {
      const pm = String(data.paymentMethod).toLowerCase();
      if (['cash', 'upi', 'card'].includes(pm)) {
        setPaymentMethod(pm);
        toast.success(`Payment method set to ${pm.toUpperCase()}.`);
      }
    }
  }, [vf]);

  const handleCommand = useCallback((cmd: string) => {
    handleDeskVoiceCommand(cmd, navigate, {
      onConfirm: () => {
        if (settled || !selectedVisit) return;
        if (existingBill) settleMutation.mutate();
        else handleCreateBill();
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
  }, [navigate, queue.data, existingBill, settled, selectedVisit, settleMutation, vf]);

  const total = billLines.reduce((sum, l) => sum + l.amount, 0);
  const queueData = (queue.data || []) as any[];

  useSimVisitFocus(queueData, selectPatient);

  const paymentMethods = [
    { value: 'cash', label: 'Cash', icon: <Banknote size={16} /> },
    { value: 'upi', label: 'UPI (Simulated)', icon: <Smartphone size={16} /> },
    { value: 'card', label: 'Card', icon: <CreditCard size={16} /> },
  ];

  return (
    <AppLayout title="Billing" subtitle="Authoritative hospital tariffs, follow-up waivers, and thermal receipts">
      <div className="no-print">
        <ClinicalDisclaimer />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-4">
          <div className="lg:col-span-3 space-y-3">
            <Card padding="sm" className="lg:sticky lg:top-20">
              <div className="p-3"><CardTitle>Pending billing</CardTitle></div>
              <div className="space-y-2 p-2 max-h-[68vh] overflow-y-auto">
                {queueData.length === 0 && <p className="text-sm text-ink/75 dark:text-dark-ink/75 p-2">No bills pending.</p>}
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
              desk="billing"
              language={language}
              visitId={selectedVisit?._id}
              patientName={selectedVisit?.patientId?.name}
              onExtracted={handleVoiceExtracted}
              onCommand={handleCommand}
            />

            {selectedVisit ? (
              <div className="space-y-4">
                <Card padding="lg">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                    <div>
                      <CardTitle>Invoice — {selectedVisit.patientId?.name}</CardTitle>
                      <p className="text-sm text-ink/75 dark:text-dark-ink/75 mt-1 font-mono">
                        {selectedVisit.dailyToken || selectedVisit.patientId?.token}
                        {selectedVisit.patientId?.uhid ? ` · ${selectedVisit.patientId.uhid}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      {previewMeta?.followUpWaived && (
                        <Badge variant="success">
                          <Sparkles size={12} /> Free follow-up (&le;{previewMeta.tariff.followUpFreeDays}d)
                        </Badge>
                      )}
                      <Button size="sm" variant="secondary" icon={<Printer size={14} />} onClick={() => window.print()}>
                        Print receipt
                      </Button>
                      {!settled && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={async () => {
                            try {
                              await transitionVisit(selectedVisit._id, 'ABANDONED', selectedVisit.version, selectedVisit.state);
                              toast.info(`Visit for ${selectedVisit.patientId?.name} marked abandoned.`);
                              resetForm();
                              queryClient.invalidateQueries({ queryKey: ['queue'] });
                            } catch (err: any) { toast.error(err.message || 'Could not mark abandoned.'); }
                          }}
                        >
                          Mark abandoned
                        </Button>
                      )}
                      {settled && (
                        <Badge variant="success">
                          <CheckCircle2 size={14} className="inline mr-1" />
                          PAID
                        </Badge>
                      )}
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-border dark:border-dark-border text-left">
                          <th className="pb-3 pr-4 font-medium text-ink/75 dark:text-dark-ink/75">Description</th>
                          <th className="pb-3 font-medium text-ink/75 dark:text-dark-ink/75 text-right">Amount (₹)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {billLines.map((line, idx) => (
                          <tr key={idx} className="border-b border-border/30 dark:border-dark-border/30">
                            <td className="py-3 pr-4">{line.description}</td>
                            <td className="py-3 text-right tabular-nums">{line.amount.toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="border-t-2 border-border dark:border-dark-border">
                          <td className="pt-4 font-display font-bold text-base">Total</td>
                          <td className="pt-4 font-display font-bold text-base text-right tabular-nums">₹{total.toFixed(2)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </Card>

                {!settled && (
                  <Card padding="lg">
                    {!existingBill ? (
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="text-sm text-ink/75 dark:text-dark-ink/75">
                          Computed from authoritative hospital tariffs. Create the bill to collect payment.
                        </p>
                        <Button loading={createMutation.isPending} onClick={handleCreateBill}>
                          Create bill
                        </Button>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <div className="flex items-center justify-between">
                          <CardTitle>Payment method</CardTitle>
                          {vf.confidence.paymentMethod !== undefined && (
                            <ConfidenceMeter value={vf.confidence.paymentMethod} className="w-28" />
                          )}
                        </div>
                        <div className="flex flex-wrap gap-3">
                          {paymentMethods.map((pm) => (
                            <button
                              type="button"
                              key={pm.value}
                              onClick={async () => {
                                setPaymentMethod(pm.value);
                                vf.markEdited('paymentMethod');
                                if (pm.value === 'upi' && existingBill?._id) {
                                  try {
                                    const qr = await getBillUpiQr(existingBill._id);
                                    setUpiPayload(qr);
                                  } catch { /* fallback to manual method */ }
                                }
                              }}
                              className={`flex items-center gap-2 px-4 py-3 rounded-xl border text-sm font-medium transition-colors min-h-[44px] ${
                                paymentMethod === pm.value
                                  ? 'border-primary bg-primary/10 text-primary dark:border-dark-primary dark:text-dark-primary'
                                  : 'border-border dark:border-dark-border text-ink/75 dark:text-dark-ink/75 hover:border-ink/30'
                              }`}
                            >
                              {pm.icon}
                              {pm.label}
                            </button>
                          ))}
                        </div>

                        {paymentMethod === 'upi' && (
                          <div className="space-y-3">
                            <FlagBanner variant="info" title={upiPayload?.badge || 'Simulated adapter'}>
                              {upiPayload?.simulated === false
                                ? `Live PSP intent ready. Verified payment webhooks settle automatically at ${upiPayload.webhookEndpoint}.`
                                : `UPI QR settlement is simulated for demo purposes (webhook receiver ready at ${upiPayload?.webhookEndpoint || '/api/v1/webhooks/payments'}).`}
                            </FlagBanner>
                            {upiPayload && (
                              <div className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-xl border border-border dark:border-dark-border bg-cream/60 dark:bg-dark-bg">
                                <QrCodeSvg value={upiPayload.upiUri} size={136} label="Simulated UPI QR code" />
                                <div className="text-sm space-y-1">
                                  <p className="font-semibold">VPA: <span className="font-mono">{upiPayload.vpa}</span></p>
                                  <p className="text-xs text-ink/75 dark:text-dark-ink/75">Ref: {upiPayload.referenceId}</p>
                                  <p className="text-xs text-ink/75 dark:text-dark-ink/75">Amount: ₹{total.toFixed(2)}</p>
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        <div className="flex items-center justify-between pt-2">
                          <p className="font-display font-bold text-lg">
                            Pay ₹{total.toFixed(2)}
                          </p>
                          <div className="flex gap-3">
                            <Button variant="ghost" onClick={resetForm}>Cancel</Button>
                            <Button loading={settleMutation.isPending} onClick={() => settleMutation.mutate()}>
                              Settle bill
                            </Button>
                          </div>
                        </div>
                      </div>
                    )}
                  </Card>
                )}

                {settled && (
                  <Card padding="lg">
                    <div className="text-center py-4">
                      <CheckCircle2 size={48} className="mx-auto text-success-dark dark:text-emerald-300 mb-3" />
                      <p className="font-display text-lg font-bold text-success-dark dark:text-emerald-300">Payment received</p>
                      <p className="text-sm text-ink/75 dark:text-dark-ink/75 mt-1">
                        Visit completed. The patient may leave.
                      </p>
                      <div className="flex flex-wrap justify-center gap-3 mt-4">
                        <Button variant="secondary" icon={<Printer size={14} />} onClick={() => window.print()}>
                          Print 80mm receipt
                        </Button>
                        <Button
                          variant="secondary"
                          icon={<ExternalLink size={14} />}
                          onClick={async () => {
                            try {
                              const link = await generateCareCardLink(selectedVisit._id);
                              window.open(link.url, '_blank', 'noopener,noreferrer');
                            } catch (err: any) { toast.error(err.message); }
                          }}
                        >
                          Open Care Card
                        </Button>
                        <Button variant="ghost" onClick={resetForm}>Return to queue</Button>
                      </div>
                    </div>
                  </Card>
                )}
              </div>
            ) : (
              <Card padding="lg">
                <EmptyState
                  title={queueData.length === 0 ? 'No bills pending' : 'Select a patient'}
                  description={queueData.length === 0
                    ? 'Bills are created after pharmacy dispensing is complete.'
                    : 'Choose a patient from the queue to generate and settle their bill.'}
                  icon={<Receipt size={48} strokeWidth={1.5} />}
                />
              </Card>
            )}
          </div>
        </div>
      </div>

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

      {selectedVisit && (
        <ThermalReceiptView
          mode="receipt"
          patient={selectedVisit.patientId}
          visit={selectedVisit}
          items={billLines}
          total={total}
          subtotal={previewMeta?.subtotal}
          taxAmount={previewMeta?.taxAmount}
          taxRatePercent={previewMeta?.taxRatePercent}
          followUpWaived={previewMeta?.followUpWaived}
          paymentMethod={existingBill?.paymentMethod || paymentMethod}
          status={settled ? 'PAID' : 'PENDING'}
          paidAt={existingBill?.paidAt}
          careCardUrl={careCardUrl}
        />
      )}
    </AppLayout>
  );
}

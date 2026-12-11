import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  QrCode,
  ScanLine,
  PhoneCall,
  CheckCircle2,
  XCircle,
  Sparkles,
  Camera,
  Printer,
  Copy,
} from 'lucide-react';
import { Badge, Button, Card, Modal, toast } from './index';
import { QrCodeSvg } from './QrCodeSvg';
import { BarcodeSvg } from './BarcodeSvg';
import { VoiceCallAgentPanel } from './VoiceCallAgentModal';
import {
  staffCheckInAppointment,
  staffListAppointments,
  staffRejectAppointment,
  staffScanLookup,
} from '../lib/api-actions';

interface PreBookingScanBarProps {
  onCheckedIn: (res: any) => void;
}

export function PreBookingScanBar({ onCheckedIn }: PreBookingScanBarProps) {
  const queryClient = useQueryClient();
  const [scanInput, setScanInput] = useState('');
  const [scanBusy, setScanBusy] = useState(false);
  const [posterOpen, setPosterOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [scanModalData, setScanModalData] = useState<any>(null);
  const [rejectMode, setRejectMode] = useState(false);
  const [rejectReason, setRejectReason] = useState('Patient requested reschedule');
  const [confirmBusy, setConfirmBusy] = useState(false);

  // Editable check-in fields
  const [editName, setEditName] = useState('');
  const [editAge, setEditAge] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editComplaint, setEditComplaint] = useState('');
  const [editDoctorId, setEditDoctorId] = useState('');
  const [editPriority, setEditPriority] = useState('ROUTINE');

  const inputRef = useRef<HTMLInputElement>(null);
  const [searchParams] = useSearchParams();
  const bookingCodeParam = searchParams.get('bookingCode');
  const autoScannedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!bookingCodeParam || autoScannedRef.current === bookingCodeParam) return;
    autoScannedRef.current = bookingCodeParam;
    void runScan(bookingCodeParam);
  }, [bookingCodeParam]);

  const preBookingsQ = useQuery({
    queryKey: ['staff-appointments', 'active'],
    queryFn: () => staffListAppointments({ status: 'active', limit: 8 }),
    refetchInterval: 15_000,
    staleTime: 8_000,
  });

  async function runScan(rawCode: string) {
    const clean = rawCode.trim();
    if (!clean) return;
    setScanBusy(true);
    try {
      const data = await staffScanLookup(clean);
      setScanModalData(data);
      setRejectMode(false);
      setEditName(data.appointment.patientName || '');
      setEditAge(String(data.appointment.age ?? ''));
      setEditPhone(data.appointment.phone || '');
      setEditComplaint(data.appointment.complaint || '');
      setEditDoctorId(data.appointment.doctorId || data.doctors?.[0]?.id || '');
      setEditPriority('ROUTINE');
      setScanInput('');
    } catch (e: any) {
      toast.error(e?.message || 'Booking QR or barcode not found.');
    } finally {
      setScanBusy(false);
    }
  }

  async function tryCameraScan() {
    const Detector = (window as any).BarcodeDetector;
    if (!Detector) {
      toast.info('Camera BarcodeDetector not supported in this browser; scan with USB scanner or paste code.');
      inputRef.current?.focus();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      const video = document.createElement('video');
      video.srcObject = stream;
      await video.play();
      const detector = new Detector({ formats: ['qr_code', 'code_128'] });
      let found: string | null = null;
      for (let i = 0; i < 15 && !found; i++) {
        await new Promise((r) => setTimeout(r, 250));
        const codes = await detector.detect(video).catch(() => []);
        if (codes?.[0]?.rawValue) found = codes[0].rawValue;
      }
      stream.getTracks().forEach((t) => t.stop());
      if (found) {
        await runScan(found);
      } else {
        toast.warning('No QR/Barcode detected within 4 seconds. Focus the code input to type/scan.');
      }
    } catch {
      toast.info('Camera unavailable; use USB scanner or click a booking chip.');
      inputRef.current?.focus();
    }
  }

  async function handleApproveCheckIn() {
    if (!scanModalData?.appointment?.id) return;
    setConfirmBusy(true);
    try {
      const res = await staffCheckInAppointment(scanModalData.appointment.id, {
        patientName: editName.trim() || undefined,
        age: editAge ? Number(editAge) : undefined,
        phone: editPhone.trim() || undefined,
        complaint: editComplaint.trim() || undefined,
        doctorId: editDoctorId || undefined,
        priority: editPriority,
        skipOtpByStaff: true,
      });
      toast.success(`Checked in! Issued ${res.shortToken} & sent WhatsApp confirmation.`);
      setScanModalData(null);
      queryClient.invalidateQueries({ queryKey: ['staff-appointments'] });
      queryClient.invalidateQueries({ queryKey: ['queue'] });
      onCheckedIn(res);
    } catch (e: any) {
      toast.error(e?.message || 'Unable to check in booking.');
    } finally {
      setConfirmBusy(false);
    }
  }

  async function handleReject() {
    if (!scanModalData?.appointment?.id || rejectReason.trim().length < 3) {
      toast.warning('Enter a brief rejection reason (min 3 characters).');
      return;
    }
    setConfirmBusy(true);
    try {
      await staffRejectAppointment(scanModalData.appointment.id, rejectReason.trim());
      toast.info('Booking cancelled and patient updated via WhatsApp.');
      setScanModalData(null);
      queryClient.invalidateQueries({ queryKey: ['staff-appointments'] });
    } catch (e: any) {
      toast.error(e?.message || 'Unable to reject booking.');
    } finally {
      setConfirmBusy(false);
    }
  }

  const activeBookings: any[] = preBookingsQ.data?.items || [];
  const originBookUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/book` : '/book';

  return (
    <>
      <Card className="reception-glass-card shadow-card p-3.5 sm:p-4 space-y-3 border border-primary/20 dark:border-dark-primary/25">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-primary/10 dark:bg-dark-primary/15 text-primary dark:text-dark-primary flex items-center justify-center">
              <ScanLine className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-bold text-ink dark:text-dark-ink">
                1-Scan Express Check-In (QR / Code128 Barcode / Voice Pre-Bookings)
              </h3>
              <p className="text-[11px] text-ink/75 dark:text-dark-ink/75">
                Scan patient pass to verify, modify or issue OP Token in 2 seconds
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="secondary" onClick={() => setPosterOpen(true)}>
              <QrCode className="w-3.5 h-3.5 mr-1" /> Entrance QR Poster
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setVoiceOpen(true)}>
              <PhoneCall className="w-3.5 h-3.5 mr-1" /> Voice Agent
            </Button>
          </div>
        </div>

        {/* Fast USB Scanner Input + Camera Button */}
        <div className="flex flex-wrap gap-2">
          <input
            ref={inputRef}
            type="text"
            value={scanInput}
            onChange={(e) => setScanInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                runScan(scanInput);
              }
            }}
            placeholder="Scan or type Booking Code (e.g. QRBK2026 / VV-BK-QRBK2026)…"
            className="flex-1 min-w-[200px] rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-bg px-3 py-1.5 text-xs font-mono text-ink dark:text-dark-ink"
          />
          <Button size="sm" disabled={scanBusy || !scanInput.trim()} onClick={() => runScan(scanInput)}>
            {scanBusy ? 'Scanning…' : 'Scan & Open'}
          </Button>
          <Button size="sm" variant="secondary" onClick={tryCameraScan} title="Scan using device camera">
            <Camera className="w-3.5 h-3.5 mr-1" /> Camera Scan
          </Button>
        </div>

        {/* Pending Pre-Booked Queue Chips */}
        {activeBookings.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="text-[11px] font-semibold text-ink/75 dark:text-dark-ink/75 mr-1">
              Pre-booked ({activeBookings.length}):
            </span>
            {activeBookings.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => runScan(b.bookingCode)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-primary/25 dark:border-dark-primary/30 bg-white/90 dark:bg-dark-card px-2.5 py-1 text-[11px] font-semibold hover:border-primary transition"
              >
                <span className="font-mono text-primary dark:text-dark-primary">{b.bookingCode}</span>
                <span>· {b.patientName}</span>
                <Badge variant={b.status === 'BOOKED' ? 'success' : 'warning'}>
                  {b.bookingSource === 'voice_agent' ? 'Voice' : b.status === 'BOOKED' ? 'OTP OK' : 'Pending'}
                </Badge>
              </button>
            ))}
          </div>
        )}
      </Card>

      {/* Fast Scan Confirmation / Modify / Reject Modal */}
      <Modal
        open={Boolean(scanModalData)}
        onClose={() => setScanModalData(null)}
        size="lg"
        title={`Confirm Pre-Booking · ${scanModalData?.appointment?.bookingCode || ''}`}
      >
        {scanModalData?.appointment && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-cream dark:bg-dark-bg p-3 border border-border dark:border-dark-border">
              <div>
                <div className="flex items-center gap-2">
                  <Badge variant={scanModalData.appointment.status === 'BOOKED' ? 'success' : 'warning'}>
                    {scanModalData.appointment.status}
                  </Badge>
                  <Badge variant="info">
                    Source: {scanModalData.appointment.bookingSource === 'voice_agent' ? 'Voice Call Agent' : 'QR Booking'}
                  </Badge>
                </div>
                <p className="text-xs text-ink/75 dark:text-dark-ink/75 mt-1">
                  Slot: {scanModalData.appointment.slotDate} · {scanModalData.appointment.slotWindow}
                </p>
              </div>
              <BarcodeSvg value={scanModalData.appointment.barcodeValue} height={36} />
            </div>

            {scanModalData.existingPatient && (
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-400/40 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200">
                Matched Returning Patient UHID: <strong>{scanModalData.existingPatient.uhid}</strong> ({scanModalData.existingPatient.name}). History preserved automatically!
              </div>
            )}

            {scanModalData.recommendation && (
              <div className="rounded-xl bg-primary/5 dark:bg-dark-primary/10 border border-primary/20 px-3 py-2 text-xs flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-primary dark:text-dark-primary shrink-0" />
                <span>
                  Suggested Department: <strong>{scanModalData.recommendation.department}</strong> — {scanModalData.recommendation.reason}
                </span>
              </div>
            )}

            {!rejectMode ? (
              <>
                <div className="grid gap-3 sm:grid-cols-2 text-xs">
                  <label className="space-y-1 font-semibold">
                    <span>Patient Name (Editable)</span>
                    <input
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full rounded-lg border border-border dark:border-dark-border bg-white dark:bg-dark-bg px-3 py-1.5 text-sm"
                    />
                  </label>
                  <label className="space-y-1 font-semibold">
                    <span>Mobile Number</span>
                    <input
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      className="w-full rounded-lg border border-border dark:border-dark-border bg-white dark:bg-dark-bg px-3 py-1.5 text-sm font-mono"
                    />
                  </label>
                  <label className="space-y-1 font-semibold">
                    <span>Age (Years)</span>
                    <input
                      type="number"
                      value={editAge}
                      onChange={(e) => setEditAge(e.target.value)}
                      className="w-full rounded-lg border border-border dark:border-dark-border bg-white dark:bg-dark-bg px-3 py-1.5 text-sm"
                    />
                  </label>
                  <label className="space-y-1 font-semibold">
                    <span>Assigned Doctor / Cabin</span>
                    <select
                      value={editDoctorId}
                      onChange={(e) => setEditDoctorId(e.target.value)}
                      className="w-full rounded-lg border border-border dark:border-dark-border bg-white dark:bg-dark-bg px-3 py-1.5 text-sm"
                    >
                      {(scanModalData.doctors || []).map((d: any) => (
                        <option key={d.id} value={d.id} disabled={d.availabilityStatus === 'STOPPED'}>
                          {d.name} ({d.department} · {d.availabilityStatus} · {d.waitingCount} wait)
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="grid gap-3 sm:grid-cols-[1fr_160px] text-xs">
                  <label className="space-y-1 font-semibold">
                    <span>Complaint / Chief Notes</span>
                    <input
                      value={editComplaint}
                      onChange={(e) => setEditComplaint(e.target.value)}
                      className="w-full rounded-lg border border-border dark:border-dark-border bg-white dark:bg-dark-bg px-3 py-1.5 text-sm"
                    />
                  </label>
                  <label className="space-y-1 font-semibold">
                    <span>Arrival Priority</span>
                    <select
                      value={editPriority}
                      onChange={(e) => setEditPriority(e.target.value)}
                      className="w-full rounded-lg border border-border dark:border-dark-border bg-white dark:bg-dark-bg px-3 py-1.5 text-sm"
                    >
                      <option value="ROUTINE">P3 Routine</option>
                      <option value="URGENT">P2 Urgent</option>
                      <option value="EMERGENCY">P1 Emergency</option>
                    </select>
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border dark:border-dark-border">
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={confirmBusy}
                    onClick={() => setRejectMode(true)}
                  >
                    <XCircle className="w-4 h-4 mr-1" /> Reject Booking
                  </Button>
                  <div className="flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => setScanModalData(null)}>
                      Cancel
                    </Button>
                    <Button size="sm" disabled={confirmBusy} onClick={handleApproveCheckIn}>
                      <CheckCircle2 className="w-4 h-4 mr-1" />
                      {confirmBusy ? 'Issuing OP Token…' : 'Approve & Issue OP Token'}
                    </Button>
                  </div>
                </div>
              </>
            ) : (
              <div className="space-y-3">
                <label className="block space-y-1 text-xs font-semibold">
                  <span>Reason for Rejecting / Cancelling Booking *</span>
                  <input
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    className="w-full rounded-lg border border-rose-300 bg-white dark:bg-dark-bg px-3 py-2 text-sm"
                  />
                </label>
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setRejectMode(false)}>
                    Back
                  </Button>
                  <Button size="sm" variant="danger" disabled={confirmBusy} onClick={handleReject}>
                    Confirm Reject &amp; Notify Patient
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Clinic Entrance QR Poster Modal */}
      <Modal
        open={posterOpen}
        onClose={() => setPosterOpen(false)}
        title="Clinic Entrance QR Appointment Poster"
      >
        <div className="flex flex-col items-center text-center space-y-4 py-2">
          <div className="rounded-2xl border-2 border-[#0B4F44]/25 bg-[#FFFCE8] p-5 text-[#17201D]">
            <p className="font-display text-lg font-bold text-[#0B4F44] mb-1">
              Scan QR to Book Your OP Token!
            </p>
            <p className="text-xs text-[#17201D]/70 mb-3">
              Skip the registration line · English / हिन्दी / తెలుగు · WhatsApp Updates
            </p>
            <div className="inline-block bg-white p-3 rounded-2xl border border-black/10">
              <QrCodeSvg value={originBookUrl} size={200} label="Clinic Entrance QR Code" />
            </div>
            <p className="font-mono text-[11px] mt-2 select-all text-[#0B4F44] font-bold">
              {originBookUrl}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                navigator.clipboard?.writeText(originBookUrl);
                toast.success('Booking URL copied!');
              }}
            >
              <Copy className="w-3.5 h-3.5 mr-1" /> Copy Link
            </Button>
            <Button size="sm" onClick={() => window.print()}>
              <Printer className="w-3.5 h-3.5 mr-1" /> Print Poster
            </Button>
          </div>
        </div>
      </Modal>

      {/* Voice Calling Agent Modal */}
      <Modal
        open={voiceOpen}
        onClose={() => setVoiceOpen(false)}
        size="lg"
        title="Voice Calling Agent Simulator (Automated Phone OP Desk)"
      >
        <VoiceCallAgentPanel
          onBooked={() => {
            queryClient.invalidateQueries({ queryKey: ['staff-appointments'] });
          }}
        />
      </Modal>
    </>
  );
}

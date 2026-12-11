import { useEffect, useState } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  QrCode,
  PhoneCall,
  Stethoscope,
  MessageCircle,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Sparkles,
  UserCheck,
  ArrowRight,
  Printer,
  Volume2,
} from 'lucide-react';
import { Badge, Button, Card, CardSkeleton, Skeleton } from '../components';
import { QrCodeSvg } from '../components/QrCodeSvg';
import { BarcodeSvg } from '../components/BarcodeSvg';
import { VoiceCallAgentPanel } from '../components/VoiceCallAgentModal';
import { WhatsAppThreadModal } from '../components/WhatsAppThreadModal';
import { useDebouncedValue } from '../hooks/usePerformance';
import {
  createPublicBooking,
  getPublicBookingStatus,
  getPublicClinicRoster,
  recommendBookingSpecialist,
  selfCheckInWithOtp,
  verifyBookingOtp,
} from '../lib/api-actions';
import type { Language, ReadingHelpLevel } from '@vaidyavani/shared';

const SYMPTOM_CHIPS: Array<{ label: string; complaint: string; emoji: string }> = [
  { emoji: '🌡️', label: 'Fever / Cold', complaint: 'High fever and cold since 2 days' },
  { emoji: '👶', label: 'Child Checkup', complaint: 'Child fever and cough' },
  { emoji: '👂', label: 'Ear / Throat', complaint: 'Sore throat and ear pain' },
  { emoji: '❤️', label: 'Chest / BP', complaint: 'Chest discomfort and blood pressure checkup' },
  { emoji: '🦴', label: 'Joint / Knee Pain', complaint: 'Knee joint pain and swelling' },
  { emoji: '🩹', label: 'Skin Rash', complaint: 'Itchy skin rash for 3 days' },
];

export default function BookAppointmentPage() {
  const params = useParams<{ hospitalId?: string; code?: string }>();
  const [searchParams] = useSearchParams();
  const initialMode = searchParams.get('mode') === 'voice' ? 'voice' : params.code ? 'status' : 'qr';

  const [activeTab, setActiveTab] = useState<'qr' | 'voice' | 'status'>(initialMode);
  const hospitalIdParam = params.hospitalId || searchParams.get('hospitalId') || undefined;

  // Booking form state
  const [patientName, setPatientName] = useState('');
  const [phone, setPhone] = useState('');
  const [age, setAge] = useState('34');
  const [sex, setSex] = useState<'male' | 'female' | 'other'>('male');
  const [language, setLanguage] = useState<Language>('en');
  const [complaint, setComplaint] = useState('');
  const [readingHelp, setReadingHelp] = useState<ReadingHelpLevel>('no');
  const [doctorMode, setDoctorMode] = useState<'recommended' | 'specific'>('recommended');
  const [selectedDoctorId, setSelectedDoctorId] = useState('');
  const [slotWindow, setSlotWindow] = useState('Next Available (Today)');
  const [notifyConsent, setNotifyConsent] = useState(true);

  const [submitBusy, setSubmitBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [createdPass, setCreatedPass] = useState<any>(null);
  const [otpInput, setOtpInput] = useState('');
  const [otpError, setOtpError] = useState<string | null>(null);
  const [otpBusy, setOtpBusy] = useState(false);

  const [lookupCode, setLookupCode] = useState(params.code || '');
  const [statusResult, setStatusResult] = useState<any>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [selfCheckInResult, setSelfCheckInResult] = useState<any>(null);
  const [waModalOpen, setWaModalOpen] = useState(false);
  const [waCode, setWaCode] = useState<string | undefined>(params.code);

  const rosterQuery = useQuery({
    queryKey: ['public-booking-roster', hospitalIdParam || 'default'],
    queryFn: () => getPublicClinicRoster(hospitalIdParam),
    staleTime: 10_000,
  });

  const debouncedComplaint = useDebouncedValue(complaint, 260);
  const debouncedAge = useDebouncedValue(age, 260);

  const recQuery = useQuery({
    queryKey: ['public-booking-rec', rosterQuery.data?.hospital?.id || '', debouncedComplaint, debouncedAge, sex],
    queryFn: () =>
      recommendBookingSpecialist({
        hospitalId: rosterQuery.data?.hospital?.id,
        complaint: debouncedComplaint,
        age: debouncedAge ? Number(debouncedAge) : undefined,
        sex,
        language,
      }),
    enabled: Boolean(rosterQuery.data?.hospital?.id && (debouncedComplaint.trim().length >= 2 || Number(debouncedAge) > 0)),
    staleTime: 10_000,
  });

  useEffect(() => {
    if (params.code) {
      setActiveTab('status');
      setLookupCode(params.code);
      loadStatus(params.code);
    }
  }, [params.code]);

  async function loadStatus(code: string) {
    if (!code.trim()) return;
    setStatusError(null);
    try {
      const res = await getPublicBookingStatus(code.trim());
      setStatusResult(res);
      setWaCode(res.appointment?.bookingCode);
    } catch (e: any) {
      setStatusError(e?.message || 'Booking code not found.');
      setStatusResult(null);
    }
  }

  async function handleCreateBooking(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setOtpError(null);
    setSubmitBusy(true);
    try {
      const res = await createPublicBooking({
        hospitalId: rosterQuery.data?.hospital?.id,
        bookingSource: 'qr',
        patientName,
        phone,
        age: Number(age || 30),
        sex,
        preferredLanguage: language,
        complaint: complaint.trim() || 'General OPD consultation',
        readingHelp,
        doctorId: doctorMode === 'specific' && selectedDoctorId ? selectedDoctorId : undefined,
        department: recQuery.data?.recommendation?.department,
        slotWindow,
        consentMethod: 'digital',
        notifyConsent,
      });
      setCreatedPass(res);
      setWaCode(res.appointment.bookingCode);
      setOtpInput(res.demoOtp || '');
    } catch (err: any) {
      setFormError(err?.message || 'Unable to book OP appointment.');
    } finally {
      setSubmitBusy(false);
    }
  }

  async function handleVerifyOtp() {
    const code = createdPass?.appointment?.bookingCode || statusResult?.appointment?.bookingCode;
    if (!code || !otpInput.trim()) return;
    setOtpBusy(true);
    setOtpError(null);
    try {
      const res = await verifyBookingOtp(code, otpInput.trim());
      if (createdPass) {
        setCreatedPass({ ...createdPass, appointment: res.appointment, otpRequired: false });
      }
      if (statusResult) {
        await loadStatus(code);
      }
    } catch (err: any) {
      setOtpError(err?.message || 'Invalid OTP.');
    } finally {
      setOtpBusy(false);
    }
  }

  async function handleSelfCheckIn() {
    const code = createdPass?.appointment?.bookingCode || statusResult?.appointment?.bookingCode;
    if (!code || !otpInput.trim()) {
      setOtpError('Enter the 4-digit OTP sent to your phone to self-check-in.');
      return;
    }
    setOtpBusy(true);
    setOtpError(null);
    try {
      const res = await selfCheckInWithOtp(code, otpInput.trim());
      setSelfCheckInResult(res);
      if (statusResult) await loadStatus(code);
    } catch (err: any) {
      setOtpError(err?.message || 'Unable to self-check-in.');
    } finally {
      setOtpBusy(false);
    }
  }

  const hospital = rosterQuery.data?.hospital;
  const doctors = rosterQuery.data?.doctors || [];
  const recommendedDoc = recQuery.data?.recommendedDoctor || doctors.find((d) => d.availabilityStatus === 'AVAILABLE') || doctors[0];

  const activePassAppt = createdPass?.appointment || statusResult?.appointment;
  const passQrValue =
    typeof window !== 'undefined' && activePassAppt?.bookingCode
      ? `${window.location.origin}/book/status/${activePassAppt.bookingCode}`
      : activePassAppt?.bookingCode || '';

  return (
    <div className="min-h-screen bg-[#FFFCE8] dark:bg-[#0F1A17] text-[#17201D] dark:text-[#ECF5F1] px-4 py-6 sm:px-6">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Top Clinic Header */}
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#0B4F44]/15 dark:border-[#5FD4C0]/20 bg-white/90 dark:bg-[#172521] px-5 py-4 shadow-sm">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#0B4F44] text-white dark:bg-[#5FD4C0] dark:text-[#0F1A17] font-bold">
                V
              </span>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-[#0B4F44] dark:text-[#5FD4C0]">
                {hospital ? hospital.name : 'VaidyaVani Express OP Booking'}
              </h1>
            </div>
            <p className="text-xs text-ink/75 dark:text-dark-ink/75 mt-1">
              Scan QR or Speak in English / हिन्दी / తెలుగు · Zero app download · Instant WhatsApp updates
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/showcase"
              className="rounded-lg border border-border dark:border-dark-border px-3 py-1.5 text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/5"
            >
              Demo Showcase
            </Link>
            <Link
              to="/architecture"
              className="rounded-lg border border-border dark:border-dark-border px-3 py-1.5 text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/5"
            >
              Architecture
            </Link>
            <Link
              to="/login"
              className="rounded-lg bg-[#0B4F44] text-white dark:bg-[#5FD4C0] dark:text-[#0F1A17] px-3 py-1.5 text-xs font-bold"
            >
              Staff Portal
            </Link>
          </div>
        </header>

        {/* Mode Switcher */}
        <div className="grid grid-cols-3 gap-2 rounded-2xl border border-border dark:border-dark-border bg-white/80 dark:bg-[#172521] p-1.5">
          <button
            type="button"
            onClick={() => setActiveTab('qr')}
            className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs sm:text-sm font-bold transition ${
              activeTab === 'qr'
                ? 'bg-[#0B4F44] text-white dark:bg-[#5FD4C0] dark:text-[#0F1A17] shadow-sm'
                : 'text-ink/70 dark:text-dark-ink/70 hover:bg-black/5 dark:hover:bg-white/5'
            }`}
          >
            <QrCode className="w-4 h-4" />
            <span>QR OP Registration</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('voice')}
            className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs sm:text-sm font-bold transition ${
              activeTab === 'voice'
                ? 'bg-[#0B4F44] text-white dark:bg-[#5FD4C0] dark:text-[#0F1A17] shadow-sm'
                : 'text-ink/70 dark:text-dark-ink/70 hover:bg-black/5 dark:hover:bg-white/5'
            }`}
          >
            <PhoneCall className="w-4 h-4" />
            <span>Voice Calling Agent</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('status')}
            className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs sm:text-sm font-bold transition ${
              activeTab === 'status'
                ? 'bg-[#0B4F44] text-white dark:bg-[#5FD4C0] dark:text-[#0F1A17] shadow-sm'
                : 'text-ink/70 dark:text-dark-ink/70 hover:bg-black/5 dark:hover:bg-white/5'
            }`}
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>My Pass &amp; Check-In</span>
          </button>
        </div>

        {/* Loading Skeleton */}
        {rosterQuery.isLoading ? (
          <div className="grid gap-4 md:grid-cols-2">
            <CardSkeleton />
            <CardSkeleton />
          </div>
        ) : activeTab === 'voice' ? (
          <Card className="p-5">
            <VoiceCallAgentPanel
              hospitalId={hospital?.id}
              hospitalName={hospital?.name}
              telephony={rosterQuery.data?.telephony}
              onBooked={(res) => {
                setCreatedPass(res);
                setWaCode(res.appointment?.bookingCode);
              }}
              onOpenWhatsapp={(code) => {
                setWaCode(code);
                setWaModalOpen(true);
              }}
            />
          </Card>
        ) : activeTab === 'status' ? (
          <div className="space-y-4">
            <Card className="p-5 space-y-4">
              <h2 className="font-display text-lg font-bold">Check QR / Voice Booking Status</h2>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={lookupCode}
                  onChange={(e) => setLookupCode(e.target.value)}
                  placeholder="Enter booking code (e.g. QRBK2026) or VV-BK-..."
                  className="flex-1 min-w-[200px] rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-bg px-3.5 py-2 text-sm font-mono"
                />
                <Button onClick={() => loadStatus(lookupCode)}>Find Booking</Button>
              </div>
              {statusError && (
                <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">{statusError}</p>
              )}
            </Card>

            {statusResult?.appointment && (
              <Card className="p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Badge variant={statusResult.appointment.status === 'BOOKED' || statusResult.appointment.status === 'CHECKED_IN' ? 'success' : 'warning'}>
                      {statusResult.appointment.status}
                    </Badge>
                    <h3 className="text-lg font-bold mt-1">
                      Booking {statusResult.appointment.bookingCode} · {statusResult.appointment.patientInitials}
                    </h3>
                    <p className="text-xs text-ink/75 dark:text-dark-ink/75">
                      Doctor: {statusResult.appointment.doctor?.name || 'OPD Doctor'} ({statusResult.appointment.doctor?.department || statusResult.appointment.department})
                      {statusResult.appointment.doctor?.roomNumber ? ` · ${statusResult.appointment.doctor.roomNumber}` : ''}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setWaCode(statusResult.appointment.bookingCode);
                      setWaModalOpen(true);
                    }}
                  >
                    <MessageCircle className="w-4 h-4 mr-1.5" /> WhatsApp Thread ({statusResult.whatsappThread?.length || 0})
                  </Button>
                </div>

                <div className="flex flex-wrap items-center gap-5 rounded-xl bg-[#FFFCE8] dark:bg-dark-bg p-4 border border-border dark:border-dark-border">
                  <div className="bg-white p-2 rounded-xl border border-black/10">
                    <QrCodeSvg value={passQrValue} size={136} label="QR Booking Pass" />
                  </div>
                  <div className="space-y-2.5 flex-1 min-w-[220px]">
                    <BarcodeSvg value={statusResult.appointment.barcodeValue} height={48} />
                    <p className="text-xs text-ink/70 dark:text-dark-ink/70">
                      Show this QR or Barcode at Reception for zero-typing instant check-in.
                    </p>
                    {['PENDING_CHECKIN', 'BOOKED'].includes(statusResult.appointment.status) && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <input
                          type="text"
                          value={otpInput}
                          onChange={(e) => setOtpInput(e.target.value)}
                          placeholder="4-digit OTP"
                          maxLength={6}
                          className="w-28 rounded-lg border border-border dark:border-dark-border bg-white dark:bg-dark-card px-2.5 py-1.5 text-xs font-mono"
                        />
                        {statusResult.appointment.status === 'PENDING_CHECKIN' && (
                          <Button size="sm" variant="secondary" disabled={otpBusy} onClick={handleVerifyOtp}>
                            Verify OTP
                          </Button>
                        )}
                        <Button size="sm" disabled={otpBusy} onClick={handleSelfCheckIn}>
                          <UserCheck className="w-3.5 h-3.5 mr-1" /> I&apos;ve Arrived (Check In Now)
                        </Button>
                      </div>
                    )}
                    {otpError && <p className="text-xs text-rose-600">{otpError}</p>}
                    {(statusResult.appointment.linkedVisit || selfCheckInResult) && (
                      <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-400/40 p-3 text-xs space-y-1">
                        <p className="font-bold text-emerald-800 dark:text-emerald-300">
                          Checked In! Token: {(selfCheckInResult || statusResult.appointment.linkedVisit).shortToken}
                        </p>
                        <a
                          href={(selfCheckInResult || statusResult.appointment.linkedVisit).trackerUrl}
                          className="inline-flex items-center gap-1 font-bold text-[#0B4F44] dark:text-[#5FD4C0] hover:underline"
                        >
                          Open Live Turn Tracker <ArrowRight className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    )}
                  </div>
                </div>
              </Card>
            )}
          </div>
        ) : createdPass ? (
          /* Booking Pass Created Screen */
          <Card className="p-6 space-y-5 border-2 border-[#0B4F44]/25">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-6 h-6 text-emerald-600" />
                <div>
                  <h2 className="font-display text-xl font-bold">
                    {createdPass.appointment.status === 'BOOKED'
                      ? 'Appointment Confirmed · Express OP Pass Ready'
                      : 'Pre-Booking Created · Verify 4-Digit OTP'}
                  </h2>
                  <p className="text-xs text-ink/75 dark:text-dark-ink/75">
                    Booking Code: <strong>{createdPass.appointment.bookingCode}</strong> · Status:{' '}
                    <strong>{createdPass.appointment.status}</strong>
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => setWaModalOpen(true)}>
                  <MessageCircle className="w-4 h-4 mr-1.5" /> WhatsApp Message Sent
                </Button>
                <Button size="sm" variant="secondary" onClick={() => window.print()}>
                  <Printer className="w-4 h-4 mr-1.5" /> Print Pass
                </Button>
              </div>
            </div>

            {createdPass.appointment.status === 'PENDING_CHECKIN' && (
              <div className="rounded-xl border border-amber-400/50 bg-amber-50/80 dark:bg-amber-950/30 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-amber-950 dark:text-amber-200">
                    WhatsApp OTP dispatched to your mobile{createdPass.demoOtp ? ` (Prototype SMS OTP: ${createdPass.demoOtp})` : ''}. Enter OTP to lock BOOKED status:
                  </p>
                  <button
                    type="button"
                    onClick={() => setWaModalOpen(true)}
                    className="text-[11px] font-bold underline text-[#0B4F44] dark:text-[#5FD4C0]"
                  >
                    Check WhatsApp Delivery Status
                  </button>
                </div>
                <div className="flex flex-wrap gap-2 items-center">
                  <input
                    type="text"
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value)}
                    placeholder="Enter 4-digit OTP"
                    className="w-40 rounded-xl border border-amber-300 bg-white dark:bg-dark-bg px-3 py-2 text-sm font-mono font-bold tracking-widest"
                  />
                  <Button disabled={otpBusy || !otpInput.trim()} onClick={handleVerifyOtp}>
                    Confirm OTP &rarr; BOOKED
                  </Button>
                  <Button variant="secondary" disabled={otpBusy || !otpInput.trim()} onClick={handleSelfCheckIn}>
                    I&apos;m Already at Clinic (Check-In Now)
                  </Button>
                </div>
                {otpError && <p className="text-xs font-semibold text-rose-600">{otpError}</p>}
              </div>
            )}

            <div className="grid gap-5 md:grid-cols-2 items-center rounded-2xl bg-[#FFFCE8] dark:bg-dark-bg p-5 border border-border dark:border-dark-border">
              <div className="flex flex-col items-center gap-3">
                <div className="bg-white p-3 rounded-2xl border border-black/10 shadow-sm">
                  <QrCodeSvg value={passQrValue} size={172} label="Patient QR Booking Pass" />
                </div>
                <BarcodeSvg value={createdPass.barcodeValue} height={54} />
              </div>
              <div className="space-y-3 text-sm">
                <div className="rounded-xl bg-white dark:bg-dark-card p-3.5 border border-border dark:border-dark-border space-y-1.5">
                  <p className="text-xs text-ink/75 dark:text-dark-ink/75 uppercase font-bold">Assigned Specialist</p>
                  <p className="font-bold text-base text-[#0B4F44] dark:text-[#5FD4C0]">
                    {createdPass.appointment.doctor?.name || 'OPD Doctor'}
                  </p>
                  <p className="text-xs text-ink/75 dark:text-dark-ink/75">
                    Department: <strong>{createdPass.appointment.doctor?.department || createdPass.recommendation?.department}</strong>
                    {createdPass.appointment.doctor?.roomNumber ? ` · ${createdPass.appointment.doctor.roomNumber}` : ''}
                  </p>
                  <p className="text-xs text-ink/75 dark:text-dark-ink/75">
                    Slot: {createdPass.appointment.slotDate} · {createdPass.appointment.slotWindow}
                  </p>
                </div>

                {selfCheckInResult ? (
                  <div className="rounded-xl bg-emerald-100/80 dark:bg-emerald-950/40 p-3.5 border border-emerald-400 space-y-1">
                    <p className="font-bold text-emerald-900 dark:text-emerald-200">
                      Checked In! OP Token: {selfCheckInResult.shortToken}
                    </p>
                    <a
                      href={selfCheckInResult.trackerUrl}
                      className="inline-flex items-center gap-1 font-bold text-[#0B4F44] dark:text-[#5FD4C0] underline"
                    >
                      Track Live Turn &amp; WhatsApp Updates &rarr;
                    </a>
                  </div>
                ) : (
                  <p className="text-xs text-ink/70 dark:text-dark-ink/70">
                    When you reach the hospital, show this <strong>QR or Barcode</strong> at Reception—staff scans once and your OP Token is issued in 2 seconds!
                  </p>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setCreatedPass(null);
                      setSelfCheckInResult(null);
                    }}
                  >
                    Book Another Appointment
                  </Button>
                </div>
              </div>
            </div>
          </Card>
        ) : (
          /* Main QR Self-Book Form */
          <div className="grid gap-6 lg:grid-cols-[1.25fr_0.95fr]">
            <Card className="p-5 sm:p-6">
              <form onSubmit={handleCreateBooking} className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-bold">Fast QR OP Registration</h2>
                  <div className="flex gap-1">
                    {(['en', 'hi', 'te'] as const).map((lng) => (
                      <button
                        key={lng}
                        type="button"
                        onClick={() => setLanguage(lng)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${
                          language === lng
                            ? 'bg-[#0B4F44] text-white border-[#0B4F44] dark:bg-[#5FD4C0] dark:text-[#0F1A17]'
                            : 'border-border dark:border-dark-border'
                        }`}
                      >
                        {lng === 'en' ? 'English' : lng === 'hi' ? 'हिन्दी' : 'తెలుగు'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block space-y-1 text-xs font-semibold">
                    <span>Patient Name *</span>
                    <input
                      required
                      value={patientName}
                      onChange={(e) => setPatientName(e.target.value)}
                      placeholder="Full name"
                      className="w-full rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-bg px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="block space-y-1 text-xs font-semibold">
                    <span>Mobile Number (for OTP &amp; WhatsApp) *</span>
                    <input
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="10-digit mobile number"
                      className="w-full rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-bg px-3 py-2 text-sm font-mono"
                    />
                  </label>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="block space-y-1 text-xs font-semibold">
                    <span>Age (Years) *</span>
                    <input
                      type="number"
                      min={0}
                      max={120}
                      required
                      value={age}
                      onChange={(e) => setAge(e.target.value)}
                      className="w-full rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-bg px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="block space-y-1 text-xs font-semibold">
                    <span>Gender</span>
                    <select
                      value={sex}
                      onChange={(e) => setSex(e.target.value as any)}
                      className="w-full rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-bg px-3 py-2 text-sm"
                    >
                      <option value="male">Male</option>
                      <option value="female">Female</option>
                      <option value="other">Other</option>
                    </select>
                  </label>
                  <label className="block space-y-1 text-xs font-semibold">
                    <span>Visit Time Slot</span>
                    <select
                      value={slotWindow}
                      onChange={(e) => setSlotWindow(e.target.value)}
                      className="w-full rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-bg px-3 py-2 text-sm"
                    >
                      <option>Next Available (Today)</option>
                      <option>Morning (9 AM - 12 PM)</option>
                      <option>Afternoon (2 PM - 5 PM)</option>
                    </select>
                  </label>
                </div>

                {/* Symptom Picker + Input */}
                <div className="space-y-1.5">
                  <span className="text-xs font-semibold">Main Health Problem / Symptoms *</span>
                  <div className="flex flex-wrap gap-1.5">
                    {SYMPTOM_CHIPS.map((c) => (
                      <button
                        key={c.label}
                        type="button"
                        onClick={() => setComplaint(c.complaint)}
                        className="rounded-lg border border-border dark:border-dark-border bg-[#FFFCE8] dark:bg-dark-bg px-2.5 py-1 text-xs font-medium hover:border-[#0B4F44] transition"
                      >
                        {c.emoji} {c.label}
                      </button>
                    ))}
                  </div>
                  <textarea
                    required
                    rows={2}
                    value={complaint}
                    onChange={(e) => setComplaint(e.target.value)}
                    placeholder="Describe symptoms e.g. Fever & cough 2 days, chest pain, ear pain..."
                    className="w-full rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-bg px-3 py-2 text-sm"
                  />
                </div>

                {/* Low-Literacy Respectful Helper */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border dark:border-dark-border bg-cream/60 dark:bg-dark-bg/70 px-3.5 py-2.5">
                  <div className="flex items-center gap-2 text-xs">
                    <Volume2 className="w-4 h-4 text-[#0B4F44] dark:text-[#5FD4C0]" />
                    <span>
                      <strong>Audio &amp; Picture Medicine Guide</strong> (Needs reading help? Sends simplified picture card)
                    </span>
                  </div>
                  <select
                    aria-label="Audio and picture medicine guide preference"
                    value={readingHelp}
                    onChange={(e) => setReadingHelp(e.target.value as ReadingHelpLevel)}
                    className="rounded-lg border border-border dark:border-dark-border bg-white dark:bg-dark-card px-2.5 py-1 text-xs font-semibold"
                  >
                    <option value="no">Standard Card</option>
                    <option value="some">Large Icons Helpful</option>
                    <option value="yes">Needs Reading Help (Picture + Voice)</option>
                  </select>
                </div>

                {/* Doctor Selection vs Automated Recommendation */}
                <div className="space-y-2 rounded-xl border border-[#0B4F44]/20 dark:border-[#5FD4C0]/25 bg-[#0B4F44]/[0.03] dark:bg-[#5FD4C0]/[0.05] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold flex items-center gap-1.5 text-[#0B4F44] dark:text-[#5FD4C0]">
                      <Stethoscope className="w-4 h-4" />
                      Doctor &amp; Specialist Selection
                    </span>
                    <div className="flex rounded-lg border border-border dark:border-dark-border overflow-hidden text-[11px] font-bold">
                      <button
                        type="button"
                        onClick={() => setDoctorMode('recommended')}
                        className={`px-2.5 py-1 ${doctorMode === 'recommended' ? 'bg-[#0B4F44] text-white dark:bg-[#5FD4C0] dark:text-[#0F1A17]' : 'bg-white dark:bg-dark-card'}`}
                      >
                        Auto-Recommend
                      </button>
                      <button
                        type="button"
                        onClick={() => setDoctorMode('specific')}
                        className={`px-2.5 py-1 ${doctorMode === 'specific' ? 'bg-[#0B4F44] text-white dark:bg-[#5FD4C0] dark:text-[#0F1A17]' : 'bg-white dark:bg-dark-card'}`}
                      >
                        Choose Doctor
                      </button>
                    </div>
                  </div>

                  {recQuery.data?.recommendation && (
                    <div className="flex items-start gap-2 rounded-lg bg-white/90 dark:bg-dark-card p-2.5 text-xs border border-border/60 dark:border-white/10">
                      <Sparkles className="w-4 h-4 text-[#0B4F44] dark:text-[#5FD4C0] shrink-0 mt-0.5" />
                      <div>
                        <p className="font-bold">
                          Suggested Specialist: {recQuery.data.recommendation.department}{' '}
                          {recommendedDoc ? `→ ${recommendedDoc.name} (~${recommendedDoc.p50Minutes}m wait)` : ''}
                        </p>
                        <p className="text-[11px] text-ink/75 dark:text-dark-ink/75">
                          {recQuery.data.recommendation.reason}
                        </p>
                      </div>
                    </div>
                  )}

                  {doctorMode === 'specific' && (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {doctors.map((doc) => {
                        const disabled = doc.availabilityStatus === 'STOPPED';
                        const active = (selectedDoctorId || recommendedDoc?.id) === doc.id;
                        return (
                          <button
                            key={doc.id}
                            type="button"
                            disabled={disabled}
                            onClick={() => setSelectedDoctorId(doc.id)}
                            className={`text-left rounded-xl border p-2.5 text-xs transition ${
                              disabled
                                ? 'opacity-80 cursor-not-allowed border-border'
                                : active
                                  ? 'border-[#0B4F44] bg-[#0B4F44]/10 dark:border-[#5FD4C0] dark:bg-[#5FD4C0]/15'
                                  : 'border-border dark:border-dark-border bg-white dark:bg-dark-card hover:border-[#0B4F44]/50'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1 font-bold">
                              <span>{doc.name}</span>
                              <Badge variant={doc.availabilityStatus === 'AVAILABLE' ? 'success' : doc.availabilityStatus === 'ON_BREAK' ? 'warning' : 'danger'}>
                                {doc.availabilityStatus}
                              </Badge>
                            </div>
                            <p className="text-[11px] text-ink/75 dark:text-dark-ink/75">
                              {doc.department} · {doc.roomNumber || 'OPD'} · {doc.waitingCount} waiting (~{doc.p50Minutes}m)
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <label className="flex items-center gap-2 text-xs text-ink/80 dark:text-dark-ink/80">
                  <input
                    type="checkbox"
                    checked={notifyConsent}
                    onChange={(e) => setNotifyConsent(e.target.checked)}
                    className="rounded border-border"
                  />
                  <span>Send QR Pass, OTP, live timestamps &amp; Pictorial Medicine Card to my WhatsApp (DPDP Consent)</span>
                </label>

                {formError && (
                  <p className="rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                    {formError}
                  </p>
                )}

                <Button type="submit" disabled={submitBusy} className="w-full py-3 text-sm font-bold">
                  {submitBusy ? 'Creating QR Pass & Sending WhatsApp OTP…' : 'Generate QR OP Pass & Send WhatsApp OTP'}
                </Button>
              </form>
            </Card>

            {/* Right Live Clinic Availability & How QR Helps */}
            <div className="space-y-4">
              <Card className="p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-bold">Live Doctors &amp; Cabins</h3>
                  <Badge variant="info">{doctors.length} Active</Badge>
                </div>
                <div className="space-y-2">
                  {doctors.length === 0 ? (
                    <Skeleton className="h-16 w-full" />
                  ) : (
                    doctors.map((d) => (
                      <div
                        key={d.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-border dark:border-dark-border bg-[#FFFCE8]/70 dark:bg-dark-bg/70 px-3 py-2 text-xs"
                      >
                        <div>
                          <p className="font-bold">{d.name}</p>
                          <p className="text-[11px] text-ink/75 dark:text-dark-ink/75">
                            {d.department} · {d.roomNumber || 'OPD'}
                          </p>
                        </div>
                        <div className="text-right space-y-0.5">
                          <Badge
                            variant={
                              d.availabilityStatus === 'AVAILABLE'
                                ? 'success'
                                : d.availabilityStatus === 'ON_BREAK'
                                  ? 'warning'
                                  : 'danger'
                            }
                          >
                            {d.availabilityStatus}
                          </Badge>
                          <p className="text-[10px] text-ink/75 dark:text-dark-ink/75">
                            <Clock className="inline w-3 h-3 mr-0.5" />
                            {d.waitingCount} in queue · ~{d.p50Minutes}m
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </Card>

              <Card className="p-5 space-y-2.5 bg-[#0B4F44]/5 dark:bg-[#5FD4C0]/10 border-[#0B4F44]/20">
                <div className="flex items-center gap-2 font-bold text-sm text-[#0B4F44] dark:text-[#5FD4C0]">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Zero-Wait Clinic Gate Flow</span>
                </div>
                <ol className="text-xs space-y-1.5 text-ink/80 dark:text-dark-ink/80 list-decimal pl-4">
                  <li>Scan hospital entrance QR or call our Voice Agent from home.</li>
                  <li>Verify 4-digit WhatsApp OTP to receive your QR + Code128 Barcode Pass.</li>
                  <li>At hospital reception, counter scans barcode in 1 second &mdash; no long queues!</li>
                  <li>Receive every stage update &amp; visual Medicine Card on WhatsApp automatically.</li>
                </ol>
              </Card>
            </div>
          </div>
        )}
      </div>

      <WhatsAppThreadModal
        open={waModalOpen}
        onClose={() => setWaModalOpen(false)}
        bookingCode={waCode}
        staffMode={false}
      />
    </div>
  );
}

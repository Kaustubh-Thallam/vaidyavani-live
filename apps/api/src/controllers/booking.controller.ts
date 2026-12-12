// ══════════════════════════════════════════════
// QR & Voice Appointment Booking Controller
// Handles public clinic roster, EN/HI/TE specialist recommendation, QR/Barcode+OTP
// pre-booking, Voice Calling Agent conversational booking, self check-in, and
// atomic Reception scan -> Approve / Modify / Reject check-in.
// ══════════════════════════════════════════════

import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import {
  AppointmentCheckInSchema,
  AppointmentRejectSchema,
  LANGUAGES,
  PublicBookingSchema,
  VerifyBookingOtpSchema,
  formatShortOpToken,
  getHospitalDateKey,
  normalizePriorityLevel,
  pickBestAvailableDoctor,
  recommendSpecialist,
  toLegacyPriority,
  type Language,
} from '@vaidyavani/shared';
import { normalizeBranchCode } from '../utils/branch-filter.js';
import { Appointment, type IAppointment } from '../models/Appointment.js';
import { Hospital } from '../models/Hospital.js';
import { User } from '../models/User.js';
import { Patient } from '../models/Patient.js';
import { Visit } from '../models/Visit.js';
import { Notification } from '../models/Notification.js';
import { NotificationOutbox } from '../models/NotificationOutbox.js';
import { computePhoneBlindHashes } from '../services/pii-crypto.js';
import { getLiveCommsReadiness, normalizePhoneE164, placeTwilioVoiceCall } from '../services/adapters.js';
import {
  allocateUniqueTrackerCode,
  buildPublicUrl,
  generateCrockfordCode,
  normalizeCrockfordCode,
} from '../services/short-code.js';
import { recomputeHospitalQueueEtas } from '../services/eta-tracker.js';
import { writeAudit } from '../services/audit.js';
import { emitQueueUpdate, formatNameInitials } from '../sockets/index.js';
import { enqueueTurnNotification } from '../services/notification-orchestrator.js';
import { notifyVisitStageWhatsapp } from '../services/whatsapp-journey.js';
import { getCachedJson, invalidateCachePrefix, setCachedJson } from '../services/cache.js';
import { RuleExtractionProvider } from '../ai/rule-extraction.js';
import { LlmExtractionProvider } from '../ai/llm-extraction.js';
import { transcribeServerAudio } from '../ai/server-speech.js';
import { env } from '../config/env.js';
import { computeUpfrontFeeEstimate, generateUhid, getNextDailyTokenSeq } from './patient.controller.js';

const ruleExtractor = new RuleExtractionProvider();
const llmExtractor = new LlmExtractionProvider();

function normalizeBookingCodeInput(raw: string): string {
  const decoded = decodeURIComponent(String(raw || '').trim());
  const tail = decoded.includes('/') ? decoded.split('/').filter(Boolean).pop() || decoded : decoded;
  const noPrefix = tail.replace(/^VV-BK-/i, '').replace(/[^A-Za-z0-9]/g, '');
  return normalizeCrockfordCode(noPrefix);
}

function hashBookingOtp(bookingCode: string, otp: string): string {
  return crypto
    .createHmac('sha256', env.JWT_ACCESS_SECRET)
    .update(`booking-otp:${bookingCode}:${otp}`)
    .digest('hex');
}

function verifyOtpConstantTime(bookingCode: string, otp: string, storedHash: string): boolean {
  const candidate = hashBookingOtp(bookingCode, otp);
  const a = Buffer.from(candidate, 'utf8');
  const b = Buffer.from(storedHash, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function allocateUniqueBookingCode(): Promise<string> {
  for (let i = 0; i < 10; i++) {
    const code = generateCrockfordCode(8);
    const exists = await Appointment.exists({ bookingCode: code });
    if (!exists) return code;
  }
  return generateCrockfordCode(10);
}

function maskPhone(phone?: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 4) return '******';
  return `${'*'.repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}

async function resolveHospitalDoc(hospitalIdRaw?: string) {
  if (hospitalIdRaw) {
    if (!mongoose.Types.ObjectId.isValid(hospitalIdRaw)) return null;
    return Hospital.findById(hospitalIdRaw).select('name address phone settings').lean();
  }
  return Hospital.findOne().sort({ isDemoSeed: -1, createdAt: 1 }).select('name address phone settings').lean();
}

export interface RosterDoctorSummary {
  _id: string;
  id: string;
  name: string;
  department: string;
  roomNumber?: string;
  availabilityStatus: 'AVAILABLE' | 'ON_BREAK' | 'STOPPED';
  breakUntil?: string;
  availabilityReason?: string;
  waitingCount: number;
  p50Minutes: number;
}

async function loadClinicRoster(hospitalIdRaw?: string) {
  const hospital = await resolveHospitalDoc(hospitalIdRaw);
  if (!hospital) return null;

  const hospitalId = hospital._id.toString();
  const cacheKey = `booking:roster:${hospitalId}`;
  const cached = await getCachedJson<{
    hospital: {
      id: string;
      name: string;
      address?: string;
      phone?: string;
      departments: string[];
    };
    doctors: RosterDoctorSummary[];
  }>(cacheKey);
  if (cached) return cached;

  const [doctors, queueAgg] = await Promise.all([
    User.find({ hospitalId, role: 'doctor', active: true })
      .select('name department roomNumber availabilityStatus breakUntil availabilityReason')
      .sort({ name: 1 })
      .lean(),
    Visit.aggregate([
      {
        $match: {
          hospitalId: new mongoose.Types.ObjectId(hospitalId),
          state: { $in: ['REGISTERED', 'TRIAGED', 'DOCTOR_REVIEW'] },
          assignedDoctor: { $exists: true, $ne: null },
        },
      },
      { $group: { _id: '$assignedDoctor', count: { $sum: 1 } } },
    ]),
  ]);

  const countByDoctor = new Map<string, number>();
  for (const row of queueAgg) {
    if (row._id) countByDoctor.set(row._id.toString(), Number(row.count || 0));
  }

  const nowMs = Date.now();
  const formattedDoctors: RosterDoctorSummary[] = doctors.map((d: any) => {
    const count = countByDoctor.get(d._id.toString()) || 0;
    const rawStatus = (d.availabilityStatus || 'AVAILABLE') as 'AVAILABLE' | 'ON_BREAK' | 'STOPPED';
    // Auto-expire elapsed timed breaks so roster recovers without manual clicks
    const status =
      rawStatus === 'ON_BREAK' && d.breakUntil && new Date(d.breakUntil).getTime() <= nowMs
        ? 'AVAILABLE'
        : rawStatus;
    return {
      _id: d._id.toString(),
      id: d._id.toString(),
      name: d.name,
      department: d.department || 'General Medicine',
      roomNumber: d.roomNumber,
      availabilityStatus: status,
      breakUntil: d.breakUntil ? new Date(d.breakUntil).toISOString() : undefined,
      availabilityReason: d.availabilityReason,
      waitingCount: count,
      p50Minutes: Math.max(4, count * 7 + (status === 'ON_BREAK' ? 10 : 0)),
    };
  });

  const departments = Array.from(
    new Set(formattedDoctors.map((d) => d.department).filter(Boolean)),
  );

  const payload = {
    hospital: {
      id: hospitalId,
      name: hospital.name,
      address: hospital.address,
      phone: hospital.phone,
      departments: departments.length > 0 ? departments : ['General Medicine'],
    },
    doctors: formattedDoctors,
  };

  await setCachedJson(cacheKey, payload, 10);
  return payload;
}

function serializePublicAppointment(appt: any, doctor?: any, linkedVisit?: any) {
  return {
    id: appt._id?.toString(),
    hospitalId: appt.hospitalId?.toString(),
    branchCode: appt.branchCode || 'MAIN',
    bookingCode: appt.bookingCode,
    barcodeValue: appt.barcodeValue,
    qrPath: `/book/status/${appt.bookingCode}`,
    bookingSource: appt.bookingSource,
    status: appt.status,
    patientInitials: formatNameInitials(appt.patientName || 'Patient'),
    maskedPhone: maskPhone(appt.phone),
    age: appt.age,
    ageMonths: appt.ageMonths,
    sex: appt.sex,
    preferredLanguage: appt.preferredLanguage,
    complaint: appt.complaint,
    readingHelp: appt.readingHelp,
    department: appt.department,
    recommendedDepartment: appt.recommendedDepartment,
    doctorId: appt.doctorId?.toString(),
    doctor: doctor
      ? {
          id: doctor._id?.toString() || doctor.id,
          name: doctor.name,
          department: doctor.department || appt.department || 'General Medicine',
          roomNumber: doctor.roomNumber,
          availabilityStatus: doctor.availabilityStatus || 'AVAILABLE',
        }
      : undefined,
    slotDate: appt.slotDate,
    slotWindow: appt.slotWindow,
    otpVerifiedAt: appt.otpVerifiedAt,
    checkedInAt: appt.checkedInAt,
    rejectedReason: appt.rejectedReason,
    linkedVisit: linkedVisit
      ? {
          visitId: linkedVisit._id?.toString(),
          state: linkedVisit.state,
          shortToken: linkedVisit.shortToken,
          trackerCode: linkedVisit.trackerCode,
          trackerUrl: linkedVisit.trackerCode ? `/t/${linkedVisit.trackerCode}` : undefined,
          medicineCode: linkedVisit.medicineCode,
          medicineHubUrl: linkedVisit.medicineCode ? `/m/${linkedVisit.medicineCode}` : undefined,
        }
      : undefined,
    createdAt: appt.createdAt,
  };
}

export async function createBookingRecord(params: {
  hospitalId: string;
  branchCode?: string;
  bookingSource: 'qr' | 'voice_agent' | 'reception';
  patientName: string;
  age: number;
  ageMonths?: number;
  sex: 'male' | 'female' | 'other';
  phone: string;
  preferredLanguage: Language;
  complaint: string;
  readingHelp: 'no' | 'some' | 'yes';
  doctorId?: string;
  department?: string;
  slotDate?: string;
  slotWindow?: string;
  consentMethod: 'verbal' | 'written' | 'digital';
  notifyConsent: boolean;
  birthYear?: number;
  autoConfirmBooked?: boolean;
  simulateOutboxOnly?: boolean;
}) {
  const roster = await loadClinicRoster(params.hospitalId);
  if (!roster) {
    const err = new Error('Hospital not found.') as Error & { statusCode?: number; code?: string };
    err.statusCode = 404;
    err.code = 'HOSPITAL_NOT_FOUND';
    throw err;
  }

  const hospitalDoc = await Hospital.findById(roster.hospital.id).select('name settings.timezone').lean();
  const recommendation = recommendSpecialist({
    complaint: params.complaint,
    ageYears: params.age,
    ageMonths: params.ageMonths,
    sex: params.sex,
    availableDepartments: roster.hospital.departments,
  });

  let selectedDoctor: RosterDoctorSummary | undefined;
  if (params.doctorId) {
    selectedDoctor = roster.doctors.find((d) => d.id === params.doctorId);
    if (!selectedDoctor) {
      const err = new Error('Selected doctor not found at this clinic.') as Error & {
        statusCode?: number;
        code?: string;
      };
      err.statusCode = 400;
      err.code = 'INVALID_DOCTOR';
      throw err;
    }
    if (selectedDoctor.availabilityStatus === 'STOPPED') {
      const alt = pickBestAvailableDoctor(roster.doctors, recommendation.department);
      const err = new Error(
        `Dr. ${selectedDoctor.name} has paused consultations for today.${alt ? ` Suggested alternative: ${alt.name} (${alt.department}).` : ''}`,
      ) as Error & { statusCode?: number; code?: string };
      err.statusCode = 409;
      err.code = 'DOCTOR_STOPPED';
      throw err;
    }
  } else {
    selectedDoctor =
      pickBestAvailableDoctor(roster.doctors, params.department || recommendation.department) ||
      roster.doctors[0];
  }

  const bookingCode = await allocateUniqueBookingCode();
  const barcodeValue = `VV-BK-${bookingCode}`;
  const otp = String(crypto.randomInt(1000, 10000));
  const otpHash = hashBookingOtp(bookingCode, otp);
  const slotDate = params.slotDate || getHospitalDateKey(new Date(), hospitalDoc?.settings?.timezone);
  const initialStatus = params.autoConfirmBooked ? 'BOOKED' : 'PENDING_CHECKIN';

  const appt = await Appointment.create({
    hospitalId: roster.hospital.id,
    branchCode: normalizeBranchCode(params.branchCode) || 'MAIN',
    bookingCode,
    barcodeValue,
    bookingSource: params.bookingSource,
    status: initialStatus,
    patientName: params.patientName,
    phone: params.phone,
    age: params.age,
    ageMonths: params.ageMonths,
    birthYear: params.birthYear,
    sex: params.sex,
    preferredLanguage: params.preferredLanguage,
    complaint: params.complaint,
    readingHelp: params.readingHelp,
    department: params.department || selectedDoctor?.department || recommendation.department,
    recommendedDepartment: recommendation.department,
    doctorId: selectedDoctor?.id,
    slotDate,
    slotWindow: params.slotWindow || 'Next Available',
    consentMethod: params.consentMethod,
    notifyConsent: params.notifyConsent,
    otpHash,
    otpExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    otpVerifiedAt: params.autoConfirmBooked ? new Date() : undefined,
  });

  const doctorLabel = selectedDoctor
    ? `${selectedDoctor.name} (${selectedDoctor.department}${selectedDoctor.roomNumber ? `, ${selectedDoctor.roomNumber}` : ''})`
    : recommendation.department;

  const bookingPassUrl = buildPublicUrl(`/book/status/${bookingCode}`);
  const otpMsg =
    params.preferredLanguage === 'hi'
      ? `${roster.hospital.name}: बुकिंग कोड ${bookingCode}। OTP: ${otp}। डॉक्टर: ${doctorLabel}। पास लिंक: ${bookingPassUrl}`
      : params.preferredLanguage === 'te'
        ? `${roster.hospital.name}: బుకింగ్ కోడ్ ${bookingCode}. OTP: ${otp}. డాక్టర్: ${doctorLabel}. పాస్ లింక్: ${bookingPassUrl}`
        : `${roster.hospital.name}: Pre-booking ${bookingCode} OTP is ${otp}. Doctor: ${doctorLabel}. Pass: ${bookingPassUrl}`;

  const otpOutbox = await enqueueTurnNotification(
    {
      hospitalId: roster.hospital.id,
      idempotencyKey: `${appt._id.toString()}:BOOKING_OTP`,
      eventType: 'BOOKING_OTP',
      preferredChannel: 'whatsapp',
      recipientPhone: params.phone,
      recipientLabel: `${formatNameInitials(params.patientName)} (Booking ${bookingCode})`,
      consentGranted: params.notifyConsent,
      language: params.preferredLanguage,
      message: otpMsg,
      templateId: `WA_BOOKING_OTP_${params.preferredLanguage.toUpperCase()}`,
      metadata: {
        bookingCode,
        barcodeValue,
        slotDate,
        slotWindow: params.slotWindow || 'Next Available',
        doctorName: selectedDoctor?.name,
        roomNumber: selectedDoctor?.roomNumber,
        bookingPassUrl,
        simulateOnly: Boolean(params.simulateOutboxOnly),
      },
    },
    { awaitDispatch: env.NODE_ENV === 'production' && !params.simulateOutboxOnly },
  );

  const otpDeliveredLive = Boolean(
    otpOutbox &&
      (otpOutbox.status === 'sent' || otpOutbox.status === 'delivered') &&
      otpOutbox.provider &&
      !String(otpOutbox.provider).includes('simulated'),
  );

  if (initialStatus === 'BOOKED') {
    await enqueueTurnNotification({
      hospitalId: roster.hospital.id,
      idempotencyKey: `${appt._id.toString()}:BOOKED`,
      eventType: 'BOOKED',
      preferredChannel: 'whatsapp',
      recipientPhone: params.phone,
      recipientLabel: `${formatNameInitials(params.patientName)} (Booking ${bookingCode})`,
      consentGranted: params.notifyConsent,
      language: params.preferredLanguage,
      message: `${roster.hospital.name}: Confirmed! Show QR/Barcode ${barcodeValue} (Code ${bookingCode}) at Reception to get your OP Token immediately. Doctor: ${doctorLabel}. Pass: ${bookingPassUrl}`,
      templateId: `WA_BOOKED_${params.preferredLanguage.toUpperCase()}`,
      metadata: {
        bookingCode,
        barcodeValue,
        doctorName: selectedDoctor?.name,
        roomNumber: selectedDoctor?.roomNumber,
        bookingPassUrl,
        simulateOnly: Boolean(params.simulateOutboxOnly),
      },
    });
  }

  return {
    appt,
    roster,
    selectedDoctor,
    recommendation,
    otp,
    otpDeliveredLive,
  };
}

export async function materializeVisitFromAppointment(params: {
  appt: IAppointment;
  hospitalId: string;
  actorId?: string;
  actorRole?: string;
  ip?: string;
  priorityOverride?: string;
}) {
  const appt = params.appt;
  const hospital = await Hospital.findById(params.hospitalId).select('settings').lean();
  const today = getHospitalDateKey(new Date(), hospital?.settings?.timezone);

  const hashes = computePhoneBlindHashes(appt.phone);
  let patient =
    hashes.full10Hash
      ? await Patient.findOne({ hospitalId: params.hospitalId, phoneHash: hashes.full10Hash })
      : null;

  const [nextSeq] = await Promise.all([getNextDailyTokenSeq(params.hospitalId, today)]);
  const dailyToken = `${today}-${String(nextSeq).padStart(3, '0')}`;
  const shortToken = formatShortOpToken(nextSeq, dailyToken);
  const trackerCode = await allocateUniqueTrackerCode();

  if (!patient) {
    const uhid = await generateUhid(params.hospitalId);
    patient = await Patient.create({
      hospitalId: params.hospitalId,
      name: appt.patientName,
      age: appt.age,
      ageMonths: appt.ageMonths,
      birthYear: appt.birthYear,
      sex: appt.sex,
      phone: appt.phone,
      preferredLanguage: appt.preferredLanguage,
      readingHelp: appt.readingHelp,
      uhid,
      token: dailyToken,
      consent: {
        givenAt: new Date(),
        method: appt.consentMethod === 'written' ? 'written' : 'verbal',
        version: 'v2.1-booking',
      },
      consents: {
        treatment: { granted: true, grantedAt: new Date() },
        notifications: { granted: appt.notifyConsent !== false, grantedAt: new Date() },
        reminders: { granted: appt.notifyConsent !== false, grantedAt: new Date() },
        updatedAt: new Date(),
      },
    });
  } else {
    patient.token = dailyToken;
    patient.preferredLanguage = appt.preferredLanguage;
    if (appt.readingHelp) patient.readingHelp = appt.readingHelp;
    if (!patient.uhid) patient.uhid = await generateUhid(params.hospitalId);
    await patient.save();
  }

  const priorityLevel = normalizePriorityLevel(params.priorityOverride as any);
  const legacyPriority = toLegacyPriority(priorityLevel);

  const registeredAt = new Date();
  const visit = await Visit.create({
    patientId: patient._id,
    hospitalId: params.hospitalId,
    assignedDoctor: appt.doctorId || undefined,
    dailyToken,
    opNumber: nextSeq,
    shortToken,
    trackerCode,
    state: 'REGISTERED',
    priority: legacyPriority,
    priorityLevel,
    branchCode: normalizeBranchCode(appt.branchCode) || 'MAIN',
    complaint: appt.complaint,
    timestamps: { REGISTERED: registeredAt },
  });

  await Appointment.updateOne(
    { _id: appt._id },
    { $set: { linkedPatientId: patient._id, linkedVisitId: visit._id } },
  );

  await recomputeHospitalQueueEtas({
    hospitalId: params.hospitalId,
    trigger: 'REGISTERED',
    affectedVisitId: visit._id.toString(),
  });
  const refreshedVisit = await Visit.findById(visit._id).lean();

  emitQueueUpdate(params.hospitalId, {
    visitId: visit._id.toString(),
    patientId: patient._id.toString(),
    patientName: patient.name,
    fromState: 'REGISTERED',
    toState: 'REGISTERED',
    priority: visit.priority as any,
    priorityLevel: visit.priorityLevel,
    opNumber: nextSeq,
    shortToken,
    hospitalId: params.hospitalId,
    timestamp: registeredAt.toISOString(),
  });

  if (appt.doctorId) {
    await Notification.create({
      targetRole: 'doctor',
      targetUserId: appt.doctorId,
      type: 'info',
      message: `Pre-booked patient checked in as ${shortToken} (${appt.bookingSource === 'voice_agent' ? 'Voice Call' : 'QR Booking'}).`,
      entityType: 'Visit',
      entityId: visit._id,
      hospitalId: params.hospitalId,
    }).catch(() => {});
  }

  await notifyVisitStageWhatsapp({
    hospitalId: params.hospitalId,
    visitId: visit._id.toString(),
    toState: 'REGISTERED',
    timestamp: registeredAt,
    version: visit.version,
    extraNote: `Booking ${appt.bookingCode} checked in`,
  });

  await writeAudit({
    actorId: params.actorId || patient._id.toString(),
    role: (params.actorRole as any) || 'receptionist',
    action: 'CREATE',
    entityType: 'Visit',
    entityId: visit._id.toString(),
    after: {
      bookingId: appt._id.toString(),
      bookingCode: appt.bookingCode,
      bookingSource: appt.bookingSource,
      patientId: patient._id.toString(),
      dailyToken,
      shortToken,
      trackerCode,
    },
    ip: params.ip || '',
    hospitalId: params.hospitalId,
  });

  await invalidateCachePrefix(`booking:roster:${params.hospitalId}`);
  const feeEstimate = await computeUpfrontFeeEstimate(params.hospitalId, patient._id.toString());

  return {
    patient,
    visit: refreshedVisit || visit,
    dailyToken,
    opNumber: nextSeq,
    shortToken,
    trackerCode,
    trackerUrl: `/t/${trackerCode}`,
    feeEstimate,
  };
}

// ══════════════════════════════════════════════
// Public Patient Booking & Voice Calling Agent Endpoints
// ══════════════════════════════════════════════

export async function getPublicClinicRoster(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = typeof req.query.hospitalId === 'string' ? req.query.hospitalId : undefined;
    const roster = await loadClinicRoster(hospitalId);
    if (!roster) {
      res.status(404).json({ error: { code: 'HOSPITAL_NOT_FOUND', message: 'Clinic not found.' } });
      return;
    }
    const readiness = getLiveCommsReadiness(req);
    const voiceFrom = (process.env.TWILIO_VOICE_FROM ?? env.TWILIO_VOICE_FROM ?? '').trim();
    const waFrom = (process.env.TWILIO_WHATSAPP_FROM ?? env.TWILIO_WHATSAPP_FROM ?? '').trim();
    res.json({
      ...roster,
      bookingUrl: `/book/${roster.hospital.id}`,
      telephony: {
        voiceCallbackAvailable: readiness.twilioVoiceConfigured && readiness.isPublicHttps,
        twilioVoiceNumber: voiceFrom || null,
        whatsappProvider: readiness.activeMessagingProvider,
        whatsappSimulated: readiness.messagingSimulated,
        whatsappSenderHint:
          readiness.activeMessagingProvider === 'meta_whatsapp'
            ? '+1 555-659-9853 (Meta Cloud API)'
            : readiness.activeMessagingProvider === 'twilio'
              ? `${waFrom || 'whatsapp:+14155238886'} (Twilio Sandbox)`
              : 'Simulated WhatsApp Feed',
      },
    });
  } catch (err) {
    next(err);
  }
}

// ponytail: per-instance phone cooldown guards outbound callback abuse; move to Redis if multi-instance scaling needs global throttle
const voiceCallbackCooldown = new Map<string, number>();

export async function requestPublicVoiceCallback(req: Request, res: Response, next: NextFunction) {
  try {
    const rawPhone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    const rawLang = String(req.body?.language || 'en');
    const language = (['en', 'hi', 'te'].includes(rawLang) ? rawLang : 'en') as Language;
    const reqHospitalId = typeof req.body?.hospitalId === 'string' ? req.body.hospitalId : undefined;

    let phoneE164: string;
    try {
      phoneE164 = normalizePhoneE164(rawPhone);
    } catch {
      res.status(400).json({ error: { code: 'INVALID_PHONE', message: 'Enter a valid 10-digit Indian mobile or E.164 number.' } });
      return;
    }

    const readiness = getLiveCommsReadiness(req);
    if (!readiness.twilioVoiceConfigured || !readiness.isPublicHttps) {
      res.status(400).json({
        error: {
          code: 'VOICE_CALLBACK_UNAVAILABLE',
          message: 'PSTN AI callback requires Twilio Voice credentials and a public HTTPS URL. Use the Live Browser Voice Agent below.',
        },
      });
      return;
    }

    const now = Date.now();
    const lastAt = voiceCallbackCooldown.get(phoneE164) || 0;
    if (now - lastAt < 45_000) {
      const waitSec = Math.ceil((45_000 - (now - lastAt)) / 1000);
      res.status(429).json({
        error: {
          code: 'CALLBACK_COOLDOWN',
          message: `Callback already placed recently. Please wait ${waitSec}s before requesting another ring.`,
        },
      });
      return;
    }
    if (voiceCallbackCooldown.size > 500) {
      for (const [k, ts] of voiceCallbackCooldown.entries()) {
        if (now - ts > 60_000) voiceCallbackCooldown.delete(k);
      }
    }

    const roster = await loadClinicRoster(reqHospitalId);
    const hospitalId = roster?.hospital?.id;
    const hospParam = hospitalId ? `&hospitalId=${encodeURIComponent(hospitalId)}` : '';
    const webhookUrl = buildPublicUrl(`/api/v1/webhooks/twilio/voice?direction=outbound&language=${language}${hospParam}`, req);
    const statusCallbackUrl = buildPublicUrl('/api/v1/webhooks/twilio/voice/status', req);

    try {
      const call = await placeTwilioVoiceCall({
        to: phoneE164,
        webhookUrl,
        statusCallbackUrl,
      });
      voiceCallbackCooldown.set(phoneE164, now);
      res.status(201).json({
        ok: true,
        call,
        message: `Ringing ${call.to} from ${call.from} now (free incoming call in India). Answer to speak with VaidyaVani AI!`,
      });
    } catch (twilioErr: any) {
      const msg = String(twilioErr?.message || '');
      if (/unverified|21219/i.test(msg)) {
        res.status(400).json({
          error: {
            code: 'TWILIO_TRIAL_UNVERIFIED',
            message: 'Twilio Trial accounts can only place free callbacks to Verified Caller IDs. Verify your number in Twilio Console or use the free in-browser Voice Agent right below.',
          },
        });
        return;
      }
      throw twilioErr;
    }
  } catch (err) {
    next(err);
  }
}

export async function recommendBookingSpecialist(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = typeof req.body?.hospitalId === 'string' ? req.body.hospitalId : undefined;
    const complaint = String(req.body?.complaint || '');
    const age = req.body?.age !== undefined ? Number(req.body.age) : undefined;
    const ageMonths = req.body?.ageMonths !== undefined ? Number(req.body.ageMonths) : undefined;
    const sex = req.body?.sex as 'male' | 'female' | 'other' | undefined;

    const roster = await loadClinicRoster(hospitalId);
    if (!roster) {
      res.status(404).json({ error: { code: 'HOSPITAL_NOT_FOUND', message: 'Clinic not found.' } });
      return;
    }

    const recommendation = recommendSpecialist({
      complaint,
      ageYears: Number.isFinite(age) ? age : undefined,
      ageMonths: Number.isFinite(ageMonths) ? ageMonths : undefined,
      sex,
      availableDepartments: roster.hospital.departments,
    });
    const recommendedDoctor = pickBestAvailableDoctor(roster.doctors, recommendation.department);

    res.json({
      recommendation,
      recommendedDoctor,
      doctors: roster.doctors,
    });
  } catch (err) {
    next(err);
  }
}

export async function createPublicBooking(req: Request, res: Response, next: NextFunction) {
  try {
    const defaultHospital = await resolveHospitalDoc(
      typeof req.body?.hospitalId === 'string' ? req.body.hospitalId : undefined,
    );
    if (!defaultHospital) {
      res.status(404).json({ error: { code: 'HOSPITAL_NOT_FOUND', message: 'Clinic not found.' } });
      return;
    }

    const parsed = PublicBookingSchema.parse({
      ...(req.body || {}),
      hospitalId: req.body?.hospitalId || defaultHospital._id.toString(),
    });

    const created = await createBookingRecord({
      ...parsed,
      autoConfirmBooked: parsed.bookingSource === 'reception',
    });

    const includeFallbackOtp = env.NODE_ENV !== 'production' || !created.otpDeliveredLive;

    res.status(201).json({
      appointment: serializePublicAppointment(created.appt, created.selectedDoctor),
      recommendation: created.recommendation,
      qrPayload: `/book/status/${created.appt.bookingCode}`,
      barcodeValue: created.appt.barcodeValue,
      otpRequired: created.appt.status === 'PENDING_CHECKIN',
      ...(includeFallbackOtp ? { demoOtp: created.otp } : {}),
    });
  } catch (err) {
    next(err);
  }
}

export async function verifyBookingOtp(req: Request, res: Response, next: NextFunction) {
  try {
    const bookingCode = normalizeBookingCodeInput(String(req.params.code || ''));
    const { otp } = VerifyBookingOtpSchema.parse(req.body || {});

    const appt = await Appointment.findOne({ bookingCode }).select('+otpHash');
    if (!appt) {
      res.status(404).json({ error: { code: 'BOOKING_NOT_FOUND', message: 'Booking code not found.' } });
      return;
    }

    if (appt.status === 'CHECKED_IN') {
      res.status(409).json({
        error: { code: 'ALREADY_CHECKED_IN', message: 'Appointment is already checked in.' },
      });
      return;
    }
    if (appt.status === 'CANCELLED') {
      res.status(409).json({
        error: { code: 'BOOKING_CANCELLED', message: 'Cancelled booking cannot be verified.' },
      });
      return;
    }

    if (appt.otpLockedUntil && appt.otpLockedUntil.getTime() > Date.now()) {
      res.status(429).json({
        error: {
          code: 'OTP_LOCKED',
          message: 'Too many invalid OTP attempts. Please try again in 15 minutes or ask Reception.',
        },
      });
      return;
    }

    if (appt.otpExpiresAt.getTime() < Date.now()) {
      appt.status = 'EXPIRED';
      await appt.save();
      res.status(410).json({ error: { code: 'OTP_EXPIRED', message: 'Booking OTP expired.' } });
      return;
    }

    if (!verifyOtpConstantTime(bookingCode, otp, appt.otpHash)) {
      const nextAttempts = (appt.otpAttempts || 0) + 1;
      const update: Record<string, unknown> = { otpAttempts: nextAttempts };
      if (nextAttempts >= 5) {
        update.otpLockedUntil = new Date(Date.now() + 15 * 60 * 1000);
      }
      await Appointment.updateOne({ _id: appt._id }, { $set: update });
      res.status(nextAttempts >= 5 ? 429 : 401).json({
        error: {
          code: nextAttempts >= 5 ? 'OTP_LOCKED' : 'INVALID_OTP',
          message:
            nextAttempts >= 5
              ? 'Too many incorrect OTP tries. Locked for 15 minutes.'
              : `Incorrect OTP. ${Math.max(0, 5 - nextAttempts)} attempt(s) left.`,
        },
      });
      return;
    }

    appt.status = 'BOOKED';
    appt.otpVerifiedAt = new Date();
    appt.otpAttempts = 0;
    appt.otpLockedUntil = undefined;
    await appt.save();

    const [hospital, doctor] = await Promise.all([
      Hospital.findById(appt.hospitalId).select('name').lean(),
      appt.doctorId ? User.findById(appt.doctorId).select('name department roomNumber availabilityStatus').lean() : null,
    ]);

    const docText = doctor ? `${doctor.name} (${doctor.department}${doctor.roomNumber ? `, ${doctor.roomNumber}` : ''})` : appt.department || 'OPD Doctor';
    await enqueueTurnNotification({
      hospitalId: appt.hospitalId.toString(),
      idempotencyKey: `${appt._id.toString()}:BOOKED`,
      eventType: 'BOOKED',
      preferredChannel: 'whatsapp',
      recipientPhone: appt.phone,
      recipientLabel: `${formatNameInitials(appt.patientName)} (Booking ${appt.bookingCode})`,
      consentGranted: appt.notifyConsent !== false,
      language: appt.preferredLanguage,
      message: `${hospital?.name || 'Clinic'}: Booking ${appt.bookingCode} CONFIRMED (${appt.slotWindow}). Show QR / Barcode ${appt.barcodeValue} at Reception for express OP Token. Assigned: ${docText}.`,
      templateId: `WA_BOOKED_${appt.preferredLanguage.toUpperCase()}`,
      metadata: {
        bookingCode: appt.bookingCode,
        barcodeValue: appt.barcodeValue,
        doctorName: doctor?.name,
        roomNumber: doctor?.roomNumber,
        bookingPassUrl: `/book/status/${appt.bookingCode}`,
      },
    });

    res.json({
      ok: true,
      appointment: serializePublicAppointment(appt, doctor),
    });
  } catch (err) {
    next(err);
  }
}

export async function selfCheckInWithOtp(req: Request, res: Response, next: NextFunction) {
  try {
    const bookingCode = normalizeBookingCodeInput(String(req.params.code || ''));
    const { otp } = VerifyBookingOtpSchema.parse(req.body || {});

    const appt = await Appointment.findOne({ bookingCode }).select('+otpHash');
    if (!appt) {
      res.status(404).json({ error: { code: 'BOOKING_NOT_FOUND', message: 'Booking not found.' } });
      return;
    }

    if (appt.otpLockedUntil && appt.otpLockedUntil.getTime() > Date.now()) {
      res.status(429).json({
        error: { code: 'OTP_LOCKED', message: 'OTP locked due to too many attempts.' },
      });
      return;
    }

    if (!verifyOtpConstantTime(bookingCode, otp, appt.otpHash)) {
      const nextAttempts = (appt.otpAttempts || 0) + 1;
      await Appointment.updateOne(
        { _id: appt._id },
        {
          $set: {
            otpAttempts: nextAttempts,
            ...(nextAttempts >= 5 ? { otpLockedUntil: new Date(Date.now() + 15 * 60 * 1000) } : {}),
          },
        },
      );
      res.status(401).json({ error: { code: 'INVALID_OTP', message: 'Invalid OTP for self check-in.' } });
      return;
    }

    const atomic = await Appointment.findOneAndUpdate(
      { _id: appt._id, status: { $in: ['PENDING_CHECKIN', 'BOOKED'] } },
      {
        $set: {
          status: 'CHECKED_IN',
          otpVerifiedAt: appt.otpVerifiedAt || new Date(),
          checkedInAt: new Date(),
        },
      },
      { new: true },
    );

    if (!atomic) {
      res.status(409).json({
        error: { code: 'ALREADY_CHECKED_IN', message: 'This booking has already been checked in or cancelled.' },
      });
      return;
    }

    const materialized = await materializeVisitFromAppointment({
      appt: atomic,
      hospitalId: atomic.hospitalId.toString(),
      ip: req.ip || '',
    });

    res.json({
      ok: true,
      ...materialized,
      bookingCode: atomic.bookingCode,
    });
  } catch (err) {
    next(err);
  }
}

export async function getPublicBookingStatus(req: Request, res: Response, next: NextFunction) {
  try {
    const bookingCode = normalizeBookingCodeInput(String(req.params.code || ''));
    const appt = await Appointment.findOne({ bookingCode }).lean();
    if (!appt) {
      res.status(404).json({ error: { code: 'BOOKING_NOT_FOUND', message: 'Booking not found.' } });
      return;
    }

    const [hospital, doctor, linkedVisit, recentMessages] = await Promise.all([
      Hospital.findById(appt.hospitalId).select('name address phone').lean(),
      appt.doctorId
        ? User.findById(appt.doctorId).select('name department roomNumber availabilityStatus breakUntil').lean()
        : null,
      appt.linkedVisitId
        ? Visit.findById(appt.linkedVisitId).select('state shortToken trackerCode medicineCode').lean()
        : null,
      NotificationOutbox.find({
        hospitalId: appt.hospitalId,
        ...(appt.linkedVisitId
          ? { $or: [{ visitId: appt.linkedVisitId }, { 'metadata.bookingCode': appt.bookingCode }] }
          : { 'metadata.bookingCode': appt.bookingCode }),
      })
        .select('eventType channel status provider lastError message sentAt createdAt metadata templateId')
        .sort({ createdAt: 1 })
        .limit(20)
        .lean(),
    ]);

    res.json({
      hospital: hospital ? { id: hospital._id.toString(), name: hospital.name, address: hospital.address, phone: hospital.phone } : null,
      appointment: serializePublicAppointment(appt, doctor, linkedVisit),
      whatsappThread: recentMessages,
    });
  } catch (err) {
    next(err);
  }
}

// ── Conversational Voice Calling Agent ──────────────────────

function extractPhoneFromTranscript(text: string): string | undefined {
  const digits = text.replace(/\D/g, '');
  const tenMatch = digits.match(/(?:91)?([6-9]\d{9})/);
  if (tenMatch) return tenMatch[1];
  if (digits.length >= 10) return digits.slice(-10);
  if (digits.length >= 7 && digits.length <= 15) return digits;
  return undefined;
}

function hasVerbalConsent(text: string): boolean {
  return /\b(yes|yeah|yep|ok|okay|confirm|agree|consent|approved|book|haan|ha|hanji|theek|avunu|sare|cheyandi)\b/i.test(text) ||
    /(हाँ|जी|सहमति|ठीक|अवुनु|అవును|సరే)/i.test(text);
}

const VOICE_PROMPTS: Record<Language, Record<string, string>> = {
  en: {
    askNamePhone: 'Namaste! Welcome to VaidyaVani Voice Desk. Please tell me your full name and 10-digit mobile number.',
    askAge: 'Thank you. How old is the patient (years)?',
    askComplaint: 'Got it. What health problem or symptoms do you have today?',
    askConsent: 'Should I confirm this appointment and send your QR Pass, OTP & live updates on WhatsApp? Say Yes to confirm.',
    bookedDone: 'Your appointment is booked! Your booking code and OTP have been sent to your WhatsApp.',
  },
  hi: {
    askNamePhone: 'नमस्ते! वैद्यवाणी वॉइस हेल्पलाइन में आपका स्वागत है। कृपया अपना पूरा नाम और 10 अंकों का मोबाइल नंबर बताएं।',
    askAge: 'धन्यवाद। कृपया मरीज की उम्र बताएं?',
    askComplaint: 'ठीक है। आपको आज क्या स्वास्थ्य समस्या या लक्षण हैं?',
    askConsent: 'क्या मैं आपकी अपॉइंटमेंट पक्की कर दूँ और WhatsApp पर QR पास व अपडेट भेज दूँ? हाँ बोलें।',
    bookedDone: 'आपकी अपॉइंटमेंट बुक हो गई है! कोड और OTP WhatsApp पर भेज दिया गया है।',
  },
  te: {
    askNamePhone: 'నమస్కారం! వైద్యవాణి వాయిస్ బుకింగ్‌కు స్వాగతం. దయచేసి మీ పూర్తి పేరు మరియు 10 అంకెల మొబైల్ నంబర్ చెప్పండి.',
    askAge: 'ధన్యవాదాలు. రోగి వయస్సు ఎంత?',
    askComplaint: 'సరే. మీకు ఈరోజు ఉన్న ఆరోగ్య సమస్య లేదా లక్షణాలు ఏమిటి?',
    askConsent: 'మీ అపాయింట్‌మెంట్ నిర్ధారించి WhatsApp ద్వారా QR పాస్ మరియు లైవ్ వివరాలు పంపమంటారా? అవును అని చెప్పండి.',
    bookedDone: 'మీ అపాయింట్‌మెంట్ బుక్ అయింది! బుకింగ్ కోడ్ మరియు OTP WhatsApp కు పంపబడింది.',
  },
};

export interface VoiceTurnInput {
  language?: Language;
  transcript?: string;
  sessionState?: Record<string, any>;
  hospitalId?: string;
  doctorId?: string;
  confirmBooking?: boolean;
  autoConfirmOtp?: boolean;
  readingHelp?: 'yes' | 'no';
}

export interface VoiceTurnOutput {
  httpStatus: number;
  body: Record<string, any>;
}

/**
 * Pure reusable conversational voice-booking engine shared across browser Voice Desk,
 * Android APK mobile voice mode, and live PSTN Twilio Programmable Voice TwiML webhooks.
 */
export async function processVoiceBookingTurn(input: VoiceTurnInput): Promise<VoiceTurnOutput> {
  const language: Language = input.language === 'hi' || input.language === 'te' ? input.language : 'en';
  const transcript = String(input.transcript || '').trim();
  const prevState = input.sessionState && typeof input.sessionState === 'object'
    ? input.sessionState
    : {};
  const hospitalId = typeof input.hospitalId === 'string' ? input.hospitalId : prevState.hospitalId;

  const roster = await loadClinicRoster(hospitalId);
  if (!roster) {
    return {
      httpStatus: 404,
      body: { error: { code: 'HOSPITAL_NOT_FOUND', message: 'Clinic not found.' } },
    };
  }

  // Run rule extractor + optional LLM extractor safely (never hangs)
  let extracted: Record<string, any> = {};
  if (transcript) {
    try {
      const ruleRes = await ruleExtractor.extract(transcript, 'reception', language);
      extracted = { ...(ruleRes.data || {}) };
      if (env.LLM_PROVIDER === 'ollama' && !extracted.complaint && transcript.length > 10) {
        const llmRes = await Promise.race([
          llmExtractor.extract(transcript, 'reception', language),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000)),
        ]);
        if (llmRes?.data) extracted = { ...llmRes.data, ...extracted };
      }
    } catch {
      // Fallback to regex slot extraction below
    }
  }

  const phone =
    prevState.phone ||
    extractPhoneFromTranscript(transcript) ||
    (typeof extracted.phone === 'string' ? extractPhoneFromTranscript(extracted.phone) : undefined);

  let patientName: string | undefined = prevState.patientName || extracted.patientName || extracted.name;
  if (!patientName && transcript && !prevState.patientName) {
    const nameMatch = transcript.match(/(?:my name is|i am|name is|this is|naam|mera naam|పేరు)\s+([\p{L}\p{M} ]{2,40})/iu);
    if (nameMatch) {
      patientName = nameMatch[1].replace(/\b(and|age|phone|years|male|female|from)\b.*$/i, '').trim();
    } else if (!phone && !/\d{2}/.test(transcript) && transcript.split(/\s+/).length <= 4 && !hasVerbalConsent(transcript)) {
      patientName = transcript.trim();
    }
  }

  const ageRaw =
    prevState.age ??
    extracted.age ??
    (() => {
      const m = transcript.match(/\b(\d{1,3})\s*(?:years?|yrs?|y|saal|వయస్సు|సంవత్సర)/i) ||
        (!prevState.age && prevState.patientName ? transcript.match(/^\s*(\d{1,3})\s*$/) : null);
      return m ? Number(m[1]) : undefined;
    })();
  const age = typeof ageRaw === 'number' && ageRaw >= 0 && ageRaw <= 120 ? ageRaw : undefined;

  const sex: 'male' | 'female' | 'other' =
    prevState.sex ||
    (/\b(female|woman|girl|lady|mahila|aurat|stree|aada|ఆడ)\b/i.test(transcript)
      ? 'female'
      : /\b(other|non-binary)\b/i.test(transcript)
        ? 'other'
        : 'male');

  let complaint: string | undefined = prevState.complaint || extracted.complaint;
  if (!complaint && transcript && prevState.age !== undefined && prevState.phone && !hasVerbalConsent(transcript)) {
    complaint = transcript;
  } else if (!complaint && transcript) {
    const symptomHit = /(fever|cough|cold|pain|headache|rash|chest|ear|throat|vomit|diarrhea|injury|tooth|checkup|bukhar|khansi|dard|జ్వరం|దగ్గు|నొప్పి)/i.test(transcript);
    if (symptomHit) complaint = transcript;
  }

  const verbalConsent = Boolean(prevState.verbalConsent || input.confirmBooking || hasVerbalConsent(transcript));

  const nextState = {
    hospitalId: roster.hospital.id,
    language,
    patientName,
    phone,
    age,
    sex,
    complaint,
    doctorId: input.doctorId || prevState.doctorId,
    verbalConsent,
  };

  const recommendation = complaint
    ? recommendSpecialist({
        complaint,
        ageYears: age,
        sex,
        availableDepartments: roster.hospital.departments,
      })
    : null;
  const recommendedDoctor = recommendation
    ? pickBestAvailableDoctor(roster.doctors, recommendation.department)
    : roster.doctors[0];

  const copy = VOICE_PROMPTS[language] || VOICE_PROMPTS.en;
  const missing: string[] = [];
  if (!patientName) missing.push('patientName');
  if (!phone) missing.push('phone');
  if (age === undefined) missing.push('age');
  if (!complaint) missing.push('complaint');

  if (missing.length > 0) {
    let prompt = copy.askNamePhone;
    if (missing.includes('patientName') || missing.includes('phone')) {
      prompt = copy.askNamePhone;
    } else if (missing.includes('age')) {
      prompt = copy.askAge;
    } else if (missing.includes('complaint')) {
      prompt = copy.askComplaint;
    }
    return {
      httpStatus: 200,
      body: {
        status: 'COLLECTING',
        missingFields: missing,
        replyText: prompt,
        sessionState: nextState,
        recommendation,
        recommendedDoctor,
      },
    };
  }

  if (!verbalConsent) {
    const docIntro = recommendedDoctor
      ? `Recommended: ${recommendedDoctor.name} (${recommendedDoctor.department}, ~${recommendedDoctor.p50Minutes}m wait). `
      : '';
    return {
      httpStatus: 200,
      body: {
        status: 'AWAITING_CONSENT',
        missingFields: ['verbalConsent'],
        replyText: `${docIntro}${copy.askConsent}`,
        sessionState: nextState,
        recommendation,
        recommendedDoctor,
      },
    };
  }

  // Complete booking automatically when all slots + verbal consent are gathered
  const bookingResult = await createBookingRecord({
    hospitalId: roster.hospital.id,
    bookingSource: 'voice_agent',
    patientName: patientName!,
    age: age!,
    sex,
    phone: phone!,
    preferredLanguage: language,
    complaint: complaint!,
    readingHelp: input.readingHelp === 'yes' ? 'yes' : 'no',
    doctorId: nextState.doctorId || recommendedDoctor?._id,
    department: recommendation?.department,
    slotWindow: 'Next Available (Voice Call)',
    consentMethod: 'verbal',
    notifyConsent: true,
    autoConfirmBooked: Boolean(input.autoConfirmOtp ?? true),
  });

  const docLabel = bookingResult.selectedDoctor
    ? `${bookingResult.selectedDoctor.name} (${bookingResult.selectedDoctor.department}${bookingResult.selectedDoctor.roomNumber ? `, ${bookingResult.selectedDoctor.roomNumber}` : ''})`
    : bookingResult.recommendation.department;

  return {
    httpStatus: 201,
    body: {
      status: 'BOOKED',
      missingFields: [],
      replyText: `${copy.bookedDone} Code: ${bookingResult.appt.bookingCode}. OTP: ${bookingResult.otp}. Doctor: ${docLabel}.`,
      sessionState: { ...nextState, completedBookingCode: bookingResult.appt.bookingCode },
      appointment: serializePublicAppointment(bookingResult.appt, bookingResult.selectedDoctor),
      recommendation: bookingResult.recommendation,
      qrPayload: `/book/status/${bookingResult.appt.bookingCode}`,
      barcodeValue: bookingResult.appt.barcodeValue,
      ...(env.NODE_ENV !== 'production' || !bookingResult.otpDeliveredLive
        ? { demoOtp: bookingResult.otp }
        : {}),
    },
  };
}

export async function handleVoiceBookingTurn(req: Request, res: Response, next: NextFunction) {
  try {
    const language = (['en', 'hi', 'te'].includes(String(req.body?.language))
      ? req.body.language
      : 'en') as Language;
    const result = await processVoiceBookingTurn({
      language,
      transcript: req.body?.transcript,
      sessionState: req.body?.sessionState,
      hospitalId: req.body?.hospitalId,
      doctorId: req.body?.doctorId,
      confirmBooking: Boolean(req.body?.confirmBooking),
      autoConfirmOtp: req.body?.autoConfirmOtp,
      readingHelp: req.body?.readingHelp,
    });
    res.status(result.httpStatus).json(result.body);
  } catch (err) {
    next(err);
  }
}

// ══════════════════════════════════════════════
// Reception / Staff Fast Scan & Check-In Endpoints
// ══════════════════════════════════════════════

export async function staffListAppointments(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const status = typeof req.query.status === 'string' ? req.query.status : 'active';
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));

    const filter: Record<string, any> = { hospitalId };
    if (status === 'active') {
      filter.status = { $in: ['PENDING_CHECKIN', 'BOOKED'] };
    } else if (status !== 'all') {
      filter.status = status;
    }

    if (q) {
      const normalized = normalizeBookingCodeInput(q);
      const hashes = computePhoneBlindHashes(q);
      const orClauses: any[] = [
        { bookingCode: { $regex: normalized, $options: 'i' } },
        { barcodeValue: { $regex: normalized, $options: 'i' } },
      ];
      if (hashes.full10Hash) orClauses.push({ phoneHash: hashes.full10Hash });
      if (hashes.last4Hash) orClauses.push({ phoneLast4Hash: hashes.last4Hash });
      filter.$or = orClauses;
    }

    const [items, total] = await Promise.all([
      Appointment.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('linkedVisitId', 'state shortToken trackerCode medicineCode')
        .lean(),
      Appointment.countDocuments(filter),
    ]);

    const doctorIds = Array.from(
      new Set(items.map((a: any) => a.doctorId?.toString()).filter(Boolean)),
    );
    const doctors = doctorIds.length
      ? await User.find({ _id: { $in: doctorIds }, hospitalId })
          .select('name department roomNumber availabilityStatus')
          .lean()
      : [];
    const docMap = new Map(doctors.map((d: any) => [d._id.toString(), d]));

    res.json({
      items: items.map((a: any) => ({
        id: a._id.toString(),
        bookingCode: a.bookingCode,
        barcodeValue: a.barcodeValue,
        bookingSource: a.bookingSource,
        status: a.status,
        patientName: a.patientName,
        phone: a.phone,
        age: a.age,
        ageMonths: a.ageMonths,
        sex: a.sex,
        preferredLanguage: a.preferredLanguage,
        complaint: a.complaint,
        readingHelp: a.readingHelp,
        department: a.department,
        recommendedDepartment: a.recommendedDepartment,
        doctorId: a.doctorId?.toString(),
        doctor: a.doctorId ? docMap.get(a.doctorId.toString()) : undefined,
        slotDate: a.slotDate,
        slotWindow: a.slotWindow,
        linkedVisit: a.linkedVisitId
          ? {
              visitId: a.linkedVisitId._id?.toString(),
              state: a.linkedVisitId.state,
              shortToken: a.linkedVisitId.shortToken,
              trackerCode: a.linkedVisitId.trackerCode,
            }
          : undefined,
        createdAt: a.createdAt,
        checkedInAt: a.checkedInAt,
        rejectedReason: a.rejectedReason,
      })),
      page,
      limit,
      total,
      hasMore: page * limit < total,
    });
  } catch (err) {
    next(err);
  }
}

export async function staffScanLookup(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const bookingCode = normalizeBookingCodeInput(String(req.params.code || ''));
    const appt = await Appointment.findOne({ hospitalId, bookingCode })
      .populate('linkedVisitId', 'state shortToken trackerCode')
      .lean();
    if (!appt) {
      res.status(404).json({ error: { code: 'BOOKING_NOT_FOUND', message: 'Scanned QR or barcode not found in this hospital.' } });
      return;
    }

    const roster = await loadClinicRoster(hospitalId);
    const recommendation = recommendSpecialist({
      complaint: appt.complaint,
      ageYears: appt.age,
      ageMonths: appt.ageMonths,
      sex: appt.sex,
      availableDepartments: roster?.hospital.departments,
    });

    const hashes = computePhoneBlindHashes(appt.phone);
    const existingPatient = hashes.full10Hash
      ? await Patient.findOne({ hospitalId, phoneHash: hashes.full10Hash })
          .select('name uhid age sex phone preferredLanguage readingHelp allergies')
          .lean()
      : null;

    res.json({
      appointment: {
        id: appt._id.toString(),
        bookingCode: appt.bookingCode,
        barcodeValue: appt.barcodeValue,
        bookingSource: appt.bookingSource,
        status: appt.status,
        patientName: appt.patientName,
        phone: appt.phone,
        age: appt.age,
        ageMonths: appt.ageMonths,
        sex: appt.sex,
        preferredLanguage: appt.preferredLanguage,
        complaint: appt.complaint,
        readingHelp: appt.readingHelp,
        department: appt.department,
        recommendedDepartment: appt.recommendedDepartment,
        doctorId: appt.doctorId?.toString(),
        slotDate: appt.slotDate,
        slotWindow: appt.slotWindow,
        linkedVisit: appt.linkedVisitId,
      },
      existingPatient,
      recommendation,
      doctors: roster?.doctors || [],
    });
  } catch (err) {
    next(err);
  }
}

export async function staffCheckInAppointment(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const id = String(req.params.id || '');
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(404).json({ error: { code: 'BOOKING_NOT_FOUND', message: 'Appointment not found.' } });
      return;
    }

    const parsed = AppointmentCheckInSchema.parse(req.body || {});
    if (parsed.doctorId) {
      const doc = await User.findOne({ _id: parsed.doctorId, hospitalId, role: 'doctor', active: true })
        .select('_id availabilityStatus name')
        .lean();
      if (!doc) {
        res.status(400).json({ error: { code: 'INVALID_DOCTOR', message: 'Assigned doctor does not belong to this hospital.' } });
        return;
      }
      if (doc.availabilityStatus === 'STOPPED') {
        res.status(409).json({
          error: { code: 'DOCTOR_STOPPED', message: `Dr. ${doc.name} has paused consultations. Select another doctor.` },
        });
        return;
      }
    }

    // If staff wants OTP verification enforced at counter when skipOtpByStaff === false
    if (!parsed.skipOtpByStaff) {
      if (!parsed.otp) {
        res.status(400).json({ error: { code: 'OTP_REQUIRED', message: '4-digit OTP is required.' } });
        return;
      }
      const existing = await Appointment.findOne({ _id: id, hospitalId }).select('+otpHash').lean();
      if (!existing) {
        res.status(404).json({ error: { code: 'BOOKING_NOT_FOUND', message: 'Appointment not found.' } });
        return;
      }
      if (!verifyOtpConstantTime(existing.bookingCode, parsed.otp, existing.otpHash)) {
        res.status(401).json({ error: { code: 'INVALID_OTP', message: 'Invalid booking OTP.' } });
        return;
      }
    }

    const mods: Record<string, unknown> = {
      status: 'CHECKED_IN',
      checkedInAt: new Date(),
      checkedInBy: req.user!.userId,
    };
    if (parsed.patientName !== undefined) mods.patientName = parsed.patientName;
    if (parsed.age !== undefined) mods.age = parsed.age;
    if (parsed.ageMonths !== undefined) mods.ageMonths = parsed.ageMonths;
    if (parsed.sex !== undefined) mods.sex = parsed.sex;
    if (parsed.phone !== undefined) mods.phone = parsed.phone;
    if (parsed.preferredLanguage !== undefined) mods.preferredLanguage = parsed.preferredLanguage;
    if (parsed.complaint !== undefined) mods.complaint = parsed.complaint;
    if (parsed.readingHelp !== undefined) mods.readingHelp = parsed.readingHelp;
    if (parsed.doctorId !== undefined) mods.doctorId = parsed.doctorId;

    const checkedIn = await Appointment.findOneAndUpdate(
      { _id: id, hospitalId, status: { $in: ['PENDING_CHECKIN', 'BOOKED'] } },
      { $set: mods },
      { new: true },
    );

    if (!checkedIn) {
      const current = await Appointment.findOne({ _id: id, hospitalId })
        .select('status linkedVisitId')
        .populate('linkedVisitId', 'shortToken trackerCode')
        .lean();
      if (!current) {
        res.status(404).json({ error: { code: 'BOOKING_NOT_FOUND', message: 'Appointment not found.' } });
        return;
      }
      res.status(409).json({
        error: {
          code: 'ALREADY_PROCESSED',
          message: `Appointment is already ${current.status}.`,
          details: { status: current.status, linkedVisit: current.linkedVisitId },
        },
      });
      return;
    }

    const materialized = await materializeVisitFromAppointment({
      appt: checkedIn,
      hospitalId,
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      ip: req.ip || '',
      priorityOverride: parsed.priority,
    });

    res.status(201).json({
      ok: true,
      bookingCode: checkedIn.bookingCode,
      ...materialized,
    });
  } catch (err) {
    next(err);
  }
}

export async function staffRejectAppointment(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const id = String(req.params.id || '');
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(404).json({ error: { code: 'BOOKING_NOT_FOUND', message: 'Appointment not found.' } });
      return;
    }
    const { reason } = AppointmentRejectSchema.parse(req.body || {});

    const updated = await Appointment.findOneAndUpdate(
      { _id: id, hospitalId, status: { $in: ['PENDING_CHECKIN', 'BOOKED'] } },
      { $set: { status: 'CANCELLED', rejectedReason: reason } },
      { new: true },
    );

    if (!updated) {
      const exists = await Appointment.findOne({ _id: id, hospitalId }).select('status').lean();
      if (!exists) {
        res.status(404).json({ error: { code: 'BOOKING_NOT_FOUND', message: 'Appointment not found.' } });
        return;
      }
      res.status(409).json({ error: { code: 'ALREADY_PROCESSED', message: `Cannot reject ${exists.status} booking.` } });
      return;
    }

    await enqueueTurnNotification({
      hospitalId,
      idempotencyKey: `${updated._id.toString()}:BOOKING_CANCELLED`,
      eventType: 'BOOKING_REJECTED',
      preferredChannel: 'whatsapp',
      recipientPhone: updated.phone,
      recipientLabel: `${formatNameInitials(updated.patientName)} (Booking ${updated.bookingCode})`,
      consentGranted: updated.notifyConsent !== false,
      language: updated.preferredLanguage,
      message: `Booking ${updated.bookingCode} was cancelled at Reception: ${reason}.`,
      templateId: 'WA_BOOKING_CANCELLED',
      metadata: { bookingCode: updated.bookingCode, reason },
    });

    await writeAudit({
      actorId: req.user!.userId,
      role: req.user!.role as any,
      action: 'TRANSITION',
      entityType: 'Appointment',
      entityId: updated._id.toString(),
      before: { status: 'BOOKED' },
      after: { status: 'CANCELLED', reason },
      ip: req.ip || '',
      hospitalId,
    });

    res.json({ ok: true, id: updated._id.toString(), status: updated.status, rejectedReason: reason });
  } catch (err) {
    next(err);
  }
}

const PublicVoiceTranscribeSchema = z.object({
  audioBase64: z.string().min(16).max(6_000_000),
  mimeType: z.string().default('audio/webm'),
  language: z.enum(LANGUAGES).default('en'),
});

export async function transcribePublicVoiceAudio(req: Request, res: Response, next: NextFunction) {
  try {
    const { audioBase64, mimeType, language } = PublicVoiceTranscribeSchema.parse(req.body || {});
    const result = await transcribeServerAudio({ audioBase64, mimeType, language });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

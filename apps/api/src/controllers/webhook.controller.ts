// ══════════════════════════════════════════════
// Signed Webhook Receivers (Payment PSP & Messaging Status)
// Verifies raw body HMAC-SHA256 using timingSafeEqual.
// ══════════════════════════════════════════════

import type { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { handleVoiceBookingTurn, processVoiceBookingTurn } from './booking.controller.js';
import { z } from 'zod';
import {
  buildDoseSchedule,
  MEAL_GUIDANCE_TEMPLATES,
  SHORT_CODE_REGEX,
  type BagSlot,
  type Language,
} from '@vaidyavani/shared';
import { env } from '../config/env.js';
import { smsAdapter, verifyHmacSignature, verifyTwilioSignature } from '../services/adapters.js';
import { buildPublicUrl } from '../services/short-code.js';
import { buildTestSampleWhatsAppCardSvg, renderSvgToPng } from '../services/png-card-renderer.js';
import { createError } from '../middleware/error-handler.js';
import { Bill } from '../models/Bill.js';
import { Visit } from '../models/Visit.js';
import { Patient } from '../models/Patient.js';
import { Hospital } from '../models/Hospital.js';
import { Consultation } from '../models/Consultation.js';
import { Dispense } from '../models/Dispense.js';
import { Drug } from '../models/Drug.js';
import { DoseReminder } from '../models/DoseReminder.js';
import { User } from '../models/User.js';
import { Notification } from '../models/Notification.js';
import { NotificationOutbox } from '../models/NotificationOutbox.js';
import { getPublicTrackerData, rejoinByTrackerCode } from '../services/eta-tracker.js';
import { normalizeCrockfordCode } from '../services/short-code.js';
import { computePhoneBlindHashes } from '../services/pii-crypto.js';
import { writeAudit } from '../services/audit.js';
import { transitionVisit } from '../services/state-machine.js';
import { emitQueueUpdate } from '../sockets/index.js';
import { resolveHospitalFeatures } from '../utils/hospital-features.js';

const InboundMessageSchema = z.object({
  from: z.string().trim().min(5).max(30),
  text: z.string().trim().min(1).max(200),
  hospitalId: z.string().optional(),
});

const IvrMissedCallSchema = z.object({
  from: z.string().trim().min(5).max(30).optional(),
  trackerCode: z.string().trim().max(20).optional(),
  medicineCode: z.string().trim().max(20).optional(),
  mode: z.enum(['auto', 'queue', 'medicine']).optional(),
  language: z.enum(['en', 'hi', 'te']).optional(),
  hospitalId: z.string().optional(),
});

function last10Digits(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildEncryptedPhoneFilter(from: string, hospitalId?: string): Record<string, any> | null {
  const digits = last10Digits(from);
  if (digits.length < 4) return null;
  const hashes = computePhoneBlindHashes(digits);
  const orClauses: Record<string, unknown>[] = [];
  if (hashes.full10Hash) {
    orClauses.push({ phoneHash: hashes.full10Hash }, { caregiverPhoneHash: hashes.full10Hash });
  }
  if (hashes.last4Hash && digits.length === 4) {
    orClauses.push({ phoneLast4Hash: hashes.last4Hash }, { caregiverPhoneLast4Hash: hashes.last4Hash });
  }
  if (digits.length >= 6) {
    const phoneRegex = new RegExp(`${escapeRegex(digits)}$`);
    orClauses.push({ phone: phoneRegex }, { 'caregiver.phone': phoneRegex });
  }
  if (orClauses.length === 0) return null;
  const filter: Record<string, any> = { $or: orClauses };
  if (hospitalId) filter.hospitalId = hospitalId;
  return filter;
}

const recentWebhookReplayCache = new Map<string, number>();

function assertSignedWebhookWithReplayGuard(
  req: Request,
  signature: string | undefined,
  secret: string,
  errorMsg: string,
  channelKey: string,
): void {
  const verified = verifyHmacSignature({
    payload: getRawBodyPayload(req),
    signature,
    secret,
  });
  if (!verified) {
    throw createError(401, 'INVALID_SIGNATURE', errorMsg);
  }

  const rawTs =
    (req.headers['x-webhook-timestamp'] as string | undefined) ||
    (req.headers['x-timestamp'] as string | undefined) ||
    (typeof req.body?.timestamp === 'string' || typeof req.body?.timestamp === 'number'
      ? String(req.body.timestamp)
      : undefined);

  if (!rawTs) {
    if (env.REQUIRE_WEBHOOK_TIMESTAMP === 'true') {
      throw createError(401, 'MISSING_TIMESTAMP', 'Webhook timestamp header is required.');
    }
    return;
  }

  const nowMs = Date.now();
  const windowMs = (env.WEBHOOK_REPLAY_WINDOW_SEC || 300) * 1000;
  let tsMs = Number(rawTs);
  if (!Number.isNaN(tsMs)) {
    if (tsMs < 1e12) tsMs *= 1000;
  } else {
    tsMs = Date.parse(rawTs);
  }

  if (Number.isNaN(tsMs) || Math.abs(nowMs - tsMs) > windowMs) {
    throw createError(401, 'REPLAY_WINDOW_EXCEEDED', `Webhook timestamp outside ±${env.WEBHOOK_REPLAY_WINDOW_SEC}s replay window.`);
  }

  if (recentWebhookReplayCache.size > 500) {
    for (const [k, exp] of recentWebhookReplayCache.entries()) {
      if (exp <= nowMs) recentWebhookReplayCache.delete(k);
    }
  }

  const replayKey = `${channelKey}:${signature}:${rawTs}`;
  const prevExp = recentWebhookReplayCache.get(replayKey);
  if (prevExp && prevExp > nowMs) {
    throw createError(401, 'REPLAY_DETECTED', 'Duplicate signed webhook replay rejected.');
  }
  recentWebhookReplayCache.set(replayKey, nowMs + windowMs);
}

function formatClockIst(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export async function processInboundMessage(input: {
  from: string;
  text: string;
  hospitalId?: string;
}): Promise<{
  action: 'OPT_OUT' | 'TRACK' | 'REJOIN' | 'HELP';
  matched: boolean;
  replyText: string;
  trackerCode?: string;
  optedOutPatients?: number;
}> {
  const digits = last10Digits(input.from);
  const normalizedText = input.text.trim();
  const upper = normalizedText.toUpperCase();

  // 1. STOP / UNSUBSCRIBE opt-out
  if (upper === 'STOP' || upper === 'UNSUBSCRIBE' || upper === 'STOP ALERTS') {
    const patientFilter = buildEncryptedPhoneFilter(input.from, input.hospitalId);
    if (!patientFilter || last10Digits(input.from).length < 6) {
      return { action: 'OPT_OUT', matched: false, optedOutPatients: 0, replyText: 'Valid phone number required to opt out.' };
    }

    const matchingPatients = await Patient.find(patientFilter).select('_id hospitalId').lean();
    const patientIds = matchingPatients.map((p) => p._id);
    if (patientIds.length > 0) {
      await Patient.updateMany(
        { _id: { $in: patientIds } },
        {
          $set: {
            'consents.notifications.granted': false,
            'consents.reminders.granted': false,
            'consents.updatedAt': new Date(),
          },
        },
      );
      await NotificationOutbox.updateMany(
        { patientId: { $in: patientIds }, status: 'pending' },
        { $set: { status: 'skipped', lastError: 'Patient opted out via inbound STOP SMS' } },
      );
    }

    return {
      action: 'OPT_OUT',
      matched: patientIds.length > 0,
      optedOutPatients: patientIds.length,
      replyText: 'You have been unsubscribed from automatic queue updates. Send TRACK <CODE> anytime to check manually.',
    };
  }

  // 2. TRACK <CODE> or bare 8-char Crockford code
  const trackMatch = upper.match(/^(?:TRACK\s+)?([0-9A-HJKMNP-TV-Z-]{8,12})$/i);
  const candidateCode = trackMatch ? normalizeCrockfordCode(trackMatch[1]) : '';
  if (candidateCode && SHORT_CODE_REGEX.test(candidateCode)) {
    try {
      const tracker = await getPublicTrackerData(candidateCode);
      const start = formatClockIst(tracker.windowStartIso);
      const end = formatClockIst(tracker.windowEndIso);
      return {
        action: 'TRACK',
        matched: true,
        trackerCode: tracker.trackerCode,
        replyText: `${tracker.hospitalName}: ${tracker.shortToken} (${tracker.state}). Ahead: ${tracker.positionAhead}. Window: ${start}-${end}. Cabin: ${tracker.roomNumber || 'OPD'}.`,
      };
    } catch {
      return {
        action: 'TRACK',
        matched: false,
        trackerCode: candidateCode,
        replyText: `Tracker code ${candidateCode} was not found or has expired.`,
      };
    }
  }

  // 3. Reply "1" / "HERE" / "BACK" to rejoin after stepping out
  if (upper === '1' || upper === 'HERE' || upper === 'BACK') {
    const patientFilter = buildEncryptedPhoneFilter(input.from, input.hospitalId);
    if (patientFilter && last10Digits(input.from).length >= 6) {
      const patients = await Patient.find(patientFilter).select('_id phone caregiver').lean();
      const pids = patients.map((p) => p._id);

      const steppedVisit = pids.length > 0
        ? await Visit.findOne({
            patientId: { $in: pids },
            state: { $in: ['REGISTERED', 'TRIAGED'] },
            'steppedOut.active': true,
          }).sort({ createdAt: -1 }).lean()
        : null;

      if (steppedVisit?.trackerCode) {
        const tracker = await rejoinByTrackerCode(steppedVisit.trackerCode);
        return {
          action: 'REJOIN',
          matched: true,
          trackerCode: steppedVisit.trackerCode,
          replyText: `Welcome back! ${tracker.shortToken} is active again in queue (${tracker.positionAhead} ahead).`,
        };
      }

      // Phase 3: If patient/caregiver is not stepped out in queue, treat "1" as dose reminder acknowledgement
      if (pids.length > 0 && upper === '1') {
        const phoneSuffixRe = new RegExp(`${escapeRegex(last10Digits(input.from))}$`);
        const patientIsCaregiver = patients.some(
          (p: any) => !String(p.phone || '').match(phoneSuffixRe) && String(p.caregiver?.phone || '').match(phoneSuffixRe),
        );
        const dueReminder = await DoseReminder.findOne({
          patientId: { $in: pids },
          status: { $in: ['sent', 'escalated', 'pending'] },
        }).sort({ scheduledAt: -1 });
        if (dueReminder) {
          dueReminder.status = 'acknowledged';
          dueReminder.ackedAt = new Date();
          dueReminder.ackedBy = patientIsCaregiver ? 'caregiver' : 'patient';
          await dueReminder.save();
          return {
            action: 'REJOIN',
            matched: true,
            replyText: `Dose recorded (${dueReminder.slot} slot). Thank you — your clinic care team will see this updated.`,
          };
        }
      }
    }
    return {
      action: 'REJOIN',
      matched: false,
      replyText: 'No stepped-out queue token found for this number. Reply TRACK <CODE> to check your live turn.',
    };
  }

  return {
    action: 'HELP',
    matched: false,
    replyText: 'Reply TRACK <CODE> for live turn, 1 if you are back after stepping out, or STOP to pause alerts.',
  };
}

const SLOT_SPOKEN_LABELS: Record<BagSlot, Record<Language, string>> = {
  morning: { en: 'Morning', hi: 'सुबह', te: 'ఉదయం' },
  afternoon: { en: 'Afternoon', hi: 'दोपहर', te: 'మధ్యాహ్నం' },
  night: { en: 'Night', hi: 'रात', te: 'రాత్రి' },
  sos: { en: 'Only when needed', hi: 'ज़्यादा ज़रूरत होने पर', te: 'అవసరమైనప్పుడు మాత్రమే' },
};

async function buildIvrMedicationRecovery(visit: any, lang: Language) {
  const [hospital, consultation, latestDispense] = await Promise.all([
    Hospital.findById(visit.hospitalId).select('name settings.timezone settings.features').lean(),
    Consultation.findOne({ visitId: visit._id }).lean(),
    Dispense.findOne({ visitId: visit._id }).sort({ createdAt: -1 }).lean(),
  ]);
  if (!resolveHospitalFeatures(hospital?.settings).ivrReminders) {
    return {
      matched: false,
      language: lang,
      speechScript: 'Automated voice reminders are currently paused by this clinic.',
      dtmfOptions: 'Press 1 to speak with front desk',
    };
  }
  const meds = consultation?.medications || [];
  if (meds.length === 0) return null;

  const drugs = await Drug.find({ hospitalId: visit.hospitalId, code: { $in: meds.map((m) => m.drugCode) } }).lean();
  const drugByCode = new Map(drugs.map((d) => [d.code, d]));
  const drugAppearanceByCode: Record<string, any> = {};
  for (const d of drugs) {
    const alloc = latestDispense?.batchAllocations?.find((a: any) => a.drugCode === d.code && a.appearance);
    if (alloc?.appearance) drugAppearanceByCode[d.code] = alloc.appearance;
  }

  const plan = buildDoseSchedule(
    meds.map((m) => {
      const d = drugByCode.get(m.drugCode);
      return {
        drugCode: m.drugCode,
        name: m.name,
        doseMg: m.doseMg,
        dosageForm: (m.dosageForm || d?.dosageForm) as any,
        strengthLabel: m.strengthLabel || d?.strengthLabel,
        quantityPerDose: m.quantityPerDose,
        unit: (m.unit || d?.unit) as any,
        packSize: d?.packSize ?? 1,
        foodRelation: m.foodRelation as any,
        frequency: m.frequency,
        days: m.days,
        instructions: m.instructions,
        minimumGapHours: m.minimumGapHours,
        appearance: drugAppearanceByCode[m.drugCode],
      };
    }),
    {
      language: lang,
      timezone: (hospital as any)?.settings?.timezone,
    },
    latestDispense?.dispensedAt || consultation?.approvedAt || visit.createdAt || new Date(),
  );

  const lines = plan.items.map((item) => {
    const slotText = item.activeSlots.map((s) => SLOT_SPOKEN_LABELS[s][lang]).join(', ');
    const foodText = MEAL_GUIDANCE_TEMPLATES[item.foodRelation][lang];
    return `${item.name}: ${item.quantityPerDose} ${item.unit} (${slotText}; ${foodText})`;
  });

  const hospitalName = hospital?.name || 'VaidyaVani Hospital';
  const medCode = visit.medicineCode || '';
  const headers: Record<Language, string> = {
    en: `Namaste from ${hospitalName}. Your active medicines are: ${lines.join(' | ')}.${medCode ? ` Open /m/${medCode} with your 4-digit PIN for pictures.` : ''}`,
    hi: `${hospitalName} से नमस्ते। आपकी सक्रिय दवाइयाँ हैं: ${lines.join(' | ')}।${medCode ? ` तस्वीरों के लिए /m/${medCode} पर 4 अंकों का पिन डालें।` : ''}`,
    te: `${hospitalName} నుండి నమస్కారం. మీ ప్రస్తుత మందులు: ${lines.join(' | ')}.${medCode ? ` చిత్రాల కోసం /m/${medCode} లో 4 అంకెల పిన్ నమోదు చేయండి.` : ''}`,
  };

  await writeAudit({
    actorId: visit.patientId.toString(),
    role: 'receptionist',
    action: 'EXPORT',
    entityType: 'Visit',
    entityId: visit._id.toString(),
    reason: 'IVR_MED_RECOVERY',
    after: { language: lang, medicineCount: plan.items.length, medicineCode: medCode || null },
    hospitalId: visit.hospitalId.toString(),
  });

  return {
    matched: true,
    mode: 'medicine' as const,
    language: lang,
    medicineCode: medCode || undefined,
    speechScript: headers[lang],
    medicationItems: plan.items.map((item) => ({
      drugCode: item.drugCode,
      name: item.name,
      quantityLabel: `${item.quantityPerDose} ${item.unit}`,
      slots: item.activeSlots,
      foodRelation: item.foodRelation,
    })),
    dtmfOptions: 'Press 1 after taking your medicine dose, or press 9 to hear again',
  };
}

export async function processIvrMissedCall(input: {
  from?: string;
  trackerCode?: string;
  medicineCode?: string;
  mode?: 'auto' | 'queue' | 'medicine';
  language?: Language;
  hospitalId?: string;
}): Promise<{
  matched: boolean;
  mode?: 'queue' | 'medicine';
  language: Language;
  speechScript: string;
  trackerCode?: string;
  medicineCode?: string;
  medicationItems?: Array<{ drugCode: string; name: string; quantityLabel: string; slots: BagSlot[]; foodRelation: string }>;
  dtmfOptions: string;
}> {
  let resolvedCode = input.trackerCode ? normalizeCrockfordCode(input.trackerCode) : '';
  const resolvedMedCode = input.medicineCode ? normalizeCrockfordCode(input.medicineCode) : '';
  let detectedLang: Language = input.language || 'en';
  let candidatePatientIds: any[] = [];

  if (input.hospitalId) {
    const scopeHosp = await Hospital.findById(input.hospitalId).select('settings.features').lean();
    if (scopeHosp && !resolveHospitalFeatures(scopeHosp.settings).ivrReminders) {
      return {
        matched: false,
        language: detectedLang,
        speechScript: 'Automated voice reminders are currently paused by this clinic.',
        dtmfOptions: 'Press 1 to speak with front desk',
      };
    }
  }

  if (input.from) {
    const pFilter = buildEncryptedPhoneFilter(input.from, input.hospitalId);
    if (pFilter && last10Digits(input.from).length >= 6) {
      const patients = await Patient.find(pFilter).select('_id preferredLanguage').lean();
      if (patients.length > 0) {
        candidatePatientIds = patients.map((p) => p._id);
        if (!input.language && patients[0].preferredLanguage) {
          detectedLang = patients[0].preferredLanguage as Language;
        }
        if (!resolvedCode && input.mode !== 'medicine' && !resolvedMedCode) {
          const activeQueueVisit = await Visit.findOne({
            patientId: { $in: candidatePatientIds },
            state: { $in: ['REGISTERED', 'TRIAGED', 'WITH_DOCTOR', 'LAB_PENDING', 'DOCTOR_REVIEW'] },
            trackerCode: { $exists: true, $ne: '' },
          }).sort({ createdAt: -1 }).lean();
          if (activeQueueVisit?.trackerCode) {
            resolvedCode = activeQueueVisit.trackerCode;
          }
        }
      }
    }
  }

  // Lost-envelope medicine recovery path: explicit medicineCode, mode==='medicine', OR caller post-doctor/completed with meds
  if (resolvedMedCode || input.mode === 'medicine' || (!resolvedCode && candidatePatientIds.length > 0)) {
    let medVisit: any = null;
    if (resolvedMedCode && SHORT_CODE_REGEX.test(resolvedMedCode)) {
      medVisit = await Visit.findOne({ medicineCode: resolvedMedCode }).lean();
    } else if (candidatePatientIds.length > 0) {
      medVisit = await Visit.findOne({
        patientId: { $in: candidatePatientIds },
        state: { $in: ['BILLING', 'COMPLETED'] },
        createdAt: { $gte: new Date(Date.now() - 30 * 86400_000) },
      }).sort({ createdAt: -1 }).lean();
    }
    if (medVisit) {
      const recovery = await buildIvrMedicationRecovery(medVisit, detectedLang);
      if (recovery) return recovery;
    }
  }

  if (!resolvedCode && candidatePatientIds.length > 0) {
    const activeVisit = await Visit.findOne({
      patientId: { $in: candidatePatientIds },
      state: { $in: ['PHARMACY', 'BILLING'] },
      trackerCode: { $exists: true, $ne: '' },
    }).sort({ createdAt: -1 }).lean();
    if (activeVisit?.trackerCode) {
      resolvedCode = activeVisit.trackerCode;
    }
  }

  if (!resolvedCode || !SHORT_CODE_REGEX.test(resolvedCode)) {
    const noMatchScript: Record<Language, string> = {
      en: 'Thank you for calling the Turn Tracker line. No active clinic token was matched to this caller. Please check your printed slip or speak to the help desk.',
      hi: 'टर्न ट्रैकर सेवा में कॉल करने के लिए धन्यवाद। इस नंबर से कोई सक्रिय टोकन नहीं मिला। कृपया पर्ची देखें या रिसेप्शन से सहायता लें।',
      te: 'టర్న్ ట్రాకర్ సేవకు కాల్ చేసినందుకు ధన్యవాదాలు. ఈ నంబర్‌కు యాక్టివ్ టోకెన్ కనుగొనబడలేదు. దయచేసి మీ రసీదు చూడండి లేదా రిసెప్షన్‌ను సంప్రదించండి.',
    };
    return {
      matched: false,
      language: detectedLang,
      speechScript: noMatchScript[detectedLang],
      dtmfOptions: 'Press 1 to speak with front desk',
    };
  }

  try {
    const trackerVisit = await Visit.findOne({ trackerCode: resolvedCode }).select('hospitalId').lean();
    if (trackerVisit) {
      const th = await Hospital.findById(trackerVisit.hospitalId).select('settings.features').lean();
      if (!resolveHospitalFeatures(th?.settings).ivrReminders) {
        return {
          matched: false,
          language: detectedLang,
          speechScript: 'Automated voice reminders are currently paused by this clinic.',
          dtmfOptions: 'Press 1 to speak with front desk',
        };
      }
    }
    const t = await getPublicTrackerData(resolvedCode);
    const start = formatClockIst(t.windowStartIso);
    const end = formatClockIst(t.windowEndIso);
    const cabin = t.roomNumber || 'OPD Cabin';
    const scripts: Record<Language, string> = {
      en: `Namaste from ${t.hospitalName}. Your token is ${t.shortToken} for ${cabin}. Patients ahead of you: ${t.positionAhead}. Expected turn between ${start} and ${end}.`,
      hi: `${t.hospitalName} से नमस्ते। आपका टोकन ${t.shortToken}, कक्ष ${cabin} के लिए है। आपसे पहले ${t.positionAhead} मरीज़ हैं। संभावित समय ${start} से ${end} के बीच है।`,
      te: `${t.hospitalName} నుండి నమస్కారం. మీ టోకెన్ ${t.shortToken}, గది ${cabin} కోసం. మీ ముందు ${t.positionAhead} మంది ఉన్నారు. అంచనా సమయం ${start} నుండి ${end} మధ్యలో.`,
    };
    return {
      matched: true,
      language: detectedLang,
      speechScript: scripts[detectedLang],
      trackerCode: t.trackerCode,
      dtmfOptions: 'Press 1 when you are back in the waiting room, or press 9 to repeat',
    };
  } catch (err: any) {
    return {
      matched: false,
      language: detectedLang,
      speechScript: err?.code === 'FEATURE_DISABLED'
        ? 'Turn Tracker service is currently disabled by the clinic.'
        : 'Your visit token has expired or already completed. Please contact reception for assistance.',
      trackerCode: resolvedCode,
      dtmfOptions: 'Press 1 to speak with front desk',
    };
  }
}

const PaymentWebhookSchema = z.object({
  event: z.enum(['payment.captured', 'payment.paid', 'payment.failed']),
  billId: z.string().min(1),
  paymentId: z.string().min(1),
  paymentMethod: z.enum(['upi', 'card', 'cash']).default('upi'),
  amount: z.number().nonnegative().optional(),
});

const MessagingWebhookSchema = z.object({
  messageId: z.string().min(1),
  status: z.enum(['sent', 'delivered', 'read', 'failed']),
  channel: z.enum(['sms', 'whatsapp']).default('whatsapp'),
  to: z.string().optional(),
  visitId: z.string().optional(),
  hospitalId: z.string().optional(),
});

function getRawBodyPayload(req: Request): Buffer | string {
  const raw = (req as any).rawBody as Buffer | undefined;
  return raw ?? JSON.stringify(req.body || {});
}

export async function handlePaymentWebhook(req: Request, res: Response, next: NextFunction) {
  try {
    const signature =
      (req.headers['x-payment-signature'] as string | undefined) ||
      (req.headers['x-razorpay-signature'] as string | undefined);

    assertSignedWebhookWithReplayGuard(
      req,
      signature,
      env.PAYMENT_WEBHOOK_SECRET,
      'Missing or invalid webhook HMAC-SHA256 signature.',
      'payments',
    );

    const data = PaymentWebhookSchema.parse(req.body);
    const bill = await Bill.findById(data.billId);
    if (!bill) {
      throw createError(404, 'NOT_FOUND', 'Referenced bill does not exist.');
    }

    if (data.event === 'payment.failed') {
      await Notification.create({
        targetRole: 'billing',
        type: 'warning',
        message: `PSP reported failed payment (${data.paymentId}) for bill ${bill._id.toString().slice(-6)}.`,
        entityType: 'Bill',
        entityId: bill._id,
        hospitalId: bill.hospitalId,
      });
      res.json({ ok: true, recorded: 'payment.failed', billId: bill._id });
      return;
    }

    // Idempotent check for duplicate webhook delivery
    if (bill.status === 'PAID') {
      res.json({ ok: true, idempotent: true, billId: bill._id, externalPaymentId: bill.externalPaymentId });
      return;
    }

    if (data.amount !== undefined && data.amount < bill.total) {
      throw createError(400, 'UNDERPAYMENT', `Webhook payment amount ₹${data.amount} is less than bill total ₹${bill.total}.`);
    }

    const hospitalId = bill.hospitalId.toString();
    const billingOrAdmin = await User.findOne({
      hospitalId,
      role: { $in: ['billing', 'admin'] },
      active: true,
    })
      .select('_id role')
      .lean();

    const actorId = billingOrAdmin?._id?.toString() || bill._id.toString();
    const actorRole = (billingOrAdmin?.role as any) || 'admin';

    bill.status = 'PAID';
    bill.paymentMethod = data.paymentMethod;
    bill.paidAt = new Date();
    bill.externalPaymentId = data.paymentId;
    bill.webhookVerifiedAt = new Date();
    bill.version += 1;
    await bill.save();

    const visit = await Visit.findOne({ _id: bill.visitId, hospitalId });
    if (visit && visit.state === 'BILLING') {
      await transitionVisit({
        visitId: visit._id.toString(),
        targetState: 'COMPLETED',
        actorId,
        actorRole,
        hospitalId,
        version: visit.version,
        ip: (req.ip || '') as string,
      });
      const patient = await Patient.findById(visit.patientId).select('name').lean();
      emitQueueUpdate(hospitalId, {
        visitId: visit._id.toString(),
        patientId: visit.patientId.toString(),
        patientName: patient?.name || '',
        fromState: 'BILLING',
        toState: 'COMPLETED',
        priority: visit.priority as any,
        hospitalId,
        timestamp: new Date().toISOString(),
      });
    }

    await writeAudit({
      actorId,
      role: actorRole,
      action: 'UPDATE',
      entityType: 'Bill',
      entityId: bill._id.toString(),
      before: { status: 'PENDING' },
      after: { status: 'PAID', paymentMethod: data.paymentMethod, externalPaymentId: data.paymentId },
      reason: 'Payment settled via verified HMAC-SHA256 webhook',
      ip: (req.ip || '') as string,
      hospitalId,
    });

    res.json({ ok: true, idempotent: false, billId: bill._id, status: bill.status, externalPaymentId: bill.externalPaymentId });
  } catch (err) {
    next(err);
  }
}

export async function handleMessagingWebhook(req: Request, res: Response, next: NextFunction) {
  try {
    const signature = (req.headers['x-messaging-signature'] as string | undefined) || (req.headers['x-hub-signature-256'] as string | undefined);
    assertSignedWebhookWithReplayGuard(
      req,
      signature,
      env.MESSAGING_WEBHOOK_SECRET || env.PAYMENT_WEBHOOK_SECRET,
      'Missing or invalid messaging webhook HMAC-SHA256 signature.',
      'messaging',
    );

    const data = MessagingWebhookSchema.parse(req.body);
    await NotificationOutbox.updateOne(
      { externalMessageId: data.messageId },
      { $set: { status: data.status === 'delivered' || data.status === 'read' ? 'delivered' : data.status === 'failed' ? 'failed' : 'sent' } },
    );

    if (data.hospitalId && data.status === 'failed') {
      await Notification.create({
        targetRole: 'receptionist',
        type: 'warning',
        message: `${data.channel.toUpperCase()} delivery failed for ${data.to || data.messageId}.`,
        entityType: 'Visit',
        hospitalId: data.hospitalId,
      });
    }

    res.json({ ok: true, messageId: data.messageId, status: data.status });
  } catch (err) {
    next(err);
  }
}

export async function handleInboundMessaging(req: Request, res: Response, next: NextFunction) {
  try {
    const signature = (req.headers['x-messaging-signature'] as string | undefined) || (req.headers['x-hub-signature-256'] as string | undefined);
    assertSignedWebhookWithReplayGuard(
      req,
      signature,
      env.MESSAGING_WEBHOOK_SECRET || env.PAYMENT_WEBHOOK_SECRET,
      'Missing or invalid messaging webhook HMAC-SHA256 signature.',
      'inbound',
    );
    const parsed = InboundMessageSchema.parse(req.body);
    const result = await processInboundMessage(parsed);
    res.json({ ok: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function handleIvrMissedCall(req: Request, res: Response, next: NextFunction) {
  try {
    const signature = (req.headers['x-messaging-signature'] as string | undefined) || (req.headers['x-hub-signature-256'] as string | undefined);
    assertSignedWebhookWithReplayGuard(
      req,
      signature,
      env.MESSAGING_WEBHOOK_SECRET || env.PAYMENT_WEBHOOK_SECRET,
      'Missing or invalid messaging webhook HMAC-SHA256 signature.',
      'ivr',
    );
    const parsed = IvrMissedCallSchema.parse(req.body);
    const result = await processIvrMissedCall(parsed);
    res.json({ ok: true, ...result });
  } catch (err) {
    next(err);
  }
}

export async function handleVoiceAgentWebhook(req: Request, res: Response, next: NextFunction) {
  try {
    const signature = (req.headers['x-messaging-signature'] as string | undefined) || (req.headers['x-hub-signature-256'] as string | undefined);
    assertSignedWebhookWithReplayGuard(
      req,
      signature,
      env.MESSAGING_WEBHOOK_SECRET || env.PAYMENT_WEBHOOK_SECRET,
      'Missing or invalid voice-agent webhook HMAC-SHA256 signature.',
      'voice-agent',
    );
    await handleVoiceBookingTurn(req, res, next);
  } catch (err) {
    next(err);
  }
}

// ══════════════════════════════════════════════
// Real Telephony (Twilio Programmable Voice TwiML) &
// Real Inbound WhatsApp Cloud Webhooks (Meta & Twilio)
// ══════════════════════════════════════════════

interface TwilioCallSession {
  stage: 'LANGUAGE_CHOICE' | 'BOOKING';
  language: Language;
  hospitalId?: string;
  bookingState: Record<string, any>;
  lastStatus?: string;
  expiresAt: number;
}

const twilioCallSessions = new Map<string, TwilioCallSession>();
const TWILIO_SESSION_TTL_MS = 30 * 60 * 1000;

function getTwilioCallSession(callSid: string): TwilioCallSession | undefined {
  const now = Date.now();
  const entry = twilioCallSessions.get(callSid);
  if (!entry) return undefined;
  if (entry.expiresAt < now) {
    twilioCallSessions.delete(callSid);
    return undefined;
  }
  return entry;
}

function setTwilioCallSession(callSid: string, session: Omit<TwilioCallSession, 'expiresAt'>): void {
  const now = Date.now();
  if (twilioCallSessions.size >= 1000) {
    for (const [k, v] of twilioCallSessions.entries()) {
      if (v.expiresAt < now) twilioCallSessions.delete(k);
    }
    if (twilioCallSessions.size >= 1000) {
      const oldest = twilioCallSessions.keys().next().value;
      if (oldest) twilioCallSessions.delete(oldest);
    }
  }
  twilioCallSessions.set(callSid, {
    ...session,
    expiresAt: now + TWILIO_SESSION_TTL_MS,
  });
}

function escapeXmlText(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toTwilioLocale(lang: Language): 'en-IN' | 'hi-IN' | 'te-IN' {
  if (lang === 'hi') return 'hi-IN';
  if (lang === 'te') return 'te-IN';
  return 'en-IN';
}

function buildTwilioCandidateUrls(req: Request): string[] {
  const host = req.get('host') || '';
  const forwardedHost = (req.get('x-forwarded-host') || '').split(',')[0].trim();
  const urls: string[] = [];
  for (const h of [forwardedHost, host].filter(Boolean)) {
    urls.push(`https://${h}${req.originalUrl}`);
    urls.push(`http://${h}${req.originalUrl}`);
    urls.push(`${req.protocol}://${h}${req.originalUrl}`);
  }
  urls.push(buildPublicUrl(req.originalUrl, req));
  return Array.from(new Set(urls));
}

function assertTwilioRequestSignature(req: Request): void {
  const authToken = Object.prototype.hasOwnProperty.call(process.env, 'TWILIO_AUTH_TOKEN')
    ? process.env.TWILIO_AUTH_TOKEN
    : env.TWILIO_AUTH_TOKEN;
  const effectiveNodeEnv = process.env.NODE_ENV || env.NODE_ENV;
  if (!authToken) {
    if (effectiveNodeEnv === 'production') {
      throw createError(401, 'TWILIO_AUTH_MISSING', 'TWILIO_AUTH_TOKEN is required in production.');
    }
    return;
  }
  const sig = req.headers['x-twilio-signature'] as string | undefined;
  if (effectiveNodeEnv === 'test' && !sig && process.env.FORCE_TWILIO_SIG_TEST !== 'true') {
    return;
  }
  const ok = verifyTwilioSignature({
    candidateUrls: buildTwilioCandidateUrls(req),
    body: (req.body || {}) as Record<string, unknown>,
    signature: sig,
    authToken,
  });
  if (!ok) {
    throw createError(401, 'INVALID_TWILIO_SIGNATURE', 'Missing or invalid X-Twilio-Signature.');
  }
}

function resolveTwilioPeerPhone(req: Request): string | undefined {
  const direction = String(req.body?.Direction || req.query?.direction || '').toLowerCase();
  const isOutbound = direction.startsWith('outbound');
  const raw = isOutbound ? String(req.body?.To || '') : String(req.body?.From || '');
  const d = last10Digits(raw);
  return d.length >= 10 ? d : undefined;
}

function sendTwiMl(res: Response, innerXml: string): void {
  res.setHeader('Content-Type', 'text/xml; charset=utf-8');
  res.status(200).send(`<?xml version="1.0" encoding="UTF-8"?>\n<Response>${innerXml}</Response>`);
}

function buildTwilioGatherActionPath(hospitalId?: string, language?: Language): string {
  const qs = new URLSearchParams();
  if (hospitalId) qs.set('hospitalId', hospitalId);
  if (language) qs.set('language', language);
  const q = qs.toString();
  return `/api/v1/webhooks/twilio/voice/gather${q ? `?${q}` : ''}`;
}

export async function handleTwilioVoiceInbound(req: Request, res: Response, next: NextFunction) {
  try {
    assertTwilioRequestSignature(req);

    const callSid = String(req.body?.CallSid || req.body?.CallSid?.toString() || `local_${Date.now()}`);
    const queryLangRaw = String(req.query?.language || req.body?.language || '');
    const hasExplicitLang = queryLangRaw === 'en' || queryLangRaw === 'hi' || queryLangRaw === 'te';
    const language: Language = hasExplicitLang ? queryLangRaw : 'en';
    const rawHospitalId = typeof req.query?.hospitalId === 'string'
      ? req.query.hospitalId
      : typeof req.body?.hospitalId === 'string'
        ? req.body.hospitalId
        : undefined;
    const hospitalId = rawHospitalId && mongoose.isValidObjectId(rawHospitalId) ? rawHospitalId : undefined;

    const peerPhone = resolveTwilioPeerPhone(req);
    const baseBookingState: Record<string, any> = {
      ...(peerPhone ? { phone: peerPhone } : {}),
      ...(hospitalId ? { hospitalId } : {}),
      language,
    };

    if (!hasExplicitLang) {
      setTwilioCallSession(callSid, {
        stage: 'LANGUAGE_CHOICE',
        language: 'en',
        hospitalId,
        bookingState: baseBookingState,
      });

      const gatherUrl = buildTwilioGatherActionPath(hospitalId);
      const greeting =
        'Namaste! Welcome to VaidyaVani Clinic Appointment Desk. ' +
        'Press 1 for English, 2 for Hindi, or 3 for Telugu. Or tell me your name and symptoms now.';
      sendTwiMl(
        res,
        `<Gather input="speech dtmf" numDigits="1" timeout="5" speechTimeout="auto" language="en-IN" action="${escapeXmlText(gatherUrl)}" method="POST">` +
          `<Say language="en-IN">${escapeXmlText(greeting)}</Say>` +
        `</Gather>` +
        `<Redirect method="POST">${escapeXmlText(gatherUrl)}</Redirect>`,
      );
      return;
    }

    const turn = await processVoiceBookingTurn({
      language,
      transcript: String(req.body?.SpeechResult || '').trim(),
      sessionState: baseBookingState,
      hospitalId,
      autoConfirmOtp: true,
    });

    setTwilioCallSession(callSid, {
      stage: 'BOOKING',
      language,
      hospitalId: turn.body.sessionState?.hospitalId || hospitalId,
      bookingState: turn.body.sessionState || baseBookingState,
      lastStatus: turn.body.status,
    });

    const locale = toTwilioLocale(language);
    const gatherUrl = buildTwilioGatherActionPath(turn.body.sessionState?.hospitalId || hospitalId, language);
    const prompt = String(turn.body.replyText || 'Please tell me your full name and symptoms.');
    sendTwiMl(
      res,
      `<Gather input="speech dtmf" timeout="6" speechTimeout="auto" language="${locale}" action="${escapeXmlText(gatherUrl)}" method="POST">` +
        `<Say language="${locale}">${escapeXmlText(prompt)}</Say>` +
      `</Gather>` +
      `<Say language="${locale}">${escapeXmlText(prompt)}</Say>` +
      `<Redirect method="POST">${escapeXmlText(gatherUrl)}</Redirect>`,
    );
  } catch (err) {
    next(err);
  }
}

export async function handleTwilioVoiceGather(req: Request, res: Response, next: NextFunction) {
  try {
    assertTwilioRequestSignature(req);

    const callSid = String(req.body?.CallSid || `local_${Date.now()}`);
    const existing = getTwilioCallSession(callSid);
    const digits = String(req.body?.Digits || '').trim();
    const speech = String(req.body?.SpeechResult || '').trim();
    const queryLangRaw = String(req.query?.language || '');
    let language: Language = existing?.language ||
      (queryLangRaw === 'hi' || queryLangRaw === 'te' ? queryLangRaw : 'en');
    const rawHospitalId = existing?.hospitalId || (typeof req.query?.hospitalId === 'string' ? req.query.hospitalId : undefined);
    const hospitalId = rawHospitalId && mongoose.isValidObjectId(rawHospitalId) ? rawHospitalId : undefined;
    const peerPhone = resolveTwilioPeerPhone(req);
    const prevBookingState = existing?.bookingState || {
      ...(peerPhone ? { phone: peerPhone } : {}),
      ...(hospitalId ? { hospitalId } : {}),
      language,
    };

    let transcript = speech;
    let confirmBooking = false;

    if (existing?.stage === 'LANGUAGE_CHOICE' && !speech) {
      if (digits === '2') language = 'hi';
      else if (digits === '3') language = 'te';
      else language = 'en';
      transcript = '';
    } else if (existing?.lastStatus === 'AWAITING_CONSENT' && digits === '1') {
      confirmBooking = true;
      transcript = speech || 'yes';
    } else if (!speech && digits) {
      if (digits === '1') {
        confirmBooking = existing?.lastStatus === 'AWAITING_CONSENT';
        transcript = confirmBooking ? 'yes' : '';
      } else if (digits.length >= 1 && digits.length <= 3 && !prevBookingState.age && prevBookingState.patientName) {
        transcript = digits;
      } else if (digits.length >= 10) {
        transcript = digits;
      }
    }

    const turn = await processVoiceBookingTurn({
      language,
      transcript,
      sessionState: { ...prevBookingState, language },
      hospitalId,
      confirmBooking,
      autoConfirmOtp: true,
    });

    const locale = toTwilioLocale(language);

    if (turn.body.status === 'BOOKED') {
      twilioCallSessions.delete(callSid);
      const closing =
        language === 'hi'
          ? 'धन्यवाद! आपका QR पास और लाइव अपडेट WhatsApp पर भेज दिया गया है। नमस्ते।'
          : language === 'te'
            ? 'ధన్యవాదాలు! మీ QR పాస్ మరియు లైవ్ వివరాలు WhatsApp కు పంపబడ్డాయి. నమస్కారం.'
            : 'Thank you! Your QR Pass, OTP and live WhatsApp updates have been sent. Goodbye!';
      sendTwiMl(
        res,
        `<Say language="${locale}">${escapeXmlText(`${turn.body.replyText} ${closing}`)}</Say><Hangup/>`,
      );
      return;
    }

    setTwilioCallSession(callSid, {
      stage: 'BOOKING',
      language,
      hospitalId: turn.body.sessionState?.hospitalId || hospitalId,
      bookingState: turn.body.sessionState || prevBookingState,
      lastStatus: turn.body.status,
    });

    const gatherUrl = buildTwilioGatherActionPath(turn.body.sessionState?.hospitalId || hospitalId, language);
    const prompt = String(turn.body.replyText || 'Please speak clearly.');
    sendTwiMl(
      res,
      `<Gather input="speech dtmf" timeout="6" speechTimeout="auto" language="${locale}" action="${escapeXmlText(gatherUrl)}" method="POST">` +
        `<Say language="${locale}">${escapeXmlText(prompt)}</Say>` +
      `</Gather>` +
      `<Say language="${locale}">${escapeXmlText(prompt)}</Say>` +
      `<Redirect method="POST">${escapeXmlText(gatherUrl)}</Redirect>`,
    );
  } catch (err) {
    next(err);
  }
}

export async function handleTwilioVoiceStatus(req: Request, res: Response, next: NextFunction) {
  try {
    assertTwilioRequestSignature(req);
    const callSid = String(req.body?.CallSid || '');
    const callStatus = String(req.body?.CallStatus || '');
    if (callSid && ['completed', 'failed', 'busy', 'no-answer', 'canceled'].includes(callStatus)) {
      twilioCallSessions.delete(callSid);
    }
    res.json({ ok: true, callSid, callStatus });
  } catch (err) {
    next(err);
  }
}

export function verifyMetaWhatsappWebhook(req: Request, res: Response): void {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  const expectedToken = process.env.META_WA_VERIFY_TOKEN || env.META_WA_VERIFY_TOKEN || 'vaidyavani-wa-verify';

  if (mode === 'subscribe' && token === expectedToken && typeof challenge === 'string') {
    res.status(200).send(challenge);
    return;
  }
  res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Meta WhatsApp webhook verify token mismatch.' } });
}

export async function handleMetaWhatsappWebhook(req: Request, res: Response, next: NextFunction) {
  try {
    const appSecret = Object.prototype.hasOwnProperty.call(process.env, 'META_WA_APP_SECRET')
      ? process.env.META_WA_APP_SECRET
      : env.META_WA_APP_SECRET;
    const effectiveNodeEnv = process.env.NODE_ENV || env.NODE_ENV;
    if (effectiveNodeEnv === 'production' && !appSecret) {
      throw createError(401, 'META_APP_SECRET_MISSING', 'META_WA_APP_SECRET is required in production.');
    }
    if (appSecret) {
      const signature = req.headers['x-hub-signature-256'] as string | undefined;
      assertSignedWebhookWithReplayGuard(
        req,
        signature,
        appSecret,
        'Missing or invalid Meta X-Hub-Signature-256 signature.',
        'meta-wa',
      );
    }

    const entries = Array.isArray(req.body?.entry) ? req.body.entry : [];
    const results: Array<{ from?: string; action: string; replied: boolean }> = [];

    for (const entry of entries) {
      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const change of changes) {
        const value = change?.value || {};
        const statuses = Array.isArray(value.statuses) ? value.statuses : [];
        for (const st of statuses) {
          if (st?.id && st?.status) {
            const firstErr = Array.isArray(st.errors) ? st.errors[0] : undefined;
            const metaErrText = firstErr
              ? `Meta #${firstErr.code || 'WA'}: ${firstErr.title || firstErr.message || firstErr.error_data?.details || 'Delivery failed'}`.slice(0, 490)
              : undefined;
            await NotificationOutbox.updateOne(
              { externalMessageId: String(st.id) },
              {
                $set: {
                  status:
                    st.status === 'delivered' || st.status === 'read'
                      ? 'delivered'
                      : st.status === 'failed'
                        ? 'failed'
                        : 'sent',
                  ...(st.status === 'failed' && metaErrText ? { lastError: metaErrText } : {}),
                },
              },
            );
          }
        }

        const messages = Array.isArray(value.messages) ? value.messages : [];
        for (const msg of messages) {
          const from = typeof msg?.from === 'string' ? msg.from : '';
          const text =
            msg?.text?.body ||
            msg?.button?.text ||
            msg?.interactive?.button_reply?.title ||
            msg?.interactive?.list_reply?.title ||
            '';
          if (!from || !String(text).trim()) continue;

          const inboundRes = await processInboundMessage({ from, text: String(text) });
          let replied = false;
          if (!smsAdapter.isSimulated) {
            await smsAdapter.send({
              to: from,
              channel: 'whatsapp',
              message: inboundRes.replyText,
            }).catch(() => {});
            replied = true;
          }
          results.push({ from, action: inboundRes.action, replied });
        }
      }
    }

    res.status(200).json({ ok: true, processed: results.length, results });
  } catch (err) {
    next(err);
  }
}

export async function handleTwilioWhatsappWebhook(req: Request, res: Response, next: NextFunction) {
  try {
    assertTwilioRequestSignature(req);
    const rawFrom = String(req.body?.From || '').replace(/^whatsapp:/i, '');
    const text = String(req.body?.Body || '').trim();
    if (!rawFrom || !text) {
      sendTwiMl(res, '<Message>Send TRACK &lt;CODE&gt;, 1 to rejoin missed turn, or STOP to unsubscribe.</Message>');
      return;
    }

    const inboundRes = await processInboundMessage({ from: rawFrom, text });
    sendTwiMl(res, `<Message>${escapeXmlText(inboundRes.replyText)}</Message>`);
  } catch (err) {
    next(err);
  }
}

export async function getSampleWhatsappCardPng(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalName = typeof req.query.clinic === 'string' && req.query.clinic.trim()
      ? req.query.clinic.trim().slice(0, 60)
      : 'VaidyaVani Clinic';
    const png = renderSvgToPng(buildTestSampleWhatsAppCardSvg(hospitalName), 1200);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(png);
  } catch (err) {
    next(err);
  }
}


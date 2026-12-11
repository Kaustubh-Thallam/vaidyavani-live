import {
  buildDoseSchedule,
  computeMedicationRisk,
  DEFAULT_HOSPITAL_TIMEZONE,
  getHospitalDateKey,
  type BagSlot,
  type Language,
} from '@vaidyavani/shared';
import { Hospital } from '../models/Hospital.js';
import { Visit } from '../models/Visit.js';
import { Patient } from '../models/Patient.js';
import { Consultation } from '../models/Consultation.js';
import { Drug } from '../models/Drug.js';
import { DoseReminder } from '../models/DoseReminder.js';
import { enqueueTurnNotification } from './notification-orchestrator.js';
import { formatNameInitials } from '../sockets/index.js';
import { resolveHospitalFeatures } from '../utils/hospital-features.js';

function isWithinReminderQuietHours(timeZone = DEFAULT_HOSPITAL_TIMEZONE, now = new Date()): boolean {
  try {
    const hr = Number(
      new Intl.DateTimeFormat('en-US', { timeZone, hour: '2-digit', hour12: false }).format(now),
    );
    // Strict IST quiet hours 21:00 -> 07:00
    return Number.isFinite(hr) && (hr >= 21 || hr < 7);
  } catch {
    return false;
  }
}

function getSlotTargetDateUtc(baseDate: Date, dayOffset: number, slot: BagSlot): Date {
  // Clinic standard hours in IST (+05:30): Morning 08:30 (03:00 UTC), Afternoon 13:30 (08:00 UTC), Night/HS capped 20:30 (15:00 UTC <= 21:00/22:00 cap)
  const d = new Date(baseDate.getTime() + dayOffset * 86_400_000);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const day = d.getUTCDate();
  const hourUtc = slot === 'morning' ? 3 : slot === 'afternoon' ? 8 : 15;
  return new Date(Date.UTC(y, m, day, hourUtc, 0, 0, 0));
}

export async function scheduleKitRemindersForVisit(visitId: string, hospitalId: string): Promise<number> {
  const [visit, hospital, consultation] = await Promise.all([
    Visit.findOne({ _id: visitId, hospitalId }).lean(),
    Hospital.findById(hospitalId).select('name settings.timezone settings.features').lean(),
    Consultation.findOne({ visitId }).lean(),
  ]);
  const features = resolveHospitalFeatures(hospital?.settings);
  if (!visit || !hospital || !consultation?.medications?.length || !features.ivrReminders || !features.kitWorkflow) return 0;

  const patient = await Patient.findOne({ _id: visit.patientId, hospitalId }).lean();
  if (!patient) return 0;

  const drugs = await Drug.find({ hospitalId, code: { $in: consultation.medications.map((m) => m.drugCode) } }).lean();
  const drugMap = new Map(drugs.map((d) => [d.code, d]));

  const risk = computeMedicationRisk({
    ageYears: patient.age,
    ageMonths: patient.ageMonths,
    readingHelp: patient.readingHelp,
    livesAlone: patient.accessibilityFlags?.livesAlone,
    hasCaregiver: Boolean(patient.caregiver?.phone || patient.caregiver?.name),
    visionOrHearing: patient.accessibilityFlags?.visionOrHearing,
    mobilityOrSensory: patient.accessibilityFlags?.mobilityOrSensory,
    medicationsCount: consultation.medications.length,
    drugs: consultation.medications.map((m) => {
      const d = drugMap.get(m.drugCode);
      return { code: m.drugCode, name: m.name, class: d?.class, highAlert: d?.highAlert };
    }),
  });

  if (risk.kitLevel === 'A') return 0;

  const hasConsent = Boolean(patient.consents?.voiceReminders?.granted || patient.consents?.notifications?.granted);
  if (!hasConsent || (!patient.phone && !patient.caregiver?.phone)) return 0;

  const tz = hospital.settings?.timezone || DEFAULT_HOSPITAL_TIMEZONE;
  const now = new Date();
  const schedule = buildDoseSchedule(
    consultation.medications.map((m) => {
      const d = drugMap.get(m.drugCode);
      return {
        drugCode: m.drugCode,
        name: m.name,
        doseMg: m.doseMg,
        frequency: m.frequency,
        days: m.days,
        instructions: m.instructions,
        dosageForm: m.dosageForm || d?.dosageForm,
        strengthLabel: m.strengthLabel || d?.strengthLabel,
        quantityPerDose: m.quantityPerDose,
        unit: m.unit || d?.unit,
        packSize: d?.packSize,
        foodRelation: m.foodRelation,
      };
    }),
    { language: (patient.preferredLanguage || 'en') as Language, timezone: tz },
    now,
  );

  let created = 0;
  const slotsToSchedule: BagSlot[] = ['morning', 'afternoon', 'night'];
  for (const slot of slotsToSchedule) {
    const slotDoses = schedule.slots[slot];
    if (!slotDoses.length) continue;

    const maxDays = Math.min(14, Math.max(...slotDoses.map((d) => d.days)));
    const courseEndsAt = new Date(now.getTime() + maxDays * 86_400_000);
    const drugNames = slotDoses.map((d) => d.name);

    for (let dayIdx = 0; dayIdx < maxDays; dayIdx++) {
      const targetAt = getSlotTargetDateUtc(now, dayIdx, slot);
      if (targetAt.getTime() <= now.getTime()) continue;

      const dayKey = getHospitalDateKey(targetAt, tz);
      const idempotencyKey = `${visit._id.toString()}:dose:${slot}:${dayKey}`;
      try {
        await DoseReminder.create({
          hospitalId,
          visitId: visit._id,
          patientId: patient._id,
          idempotencyKey,
          kitLevel: risk.kitLevel,
          slot,
          drugNames,
          language: (patient.preferredLanguage || 'en') as Language,
          recipientPhone: patient.phone || patient.caregiver?.phone,
          caregiverPhone: patient.consents?.caregiverSharing?.granted ? patient.caregiver?.phone : undefined,
          scheduledAt: targetAt,
          courseEndsAt,
          status: 'pending',
          isDemoSeed: Boolean(visit.isDemoSeed),
        });
        created += 1;
      } catch (err: any) {
        if (err?.code !== 11000) throw err;
      }
    }
  }
  return created;
}

export async function processDueDoseReminders(
  hospitalId?: string,
  options?: { bypassQuietHours?: boolean; nowMs?: number },
): Promise<{ processed: number; sent: number; escalated: number; stoppedExpired: number; skippedQuietHours: number }> {
  const nowMs = options?.nowMs ?? Date.now();
  const now = new Date(nowMs);
  const hospitals = hospitalId
    ? await Hospital.find({ _id: hospitalId }).select('name settings.timezone settings.features').lean()
    : await Hospital.find({}).select('name settings.timezone settings.features').lean();

  let processed = 0;
  let sent = 0;
  let escalated = 0;
  let stoppedExpired = 0;
  let skippedQuietHours = 0;

  for (const hosp of hospitals) {
    if (!resolveHospitalFeatures(hosp.settings).ivrReminders) continue;
    const tz = hosp.settings?.timezone || DEFAULT_HOSPITAL_TIMEZONE;

    // 1. Auto-stop reminders whose course has ended
    const exp = await DoseReminder.updateMany(
      { hospitalId: hosp._id, status: 'pending', courseEndsAt: { $lte: now } },
      { $set: { status: 'stopped' } },
    );
    stoppedExpired += exp.modifiedCount || 0;

    if (!options?.bypassQuietHours && isWithinReminderQuietHours(tz, now)) {
      skippedQuietHours += 1;
      continue;
    }

    // 2. Dispatch due pending reminders (bounded per hospital)
    const due = await DoseReminder.find({
      hospitalId: hosp._id,
      status: 'pending',
      scheduledAt: { $lte: now },
      courseEndsAt: { $gt: now },
    }).limit(50);

    for (const rem of due) {
      processed += 1;
      const patient = await Patient.findById(rem.patientId).select('name phone consents caregiver preferredLanguage').lean();
      const hasConsent = Boolean(patient?.consents?.voiceReminders?.granted || patient?.consents?.notifications?.granted);
      if (!hasConsent || (!rem.recipientPhone && !patient?.phone)) {
        rem.status = 'stopped';
        await rem.save();
        continue;
      }

      const preferredChannel = rem.kitLevel === 'C' ? 'voice' : 'whatsapp';
      const slotWords: Record<Language, Record<string, string>> = {
        en: { morning: 'morning', afternoon: 'afternoon', night: 'night', sos: 'as needed' },
        hi: { morning: 'सुबह', afternoon: 'दोपहर', night: 'रात', sos: 'जरूरत' },
        te: { morning: 'ఉదయం', afternoon: 'మధ్యాహ్నం', night: 'రాత్రి', sos: 'అవసరమైనప్పుడు' },
      };
      const lang = rem.language || 'en';
      const slotTxt = slotWords[lang]?.[rem.slot] || rem.slot;
      const msg =
        lang === 'hi'
          ? `${hosp.name}: ${slotTxt} की दवाई लेने का समय है (${rem.drugNames.join(', ')})। लेने के बाद 1 दबाएं।`
          : lang === 'te'
            ? `${hosp.name}: మీ ${slotTxt} మందులు వేసుకోవలసిన సమయం (${rem.drugNames.join(', ')}). వేసుకున్నాక 1 నొక్కండి.`
            : `${hosp.name}: Reminder for your ${slotTxt} medicines (${rem.drugNames.join(', ')}). Reply or press 1 once taken.`;

      await enqueueTurnNotification({
        hospitalId: hosp._id.toString(),
        visitId: rem.visitId.toString(),
        patientId: rem.patientId.toString(),
        idempotencyKey: `dose_rem:${rem._id.toString()}`,
        eventType: 'CAREGIVER_ALERT',
        preferredChannel,
        recipientPhone: rem.recipientPhone || patient?.phone,
        recipientLabel: `${formatNameInitials(patient?.name)} (Dose)`,
        consentGranted: true,
        language: lang,
        message: msg,
        templateId: rem.kitLevel === 'C' ? 'IVR-DOSE-C' : 'WA-DOSE-B',
      });

      rem.status = 'sent';
      rem.sentAt = now;
      await rem.save();
      sent += 1;
    }

    // 3. Escalate unacknowledged Kit C sent reminders > 90m to caregiver SMS
    const ackCutoff = new Date(nowMs - 90 * 60_000);
    const missed = await DoseReminder.find({
      hospitalId: hosp._id,
      kitLevel: 'C',
      status: 'sent',
      sentAt: { $lte: ackCutoff },
      ackedAt: { $exists: false },
      escalatedAt: { $exists: false },
    }).limit(50);

    for (const rem of missed) {
      const patient = await Patient.findById(rem.patientId).select('name caregiver consents preferredLanguage').lean();
      if (!patient?.caregiver?.phone || !patient.consents?.caregiverSharing?.granted) {
        rem.escalatedAt = now;
        await rem.save();
        continue;
      }

      const initials = formatNameInitials(patient.name);
      await enqueueTurnNotification({
        hospitalId: hosp._id.toString(),
        visitId: rem.visitId.toString(),
        patientId: rem.patientId.toString(),
        idempotencyKey: `dose_esc:${rem._id.toString()}`,
        eventType: 'CAREGIVER_ALERT',
        preferredChannel: 'sms',
        recipientPhone: patient.caregiver.phone,
        recipientLabel: `${patient.caregiver.name || 'Caregiver'}`,
        consentGranted: true,
        language: (patient.preferredLanguage || 'en') as Language,
        message: `${hosp.name}: ${initials} missed confirming their ${rem.slot} medicines (${rem.drugNames.join(', ')}). Please help check they take them safely.`,
        templateId: 'DLT-VV-CAREGIVER-ESC',
      });

      rem.status = 'escalated';
      rem.escalatedAt = now;
      await rem.save();
      escalated += 1;
    }
  }

  return { processed, sent, escalated, stoppedExpired, skippedQuietHours };
}

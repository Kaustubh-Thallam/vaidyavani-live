// ══════════════════════════════════════════════
// Signed Expiring Patient Care Card Service
// Allows patients & family to open their visit summary
// read-only without staff credentials.
// ══════════════════════════════════════════════

import jwt from 'jsonwebtoken';
import {
  DEFAULT_HIGH_ALERT_CLASSES,
  buildDoseSchedule,
  computeMedicationRisk,
  formatPatientAge,
  formatShortOpToken,
  normalizePriorityLevel,
  SHORT_CODE_REGEX,
  type BagSlot,
  type PillColour,
  type PillShape,
} from '@vaidyavani/shared';
import { env } from '../config/env.js';
import { createError } from '../middleware/error-handler.js';
import { Visit } from '../models/Visit.js';
import { Patient } from '../models/Patient.js';
import { Hospital } from '../models/Hospital.js';
import { Vitals } from '../models/Vitals.js';
import { Consultation } from '../models/Consultation.js';
import { LabResult } from '../models/LabResult.js';
import { Bill } from '../models/Bill.js';
import { Drug } from '../models/Drug.js';
import { Dispense } from '../models/Dispense.js';
import { DoseReminder } from '../models/DoseReminder.js';
import { writeAudit } from './audit.js';
import { buildMedicineHubShortUrl, normalizeCrockfordCode } from './short-code.js';

export interface CareCardTokenPayload {
  purpose: 'care_card';
  visitId: string;
  patientId: string;
  hospitalId: string;
}

export interface MedicineScheduleItem {
  drugCode: string;
  name: string;
  doseMg: number;
  frequency: string;
  days: number;
  instructions?: string;
  schedule: {
    morning: boolean;
    noon: boolean;
    night: boolean;
    asNeeded: boolean;
  };
}

export function signCareCardToken(params: {
  visitId: string;
  patientId: string;
  hospitalId: string;
  expiresInHours?: number;
}): { token: string; expiresAt: string } {
  const hours = params.expiresInHours ?? 168; // 7 days default
  const payload: CareCardTokenPayload = {
    purpose: 'care_card',
    visitId: params.visitId,
    patientId: params.patientId,
    hospitalId: params.hospitalId,
  };

  const token = jwt.sign(payload, env.JWT_ACCESS_SECRET, { expiresIn: `${hours}h` });
  const expiresAt = new Date(Date.now() + hours * 3600 * 1000).toISOString();
  return { token, expiresAt };
}

export function verifyCareCardToken(token: string): CareCardTokenPayload {
  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as CareCardTokenPayload;
    if (decoded.purpose !== 'care_card' || !decoded.visitId || !decoded.hospitalId) {
      throw createError(401, 'CARE_CARD_INVALID', 'This care card link is not valid.');
    }
    return decoded;
  } catch (err: any) {
    if (err.name === 'TokenExpiredError') {
      throw createError(401, 'CARE_CARD_EXPIRED', 'This care card link has expired. Please request a new link from the hospital.');
    }
    if (err.statusCode) throw err;
    throw createError(401, 'CARE_CARD_INVALID', 'Invalid care card link.');
  }
}

export function mapFrequencyToSchedule(frequency: string): MedicineScheduleItem['schedule'] {
  switch (frequency.toUpperCase()) {
    case 'OD': return { morning: true, noon: false, night: false, asNeeded: false };
    case 'BD': return { morning: true, noon: false, night: true, asNeeded: false };
    case 'TDS': return { morning: true, noon: true, night: true, asNeeded: false };
    case 'QID': return { morning: true, noon: true, night: true, asNeeded: false };
    default: return { morning: false, noon: false, night: false, asNeeded: true };
  }
}

export async function getPublicCareCardData(token: string) {
  const claims = verifyCareCardToken(token);

  const visit = await Visit.findOne({ _id: claims.visitId, hospitalId: claims.hospitalId })
    .populate('assignedDoctor', 'name roomNumber')
    .lean();
  if (!visit) throw createError(404, 'NOT_FOUND', 'Visit record not found.');

  const [patient, hospital, vitals, consultation, labResults, bill, latestDispense] = await Promise.all([
    Patient.findOne({ _id: visit.patientId, hospitalId: claims.hospitalId }).lean(),
    Hospital.findById(claims.hospitalId).lean(),
    Vitals.findOne({ visitId: visit._id }).sort({ createdAt: -1 }).lean(),
    Consultation.findOne({ visitId: visit._id }).populate('approvedBy', 'name roomNumber').lean(),
    LabResult.find({ visitId: visit._id }).sort({ createdAt: 1 }).lean(),
    Bill.findOne({ visitId: visit._id }).lean(),
    Dispense.findOne({ visitId: visit._id }).sort({ createdAt: -1 }).lean(),
  ]);

  if (!patient || !hospital) throw createError(404, 'NOT_FOUND', 'Care card details unavailable.');

  const medCodes = (consultation?.medications || []).map((m) => m.drugCode).filter(Boolean);
  const formularyDrugs = medCodes.length
    ? await Drug.find({ hospitalId: claims.hospitalId, code: { $in: medCodes } }).lean()
    : [];
  const drugMap = new Map(formularyDrugs.map((d) => [d.code, d]));
  const drugAppearanceByCode: Record<string, any> = {};
  const nowMs = Date.now();
  for (const d of formularyDrugs) {
    const alloc = latestDispense?.batchAllocations?.find((a: any) => a.drugCode === d.code && a.appearance);
    if (alloc?.appearance) {
      drugAppearanceByCode[d.code] = alloc.appearance;
    } else if (Array.isArray(d.batches)) {
      const fefo = d.batches
        .filter((b: any) => Number(b.qty) > 0 && new Date(b.expiryDate).getTime() > nowMs)
        .sort((a: any, b: any) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime())[0];
      if (fefo?.appearance) drugAppearanceByCode[d.code] = fefo.appearance;
    }
  }

  const schedulePlan = buildDoseSchedule(
    (consultation?.medications || []).map((m) => {
      const d = drugMap.get(m.drugCode);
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
        clinicalStatus: d?.clinicalStatus as any,
      };
    }),
    {
      language: (patient.preferredLanguage || 'en') as any,
      timezone: hospital?.settings?.timezone,
    },
    latestDispense?.dispensedAt || consultation?.approvedAt || visit.createdAt || new Date(),
  );

  const scheduledItemByCode = new Map(schedulePlan.items.map((item) => [item.drugCode, item]));
  const slotDosesFlat = Object.values(schedulePlan.slots).flat();
  const medications: (MedicineScheduleItem & {
    clinicalStatus?: string;
    dosageForm?: string;
    unit?: string;
    quantityPerDose?: number;
    foodRelation?: string;
    appearance?: { shape: string; colour: string };
  })[] = (consultation?.medications || []).map((m) => {
    const d = drugMap.get(m.drugCode);
    const planItem = scheduledItemByCode.get(m.drugCode);
    const slotMatch = slotDosesFlat.find((s) => s.drugCode === m.drugCode);
    return {
      drugCode: m.drugCode,
      name: m.name,
      doseMg: m.doseMg,
      frequency: m.frequency,
      days: m.days,
      instructions: m.instructions,
      clinicalStatus: d?.clinicalStatus || 'demo_unverified',
      dosageForm: planItem?.dosageForm || m.dosageForm || d?.dosageForm || 'tablet',
      unit: planItem?.unit || m.unit || d?.unit || 'tablet',
      quantityPerDose: planItem?.quantityPerDose ?? m.quantityPerDose ?? 1,
      foodRelation: planItem?.foodRelation || m.foodRelation || 'after_food',
      appearance: slotMatch?.appearance || drugAppearanceByCode[m.drugCode],
      schedule: mapFrequencyToSchedule(m.frequency),
    };
  });
  const hasUnverifiedFormulary = medications.some((m) => m.clinicalStatus !== 'verified');

  const baseDate = consultation?.approvedAt || visit.createdAt || new Date();
  const followUpDays = consultation?.followUpDays ?? null;
  const followUpDate = followUpDays !== null
    ? new Date(new Date(baseDate).getTime() + followUpDays * 86400_000).toISOString()
    : null;

  const firstMed = medications[0];
  const teachBack = firstMed
    ? {
        id: 'med-timing',
        type: 'medicine' as const,
        medName: firstMed.name,
        expectedDays: firstMed.days,
        expectedMorning: firstMed.schedule.morning,
        expectedNoon: firstMed.schedule.noon,
        expectedNight: firstMed.schedule.night,
        expectedAsNeeded: firstMed.schedule.asNeeded,
      }
    : {
        id: 'follow-up',
        type: 'followup' as const,
        followUpDays: followUpDays ?? 7,
      };

  return {
    hospital: {
      name: hospital.name,
      address: hospital.address,
      phone: hospital.phone,
    },
    patient: {
      name: patient.name,
      age: patient.age,
      ageMonths: patient.ageMonths,
      ageDisplay: formatPatientAge(patient.age, patient.ageMonths),
      sex: patient.sex,
      token: patient.token,
      preferredLanguage: patient.preferredLanguage,
      readingHelp: patient.readingHelp || 'no',
      caregiverName: patient.caregiver?.name,
      allergies: patient.allergies || [],
      abhaId: patient.abhaId,
    },
    visit: {
      id: visit._id.toString(),
      state: visit.state,
      dailyToken: visit.dailyToken || patient.token,
      opNumber: visit.opNumber,
      shortToken: visit.shortToken || formatShortOpToken(visit.opNumber, visit.dailyToken || patient.token),
      priority: visit.priority,
      priorityLevel: visit.priorityLevel || normalizePriorityLevel(visit.priority),
      complaint: consultation?.complaint || visit.complaint,
      diagnosis: consultation?.diagnosis,
      doctorName: (consultation?.approvedBy as any)?.name || (visit.assignedDoctor as any)?.name || null,
      roomNumber: (visit.assignedDoctor as any)?.roomNumber || (consultation?.approvedBy as any)?.roomNumber || undefined,
      consultationApproved: Boolean(consultation?.approvedAt),
      hasUnverifiedFormulary,
      visitedAt: visit.createdAt,
      followUpDays,
      followUpDate,
      medicineCode: visit.medicineCode || null,
      medicineHubUrl: visit.medicineCode ? buildMedicineHubShortUrl(visit.medicineCode) : null,
    },
    schedulePlan,
    hasUnverifiedFormulary,
    vitals: vitals
      ? {
          systolic: vitals.systolic,
          diastolic: vitals.diastolic,
          pulse: vitals.pulse,
          temperatureF: vitals.temperatureF,
          spo2: vitals.spo2,
          weightKg: vitals.weightKg,
        }
      : null,
    medications,
    labResults: labResults.map((l) => ({
      test: l.test,
      value: l.value,
      unit: l.unit,
      flag: l.flag,
      refLow: l.refLow,
      refHigh: l.refHigh,
    })),
    bill: bill
      ? { total: bill.total, status: bill.status, paymentMethod: bill.paymentMethod }
      : null,
    teachBack,
    disclaimer: 'Decision support and patient care summary only. Follow your clinician\'s advice.',
  };
}

// ══════════════════════════════════════════════
// Medicine & Care Hub (/m/:code + 4-Digit PIN)
// ══════════════════════════════════════════════

const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCK_DURATION_MS = 10 * 60_000;

function extractLast4Digits(raw?: string): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  return digits.length >= 4 ? digits.slice(-4) : null;
}

function resolveValidPins(patient: any): string[] {
  const pins = new Set<string>();
  const p4 = extractLast4Digits(patient?.phone);
  if (p4) pins.add(p4);
  const c4 = extractLast4Digits(patient?.caregiver?.phone);
  if (c4) pins.add(c4);
  if (typeof patient?.birthYear === 'number' && patient.birthYear >= 1900 && patient.birthYear <= 2100) {
    pins.add(String(patient.birthYear));
  }
  return Array.from(pins);
}

function assertValidMedicineCode(rawCode: string): string {
  const normalized = normalizeCrockfordCode(rawCode);
  if (!SHORT_CODE_REGEX.test(normalized)) {
    throw createError(400, 'INVALID_CODE', 'Medicine hub code must be an 8-character Crockford code.');
  }
  return normalized;
}

async function verifyPinAndLoadVisit(rawCode: string, pin: string) {
  const code = assertValidMedicineCode(rawCode);
  const visit = await Visit.findOne({ medicineCode: code }).populate('assignedDoctor', 'name roomNumber');
  if (!visit) {
    throw createError(404, 'NOT_FOUND', 'Medicine hub record not found.');
  }

  const now = new Date();
  if (visit.medicineCodeLockedUntil && new Date(visit.medicineCodeLockedUntil) > now) {
    throw createError(429, 'MEDICINE_HUB_LOCKED', 'Too many incorrect PIN attempts. Please wait 10 minutes before trying again.', {
      lockUntilIso: new Date(visit.medicineCodeLockedUntil).toISOString(),
    });
  }

  const patient = await Patient.findById(visit.patientId).lean();
  if (!patient) {
    throw createError(404, 'NOT_FOUND', 'Patient record not found.');
  }

  const allowedPins = resolveValidPins(patient);
  const normalizedPin = pin.trim();
  if (!/^\d{4}$/.test(normalizedPin) || allowedPins.length === 0 || !allowedPins.includes(normalizedPin)) {
    const nextAttempts = (visit.medicineCodeFailedAttempts || 0) + 1;
    const shouldLock = nextAttempts >= MAX_PIN_ATTEMPTS;
    const lockUntil = shouldLock ? new Date(Date.now() + PIN_LOCK_DURATION_MS) : undefined;

    await Visit.updateOne(
      { _id: visit._id },
      {
        $set: {
          medicineCodeFailedAttempts: nextAttempts,
          ...(lockUntil ? { medicineCodeLockedUntil: lockUntil } : {}),
        },
      },
    );

    if (shouldLock) {
      throw createError(429, 'MEDICINE_HUB_LOCKED', 'Too many incorrect PIN attempts. Locked for 10 minutes.', {
        lockUntilIso: lockUntil!.toISOString(),
        remainingAttempts: 0,
      });
    }

    throw createError(401, 'INVALID_PIN', `Incorrect 4-digit PIN. ${MAX_PIN_ATTEMPTS - nextAttempts} attempt(s) left.`, {
      remainingAttempts: MAX_PIN_ATTEMPTS - nextAttempts,
    });
  }

  // Successful unlock resets brute-force counter
  if ((visit.medicineCodeFailedAttempts || 0) > 0 || visit.medicineCodeLockedUntil) {
    await Visit.updateOne(
      { _id: visit._id },
      { $set: { medicineCodeFailedAttempts: 0 }, $unset: { medicineCodeLockedUntil: '' } },
    );
  }

  return { code, visit, patient };
}

export async function getMedicineHubTeaser(rawCode: string) {
  const code = assertValidMedicineCode(rawCode);
  const visit = await Visit.findOne({ medicineCode: code })
    .select('hospitalId medicineCode medicineCodeFailedAttempts medicineCodeLockedUntil')
    .lean();
  if (!visit) {
    throw createError(404, 'NOT_FOUND', 'Medicine hub code not found.');
  }

  const hospital = await Hospital.findById(visit.hospitalId).select('name').lean();
  const now = new Date();
  const locked = Boolean(visit.medicineCodeLockedUntil && new Date(visit.medicineCodeLockedUntil) > now);
  const attempts = visit.medicineCodeFailedAttempts || 0;

  return {
    unlocked: false as const,
    medicineCode: code,
    hospitalName: hospital?.name || 'Hospital',
    locked,
    lockUntilIso: locked ? new Date(visit.medicineCodeLockedUntil!).toISOString() : null,
    remainingAttempts: locked ? 0 : Math.max(0, MAX_PIN_ATTEMPTS - attempts),
    unlockHint: 'Enter 4-digit PIN (last 4 digits of registered phone, caregiver phone, or 4-digit birth year).',
  };
}

async function buildUnlockedHubContext(code: string, visit: any, patient: any) {
  const [hospital, vitals, consultation, dispenses, labResults, bill, reminders, priorVisits] = await Promise.all([
    Hospital.findById(visit.hospitalId).lean(),
    Vitals.findOne({ visitId: visit._id }).sort({ createdAt: -1 }).lean(),
    Consultation.findOne({ visitId: visit._id }).populate('approvedBy', 'name roomNumber').lean(),
    Dispense.find({ visitId: visit._id }).sort({ createdAt: -1 }).lean(),
    LabResult.find({ visitId: visit._id }).sort({ createdAt: 1 }).lean(),
    Bill.findOne({ visitId: visit._id }).lean(),
    DoseReminder.find({ visitId: visit._id }).sort({ scheduledAt: 1 }).limit(50).lean(),
    Visit.find({ patientId: patient._id, hospitalId: visit.hospitalId, _id: { $ne: visit._id } })
      .sort({ createdAt: -1 })
      .limit(5)
      .populate('assignedDoctor', 'name')
      .lean(),
  ]);

  const latestDispense = dispenses[0] || null;
  const meds = consultation?.medications || [];
  const medCodes = Array.from(new Set([
    ...meds.map((m) => m.drugCode),
    ...(latestDispense?.items || []).map((i: any) => i.drugCode),
  ].filter(Boolean)));

  const drugs = medCodes.length > 0
    ? await Drug.find({ hospitalId: visit.hospitalId, code: { $in: medCodes } }).lean()
    : [];
  const drugByCode = new Map(drugs.map((d) => [d.code, d]));

  const risk = computeMedicationRisk({
    ageYears: patient.age,
    ageMonths: patient.ageMonths,
    readingHelp: patient.readingHelp,
    livesAlone: patient.accessibilityFlags?.livesAlone,
    hasCaregiver: Boolean(patient.caregiver?.phone || patient.caregiver?.name),
    visionOrHearing: patient.accessibilityFlags?.visionOrHearing,
    mobilityOrSensory: patient.accessibilityFlags?.mobilityOrSensory,
    medicationsCount: meds.length,
    drugs: drugs.map((d) => ({
      code: d.code,
      name: d.name,
      class: d.class,
      highAlert: Boolean(d.highAlert) || (d.class ? DEFAULT_HIGH_ALERT_CLASSES.some((c) => d.class!.toLowerCase().includes(c.toLowerCase())) : false),
    })),
  });

  const nowMs = Date.now();
  const drugAppearanceByCode: Record<string, any> = {};
  for (const d of drugs) {
    const alloc = latestDispense?.batchAllocations?.find((a: any) => a.drugCode === d.code && a.appearance);
    if (alloc?.appearance) {
      drugAppearanceByCode[d.code] = alloc.appearance;
    } else if (Array.isArray(d.batches)) {
      const fefo = d.batches
        .filter((b: any) => Number(b.qty) > 0 && new Date(b.expiryDate).getTime() > nowMs)
        .sort((a: any, b: any) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime())[0];
      if (fefo?.appearance) drugAppearanceByCode[d.code] = fefo.appearance;
    }
  }

  const schedulePlan = buildDoseSchedule(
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
        clinicalStatus: d?.clinicalStatus as any,
      };
    }),
    {
      language: (patient.preferredLanguage || 'en') as any,
      timezone: hospital?.settings?.timezone,
    },
    latestDispense?.dispensedAt || consultation?.approvedAt || visit.createdAt || new Date(),
  );

  const priorVisitIds = priorVisits.map((v) => v._id);
  const priorConsultations = priorVisitIds.length > 0
    ? await Consultation.find({ visitId: { $in: priorVisitIds } }).select('visitId diagnosis medications').lean()
    : [];
  const priorConsultByVisit = new Map(priorConsultations.map((c) => [c.visitId.toString(), c]));

  const pastVisits = priorVisits.map((pv: any) => {
    const c = priorConsultByVisit.get(pv._id.toString());
    return {
      visitId: pv._id.toString(),
      medicineCode: pv.medicineCode || null,
      visitedAt: pv.createdAt,
      state: pv.state,
      complaint: pv.complaint,
      diagnosis: c?.diagnosis || null,
      medicationCount: c?.medications?.length || 0,
      doctorName: pv.assignedDoctor?.name || null,
    };
  });

  const baseDate = consultation?.approvedAt || visit.createdAt || new Date();
  const followUpDays = consultation?.followUpDays ?? null;
  const followUpDate = followUpDays !== null
    ? new Date(new Date(baseDate).getTime() + followUpDays * 86400_000).toISOString()
    : null;

  return {
    unlocked: true as const,
    medicineCode: code,
    medicineHubUrl: buildMedicineHubShortUrl(code),
    hospital: {
      name: hospital?.name || 'Hospital',
      address: hospital?.address,
      phone: hospital?.phone,
    },
    patient: {
      name: patient.name,
      firstName: String(patient.name || '').trim().split(/\s+/)[0] || patient.name,
      uhid: patient.uhid,
      age: patient.age,
      ageDisplay: formatPatientAge(patient.age, patient.ageMonths),
      sex: patient.sex,
      preferredLanguage: patient.preferredLanguage || 'en',
      readingHelp: patient.readingHelp || 'no',
      caregiverName: patient.caregiver?.name,
      allergies: patient.allergies || [],
    },
    visit: {
      id: visit._id.toString(),
      state: visit.state,
      shortToken: visit.shortToken || formatShortOpToken(visit.opNumber, visit.dailyToken || patient.token),
      medicineCode: code,
      doctorName: (consultation?.approvedBy as any)?.name || (visit.assignedDoctor as any)?.name || null,
      roomNumber: (visit.assignedDoctor as any)?.roomNumber || (consultation?.approvedBy as any)?.roomNumber || null,
      diagnosis: consultation?.diagnosis || null,
      complaint: consultation?.complaint || visit.complaint,
      visitedAt: visit.createdAt,
      followUpDays,
      followUpDate,
    },
    risk,
    schedulePlan,
    dispense: latestDispense
      ? {
          id: latestDispense._id.toString(),
          dispensedAt: latestDispense.dispensedAt,
          kitLevel: latestDispense.kitLevel || risk.kitLevel,
          batchAllocations: latestDispense.batchAllocations || [],
          teachBack: latestDispense.teachBack || null,
        }
      : null,
    reminders: reminders.map((r) => ({
      id: r._id.toString(),
      slot: r.slot,
      scheduledAt: r.scheduledAt,
      status: r.status,
      ackedAt: r.ackedAt || null,
      ackedBy: r.ackedBy || null,
    })),
    records: {
      pastVisits,
      labResults: labResults.map((l) => ({
        test: l.test,
        value: l.value,
        unit: l.unit,
        flag: l.flag,
        refLow: l.refLow,
        refHigh: l.refHigh,
      })),
      vitals: vitals
        ? {
            systolic: vitals.systolic,
            diastolic: vitals.diastolic,
            pulse: vitals.pulse,
            temperatureF: vitals.temperatureF,
            spo2: vitals.spo2,
            weightKg: vitals.weightKg,
          }
        : null,
      bill: bill ? { total: bill.total, status: bill.status, paymentMethod: bill.paymentMethod } : null,
    },
    adherenceHypothesisNote: 'Adherence improvement is a pilot measurement hypothesis and is tracked separately from visit turnaround.',
    disclaimer: 'Personal clinic medication guide for this active visit only. If unsure, pause the dose and contact the hospital pharmacy.',
  };
}

export async function unlockMedicineHub(rawCode: string, pin: string) {
  const { code, visit, patient } = await verifyPinAndLoadVisit(rawCode, pin);
  return buildUnlockedHubContext(code, visit, patient);
}

export async function queryMedicinePillFinder(
  rawCode: string,
  input: { pin: string; shape?: PillShape; colour?: PillColour },
) {
  if (!input.shape && !input.colour) {
    throw createError(400, 'FILTER_REQUIRED', 'Select at least a pill shape or colour to check your active prescription.');
  }
  const { code, visit, patient } = await verifyPinAndLoadVisit(rawCode, input.pin);
  const hub = await buildUnlockedHubContext(code, visit, patient);

  // Deduplicate scheduled items across slots so multi-slot drugs appear once
  const allSlotDoses = Object.values(hub.schedulePlan.slots).flat();
  const seenCodes = new Set<string>();
  const uniqueScheduled = [];
  for (const sd of allSlotDoses) {
    if (!seenCodes.has(sd.drugCode)) {
      seenCodes.add(sd.drugCode);
      uniqueScheduled.push(sd);
    }
  }

  const candidates = uniqueScheduled.filter((med) => {
    const app = med.appearance;
    if (!app) return false;
    if (input.shape && app.shape !== input.shape) return false;
    if (input.colour && app.colour !== input.colour) return false;
    return true;
  });

  const itemByCode = new Map(hub.schedulePlan.items.map((it) => [it.drugCode, it]));

  if (candidates.length === 0) {
    return {
      medicineCode: code,
      matchedCount: 0,
      exactMatch: false,
      notInPrescription: true,
      ambiguity: false,
      matches: [],
      safeMessage: 'This medicine look does NOT match any active item in your current prescription. Do not take it until verified by the clinic pharmacy.',
    };
  }

  if (candidates.length > 1) {
    return {
      medicineCode: code,
      matchedCount: candidates.length,
      exactMatch: false,
      notInPrescription: false,
      ambiguity: true,
      matches: candidates.map((m) => ({
        drugCode: m.drugCode,
        name: m.name,
        strengthLabel: m.strengthLabel,
        dosageForm: m.dosageForm,
        appearance: m.appearance,
        slots: itemByCode.get(m.drugCode)?.activeSlots || [m.slot],
        quantityLabel: m.quantityDisplay,
      })),
      safeMessage: 'More than one medicine in your kit matches that look. Match the printed drug name on the strip or check with your pharmacist before taking.',
    };
  }

  const m = candidates[0];
  const slotsForDrug = itemByCode.get(m.drugCode)?.activeSlots || [m.slot];
  return {
    medicineCode: code,
    matchedCount: 1,
    exactMatch: true,
    notInPrescription: false,
    ambiguity: false,
    matches: [
      {
        drugCode: m.drugCode,
        name: m.name,
        strengthLabel: m.strengthLabel,
        dosageForm: m.dosageForm,
        appearance: m.appearance,
        slots: slotsForDrug,
        quantityLabel: m.quantityDisplay,
        foodRelation: m.foodRelation,
      },
    ],
    safeMessage: `Matched in your prescription: ${m.name} (${m.quantityDisplay}) — ${slotsForDrug.join(', ')}.`,
  };
}

export async function acknowledgeMedicineDose(
  rawCode: string,
  input: { pin: string; slot?: BagSlot; drugCode?: string; actor: 'patient' | 'caregiver'; reminderId?: string },
) {
  const { code, visit, patient } = await verifyPinAndLoadVisit(rawCode, input.pin);
  const now = new Date();

  let ackedCount = 0;
  if (input.reminderId) {
    const res = await DoseReminder.updateOne(
      { _id: input.reminderId, visitId: visit._id, status: { $ne: 'stopped' } },
      { $set: { status: 'acknowledged', ackedAt: now, ackedBy: input.actor } },
    );
    ackedCount = res.modifiedCount;
  } else {
    const query: Record<string, any> = {
      visitId: visit._id,
      status: { $in: ['pending', 'sent', 'escalated'] },
    };
    if (input.slot) query.slot = input.slot;
    const dueMatches = await DoseReminder.find(query).sort({ scheduledAt: 1 }).limit(1).lean();
    if (dueMatches.length > 0) {
      const res = await DoseReminder.updateOne(
        { _id: dueMatches[0]._id },
        { $set: { status: 'acknowledged', ackedAt: now, ackedBy: input.actor } },
      );
      ackedCount = res.modifiedCount;
    } else {
      const slot = input.slot || 'morning';
      const idempotencyKey = `${visit._id.toString()}:hub-ack:${slot}:${now.toISOString().slice(0, 16)}:${Math.random().toString(36).slice(2, 6)}`;
      await DoseReminder.create({
        hospitalId: visit.hospitalId,
        visitId: visit._id,
        patientId: patient._id,
        idempotencyKey,
        kitLevel: 'A',
        slot,
        drugNames: input.drugCode ? [input.drugCode] : [],
        language: patient.preferredLanguage || 'en',
        scheduledAt: now,
        courseEndsAt: new Date(now.getTime() + 86400_000),
        status: 'acknowledged',
        sentAt: now,
        ackedAt: now,
        ackedBy: input.actor,
      });
      ackedCount = 1;
    }
  }

  await writeAudit({
    actorId: visit.patientId.toString(),
    role: 'receptionist',
    action: 'UPDATE',
    entityType: 'DoseReminder',
    entityId: visit._id.toString(),
    reason: 'MEDICINE_HUB_DOSE_ACK',
    after: { medicineCode: code, slot: input.slot || 'morning', actor: input.actor, ackedCount },
    hospitalId: visit.hospitalId.toString(),
  });

  return {
    ok: true,
    medicineCode: code,
    slot: input.slot || 'morning',
    actor: input.actor,
    acknowledgedCount: ackedCount,
    ackedAt: now.toISOString(),
  };
}


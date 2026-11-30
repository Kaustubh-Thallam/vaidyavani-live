// ══════════════════════════════════════════════
// Signed Expiring Patient Care Card Service
// Allows patients & family to open their visit summary
// read-only without staff credentials.
// ══════════════════════════════════════════════

import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { createError } from '../middleware/error-handler.js';
import { Visit } from '../models/Visit.js';
import { Patient } from '../models/Patient.js';
import { Hospital } from '../models/Hospital.js';
import { Vitals } from '../models/Vitals.js';
import { Consultation } from '../models/Consultation.js';
import { LabResult } from '../models/LabResult.js';
import { Bill } from '../models/Bill.js';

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
    .populate('assignedDoctor', 'name')
    .lean();
  if (!visit) throw createError(404, 'NOT_FOUND', 'Visit record not found.');

  const [patient, hospital, vitals, consultation, labResults, bill] = await Promise.all([
    Patient.findOne({ _id: visit.patientId, hospitalId: claims.hospitalId }).lean(),
    Hospital.findById(claims.hospitalId).lean(),
    Vitals.findOne({ visitId: visit._id }).sort({ createdAt: -1 }).lean(),
    Consultation.findOne({ visitId: visit._id }).populate('approvedBy', 'name').lean(),
    LabResult.find({ visitId: visit._id }).sort({ createdAt: 1 }).lean(),
    Bill.findOne({ visitId: visit._id }).lean(),
  ]);

  if (!patient || !hospital) throw createError(404, 'NOT_FOUND', 'Care card details unavailable.');

  const medications: MedicineScheduleItem[] = (consultation?.medications || []).map((m) => ({
    drugCode: m.drugCode,
    name: m.name,
    doseMg: m.doseMg,
    frequency: m.frequency,
    days: m.days,
    instructions: m.instructions,
    schedule: mapFrequencyToSchedule(m.frequency),
  }));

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
      sex: patient.sex,
      token: patient.token,
      preferredLanguage: patient.preferredLanguage,
      allergies: patient.allergies || [],
      abhaId: patient.abhaId,
    },
    visit: {
      id: visit._id.toString(),
      state: visit.state,
      priority: visit.priority,
      complaint: consultation?.complaint || visit.complaint,
      diagnosis: consultation?.diagnosis,
      doctorName: (consultation?.approvedBy as any)?.name || (visit.assignedDoctor as any)?.name || 'Attending Doctor',
      visitedAt: visit.createdAt,
      followUpDays,
      followUpDate,
    },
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


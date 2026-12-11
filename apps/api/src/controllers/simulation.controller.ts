// ══════════════════════════════════════════════
// Real End-to-End Application Simulation Controller
// Executes genuine domain workflows (QR/Voice booking -> Reception -> Triage ->
// Doctor AI/Safety -> Lab -> Pharmacy Strip-to-Bag/Kit PNG -> Billing UPI ->
// Care Card & Live WhatsApp) against MongoDB + Socket.IO + NotificationOutbox.
// ══════════════════════════════════════════════

import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import {
  buildDoseSchedule,
  computeMedicationRisk,
  getHospitalDateKey,
  recommendSpecialist,
  type BagSlot,
  type Language,
} from '@vaidyavani/shared';
import { env } from '../config/env.js';
import { createError } from '../middleware/error-handler.js';
import { Hospital } from '../models/Hospital.js';
import { User } from '../models/User.js';
import { Drug } from '../models/Drug.js';
import { Patient } from '../models/Patient.js';
import { Visit } from '../models/Visit.js';
import { Vitals } from '../models/Vitals.js';
import { Consultation } from '../models/Consultation.js';
import { LabResult } from '../models/LabResult.js';
import { Dispense } from '../models/Dispense.js';
import { Bill } from '../models/Bill.js';
import { Appointment } from '../models/Appointment.js';
import { NotificationOutbox } from '../models/NotificationOutbox.js';
import { createBookingRecord, materializeVisitFromAppointment } from './booking.controller.js';
import { transitionVisit } from '../services/state-machine.js';
import { computePriorityLevel, runPrescriptionSafetyChecks, type DrugInfo } from '../rules/index.js';
import { suggestClinicalPlan } from '../ai/clinical-advisor.js';
import { recomputeHospitalQueueEtas } from '../services/eta-tracker.js';
import { allocateUniqueMedicineCode, buildMedicineHubShortUrl, buildPublicUrl, buildTrackerShortUrl } from '../services/short-code.js';
import { enqueueMedicineCardWhatsapp, notifyVisitStageWhatsapp } from '../services/whatsapp-journey.js';
import { signCareCardToken, unlockMedicineHub } from '../services/care-card.js';
import { getPublicTrackerData } from '../services/eta-tracker.js';
import { emitNotification, emitQueueUpdate } from '../sockets/index.js';
import { smsAdapter } from '../services/adapters.js';

export type SimScenarioId = 'fever_lab' | 'cardiac_p1' | 'pediatric_kitc';

interface ScenarioSpec {
  id: SimScenarioId;
  title: string;
  bookingSource: 'qr' | 'voice_agent';
  patientName: string;
  age: number;
  sex: 'male' | 'female';
  readingHelp: 'yes' | 'no';
  language: Language;
  complaint: string;
  vitals: { systolic: number; diastolic: number; pulse: number; temperatureF: number; spo2: number; weightKg: number };
  diagnosis: string;
  icdCode: string;
  labTests: Array<{ test: string; value: number; unit: string; refLow: number; refHigh: number; flag: 'normal' | 'high' | 'critical' }>;
  followUpDays: number;
  consultationFee: number;
}

const SCENARIOS: Record<SimScenarioId, ScenarioSpec> = {
  fever_lab: {
    id: 'fever_lab',
    title: 'Adult Viral Fever (QR Booking -> Lab -> Kit B -> UPI Care Card)',
    bookingSource: 'qr',
    patientName: 'Ramesh Nair (Sim)',
    age: 46,
    sex: 'male',
    readingHelp: 'no',
    language: 'en',
    complaint: 'High fever, chills and dry cough since 3 days',
    vitals: { systolic: 132, diastolic: 84, pulse: 98, temperatureF: 101.6, spo2: 97, weightKg: 72 },
    diagnosis: 'Acute Viral Upper Respiratory Infection',
    icdCode: 'J06.9',
    labTests: [
      { test: 'CRP (C-Reactive Protein)', value: 18.4, unit: 'mg/L', refLow: 0, refHigh: 5, flag: 'high' },
      { test: 'Total WBC Count', value: 8400, unit: 'cells/uL', refLow: 4000, refHigh: 11000, flag: 'normal' },
    ],
    followUpDays: 5,
    consultationFee: 300,
  },
  cardiac_p1: {
    id: 'cardiac_p1',
    title: 'Emergency P1 Cardiac Fast-Track (Voice Agent -> Break Alert -> Priority Jump)',
    bookingSource: 'voice_agent',
    patientName: 'Meenakshi Iyer (Sim)',
    age: 67,
    sex: 'female',
    readingHelp: 'yes',
    language: 'hi',
    complaint: 'Chest tightness, sweating and dizziness since 30 minutes',
    vitals: { systolic: 172, diastolic: 104, pulse: 118, temperatureF: 98.8, spo2: 91, weightKg: 64 },
    diagnosis: 'Acute Hypertensive Urgency · Rule out ACS',
    icdCode: 'I10',
    labTests: [
      { test: 'Troponin-I Rapid', value: 0.42, unit: 'ng/mL', refLow: 0, refHigh: 0.04, flag: 'critical' },
    ],
    followUpDays: 2,
    consultationFee: 500,
  },
  pediatric_kitc: {
    id: 'pediatric_kitc',
    title: 'Pediatric & Elderly-Friendly Kit C (Strip-to-Bag Guard + Audio Picture Guide)',
    bookingSource: 'qr',
    patientName: 'Baby Aarav Verma (Sim)',
    age: 5,
    sex: 'male',
    readingHelp: 'yes',
    language: 'te',
    complaint: 'Child high fever, ear pain and wet cough since 2 days',
    vitals: { systolic: 96, diastolic: 62, pulse: 116, temperatureF: 102.2, spo2: 98, weightKg: 18 },
    diagnosis: 'Acute Otitis Media with Febrile Pharyngitis',
    icdCode: 'H66.9',
    labTests: [
      { test: 'Hemoglobin', value: 11.4, unit: 'g/dL', refLow: 11, refHigh: 14, flag: 'normal' },
    ],
    followUpDays: 3,
    consultationFee: 350,
  },
};

function assertSimulationAllowed(): void {
  const autoDemo = process.env.AUTO_SEED_DEMO === 'true';
  if (env.NODE_ENV === 'production' && !autoDemo) {
    throw createError(403, 'SIMULATION_DISABLED', 'Live walkthrough simulation requires development mode or AUTO_SEED_DEMO=true.');
  }
}

const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

const StepBodySchema = z.object({
  scenarioId: z.enum(['fever_lab', 'cardiac_p1', 'pediatric_kitc']).default('fever_lab'),
  stepIndex: z.number().int().min(0).max(7),
  context: z.record(z.any()).default({}),
  realWhatsappPhone: z.string().max(24).optional(),
  preferredLanguage: z.enum(['en', 'hi', 'te']).optional(),
});

const ResetBodySchema = z.object({
  createdIds: z.object({
    appointmentId: z.string().regex(OBJECT_ID_REGEX, 'Invalid appointmentId').optional(),
    visitId: z.string().regex(OBJECT_ID_REGEX, 'Invalid visitId').optional(),
    patientId: z.string().regex(OBJECT_ID_REGEX, 'Invalid patientId').optional(),
  }).optional(),
});

async function resolveActorByRole(hospitalId: string, preferredRoles: string[]) {
  for (const role of preferredRoles) {
    const user = await User.findOne({ hospitalId, role, active: true }).lean();
    if (user) return user;
  }
  return User.findOne({ hospitalId, active: true }).lean();
}

export async function runSimulationStep(req: Request, res: Response, next: NextFunction) {
  const startedAt = Date.now();
  try {
    assertSimulationAllowed();
    const { scenarioId, stepIndex, context, realWhatsappPhone, preferredLanguage } = StepBodySchema.parse(req.body || {});
    const spec = SCENARIOS[scenarioId];
    const lang: Language = preferredLanguage || spec.language;

    const hospital = await Hospital.findOne({}).sort({ createdAt: 1 }).lean();
    if (!hospital) throw createError(404, 'NO_HOSPITAL', 'No clinic seeded in database.');
    const hospitalId = hospital._id.toString();

    const ctx: Record<string, any> = {
      ...context,
      createdIds: { ...(context.createdIds || {}) },
    };

    const syntheticPhone = `98765${String(Math.floor(10000 + Math.random() * 89999))}`;
    const targetPhone = realWhatsappPhone && realWhatsappPhone.replace(/\D/g, '').length >= 10
      ? realWhatsappPhone.trim()
      : syntheticPhone;
    const notifyConsent = Boolean(realWhatsappPhone && realWhatsappPhone.replace(/\D/g, '').length >= 10);

    let stageSummary: Record<string, any> = {};

    // Stage 0: Pre-Arrival OP Booking (QR or Voice Calling Agent)
    if (stepIndex === 0) {
      const booking = await createBookingRecord({
        hospitalId,
        bookingSource: spec.bookingSource,
        patientName: spec.patientName,
        age: spec.age,
        sex: spec.sex,
        phone: targetPhone,
        preferredLanguage: lang,
        complaint: spec.complaint,
        readingHelp: spec.readingHelp,
        department: recommendSpecialist({ complaint: spec.complaint, ageYears: spec.age, sex: spec.sex }).department,
        slotWindow: spec.bookingSource === 'voice_agent' ? 'Next Available (Voice Call)' : '09:30 AM – 10:30 AM',
        consentMethod: spec.bookingSource === 'voice_agent' ? 'verbal' : 'digital',
        notifyConsent: true, // Logs Outbox always; simulateOnly prevents external Twilio calls unless realWhatsappPhone supplied
        autoConfirmBooked: true,
        simulateOutboxOnly: !notifyConsent,
      });

      await Appointment.updateOne({ _id: booking.appt._id }, { $set: { isDemoSeed: true } });
      ctx.appointmentId = booking.appt._id.toString();
      ctx.bookingCode = booking.appt.bookingCode;
      ctx.barcodeValue = booking.appt.barcodeValue;
      ctx.otp = booking.otp;
      ctx.phone = targetPhone;
      ctx.pin = targetPhone.replace(/\D/g, '').slice(-4);
      ctx.doctorId = booking.selectedDoctor?._id?.toString();
      ctx.doctorName = booking.selectedDoctor?.name || 'Attending Doctor';
      ctx.roomNumber = booking.selectedDoctor?.roomNumber || 'Cabin 1';
      ctx.realExternalNotify = notifyConsent;
      ctx.createdIds.appointmentId = ctx.appointmentId;

      stageSummary = {
        stage: 'OP_BOOKING',
        label: spec.bookingSource === 'voice_agent' ? 'Voice Call AI Booking' : 'QR OP Self-Registration',
        bookingCode: booking.appt.bookingCode,
        barcodeValue: booking.appt.barcodeValue,
        otp: booking.otp,
        qrPayload: `/book/status/${booking.appt.bookingCode}`,
        doctorName: ctx.doctorName,
        roomNumber: ctx.roomNumber,
        recommendation: booking.recommendation,
        realExternalNotify: notifyConsent,
      };
    }

    // Stage 1: Reception 1-Scan Check-In -> REGISTERED Visit + OP Token + Tracker
    else if (stepIndex === 1) {
      if (!ctx.appointmentId) throw createError(400, 'MISSING_STEP_0', 'Run Step 1 (OP Booking) first.');
      const appt = await Appointment.findById(ctx.appointmentId);
      if (!appt) throw createError(404, 'APPT_NOT_FOUND', 'Simulation appointment missing.');

      const recep = await resolveActorByRole(hospitalId, ['receptionist', 'admin']);
      appt.status = 'CHECKED_IN';
      appt.checkedInAt = new Date();
      if (recep) appt.checkedInBy = recep._id as any;
      await appt.save();

      const materialized = await materializeVisitFromAppointment({
        appt,
        hospitalId,
        actorId: recep?._id?.toString(),
        actorRole: 'receptionist',
      });

      const visitId = materialized.visit?._id?.toString() || '';
      const patientId = materialized.patient._id.toString();
      await Promise.all([
        Visit.updateOne({ _id: visitId }, { $set: { isDemoSeed: !ctx.realExternalNotify } }),
        Patient.updateOne({ _id: patientId }, { $set: { isDemoSeed: true } }),
      ]);

      await notifyVisitStageWhatsapp({
        hospitalId,
        visitId,
        toState: 'REGISTERED',
        version: materialized.visit?.version,
        simulateOnly: !ctx.realExternalNotify,
      });

      ctx.visitId = visitId;
      ctx.patientId = patientId;
      ctx.uhid = materialized.patient.uhid;
      ctx.shortToken = materialized.shortToken;
      ctx.trackerCode = materialized.trackerCode;
      ctx.createdIds.visitId = visitId;
      ctx.createdIds.patientId = patientId;

      emitQueueUpdate(hospitalId, {
        visitId,
        patientId,
        patientName: spec.patientName,
        fromState: 'REGISTERED',
        toState: 'REGISTERED',
        priority: 'ROUTINE',
        hospitalId,
        timestamp: new Date().toISOString(),
      });

      stageSummary = {
        stage: 'RECEPTION_CHECKIN',
        label: 'Reception 1-Scan Check-In',
        visitId,
        uhid: materialized.patient.uhid,
        shortToken: materialized.shortToken,
        trackerCode: materialized.trackerCode,
        trackerUrl: `/t/${materialized.trackerCode}`,
        eta: materialized.visit?.etaCache,
      };
    }

    // Stage 2: Nurse Triage -> Vitals + P1..P5 Fair Queue Priority + ETA Window -> TRIAGED
    else if (stepIndex === 2) {
      if (!ctx.visitId || !ctx.patientId) throw createError(400, 'MISSING_STEP_1', 'Run Reception Check-In first.');
      const nurse = await resolveActorByRole(hospitalId, ['nurse', 'admin']);
      const visit = await Visit.findById(ctx.visitId);
      if (!visit || !nurse) throw createError(404, 'VISIT_NOT_FOUND', 'Simulation visit missing.');

      const vitals = await Vitals.create({
        visitId: visit._id,
        ...spec.vitals,
        recordedBy: nurse._id,
        source: 'typed',
      });

      const computedLevel = computePriorityLevel({
        systolic: spec.vitals.systolic,
        diastolic: spec.vitals.diastolic,
        pulse: spec.vitals.pulse,
        spo2: spec.vitals.spo2,
        temperatureF: spec.vitals.temperatureF,
        weightKg: spec.vitals.weightKg,
      });
      visit.priorityLevel = computedLevel;
      visit.priority = computedLevel === 'P1' ? 'CRITICAL' : computedLevel === 'P2' ? 'URGENT' : 'ROUTINE';
      visit.priorityConfirmedBy = nurse._id;
      visit.priorityConfirmedAt = new Date();
      visit.priorityConfirmReason = `Simulation Triage Rule (${computedLevel})`;
      await visit.save();

      const updatedVisit = await transitionVisit({
        visitId: visit._id.toString(),
        targetState: 'TRIAGED',
        actorId: nurse._id.toString(),
        actorRole: nurse.role as any,
        hospitalId,
        version: visit.version,
      });

      await recomputeHospitalQueueEtas({
        hospitalId,
        trigger: 'TRANSITION',
        affectedVisitId: visit._id.toString(),
      });
      const withEta = await Visit.findById(visit._id).lean();

      emitQueueUpdate(hospitalId, {
        visitId: visit._id.toString(),
        patientId: ctx.patientId,
        patientName: spec.patientName,
        fromState: 'REGISTERED',
        toState: 'TRIAGED',
        priority: updatedVisit.priority as any,
        hospitalId,
        timestamp: new Date().toISOString(),
      });

      stageSummary = {
        stage: 'NURSE_TRIAGE',
        label: 'Nurse Vitals & Fair Priority',
        vitals: spec.vitals,
        computedPriorityLevel: computedLevel,
        etaCache: withEta?.etaCache,
        vitalsId: vitals._id.toString(),
      };
    }

    // Stage 3: Doctor Studio -> Cabin Availability Demo + Call Next + AI Suggestion + Deterministic Safety Gate
    else if (stepIndex === 3) {
      if (!ctx.visitId) throw createError(400, 'MISSING_STEP_2', 'Run Triage first.');
      const doc = (ctx.doctorId ? await User.findById(ctx.doctorId).lean() : null) ||
        (await resolveActorByRole(hospitalId, ['doctor', 'admin']));
      const visit = await Visit.findById(ctx.visitId);
      if (!visit || !doc) throw createError(404, 'DOCTOR_OR_VISIT_MISSING', 'Visit or doctor missing.');

      // Demonstrate doctor queue broadcast + cabin active state
      emitNotification(hospitalId, 'nurse', {
        type: 'info',
        message: `${doc.name} (${(doc as any).roomNumber || 'Cabin 1'}) calling ${ctx.shortToken} now`,
      });

      const inDoctor = await transitionVisit({
        visitId: visit._id.toString(),
        targetState: 'WITH_DOCTOR',
        actorId: doc._id.toString(),
        actorRole: doc.role as any,
        hospitalId,
        version: visit.version,
      });

      const drugs = await Drug.find({ hospitalId, stock: { $gt: 5 } })
        .sort({ clinicalStatus: 1, stock: -1 })
        .limit(6)
        .lean();

      const aiPlan = await suggestClinicalPlan({
        complaint: spec.complaint,
        ageYears: spec.age,
        sex: spec.sex,
        allergies: ['Penicillin'],
        vitals: spec.vitals,
        availableDrugs: drugs.map((d) => ({
          code: d.code,
          name: d.name,
          class: d.class,
          dosageForm: d.dosageForm,
          unit: d.unit,
          allergyClasses: d.allergyClasses || [],
          stock: d.stock,
          clinicalStatus: d.clinicalStatus,
          maxSingleDoseMg: d.maxSingleDoseMg,
          minAgeYears: d.minAgeYears,
        })),
      });

      // Deterministic Safety Rule Demonstration: test penicillin blocker vs safe draft
      const safeDrugs = drugs.filter((d) => !/amox|penicillin/i.test(`${d.name} ${d.class || ''}`)).slice(0, 2);
      const selectedMeds = safeDrugs.map((d) => ({
        drugCode: d.code,
        name: d.name,
        doseMg: d.dosageForm === 'syrup' ? 100 : 500,
        frequency: d.code.toLowerCase().includes('cet') ? 'HS' : 'BD',
        days: 3,
        dosageForm: (d.dosageForm || 'tablet') as any,
        quantityPerDose: d.dosageForm === 'syrup' ? 5 : 1,
        unit: (d.unit || 'tablet') as any,
        foodRelation: 'after_food' as const,
        instructions: 'Take after meal',
      }));

      const drugInfoMap = new Map<string, DrugInfo>();
      for (const d of safeDrugs) {
        drugInfoMap.set(d.code, {
          code: d.code,
          name: d.name,
          class: d.class,
          dosageForm: d.dosageForm as any,
          unit: d.unit as any,
          packSize: d.packSize,
          maxSingleDoseMg: d.maxSingleDoseMg,
          maxDailyDoseMg: d.maxDailyDoseMg,
          maxSingleMgPerKg: d.maxSingleMgPerKg,
          maxDailyMgPerKg: d.maxDailyMgPerKg,
          minAgeYears: d.minAgeYears,
          allergyClasses: d.allergyClasses || [],
          interactions: d.interactions || [],
          stock: d.stock,
          reorderLevel: d.reorderLevel,
          clinicalStatus: d.clinicalStatus,
        });
      }

      const simulatedBlockDemo = runPrescriptionSafetyChecks(
        ['Penicillin'],
        [{ drugCode: 'DEMO_AMOX', name: 'Amoxicillin 500mg', doseMg: 500, frequency: 'TDS', days: 5 }],
        new Map([
          [
            'DEMO_AMOX',
            {
              code: 'DEMO_AMOX',
              name: 'Amoxicillin 500mg',
              class: 'Penicillin',
              allergyClasses: ['penicillin'],
              interactions: [],
              stock: 50,
              reorderLevel: 5,
              clinicalStatus: 'verified',
            },
          ],
        ]),
        { ageYears: spec.age, weightKg: spec.vitals.weightKg },
      );

      const safeFlags = runPrescriptionSafetyChecks(
        ['Penicillin'],
        selectedMeds,
        drugInfoMap,
        { ageYears: spec.age, weightKg: spec.vitals.weightKg },
      );

      const consult = await Consultation.create({
        visitId: inDoctor._id,
        complaint: spec.complaint,
        diagnosis: spec.diagnosis,
        medications: selectedMeds,
        labOrders: spec.labTests.map((t) => ({ test: t.test })),
        followUpDays: spec.followUpDays,
      });

      ctx.consultationId = consult._id.toString();
      ctx.selectedMeds = selectedMeds;

      emitQueueUpdate(hospitalId, {
        visitId: inDoctor._id.toString(),
        patientId: ctx.patientId,
        patientName: spec.patientName,
        fromState: 'TRIAGED',
        toState: 'WITH_DOCTOR',
        priority: inDoctor.priority as any,
        hospitalId,
        timestamp: new Date().toISOString(),
      });

      stageSummary = {
        stage: 'DOCTOR_STUDIO',
        label: 'Doctor Cabin + AI Advisor + Safety Gate',
        doctorName: doc.name,
        aiSuggestions: {
          provider: aiPlan.provider,
          diagnoses: aiPlan.differentialHints,
          recommendedLabs: aiPlan.suggestedLabOrders,
        },
        blockedExampleCaught: simulatedBlockDemo,
        safeRxCheck: safeFlags,
        selectedMedications: selectedMeds,
      };
    }

    // Stage 4: Lab Diagnostics (WITH_DOCTOR -> LAB_PENDING -> DOCTOR_REVIEW -> PHARMACY + Medicine Code)
    else if (stepIndex === 4) {
      if (!ctx.visitId || !ctx.consultationId) throw createError(400, 'MISSING_STEP_3', 'Run Doctor Studio first.');
      const doc = await resolveActorByRole(hospitalId, ['doctor', 'admin']);
      const labTech = await resolveActorByRole(hospitalId, ['lab_technician', 'admin']);
      const initialVisit = await Visit.findById(ctx.visitId);
      if (!initialVisit || !doc || !labTech) throw createError(404, 'VISIT_OR_STAFF_MISSING', 'Visit/staff missing.');

      const labVisit = await transitionVisit({
        visitId: initialVisit._id.toString(),
        targetState: 'LAB_PENDING',
        actorId: doc._id.toString(),
        actorRole: doc.role as any,
        hospitalId,
        version: initialVisit.version,
      });

      for (const lt of spec.labTests) {
        await LabResult.create({
          visitId: labVisit._id,
          test: lt.test,
          value: lt.value,
          unit: lt.unit,
          refLow: lt.refLow,
          refHigh: lt.refHigh,
          flag: lt.flag,
          recordedBy: labTech._id,
        });
      }

      const reviewVisit = await transitionVisit({
        visitId: labVisit._id.toString(),
        targetState: 'DOCTOR_REVIEW',
        actorId: labTech._id.toString(),
        actorRole: labTech.role as any,
        hospitalId,
        version: labVisit.version,
      });

      const medicineCode = reviewVisit.medicineCode || (await allocateUniqueMedicineCode());
      reviewVisit.medicineCode = medicineCode;
      await reviewVisit.save();

      await Consultation.updateOne(
        { _id: ctx.consultationId },
        { $set: { approvedBy: doc._id, approvedAt: new Date() } },
      );

      const pharmacyVisit = await transitionVisit({
        visitId: reviewVisit._id.toString(),
        targetState: 'PHARMACY',
        actorId: doc._id.toString(),
        actorRole: doc.role as any,
        hospitalId,
        version: reviewVisit.version,
      });

      ctx.medicineCode = medicineCode;

      emitQueueUpdate(hospitalId, {
        visitId: pharmacyVisit._id.toString(),
        patientId: ctx.patientId,
        patientName: spec.patientName,
        fromState: 'DOCTOR_REVIEW',
        toState: 'PHARMACY',
        priority: pharmacyVisit.priority as any,
        hospitalId,
        timestamp: new Date().toISOString(),
      });

      stageSummary = {
        stage: 'LAB_DIAGNOSTICS',
        label: 'Lab LOINC Flags & Doctor Final Approval',
        labResults: spec.labTests,
        approvedForPharmacy: true,
        medicineCode,
      };
    }

    // Stage 5: Pharmacy FEFO + Strip-to-Bag Mismatch Guard + Kit A/B/C + WhatsApp Medicine Card PNG
    else if (stepIndex === 5) {
      if (!ctx.visitId) throw createError(400, 'MISSING_STEP_4', 'Run Lab & Approval first.');
      const pharm = await resolveActorByRole(hospitalId, ['pharmacist', 'admin']);
      const visit = await Visit.findById(ctx.visitId);
      const consult = await Consultation.findById(ctx.consultationId).lean();
      if (!visit || !pharm) throw createError(404, 'VISIT_OR_PHARM_MISSING', 'Visit/pharmacist missing.');

      const meds = consult?.medications || [];
      const drugs = await Drug.find({ hospitalId, code: { $in: meds.map((m) => m.drugCode) } }).lean();
      const drugByCode = new Map(drugs.map((d) => [d.code, d]));

      const schedule = buildDoseSchedule(
        meds.map((m) => {
          const d = drugByCode.get(m.drugCode);
          return {
            drugCode: m.drugCode,
            name: m.name,
            doseMg: m.doseMg,
            dosageForm: (m.dosageForm || d?.dosageForm || 'tablet') as any,
            quantityPerDose: m.quantityPerDose || 1,
            unit: (m.unit || d?.unit || 'tablet') as any,
            packSize: d?.packSize || 1,
            foodRelation: (m.foodRelation || 'after_food') as any,
            frequency: m.frequency,
            days: m.days,
            instructions: m.instructions,
            appearance: d?.batches?.[0]?.appearance || { shape: 'round', colour: 'white' },
          };
        }),
        { language: lang, timezone: hospital.settings?.timezone },
      );

      const risk = computeMedicationRisk({
        ageYears: spec.age,
        medicationsCount: meds.length,
        readingHelp: spec.readingHelp,
        hasCaregiver: true,
      });

      const slotsPresent = (Object.keys(schedule.slots) as BagSlot[]).filter((s) => schedule.slots[s].length > 0);

      await Dispense.create({
        visitId: visit._id,
        hospitalId,
        dispensedBy: pharm._id,
        items: meds.map((m) => {
          const d = drugByCode.get(m.drugCode);
          return {
            drugCode: m.drugCode,
            name: m.name,
            qty: Math.max(1, (m.quantityPerDose || 1) * m.days),
            unitPrice: d?.unitPrice || 5,
          };
        }),
        kitLevel: risk.kitLevel,
        riskScore: risk.score,
        riskReasons: risk.reasons,
        packConfirmed: true,
        packConfirmedSlots: slotsPresent,
        teachBack: {
          required: risk.kitLevel === 'C',
          status: risk.kitLevel === 'C' ? 'passed' : 'not_required',
          attempts: risk.kitLevel === 'C' ? 1 : 0,
        },
        dispensedAt: new Date(),
      });

      await transitionVisit({
        visitId: visit._id.toString(),
        targetState: 'BILLING',
        actorId: pharm._id.toString(),
        actorRole: pharm.role as any,
        hospitalId,
        version: visit.version,
      });

      const medCode = ctx.medicineCode || visit.medicineCode;
      if (medCode) {
        await enqueueMedicineCardWhatsapp({
          hospitalId,
          visitId: visit._id.toString(),
          medicineCode: medCode,
          simulateOnly: !ctx.realExternalNotify,
        });
      }

      emitQueueUpdate(hospitalId, {
        visitId: visit._id.toString(),
        patientId: ctx.patientId,
        patientName: spec.patientName,
        fromState: 'PHARMACY',
        toState: 'BILLING',
        priority: visit.priority as any,
        hospitalId,
        timestamp: new Date().toISOString(),
      });

      stageSummary = {
        stage: 'PHARMACY_KIT',
        label: 'Pharmacy Strip-to-Bag Verify & Medicine Card PNG',
        kitLevel: risk.kitLevel,
        riskScore: risk.score,
        packConfirmedSlots: slotsPresent,
        stripToBagGuard: {
          simulatedMismatchCaught: `${meds[0]?.name || 'Tablet'} placed in Night bag -> Audio/Visual alert -> Corrected!`,
          verifiedCount: meds.length,
        },
        medicineCode: medCode,
        medicineHubUrl: `/m/${medCode}`,
      };
    }

    // Stage 6: Billing & UPI Settlement -> COMPLETED + Care Card Generation
    else if (stepIndex === 6) {
      if (!ctx.visitId) throw createError(400, 'MISSING_STEP_5', 'Run Pharmacy first.');
      const billing = await resolveActorByRole(hospitalId, ['billing', 'admin']);
      const visit = await Visit.findById(ctx.visitId);
      if (!visit || !billing) throw createError(404, 'VISIT_OR_BILLING_MISSING', 'Visit/billing staff missing.');

      const billItems = [
        { description: 'OPD Consultation Fee', amount: spec.consultationFee, qty: 1 },
        { description: 'Diagnostics / Lab Panel', amount: spec.labTests.length * 150, qty: spec.labTests.length },
        { description: 'Dawa Saathi Medication Kit', amount: 120, qty: 1 },
      ];
      const total = billItems.reduce((sum, i) => sum + i.amount, 0);

      const bill = await Bill.create({
        visitId: visit._id,
        hospitalId,
        items: billItems,
        total,
        paymentMethod: 'upi',
        status: 'PAID',
        paidAt: new Date(),
        externalPaymentId: `UPI-SIM-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      });

      await transitionVisit({
        visitId: visit._id.toString(),
        targetState: 'COMPLETED',
        actorId: billing._id.toString(),
        actorRole: billing.role as any,
        hospitalId,
        version: visit.version,
      });

      const careCard = signCareCardToken({
        visitId: visit._id.toString(),
        patientId: visit.patientId.toString(),
        hospitalId,
      });
      const careCardPngUrl = buildPublicUrl(`/api/v1/care-card/card.png?token=${encodeURIComponent(careCard.token)}`);
      const careCardPageUrl = buildPublicUrl(`/care-card?token=${encodeURIComponent(careCard.token)}`);

      if (ctx.realExternalNotify && ctx.phone && !smsAdapter.isSimulated) {
        await smsAdapter.send({
          to: ctx.phone,
          channel: 'whatsapp',
          message: `${hospital.name} · ${ctx.shortToken}: Digital Care Card ready! Open: ${careCardPageUrl}`,
          mediaUrl: careCardPngUrl,
          language: lang,
          templateId: 'WA_CARE_CARD',
        }).catch(() => {});
      }

      ctx.billId = bill._id.toString();
      ctx.careCardToken = careCard.token;
      ctx.careCardPngUrl = careCardPngUrl;

      emitQueueUpdate(hospitalId, {
        visitId: visit._id.toString(),
        patientId: ctx.patientId,
        patientName: spec.patientName,
        fromState: 'BILLING',
        toState: 'COMPLETED',
        priority: visit.priority as any,
        hospitalId,
        timestamp: new Date().toISOString(),
      });

      stageSummary = {
        stage: 'BILLING_UPI',
        label: 'Tariff Calculation, UPI Payment & Digital Care Card',
        total,
        items: billItems,
        paymentMethod: 'UPI',
        externalPaymentId: bill.externalPaymentId,
        careCardUrl: `/care-card?token=${encodeURIComponent(careCard.token)}`,
        careCardPngUrl: `/api/v1/care-card/card.png?token=${encodeURIComponent(careCard.token)}`,
      };
    }

    // Stage 7: Post-Visit Patient Portals (/t/:code, /m/:code Unlock, /care-card PNG, Complete WhatsApp E2E Thread)
    else if (stepIndex === 7) {
      const trackerData = ctx.trackerCode ? await getPublicTrackerData(ctx.trackerCode).catch(() => null) : null;
      const hubData = ctx.medicineCode && ctx.pin
        ? await unlockMedicineHub(ctx.medicineCode, ctx.pin).catch(() => null)
        : null;

      stageSummary = {
        stage: 'PATIENT_PORTAL',
        label: 'Patient Phone Loop: Tracker, Audio Medicine Hub & Care Card PNG',
        trackerData,
        medicineHubUnlocked: Boolean(hubData),
        medicineCode: ctx.medicineCode,
        pin: ctx.pin,
        trackerUrl: buildTrackerShortUrl(ctx.trackerCode || 'DEMO'),
        medicineHubUrl: ctx.medicineCode ? buildMedicineHubShortUrl(ctx.medicineCode) : null,
        careCardUrl: ctx.careCardToken ? `/care-card?token=${encodeURIComponent(ctx.careCardToken)}` : null,
        careCardPngUrl: ctx.careCardToken ? `/api/v1/care-card/card.png?token=${encodeURIComponent(ctx.careCardToken)}` : null,
      };
    }

    // Fetch live WhatsApp outbox thread created so far during this simulation run
    const outboxOr: Record<string, unknown>[] = [];
    if (ctx.bookingCode) outboxOr.push({ 'metadata.bookingCode': ctx.bookingCode });
    if (ctx.visitId) outboxOr.push({ visitId: ctx.visitId });
    const whatsappThread = outboxOr.length > 0
      ? await NotificationOutbox.find({ hospitalId, $or: outboxOr })
          .select('eventType channel status provider badge message sentAt createdAt metadata templateId recipientPhone')
          .sort({ createdAt: 1 })
          .limit(30)
          .lean()
      : [];

    res.json({
      ok: true,
      scenarioId,
      stepIndex,
      durationMs: Date.now() - startedAt,
      todayKey: getHospitalDateKey(new Date(), hospital.settings?.timezone),
      context: ctx,
      stageSummary,
      whatsappThread,
    });
  } catch (err) {
    next(err);
  }
}

export async function resetSimulationData(req: Request, res: Response, next: NextFunction) {
  try {
    assertSimulationAllowed();
    const { createdIds } = ResetBodySchema.parse(req.body || {});
    let deletedCounts = 0;

    if (createdIds?.visitId) {
      const vId = createdIds.visitId;
      const [vRes, vitRes, cRes, lRes, dRes, bRes, nRes] = await Promise.all([
        Visit.deleteOne({ _id: vId }),
        Vitals.deleteMany({ visitId: vId }),
        Consultation.deleteMany({ visitId: vId }),
        LabResult.deleteMany({ visitId: vId }),
        Dispense.deleteMany({ visitId: vId }),
        Bill.deleteMany({ visitId: vId }),
        NotificationOutbox.deleteMany({ visitId: vId }),
      ]);
      deletedCounts += (vRes.deletedCount || 0) + vitRes.deletedCount + cRes.deletedCount + lRes.deletedCount + dRes.deletedCount + bRes.deletedCount + nRes.deletedCount;
    }
    if (createdIds?.appointmentId) {
      const [aRes, nApptRes] = await Promise.all([
        Appointment.deleteOne({ _id: createdIds.appointmentId }),
        NotificationOutbox.deleteMany({ idempotencyKey: { $regex: `^${createdIds.appointmentId}:` } }),
      ]);
      deletedCounts += (aRes.deletedCount || 0) + nApptRes.deletedCount;
    }
    if (createdIds?.patientId) {
      const candidate = await Patient.findById(createdIds.patientId).select('name isDemoSeed');
      if (candidate) {
        const hasOtherVisits = await Visit.exists({ patientId: candidate._id });
        const isSimNamed = /\(Sim\)$/i.test(String(candidate.name || ''));
        if (!hasOtherVisits && (candidate.isDemoSeed || isSimNamed)) {
          const pRes = await Patient.deleteOne({ _id: candidate._id });
          deletedCounts += pRes.deletedCount || 0;
        }
      }
    }

    res.json({ ok: true, deletedCounts });
  } catch (err) {
    next(err);
  }
}

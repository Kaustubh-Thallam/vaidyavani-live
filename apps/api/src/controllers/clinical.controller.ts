import type { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import {
  AiClinicalSuggestRequestSchema,
  VitalsSchema,
  ConsultationSchema,
  ConsultationTemplateSchema,
  LabResultSchema,
  DispenseSchema,
  ReceiveStockBatchSchema,
  DispenseTeachBackSchema,
  BillSchema,
  ANY_PRIORITIES,
  DEFAULT_HIGH_ALERT_CLASSES,
  formatShortOpToken,
  normalizePriorityLevel,
  toLegacyPriority,
  buildDoseSchedule,
  computeMedicationRisk,
  computePackQuantity,
  parseFrequencySlots,
  type BillPreviewItem,
  type BillPreviewResponse,
} from '@vaidyavani/shared';
import { Vitals } from '../models/Vitals.js';
import { Consultation } from '../models/Consultation.js';
import { ConsultationTemplate } from '../models/ConsultationTemplate.js';
import { LabResult } from '../models/LabResult.js';
import { Dispense, type IDispenseBatchAllocation } from '../models/Dispense.js';
import { Bill } from '../models/Bill.js';
import { Visit } from '../models/Visit.js';
import { Patient } from '../models/Patient.js';
import { Drug } from '../models/Drug.js';
import { Hospital } from '../models/Hospital.js';
import { User } from '../models/User.js';
import { AuditLog } from '../models/AuditLog.js';
import { writeAudit } from '../services/audit.js';
import { transitionVisit } from '../services/state-machine.js';
import { runWithOptionalTransaction } from '../utils/db-transaction.js';
import { checkAndNotifyPriorityGaming } from '../services/security-monitor.js';
import { emitQueueUpdate, emitNotification, formatNameInitials } from '../sockets/index.js';
import { assertVisitInHospital } from '../middleware/hospital-scope.js';
import { recomputeHospitalQueueEtas, settleOpenEtaSnapshots } from '../services/eta-tracker.js';
import { enqueueTurnNotification, formatTurnMessage } from '../services/notification-orchestrator.js';
import {
  buildTrackerShortUrl,
  allocateUniqueMedicineCode,
  buildMedicineHubShortUrl,
} from '../services/short-code.js';
import { scheduleKitRemindersForVisit } from '../services/dose-reminder-scheduler.js';
import { enqueueMedicineCardWhatsapp } from '../services/whatsapp-journey.js';
import { getCachedJson, invalidateCachePrefix, setCachedJson } from '../services/cache.js';
import { suggestClinicalPlan, streamClinicalPlan } from '../ai/clinical-advisor.js';
import {
  computePriorityLevel,
  computeLabFlag,
  runPrescriptionSafetyChecks,
  checkDuplicateTherapy,
  hasBlockingFlags,
  type DrugInfo,
} from '../rules/index.js';
import { createError } from '../middleware/error-handler.js';
import { resolveHospitalFeatures } from '../utils/hospital-features.js';

async function emitVisitQueueUpdate(
  hospitalId: string,
  visit: {
    _id: any;
    patientId: any;
    dailyToken?: string;
    opNumber?: number;
    shortToken?: string;
    priority: string;
    priorityLevel?: string;
    assignedDoctor?: any;
  },
  fromState: any,
  toState: any,
) {
  const [patient, doctor] = await Promise.all([
    Patient.findById(visit.patientId).select('name token').lean(),
    visit.assignedDoctor ? User.findById(visit.assignedDoctor).select('roomNumber').lean() : Promise.resolve(null),
  ]);
  const shortToken = visit.shortToken || formatShortOpToken(visit.opNumber, visit.dailyToken || patient?.token);
  emitQueueUpdate(hospitalId, {
    visitId: visit._id.toString(),
    patientId: visit.patientId.toString(),
    patientName: patient?.name || '',
    fromState,
    toState,
    priority: visit.priority as any,
    priorityLevel: (visit.priorityLevel || normalizePriorityLevel(visit.priority)) as any,
    opNumber: visit.opNumber,
    shortToken,
    roomNumber: doctor?.roomNumber,
    hospitalId,
    timestamp: new Date().toISOString(),
  });
}

// ── Vitals ──
export async function recordVitals(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const data = VitalsSchema.omit({ recordedBy: true }).parse(req.body);

    const visit = await Visit.findOne({ _id: data.visitId, hospitalId });
    if (!visit) { res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Visit not found.' } }); return; }

    const vitals = await Vitals.create({ ...data, recordedBy: req.user!.userId });

    const computedLevel = computePriorityLevel({
      systolic: data.systolic, diastolic: data.diastolic, pulse: data.pulse,
      weightKg: data.weightKg, temperatureF: data.temperatureF, spo2: data.spo2,
    });
    const rawOverride = typeof req.body?.priorityLevel === 'string' ? req.body.priorityLevel : undefined;
    const hasValidOverride = rawOverride && (ANY_PRIORITIES as readonly string[]).includes(rawOverride);
    const overrideReason = typeof req.body?.priorityConfirmReason === 'string'
      ? req.body.priorityConfirmReason.trim()
      : '';

    const finalPriorityLevel = hasValidOverride && overrideReason.length >= 3
      ? normalizePriorityLevel(rawOverride as any)
      : computedLevel;
    const priority = toLegacyPriority(finalPriorityLevel);

    visit.priority = priority;
    visit.priorityLevel = finalPriorityLevel;
    if (hasValidOverride && overrideReason.length >= 3) {
      visit.priorityConfirmedBy = req.user!.userId as any;
      visit.priorityConfirmReason = overrideReason;
      visit.priorityConfirmedAt = new Date();
    }
    await visit.save();

    // Auto-transition REGISTERED → TRIAGED
    if (visit.state === 'REGISTERED') {
      await transitionVisit({
        visitId: visit._id.toString(), targetState: 'TRIAGED',
        actorId: req.user!.userId, actorRole: req.user!.role as any,
        hospitalId, version: visit.version, ip: (req.ip || '') as string,
      });
      await emitVisitQueueUpdate(hospitalId, visit, 'REGISTERED', 'TRIAGED');
    }

    await recomputeHospitalQueueEtas({
      hospitalId,
      trigger: finalPriorityLevel === 'P1' ? 'PRIORITY_CHANGE' : 'TRANSITION',
      reason: finalPriorityLevel === 'P1' ? 'Critical P1 vitals detected' : undefined,
      affectedVisitId: visit._id.toString(),
    });

    await writeAudit({
      actorId: req.user!.userId, role: req.user!.role as any,
      action: 'CREATE', entityType: 'Vitals', entityId: vitals._id.toString(),
      after: {
        systolic: data.systolic,
        diastolic: data.diastolic,
        pulse: data.pulse,
        priority,
        priorityLevel: finalPriorityLevel,
      },
      ip: (req.ip || '') as string, hospitalId,
    });

    if (hasValidOverride && overrideReason.length >= 3) {
      await writeAudit({
        actorId: req.user!.userId,
        role: req.user!.role as any,
        action: 'UPDATE',
        entityType: 'Visit',
        entityId: visit._id.toString(),
        before: { priorityLevel: computedLevel },
        after: { priorityLevel: finalPriorityLevel },
        reason: overrideReason,
        ip: (req.ip || '') as string,
        hospitalId,
      });
      await checkAndNotifyPriorityGaming(hospitalId, req.user!.userId);
    }

    res.status(201).json({ vitals, priority, priorityLevel: finalPriorityLevel, computedPriorityLevel: computedLevel });
  } catch (err) { next(err); }
}

export async function getVitals(req: Request, res: Response, next: NextFunction) {
  try {
    const visitId = req.params.visitId as string;
    await assertVisitInHospital(visitId, req.user!.hospitalId);
    const vitals = await Vitals.findOne({ visitId }).sort({ createdAt: -1 }).lean();
    res.json(vitals);
  } catch (err) { next(err); }
}

// ── Consultation ──
export async function saveConsultation(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const data = ConsultationSchema.omit({ approvedBy: true, approvedAt: true }).parse(req.body);

    const visit = await Visit.findOne({ _id: data.visitId, hospitalId });
    if (!visit) { res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Visit not found.' } }); return; }

    // Safety checks on medications (including pediatric mg/kg & ageMonths)
    let safetyWarnings: any[] = [];
    const unverifiedDrugCodes: string[] = [];
    if (data.medications.length > 0) {
      const [patient, latestVitals, drugs] = await Promise.all([
        Patient.findById(visit.patientId).lean(),
        Vitals.findOne({ visitId: visit._id }).sort({ createdAt: -1 }).lean(),
        Drug.find({ hospitalId, code: { $in: data.medications.map((m) => m.drugCode) } }).lean(),
      ]);

      const drugMap = new Map<string, DrugInfo>();
      for (const d of drugs) {
        if ((d.clinicalStatus || 'demo_unverified') !== 'verified') {
          unverifiedDrugCodes.push(d.code);
        }
        drugMap.set(d.code, {
          code: d.code, name: d.name, class: d.class,
          dosageForm: d.dosageForm as any,
          unit: d.unit as any,
          packSize: d.packSize,
          highAlert: d.highAlert,
          maxSingleDoseMg: d.maxSingleDoseMg, maxDailyDoseMg: d.maxDailyDoseMg,
          maxSingleMgPerKg: d.maxSingleMgPerKg, maxDailyMgPerKg: d.maxDailyMgPerKg,
          minAgeYears: d.minAgeYears,
          allergyClasses: d.allergyClasses, interactions: d.interactions,
          stock: d.stock, reorderLevel: d.reorderLevel,
          clinicalStatus: d.clinicalStatus,
        });
      }
      const flags = runPrescriptionSafetyChecks(
        patient?.allergies || [],
        data.medications,
        drugMap,
        { ageYears: patient?.age, ageMonths: patient?.ageMonths, weightKg: latestVitals?.weightKg },
      );

      // Phase 3 (Dawa Saathi): 7-day duplicate therapy guard across same patient's recent dispenses
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      const priorVisits = await Visit.find({
        hospitalId,
        patientId: visit.patientId,
        _id: { $ne: visit._id },
      }).select('_id').lean();
      if (priorVisits.length > 0) {
        const recentDispenses = await Dispense.find({
          visitId: { $in: priorVisits.map((v) => v._id) },
          createdAt: { $gte: sevenDaysAgo },
        }).select('items dispensedAt').lean();
        if (recentDispenses.length > 0) {
          const priorCodes = Array.from(new Set(
            recentDispenses.flatMap((d) => (d.items || []).map((it: any) => it.drugCode)).filter(Boolean),
          ));
          const priorDrugs = priorCodes.length > 0
            ? await Drug.find({ hospitalId, code: { $in: priorCodes } }).select('code class').lean()
            : [];
          const priorClassByCode = new Map(priorDrugs.map((d) => [d.code, d.class]));
          const flatDispenses = recentDispenses.flatMap((d) =>
            (d.items || []).map((item: any) => ({
              drugCode: item.drugCode,
              name: item.name,
              drugClass: priorClassByCode.get(item.drugCode),
              dispensedAt: d.dispensedAt,
            })),
          );
          const dupFlags = checkDuplicateTherapy(data.medications, flatDispenses, drugMap);
          flags.push(...dupFlags);
        }
      }

      if (hasBlockingFlags(flags)) {
        const rawReason = typeof req.body?.overrideReason === 'string' ? req.body.overrideReason.trim() : '';
        const canOverride = req.user!.role === 'doctor' || req.user!.role === 'admin';
        if (!canOverride || rawReason.length < 5) {
          res.status(422).json({
            error: {
              code: 'SAFETY_BLOCK',
              message: 'Prescription blocked by safety rules. Fix the order or provide a clinician override reason (min 5 characters).',
              details: flags,
            },
          });
          return;
        }
        await writeAudit({
          actorId: req.user!.userId,
          role: req.user!.role as any,
          action: 'OVERRIDE',
          entityType: 'Consultation',
          entityId: visit._id.toString(),
          reason: rawReason,
          after: { blockedFlags: flags.filter((f) => f.severity === 'BLOCK') },
          ip: (req.ip || '') as string,
          hospitalId,
        });
        await checkAndNotifyPriorityGaming(hospitalId, req.user!.userId);
      }
      safetyWarnings = flags;
    }

    if (!visit.assignedDoctor && req.user!.role === 'doctor') {
      await Visit.updateOne(
        { _id: visit._id, $or: [{ assignedDoctor: { $exists: false } }, { assignedDoctor: null }] },
        { $set: { assignedDoctor: req.user!.userId } },
      );
    }

    const consultation = await Consultation.findOneAndUpdate(
      { visitId: data.visitId }, { ...data },
      { upsert: true, new: true, runValidators: true },
    );

    res.status(200).json({ consultation, safetyWarnings, unverifiedDrugCodes });
  } catch (err) { next(err); }
}

export async function approveConsultation(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const { version } = req.body;

    const consultation = await Consultation.findById(req.params.id);
    if (!consultation) { res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Consultation not found.' } }); return; }

    const visit = await Visit.findOne({ _id: consultation.visitId, hospitalId });
    if (!visit) { res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Visit not found.' } }); return; }

    if (version !== undefined && consultation.version !== version) {
      throw createError(409, 'VERSION_CONFLICT', 'Consultation modified. Refresh and try again.');
    }

    const previousState = visit.state;
    const transitioned = visit.state === 'WITH_DOCTOR' || visit.state === 'DOCTOR_REVIEW';
    const targetState = consultation.labOrders.length > 0 ? 'LAB_PENDING' : 'PHARMACY';
    const nextMedCode = visit.medicineCode || (await allocateUniqueMedicineCode());

    await runWithOptionalTransaction(async (session) => {
      consultation.approvedBy = req.user!.userId as any;
      consultation.approvedAt = new Date();
      consultation.version += 1;
      await consultation.save(session ? { session } : undefined);

      if (!visit.medicineCode) {
        visit.medicineCode = nextMedCode;
        await Visit.updateOne({ _id: visit._id }, { $set: { medicineCode: nextMedCode } }, session ? { session } : undefined);
      }

      if (transitioned) {
        await transitionVisit({
          visitId: visit._id.toString(), targetState,
          actorId: req.user!.userId, actorRole: req.user!.role as any,
          hospitalId, version: visit.version, ip: (req.ip || '') as string,
          session,
        });
        if (!visit.assignedDoctor && req.user!.role === 'doctor') {
          await Visit.updateOne(
            { _id: visit._id, $or: [{ assignedDoctor: { $exists: false } }, { assignedDoctor: null }] },
            { $set: { assignedDoctor: req.user!.userId } },
            session ? { session } : undefined,
          );
          visit.assignedDoctor = req.user!.userId as any;
        }
      }

      await writeAudit({
        actorId: req.user!.userId, role: req.user!.role as any,
        action: 'APPROVE', entityType: 'Consultation', entityId: consultation._id.toString(),
        after: { approvedAt: consultation.approvedAt }, ip: (req.ip || '') as string, hospitalId, session,
      });
    });

    if (transitioned) {
      await settleOpenEtaSnapshots(visit._id.toString());
      await emitVisitQueueUpdate(hospitalId, visit, previousState, targetState);
      await recomputeHospitalQueueEtas({
        hospitalId,
        trigger: 'TRANSITION',
        affectedVisitId: visit._id.toString(),
      });

      const [patient, hospital] = await Promise.all([
        Patient.findById(visit.patientId).select('name token phone preferredLanguage consents caregiver').lean(),
        Hospital.findById(hospitalId).select('name settings.features').lean(),
      ]);
      if (patient?.consents?.notifications?.granted && resolveHospitalFeatures(hospital?.settings).turnTracker) {
        const lang = (patient.preferredLanguage || 'en') as any;
        const shortToken = visit.shortToken || formatShortOpToken(visit.opNumber, visit.dailyToken || patient.token);
        const msg = formatTurnMessage({
          eventType: 'AFTER_CONSULT',
          language: lang,
          shortToken,
          hospitalName: hospital?.name || 'Hospital',
          trackerUrl: visit.trackerCode ? buildTrackerShortUrl(visit.trackerCode) : undefined,
        });
        await enqueueTurnNotification({
          hospitalId,
          visitId: visit._id.toString(),
          patientId: patient._id.toString(),
          idempotencyKey: `${visit._id.toString()}:AFTER_CONSULT`,
          eventType: 'AFTER_CONSULT',
          recipientPhone: patient.phone || patient.caregiver?.phone,
          recipientLabel: `${formatNameInitials(patient.name)} (Patient)`,
          consentGranted: true,
          language: lang,
          message: msg.message,
          templateId: msg.templateId,
        });
      }
    }

    res.json({
      ...consultation.toObject(),
      medicineCode: visit.medicineCode,
      medicineHubUrl: visit.medicineCode ? buildMedicineHubShortUrl(visit.medicineCode) : undefined,
    });
  } catch (err) { next(err); }
}

export async function getConsultation(req: Request, res: Response, next: NextFunction) {
  try {
    const visitId = req.params.visitId as string;
    const hospitalId = req.user!.hospitalId;
    await assertVisitInHospital(visitId, hospitalId);
    const c = await Consultation.findOne({ visitId }).lean();
    if (!c) {
      res.json(null);
      return;
    }
    const medCodes = (c.medications || []).map((m) => m.drugCode).filter(Boolean);
    const drugs = medCodes.length > 0
      ? await Drug.find({ hospitalId, code: { $in: medCodes } }).select('code clinicalStatus').lean()
      : [];
    const formularyStatusByCode: Record<string, string> = {};
    const unverifiedDrugCodes: string[] = [];
    for (const d of drugs) {
      const status = d.clinicalStatus || 'demo_unverified';
      formularyStatusByCode[d.code] = status;
      if (status !== 'verified') unverifiedDrugCodes.push(d.code);
    }
    res.json({ ...c, unverifiedDrugCodes, formularyStatusByCode });
  } catch (err) { next(err); }
}

// ── Clinical Order Templates ──
export async function listTemplates(req: Request, res: Response, next: NextFunction) {
  try {
    const templates = await ConsultationTemplate.find({ hospitalId: req.user!.hospitalId })
      .sort({ name: 1 })
      .lean();
    res.json(templates);
  } catch (err) { next(err); }
}

export async function createTemplate(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const data = ConsultationTemplateSchema.parse(req.body);
    const template = await ConsultationTemplate.create({
      ...data,
      hospitalId,
      createdBy: req.user!.userId,
    });
    await writeAudit({
      actorId: req.user!.userId,
      role: req.user!.role as any,
      action: 'CREATE',
      entityType: 'ConsultationTemplate',
      entityId: template._id.toString(),
      after: { name: template.name, category: template.category },
      ip: (req.ip || '') as string,
      hospitalId,
    });
    res.status(201).json(template);
  } catch (err) { next(err); }
}

export async function deleteTemplate(req: Request, res: Response, next: NextFunction) {
  try {
    const id = req.params.id as string;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Template not found.' } });
      return;
    }
    const deleted = await ConsultationTemplate.findOneAndDelete({
      _id: id,
      hospitalId: req.user!.hospitalId,
    });
    if (!deleted) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Template not found.' } });
      return;
    }
    res.json({ ok: true });
  } catch (err) { next(err); }
}

// ── Lab Results ──
export async function recordLabResult(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const data = LabResultSchema.omit({ recordedBy: true, flag: true }).parse(req.body);
    await assertVisitInHospital(data.visitId, hospitalId);

    const flag = computeLabFlag({ test: data.test, value: data.value, unit: data.unit, refLow: data.refLow, refHigh: data.refHigh });
    const result = await LabResult.create({ ...data, flag, recordedBy: req.user!.userId });

    if (flag !== 'normal') {
      emitNotification(hospitalId, 'doctor', {
        type: flag === 'critical' ? 'critical' : 'lab_result',
        message: `Lab result for ${data.test}: ${data.value} ${data.unit} (${flag})`,
      });
    }

    await writeAudit({
      actorId: req.user!.userId, role: req.user!.role as any,
      action: 'CREATE', entityType: 'LabResult', entityId: result._id.toString(),
      after: { test: data.test, value: data.value, flag }, ip: (req.ip || '') as string, hospitalId,
    });

    res.status(201).json({ result, flag });
  } catch (err) { next(err); }
}

export async function getLabResults(req: Request, res: Response, next: NextFunction) {
  try {
    const visitId = req.params.visitId as string;
    await assertVisitInHospital(visitId, req.user!.hospitalId);
    const results = await LabResult.find({ visitId }).sort({ createdAt: -1 }).lean();
    res.json(results);
  } catch (err) { next(err); }
}

export async function completeLabWork(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const visitId = req.params.visitId as string;
    const visit = await Visit.findOne({ _id: visitId, hospitalId });
    if (!visit) { res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Visit not found.' } }); return; }
    if (visit.state !== 'LAB_PENDING') {
      res.status(400).json({ error: { code: 'INVALID_STATE', message: 'Visit is not in LAB_PENDING state.' } }); return;
    }

    await transitionVisit({
      visitId, targetState: 'DOCTOR_REVIEW',
      actorId: req.user!.userId, actorRole: req.user!.role as any,
      hospitalId, version: req.body.version ?? visit.version, ip: (req.ip || '') as string,
    });

    await emitVisitQueueUpdate(hospitalId, visit, 'LAB_PENDING', 'DOCTOR_REVIEW');
    await recomputeHospitalQueueEtas({
      hospitalId,
      trigger: 'TRANSITION',
      affectedVisitId: visit._id.toString(),
      sendNotifications: false,
    });

    res.json({ message: 'Lab work completed. Visit sent to doctor review.' });
  } catch (err) { next(err); }
}

// ── Shared Dawa Saathi Context Builder (Risk + Schedule Plan) ──
async function buildVisitDispenseContext(visitId: string, hospitalId: string) {
  const visit = await Visit.findOne({ _id: visitId, hospitalId }).lean();
  if (!visit) throw createError(404, 'NOT_FOUND', 'Visit not found.');

  const [patient, hospital, consultation, dispenses] = await Promise.all([
    Patient.findById(visit.patientId).lean(),
    Hospital.findById(hospitalId).select('name code address phone settings.timezone settings.features').lean(),
    Consultation.findOne({ visitId }).lean(),
    Dispense.find({ visitId }).sort({ createdAt: -1 }).lean(),
  ]);

  const latestDispense = dispenses[0] || null;
  const meds = consultation?.medications || [];
  const drugCodes = Array.from(new Set([
    ...meds.map((m) => m.drugCode),
    ...(latestDispense?.items || []).map((i: any) => i.drugCode),
  ].filter(Boolean)));

  const drugs = drugCodes.length > 0
    ? await Drug.find({ hospitalId, code: { $in: drugCodes } }).lean()
    : [];
  const drugByCode = new Map(drugs.map((d) => [d.code, d]));

  const risk = computeMedicationRisk({
    ageYears: patient?.age,
    ageMonths: patient?.ageMonths,
    readingHelp: patient?.readingHelp,
    livesAlone: patient?.accessibilityFlags?.livesAlone,
    hasCaregiver: Boolean(patient?.caregiver?.phone || patient?.caregiver?.name),
    visionOrHearing: patient?.accessibilityFlags?.visionOrHearing,
    mobilityOrSensory: patient?.accessibilityFlags?.mobilityOrSensory,
    medicationsCount: Math.max(meds.length, latestDispense?.items?.length || 0),
    drugs: drugs.map((d) => ({
      code: d.code,
      name: d.name,
      class: d.class,
      highAlert: Boolean(d.highAlert) || (d.class ? DEFAULT_HIGH_ALERT_CLASSES.some((c) => d.class!.toLowerCase().includes(c.toLowerCase())) : false),
    })),
  });

  // Resolve FEFO appearance map (confirmed batch allocations take precedence over pending FEFO batch preview)
  const nowMs = Date.now();
  const drugAppearanceByCode: Record<string, any> = {};

  for (const d of drugs) {
    const alloc = latestDispense?.batchAllocations?.find((a: any) => a.drugCode === d.code && a.appearance);
    if (alloc?.appearance) {
      drugAppearanceByCode[d.code] = alloc.appearance;
    } else if (Array.isArray(d.batches) && d.batches.length > 0) {
      const nextFefo = d.batches
        .filter((b: any) => Number(b.qty) > 0 && new Date(b.expiryDate).getTime() > nowMs)
        .sort((a: any, b: any) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime())[0];
      if (nextFefo?.appearance) {
        drugAppearanceByCode[d.code] = nextFefo.appearance;
      }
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
      language: (patient?.preferredLanguage || 'en') as any,
      timezone: (hospital as any)?.settings?.timezone,
    },
    latestDispense?.dispensedAt || consultation?.approvedAt || visit.createdAt || new Date(),
  );

  const unverifiedDrugs = drugs
    .filter((d) => (d.clinicalStatus || 'demo_unverified') !== 'verified')
    .map((d) => ({ code: d.code, name: d.name, clinicalStatus: d.clinicalStatus || 'demo_unverified' }));

  return {
    visit,
    patient,
    hospital,
    consultation,
    drugs,
    drugByCode,
    latestDispense,
    risk,
    schedulePlan,
    formulary: {
      allVerified: unverifiedDrugs.length === 0,
      unverifiedDrugs,
    },
  };
}

// ── Dispense (Atomic Stock Guard + FEFO Batch Allocation + Kit C Teach-Back Gate) ──
export async function dispense(req: Request, res: Response, next: NextFunction) {
  const hospitalId = req.user!.hospitalId;
  const compensated: Array<{ drugId: any; qty: number; prevBatches: any[] }> = [];

  try {
    const data = DispenseSchema.omit({ dispensedBy: true }).parse(req.body);
    await assertVisitInHospital(data.visitId, hospitalId);

    const ctx = await buildVisitDispenseContext(data.visitId, hospitalId);

    // Check any pre-recorded Teach-Back audit for this visit if body omits teachBack
    let effectiveTeachBack: any = data.teachBack;
    if (!effectiveTeachBack) {
      const preTeachBackAudit = await AuditLog.findOne({
        hospitalId,
        entityType: 'Dispense',
        entityId: data.visitId,
        reason: { $in: ['TEACH_BACK', 'TEACH_BACK_OVERRIDE'] },
      }).sort({ createdAt: -1 }).lean();
      if (preTeachBackAudit?.after?.teachBack) {
        effectiveTeachBack = preTeachBackAudit.after.teachBack;
      }
    }

    const rawOverride = (
      effectiveTeachBack?.overrideReason ||
      (typeof req.body?.overrideReason === 'string' ? req.body.overrideReason : '')
    ).trim();

    if (ctx.risk.kitLevel === 'C' && resolveHospitalFeatures(ctx.hospital?.settings).kitWorkflow) {
      const status = effectiveTeachBack?.status;
      const passed = status === 'passed' || status === 'demonstrated';
      const overridden = status === 'skipped' && rawOverride.length >= 5;
      if (!passed && !overridden) {
        throw createError(
          422,
          'TEACH_BACK_REQUIRED',
          'Kit C high-risk dispense requires counter teach-back confirmation or an audited skip reason (min 5 characters).',
          { risk: ctx.risk },
        );
      }
    }

    const batchAllocations: IDispenseBatchAllocation[] = [];
    const lowStockNotices: Array<{ name: string; stock: number; reorderLevel: number }> = [];
    const now = Date.now();

    const existingVisit = await Visit.findOne({ _id: data.visitId, hospitalId });
    const preAllocatedMedCode = existingVisit && !existingVisit.medicineCode ? await allocateUniqueMedicineCode() : existingVisit?.medicineCode;

    const normalizedTeachBack = effectiveTeachBack
      ? {
          required: Boolean(effectiveTeachBack.required ?? ctx.risk.kitLevel === 'C'),
          status: effectiveTeachBack.status,
          attempts: Number(effectiveTeachBack.attempts ?? 1),
          ...(effectiveTeachBack.spokenTranscript ? { spokenTranscript: effectiveTeachBack.spokenTranscript } : {}),
          ...(rawOverride ? { overrideReason: rawOverride } : {}),
        }
      : undefined;

    const { result: dispenseTx } = await runWithOptionalTransaction(async (session) => {
      batchAllocations.length = 0;
      lowStockNotices.length = 0;

      for (const item of data.items) {
        const drugQ = Drug.findOne({ hospitalId, code: item.drugCode });
        if (session) drugQ.session(session);
        const existing = await drugQ.lean();
        if (!existing) {
          throw createError(404, 'DRUG_NOT_FOUND', `Drug ${item.drugCode} not found.`);
        }

        const prevBatches = Array.isArray(existing.batches) ? JSON.parse(JSON.stringify(existing.batches)) : [];

        // If drug has explicit batch records, enforce non-expired FEFO availability first
        const updatedBatches = prevBatches;
        if (prevBatches.length > 0) {
          const sortedIndices = prevBatches
            .map((b: any, idx: number) => ({ b, idx, expMs: new Date(b.expiryDate).getTime() }))
            .filter((x: any) => x.b.qty > 0 && x.expMs > now)
            .sort((a: any, b: any) => a.expMs - b.expMs);

          const nonExpiredQty = sortedIndices.reduce((sum: number, x: any) => sum + Number(x.b.qty), 0);
          if (nonExpiredQty < item.qty) {
            throw createError(
              422,
              'STOCK_INSUFFICIENT',
              `${existing.name}: need ${item.qty}, only ${nonExpiredQty} non-expired units available.`,
            );
          }

          let remaining = item.qty;
          for (const entry of sortedIndices) {
            if (remaining <= 0) break;
            const take = Math.min(remaining, Number(updatedBatches[entry.idx].qty));
            if (take > 0) {
              updatedBatches[entry.idx].qty -= take;
              remaining -= take;
              batchAllocations.push({
                drugCode: item.drugCode,
                batchNumber: entry.b.batchNumber,
                expiryDate: new Date(entry.b.expiryDate),
                qty: take,
                ...(entry.b.appearance ? { appearance: entry.b.appearance } : {}),
              });
            }
          }
        }

        // Atomic conditional stock decrement prevents concurrent oversell
        const updatedDrug = await Drug.findOneAndUpdate(
          { _id: existing._id, hospitalId, stock: { $gte: item.qty } },
          {
            $inc: { stock: -item.qty },
            ...(prevBatches.length > 0 ? { $set: { batches: updatedBatches } } : {}),
          },
          { new: true, ...(session ? { session } : {}) },
        );

        if (!updatedDrug) {
          throw createError(
            422,
            'STOCK_INSUFFICIENT',
            `${existing.name}: need ${item.qty}, insufficient stock available.`,
          );
        }

        if (!session) {
          compensated.push({ drugId: existing._id, qty: item.qty, prevBatches });
        }

        if (updatedDrug.stock < updatedDrug.reorderLevel) {
          lowStockNotices.push({
            name: updatedDrug.name,
            stock: updatedDrug.stock,
            reorderLevel: updatedDrug.reorderLevel,
          });
        }
      }

      const dispensePayload = {
        ...data,
        hospitalId,
        batchAllocations,
        dispensedBy: req.user!.userId,
        kitLevel: ctx.risk.kitLevel,
        riskScore: ctx.risk.score,
        riskReasons: ctx.risk.reasons,
        packConfirmed: data.packConfirmed ?? false,
        packConfirmedSlots: data.packConfirmedSlots ?? [],
        ...(normalizedTeachBack ? { teachBack: normalizedTeachBack } : {}),
      };
      const createdList = session
        ? await Dispense.create([dispensePayload], { session })
        : [await Dispense.create(dispensePayload)];
      const doc = createdList[0];

      const visitQ = Visit.findOne({ _id: data.visitId, hospitalId });
      if (session) visitQ.session(session);
      const visit = await visitQ;
      const medicineCode = visit?.medicineCode || preAllocatedMedCode;
      if (visit && !visit.medicineCode && medicineCode) {
        await Visit.updateOne({ _id: visit._id }, { $set: { medicineCode } }, session ? { session } : undefined);
      }

      let transitionedToBilling = false;
      if (visit && visit.state === 'PHARMACY') {
        await transitionVisit({
          visitId: visit._id.toString(), targetState: 'BILLING',
          actorId: req.user!.userId, actorRole: req.user!.role as any,
          hospitalId, version: visit.version, ip: (req.ip || '') as string,
          session,
        });
        transitionedToBilling = true;
      }

      if (normalizedTeachBack?.status === 'skipped') {
        await writeAudit({
          actorId: req.user!.userId,
          role: req.user!.role as any,
          action: 'OVERRIDE',
          entityType: 'Dispense',
          entityId: doc._id.toString(),
          reason: rawOverride,
          after: { kitLevel: ctx.risk.kitLevel, teachBack: normalizedTeachBack },
          ip: (req.ip || '') as string,
          hospitalId,
          session,
        });
      }

      await writeAudit({
        actorId: req.user!.userId, role: req.user!.role as any,
        action: 'DISPENSE', entityType: 'Dispense', entityId: doc._id.toString(),
        after: { items: data.items, batchAllocations, kitLevel: ctx.risk.kitLevel, riskScore: ctx.risk.score },
        ip: (req.ip || '') as string, hospitalId, session,
      });

      return { doc, visit, medicineCode, transitionedToBilling };
    });

    for (const notice of lowStockNotices) {
      emitNotification(hospitalId, 'pharmacist', {
        type: 'stock_alert',
        message: `${notice.name} stock low: ${notice.stock} remaining (reorder at ${notice.reorderLevel}).`,
      });
    }

    if (dispenseTx.visit && dispenseTx.transitionedToBilling) {
      await emitVisitQueueUpdate(hospitalId, dispenseTx.visit, 'PHARMACY', 'BILLING');
    }

    if (normalizedTeachBack?.status === 'skipped') {
      await checkAndNotifyPriorityGaming(hospitalId, req.user!.userId);
    }

    if (dispenseTx.visit) {
      await scheduleKitRemindersForVisit(dispenseTx.visit._id.toString(), hospitalId).catch((err) =>
        console.error('Failed to schedule dose reminders:', err),
      );
      await enqueueMedicineCardWhatsapp({
        hospitalId,
        visitId: dispenseTx.visit._id.toString(),
        medicineCode: dispenseTx.medicineCode,
      }).catch((err) => console.error('Failed to enqueue medicine card WhatsApp:', err));
    }
    await invalidateCachePrefix(`drugs:list:${hospitalId}`);

    res.status(201).json({
      ...dispenseTx.doc.toObject(),
      medicineCode: dispenseTx.medicineCode,
      medicineHubUrl: dispenseTx.medicineCode ? buildMedicineHubShortUrl(dispenseTx.medicineCode) : undefined,
    });
  } catch (err) {
    // Compensate any stock decrements from earlier loop items on failure
    for (const comp of compensated) {
      try {
        await Drug.findOneAndUpdate(
          { _id: comp.drugId, hospitalId },
          {
            $inc: { stock: comp.qty },
            ...(comp.prevBatches.length > 0 ? { $set: { batches: comp.prevBatches } } : {}),
          },
        );
      } catch (rollbackErr) {
        console.error('Dispense rollback error:', rollbackErr);
      }
    }
    next(err);
  }
}

// ── Bill & Authoritative Tariff Preview ──
export async function computeBillPreviewData(visitId: string, hospitalId: string): Promise<BillPreviewResponse> {
  const visit = await Visit.findOne({ _id: visitId, hospitalId }).lean();
  if (!visit) throw createError(404, 'NOT_FOUND', 'Visit not found.');

  const [hospital, vitalsExists, consultation, labResults, dispenses, drugs, lastCompletedVisit] = await Promise.all([
    Hospital.findById(hospitalId).lean(),
    Vitals.exists({ visitId }),
    Consultation.findOne({ visitId }).lean(),
    LabResult.find({ visitId }).lean(),
    Dispense.find({ visitId }).lean(),
    Drug.find({ hospitalId }).select('code name unitPrice packSize').lean(),
    Visit.findOne({
      _id: { $ne: visit._id },
      patientId: visit.patientId,
      hospitalId,
      state: 'COMPLETED',
    }).sort({ createdAt: -1 }).lean(),
  ]);

  const rawTariff = hospital?.settings?.tariff;
  const consultationFee = rawTariff?.consultationFee ?? hospital?.settings?.consultationFee ?? 300;
  const tariff = {
    consultationFee,
    triageFee: rawTariff?.triageFee ?? 50,
    defaultLabFee: rawTariff?.defaultLabFee ?? 150,
    followUpFreeDays: rawTariff?.followUpFreeDays ?? 7,
    taxRatePercent: rawTariff?.taxRatePercent ?? 0,
  };

  let daysSinceLastVisit: number | undefined;
  let followUpWaived = false;
  if (lastCompletedVisit) {
    const prevDate = (lastCompletedVisit.timestamps as any)?.COMPLETED || lastCompletedVisit.createdAt;
    daysSinceLastVisit = Math.max(0, Math.floor((Date.now() - new Date(prevDate).getTime()) / (24 * 60 * 60 * 1000)));
    if (daysSinceLastVisit <= tariff.followUpFreeDays) {
      followUpWaived = true;
    }
  }

  const items: BillPreviewItem[] = [];
  items.push({
    description: followUpWaived
      ? `OPD Consultation (Free follow-up within ${tariff.followUpFreeDays}d)`
      : 'OPD Consultation fee',
    amount: followUpWaived ? 0 : tariff.consultationFee,
    qty: 1,
    category: 'consultation',
  });

  if (vitalsExists && tariff.triageFee > 0) {
    items.push({
      description: 'Triage & Vitals screening',
      amount: tariff.triageFee,
      qty: 1,
      category: 'triage',
    });
  }

  const labCount = Math.max(labResults.length, consultation?.labOrders?.length || 0);
  if (labCount > 0 && tariff.defaultLabFee > 0) {
    const labNames = consultation?.labOrders?.map((l) => l.test).join(', ') || `${labCount} test(s)`;
    items.push({
      description: `Lab investigations (${labNames})`,
      amount: tariff.defaultLabFee * labCount,
      qty: labCount,
      category: 'lab',
    });
  }

  const drugByCode = new Map(drugs.map((d) => [d.code, d]));
  const dispensedItems = dispenses.flatMap((d) => d.items || []);
  if (dispensedItems.length > 0) {
    for (const item of dispensedItems) {
      const drug = drugByCode.get(item.drugCode);
      const unitPrice = drug?.unitPrice ?? 0;
      const lineTotal = Math.round(unitPrice * item.qty * 100) / 100;
      items.push({
        description: `${item.name} × ${item.qty}`,
        amount: lineTotal,
        qty: item.qty,
        category: 'pharmacy',
      });
    }
  } else if (consultation?.medications?.length) {
    for (const med of consultation.medications) {
      const drug = drugByCode.get(med.drugCode);
      const parsed = parseFrequencySlots(med.frequency, med.instructions);
      const pack = computePackQuantity({
        quantityPerDose: (med as any).quantityPerDose ?? 1,
        dosesPerDay: parsed.dosesPerDay,
        days: med.days || 1,
        packSize: (drug as any)?.packSize ?? 1,
        alternateDay: parsed.alternateDay,
      });
      const qty = pack.packsRequired;
      const unitPrice = drug?.unitPrice ?? 0;
      const lineTotal = Math.round(unitPrice * qty * 100) / 100;
      items.push({
        description: `${med.name} × ${qty}`,
        amount: lineTotal,
        qty,
        category: 'pharmacy',
      });
    }
  }

  const subtotal = Math.round(items.reduce((sum, i) => sum + i.amount, 0) * 100) / 100;
  const taxAmount = tariff.taxRatePercent > 0
    ? Math.round(((subtotal * tariff.taxRatePercent) / 100) * 100) / 100
    : 0;
  if (taxAmount > 0) {
    items.push({
      description: `GST / Clinic Tax (${tariff.taxRatePercent}%)`,
      amount: taxAmount,
      qty: 1,
      category: 'tax',
    });
  }
  const total = Math.round((subtotal + taxAmount) * 100) / 100;

  return {
    visitId,
    items,
    subtotal,
    taxAmount,
    taxRatePercent: tariff.taxRatePercent,
    total,
    followUpWaived,
    daysSinceLastVisit,
    tariff,
  };
}

export async function previewBill(req: Request, res: Response, next: NextFunction) {
  try {
    const visitId = req.params.visitId as string;
    await assertVisitInHospital(visitId, req.user!.hospitalId);
    const preview = await computeBillPreviewData(visitId, req.user!.hospitalId);
    res.json(preview);
  } catch (err) { next(err); }
}

export async function createBill(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const visitId = String(req.body?.visitId || '');
    await assertVisitInHospital(visitId, hospitalId);

    let items = req.body?.items;
    let total = req.body?.total;

    if (req.body?.useServerTariff || !Array.isArray(items) || items.length === 0) {
      const preview = await computeBillPreviewData(visitId, hospitalId);
      items = preview.items.map((i: BillPreviewItem) => ({ description: i.description, amount: i.amount, qty: i.qty }));
      total = preview.total;
    }

    const parsed = BillSchema.parse({ ...req.body, visitId, items, total });
    const recomputedTotal = Math.round(parsed.items.reduce((sum, i) => sum + i.amount, 0) * 100) / 100;
    const bill = await Bill.create({ ...parsed, total: recomputedTotal, hospitalId });

    await writeAudit({
      actorId: req.user!.userId, role: req.user!.role as any,
      action: 'CREATE', entityType: 'Bill', entityId: bill._id.toString(),
      after: { total: bill.total }, ip: (req.ip || '') as string, hospitalId,
    });
    res.status(201).json(bill);
  } catch (err) { next(err); }
}

export async function settleBill(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const { paymentMethod, version } = req.body;

    const bill = await Bill.findOne({ _id: req.params.id, hospitalId });
    if (!bill) { res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Bill not found.' } }); return; }
    if (version !== undefined && bill.version !== version) throw createError(409, 'VERSION_CONFLICT', 'Bill modified.');

    bill.status = 'PAID';
    bill.paymentMethod = paymentMethod;
    bill.paidAt = new Date();
    bill.version += 1;
    await bill.save();

    const visit = await Visit.findOne({ _id: bill.visitId, hospitalId });
    if (visit && visit.state === 'BILLING') {
      await transitionVisit({
        visitId: visit._id.toString(), targetState: 'COMPLETED',
        actorId: req.user!.userId, actorRole: req.user!.role as any,
        hospitalId, version: visit.version, ip: (req.ip || '') as string,
      });
      await emitVisitQueueUpdate(hospitalId, visit, 'BILLING', 'COMPLETED');
    }

    await writeAudit({
      actorId: req.user!.userId, role: req.user!.role as any,
      action: 'UPDATE', entityType: 'Bill', entityId: bill._id.toString(),
      before: { status: 'PENDING' }, after: { status: 'PAID', paymentMethod },
      ip: (req.ip || '') as string, hospitalId,
    });

    res.json(bill);
  } catch (err) { next(err); }
}

export async function getBill(req: Request, res: Response, next: NextFunction) {
  try {
    const visitId = req.params.visitId as string;
    await assertVisitInHospital(visitId, req.user!.hospitalId);
    const bill = await Bill.findOne({ visitId, hospitalId: req.user!.hospitalId }).lean();
    res.json(bill);
  } catch (err) { next(err); }
}

// ── Drugs & Dawa Saathi Counter / Stock Endpoints ──
export async function listDrugs(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const cacheKey = `drugs:list:${hospitalId}`;
    const cached = await getCachedJson<any[]>(cacheKey);
    if (cached) {
      res.json(cached);
      return;
    }
    const drugs = await Drug.find({ hospitalId }).sort({ name: 1 }).lean();
    await setCachedJson(cacheKey, drugs, 60);
    res.json(drugs);
  } catch (err) { next(err); }
}

export async function receiveDrugBatch(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const idParam = req.params.id as string;
    const data = ReceiveStockBatchSchema.parse(req.body);

    const query: any = mongoose.Types.ObjectId.isValid(idParam)
      ? { _id: idParam, hospitalId }
      : { code: idParam.toUpperCase(), hospitalId };

    const drug = await Drug.findOne(query);
    if (!drug) {
      res.status(404).json({ error: { code: 'DRUG_NOT_FOUND', message: 'Drug not found.' } });
      return;
    }

    const expiryDate = new Date(data.expiryDate);
    if (Number.isNaN(expiryDate.getTime()) || expiryDate.getTime() <= Date.now()) {
      throw createError(422, 'INVALID_EXPIRY', 'Received batch expiryDate must be a valid future date.');
    }

    const newBatch: any = {
      batchNumber: data.batchNumber,
      expiryDate,
      qty: data.qty,
      receivedAt: new Date(),
      ...(data.appearance ? { appearance: data.appearance } : {}),
    };

    const existingBatches = Array.isArray(drug.batches) ? drug.batches : [];
    const existingIdx = existingBatches.findIndex((b: any) => b.batchNumber === data.batchNumber);
    if (existingIdx >= 0) {
      existingBatches[existingIdx].qty += data.qty;
      existingBatches[existingIdx].expiryDate = expiryDate;
      if (data.appearance) existingBatches[existingIdx].appearance = data.appearance;
    } else {
      existingBatches.push(newBatch);
    }

    drug.batches = existingBatches as any;
    const nowMs = Date.now();
    drug.stock = existingBatches
      .filter((b: any) => new Date(b.expiryDate).getTime() > nowMs)
      .reduce((sum: number, b: any) => sum + Number(b.qty), 0);
    await drug.save();
    await invalidateCachePrefix(`drugs:list:${hospitalId}`);

    await writeAudit({
      actorId: req.user!.userId,
      role: req.user!.role as any,
      action: 'UPDATE',
      entityType: 'Drug',
      entityId: drug._id.toString(),
      reason: `Receive batch ${data.batchNumber}`,
      after: { batchNumber: data.batchNumber, qty: data.qty, appearance: data.appearance, stock: drug.stock },
      ip: (req.ip || '') as string,
      hospitalId,
    });

    res.status(201).json(drug);
  } catch (err) { next(err); }
}

export async function getDispensePlan(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const visitId = req.params.visitId as string;
    await assertVisitInHospital(visitId, hospitalId);

    const ctx = await buildVisitDispenseContext(visitId, hospitalId);
    let medicineCode = ctx.visit.medicineCode;
    if (!medicineCode && ctx.consultation) {
      medicineCode = await allocateUniqueMedicineCode();
      await Visit.updateOne({ _id: ctx.visit._id }, { $set: { medicineCode } });
    }

    res.json({
      visitId,
      medicineCode: medicineCode || null,
      medicineHubUrl: medicineCode ? buildMedicineHubShortUrl(medicineCode) : null,
      risk: ctx.risk,
      schedulePlan: ctx.schedulePlan,
      formulary: ctx.formulary,
      existingDispense: ctx.latestDispense,
    });
  } catch (err) { next(err); }
}

export async function recordCounterTeachBack(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const visitId = req.params.visitId as string;
    await assertVisitInHospital(visitId, hospitalId);

    const hosp = await Hospital.findById(hospitalId).select('settings.features').lean();
    if (!resolveHospitalFeatures(hosp?.settings).kitWorkflow) {
      throw createError(403, 'FEATURE_DISABLED', 'Dawa Saathi Kit workflow is disabled by clinic administration.');
    }

    const parsed = DispenseTeachBackSchema.parse(req.body);
    const rawOverride = (parsed.overrideReason || '').trim();
    if (parsed.status === 'skipped' && rawOverride.length < 5) {
      throw createError(422, 'OVERRIDE_REASON_REQUIRED', 'Skipping counter teach-back requires an audit reason (min 5 characters).');
    }

    const teachBack = {
      required: parsed.required,
      status: parsed.status,
      attempts: parsed.attempts,
      ...(parsed.spokenTranscript ? { spokenTranscript: parsed.spokenTranscript } : {}),
      ...(rawOverride ? { overrideReason: rawOverride } : {}),
    };

    const existingDispense = await Dispense.findOne({ visitId }).sort({ createdAt: -1 });
    if (existingDispense) {
      existingDispense.teachBack = teachBack as any;
      await existingDispense.save();
    }

    await writeAudit({
      actorId: req.user!.userId,
      role: req.user!.role as any,
      action: parsed.status === 'skipped' ? 'OVERRIDE' : 'VERIFY',
      entityType: 'Dispense',
      entityId: existingDispense ? existingDispense._id.toString() : visitId,
      reason: rawOverride || 'TEACH_BACK',
      after: { visitId, teachBack },
      ip: (req.ip || '') as string,
      hospitalId,
    });

    res.json({
      visitId,
      dispenseId: existingDispense?._id?.toString() || null,
      teachBack,
    });
  } catch (err) { next(err); }
}

export async function printDispenseKit(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const visitId = req.params.visitId as string;
    await assertVisitInHospital(visitId, hospitalId);

    const ctx = await buildVisitDispenseContext(visitId, hospitalId);
    if (!resolveHospitalFeatures(ctx.hospital?.settings).kitWorkflow) {
      throw createError(403, 'FEATURE_DISABLED', 'Dawa Saathi Kit workflow is disabled by clinic administration.');
    }
    const overrideUnverified = req.body?.overrideUnverified === true;
    const overrideReason = typeof req.body?.overrideReason === 'string' ? req.body.overrideReason.trim() : '';

    if (!ctx.formulary.allVerified) {
      if (!overrideUnverified) {
        res.status(422).json({
          error: {
            code: 'UNVERIFIED_FORMULARY',
            message: 'All medicines must have verified formulary status before printing patient kits, or an admin must provide an audited override.',
            details: { unverifiedDrugs: ctx.formulary.unverifiedDrugs },
          },
        });
        return;
      }
      if (req.user!.role !== 'admin') {
        throw createError(403, 'FORBIDDEN', 'Only an admin may override the unverified formulary gate for kit printing.');
      }
      if (overrideReason.length < 5) {
        throw createError(422, 'OVERRIDE_REASON_REQUIRED', 'Unverified formulary override requires a reason (min 5 characters).');
      }
    }

    let medicineCode = ctx.visit.medicineCode;
    if (!medicineCode) {
      medicineCode = await allocateUniqueMedicineCode();
      await Visit.updateOne({ _id: ctx.visit._id }, { $set: { medicineCode } });
    }

    if (ctx.latestDispense && overrideUnverified && !ctx.formulary.allVerified) {
      await Dispense.updateOne(
        { _id: ctx.latestDispense._id },
        {
          $set: {
            printedWithUnverifiedOverride: true,
            printedWithUnverifiedOverrideReason: overrideReason,
          },
        },
      );
    }

    if (overrideUnverified && !ctx.formulary.allVerified) {
      await writeAudit({
        actorId: req.user!.userId,
        role: req.user!.role as any,
        action: 'OVERRIDE',
        entityType: 'Dispense',
        entityId: ctx.latestDispense?._id?.toString() || visitId,
        reason: overrideReason,
        after: { unverifiedDrugs: ctx.formulary.unverifiedDrugs, printedAt: new Date() },
        ip: (req.ip || '') as string,
        hospitalId,
      });
    }

    res.json({
      visitId,
      medicineCode,
      medicineHubUrl: buildMedicineHubShortUrl(medicineCode),
      hospital: ctx.hospital,
      patient: ctx.patient
        ? {
            name: ctx.patient.name,
            uhid: ctx.patient.uhid,
            age: ctx.patient.age,
            preferredLanguage: ctx.patient.preferredLanguage || 'en',
          }
        : null,
      risk: ctx.risk,
      schedulePlan: ctx.schedulePlan,
      printedWithUnverifiedOverride: overrideUnverified && !ctx.formulary.allVerified,
      printedWithUnverifiedOverrideReason: overrideUnverified && !ctx.formulary.allVerified ? overrideReason : undefined,
      printedAt: new Date().toISOString(),
    });
  } catch (err) { next(err); }
}

async function buildAiContextForVisit(hospitalId: string, visitId: string, complaintOverride?: string) {
  if (!mongoose.Types.ObjectId.isValid(visitId)) {
    throw createError(404, 'VISIT_NOT_FOUND', 'Visit not found.');
  }
  const visit = await Visit.findOne({ _id: visitId, hospitalId })
    .select('patientId complaint')
    .lean();
  if (!visit) {
    throw createError(404, 'VISIT_NOT_FOUND', 'Visit not found in this hospital.');
  }

  const [patient, vitals, labResults, drugs] = await Promise.all([
    Patient.findById(visit.patientId).select('age ageMonths sex allergies').lean(),
    Vitals.findOne({ visitId, hospitalId }).sort({ recordedAt: -1 }).lean(),
    LabResult.find({ visitId }).select('test value unit flag').lean(),
    Drug.find({ hospitalId })
      .select('code name class dosageForm unit allergyClasses stock clinicalStatus maxSingleDoseMg minAgeYears')
      .lean(),
  ]);

  return {
    complaint: complaintOverride || visit.complaint || '',
    ageYears: patient?.age,
    ageMonths: patient?.ageMonths,
    sex: patient?.sex,
    allergies: Array.isArray(patient?.allergies) ? patient.allergies : [],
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
    labResults: labResults.map((l: any) => ({
      test: l.test,
      value: Number(l.value),
      unit: l.unit || '',
      flag: l.flag || 'normal',
    })),
    availableDrugs: drugs.map((d: any) => ({
      code: d.code,
      name: d.name,
      class: d.class,
      dosageForm: d.dosageForm,
      unit: d.unit,
      allergyClasses: Array.isArray(d.allergyClasses) ? d.allergyClasses : [],
      stock: Number(d.stock || 0),
      clinicalStatus: d.clinicalStatus,
      maxSingleDoseMg: d.maxSingleDoseMg,
      minAgeYears: d.minAgeYears,
    })),
  };
}

export async function aiSuggestConsultation(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = AiClinicalSuggestRequestSchema.parse(req.body || {});
    const ctx = await buildAiContextForVisit(req.user!.hospitalId, parsed.visitId, parsed.complaint);
    const suggestion = await suggestClinicalPlan(ctx, {
      model: parsed.model,
      preferOllama: parsed.preferOllama,
    });
    res.json(suggestion);
  } catch (err) {
    next(err);
  }
}

export async function aiSuggestConsultationStream(req: Request, res: Response, next: NextFunction) {
  try {
    const parsed = AiClinicalSuggestRequestSchema.parse(req.body || {});
    const ctx = await buildAiContextForVisit(req.user!.hospitalId, parsed.visitId, parsed.complaint);

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const writeEvent = (event: string, data: unknown) => {
      if (!res.writableEnded) {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      }
    };

    try {
      await streamClinicalPlan(ctx, { model: parsed.model, preferOllama: parsed.preferOllama }, (ev, payload) => {
        writeEvent(ev, payload);
      });
    } finally {
      if (!res.writableEnded) res.end();
    }
  } catch (err) {
    next(err);
  }
}

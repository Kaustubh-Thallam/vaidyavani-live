import type { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import {
  VitalsSchema,
  ConsultationSchema,
  ConsultationTemplateSchema,
  LabResultSchema,
  DispenseSchema,
  BillSchema,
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
import { writeAudit } from '../services/audit.js';
import { transitionVisit } from '../services/state-machine.js';
import { emitQueueUpdate, emitNotification } from '../sockets/index.js';
import { assertVisitInHospital } from '../middleware/hospital-scope.js';
import {
  computePriority,
  computeLabFlag,
  runPrescriptionSafetyChecks,
  hasBlockingFlags,
  type DrugInfo,
} from '../rules/index.js';
import { createError } from '../middleware/error-handler.js';

// ── Vitals ──
export async function recordVitals(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const data = VitalsSchema.omit({ recordedBy: true }).parse(req.body);

    const visit = await Visit.findOne({ _id: data.visitId, hospitalId });
    if (!visit) { res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Visit not found.' } }); return; }

    const vitals = await Vitals.create({ ...data, recordedBy: req.user!.userId });

    const priority = computePriority({
      systolic: data.systolic, diastolic: data.diastolic, pulse: data.pulse,
      weightKg: data.weightKg, temperatureF: data.temperatureF, spo2: data.spo2,
    });
    visit.priority = priority;
    await visit.save();

    // Auto-transition REGISTERED → TRIAGED
    if (visit.state === 'REGISTERED') {
      await transitionVisit({
        visitId: visit._id.toString(), targetState: 'TRIAGED',
        actorId: req.user!.userId, actorRole: req.user!.role as any,
        hospitalId, version: visit.version, ip: (req.ip || '') as string,
      });
      const patient = await Patient.findById(visit.patientId).select('name').lean();
      emitQueueUpdate(hospitalId, {
        visitId: visit._id.toString(), patientId: visit.patientId.toString(),
        patientName: patient?.name || '', fromState: 'REGISTERED', toState: 'TRIAGED',
        priority, hospitalId, timestamp: new Date().toISOString(),
      });
    }

    await writeAudit({
      actorId: req.user!.userId, role: req.user!.role as any,
      action: 'CREATE', entityType: 'Vitals', entityId: vitals._id.toString(),
      after: { systolic: data.systolic, diastolic: data.diastolic, pulse: data.pulse, priority },
      ip: (req.ip || '') as string, hospitalId,
    });

    res.status(201).json({ vitals, priority });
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

    // Safety checks on medications (including pediatric mg/kg)
    let safetyWarnings: any[] = [];
    if (data.medications.length > 0) {
      const [patient, latestVitals, drugs] = await Promise.all([
        Patient.findById(visit.patientId).lean(),
        Vitals.findOne({ visitId: visit._id }).sort({ createdAt: -1 }).lean(),
        Drug.find({ hospitalId, code: { $in: data.medications.map((m) => m.drugCode) } }).lean(),
      ]);

      const drugMap = new Map<string, DrugInfo>();
      for (const d of drugs) {
        drugMap.set(d.code, {
          code: d.code, name: d.name, class: d.class,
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
        { ageYears: patient?.age, weightKg: latestVitals?.weightKg },
      );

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
      }
      safetyWarnings = flags;
    }

    const consultation = await Consultation.findOneAndUpdate(
      { visitId: data.visitId }, { ...data },
      { upsert: true, new: true, runValidators: true },
    );

    res.status(200).json({ consultation, safetyWarnings });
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

    consultation.approvedBy = req.user!.userId as any;
    consultation.approvedAt = new Date();
    consultation.version += 1;
    await consultation.save();

    if (visit.state === 'WITH_DOCTOR' || visit.state === 'DOCTOR_REVIEW') {
      const targetState = consultation.labOrders.length > 0 ? 'LAB_PENDING' : 'PHARMACY';
      await transitionVisit({
        visitId: visit._id.toString(), targetState,
        actorId: req.user!.userId, actorRole: req.user!.role as any,
        hospitalId, version: visit.version, ip: (req.ip || '') as string,
      });
      const patient = await Patient.findById(visit.patientId).select('name').lean();
      emitQueueUpdate(hospitalId, {
        visitId: visit._id.toString(), patientId: visit.patientId.toString(),
        patientName: patient?.name || '', fromState: visit.state,
        toState: targetState, priority: visit.priority as any,
        hospitalId, timestamp: new Date().toISOString(),
      });
    }

    await writeAudit({
      actorId: req.user!.userId, role: req.user!.role as any,
      action: 'APPROVE', entityType: 'Consultation', entityId: consultation._id.toString(),
      after: { approvedAt: consultation.approvedAt }, ip: (req.ip || '') as string, hospitalId,
    });

    res.json(consultation);
  } catch (err) { next(err); }
}

export async function getConsultation(req: Request, res: Response, next: NextFunction) {
  try {
    const visitId = req.params.visitId as string;
    await assertVisitInHospital(visitId, req.user!.hospitalId);
    const c = await Consultation.findOne({ visitId }).lean();
    res.json(c);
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

    const patient = await Patient.findById(visit.patientId).select('name').lean();
    emitQueueUpdate(hospitalId, {
      visitId, patientId: visit.patientId.toString(),
      patientName: patient?.name || '', fromState: 'LAB_PENDING',
      toState: 'DOCTOR_REVIEW', priority: visit.priority as any,
      hospitalId, timestamp: new Date().toISOString(),
    });

    res.json({ message: 'Lab work completed. Visit sent to doctor review.' });
  } catch (err) { next(err); }
}

// ── Dispense (Atomic Stock Guard + FEFO Batch Allocation) ──
export async function dispense(req: Request, res: Response, next: NextFunction) {
  const hospitalId = req.user!.hospitalId;
  const compensated: Array<{ drugId: any; qty: number; prevBatches: any[] }> = [];

  try {
    const data = DispenseSchema.omit({ dispensedBy: true }).parse(req.body);
    await assertVisitInHospital(data.visitId, hospitalId);

    const batchAllocations: IDispenseBatchAllocation[] = [];
    const lowStockNotices: Array<{ name: string; stock: number; reorderLevel: number }> = [];
    const now = Date.now();

    for (const item of data.items) {
      const existing = await Drug.findOne({ hospitalId, code: item.drugCode }).lean();
      if (!existing) {
        throw createError(404, 'DRUG_NOT_FOUND', `Drug ${item.drugCode} not found.`);
      }

      const prevBatches = Array.isArray(existing.batches) ? JSON.parse(JSON.stringify(existing.batches)) : [];

      // If drug has explicit batch records, enforce non-expired FEFO availability first
      let updatedBatches = prevBatches;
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
        { new: true },
      );

      if (!updatedDrug) {
        throw createError(
          422,
          'STOCK_INSUFFICIENT',
          `${existing.name}: need ${item.qty}, insufficient stock available.`,
        );
      }

      compensated.push({ drugId: existing._id, qty: item.qty, prevBatches });

      if (updatedDrug.stock < updatedDrug.reorderLevel) {
        lowStockNotices.push({
          name: updatedDrug.name,
          stock: updatedDrug.stock,
          reorderLevel: updatedDrug.reorderLevel,
        });
      }
    }

    for (const notice of lowStockNotices) {
      emitNotification(hospitalId, 'pharmacist', {
        type: 'stock_alert',
        message: `${notice.name} stock low: ${notice.stock} remaining (reorder at ${notice.reorderLevel}).`,
      });
    }

    const doc = await Dispense.create({
      ...data,
      batchAllocations,
      dispensedBy: req.user!.userId,
    });

    const visit = await Visit.findOne({ _id: data.visitId, hospitalId });
    if (visit && visit.state === 'PHARMACY') {
      await transitionVisit({
        visitId: visit._id.toString(), targetState: 'BILLING',
        actorId: req.user!.userId, actorRole: req.user!.role as any,
        hospitalId, version: visit.version, ip: (req.ip || '') as string,
      });
      const patient = await Patient.findById(visit.patientId).select('name').lean();
      emitQueueUpdate(hospitalId, {
        visitId: visit._id.toString(), patientId: visit.patientId.toString(),
        patientName: patient?.name || '', fromState: 'PHARMACY', toState: 'BILLING',
        priority: visit.priority as any, hospitalId, timestamp: new Date().toISOString(),
      });
    }

    await writeAudit({
      actorId: req.user!.userId, role: req.user!.role as any,
      action: 'DISPENSE', entityType: 'Dispense', entityId: doc._id.toString(),
      after: { items: data.items, batchAllocations }, ip: (req.ip || '') as string, hospitalId,
    });

    res.status(201).json(doc);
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
    Drug.find({ hospitalId }).select('code name unitPrice').lean(),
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
      const dosesPerDay = med.frequency === 'TDS' ? 3 : med.frequency === 'QID' ? 4 : med.frequency === 'BD' ? 2 : 1;
      const qty = dosesPerDay * (med.days || 1);
      const drug = drugByCode.get(med.drugCode);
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
      const patient = await Patient.findById(visit.patientId).select('name').lean();
      emitQueueUpdate(hospitalId, {
        visitId: visit._id.toString(), patientId: visit.patientId.toString(),
        patientName: patient?.name || '', fromState: 'BILLING', toState: 'COMPLETED',
        priority: visit.priority as any, hospitalId, timestamp: new Date().toISOString(),
      });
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

// ── Drugs ──
export async function listDrugs(req: Request, res: Response, next: NextFunction) {
  try {
    const drugs = await Drug.find({ hospitalId: req.user!.hospitalId }).sort({ name: 1 }).lean();
    res.json(drugs);
  } catch (err) { next(err); }
}

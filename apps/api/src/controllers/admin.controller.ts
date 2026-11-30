import type { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import { ROLES, LANGUAGES, HospitalTariffSchema, DrugBatchSchema } from '@vaidyavani/shared';
import { User } from '../models/User.js';
import { Hospital } from '../models/Hospital.js';
import { Drug } from '../models/Drug.js';
import { AuditLog } from '../models/AuditLog.js';
import { Notification } from '../models/Notification.js';
import { writeAudit, verifyAuditChain } from '../services/audit.js';
import { runFollowUpReminders } from '../services/followup-scheduler.js';
import { computeHospitalInsights, getPilotReportData, insightsToCsv } from '../services/insights.js';
import { createError } from '../middleware/error-handler.js';
import { env } from '../config/env.js';
import { seedHospitalData } from '../seed/demo-data.js';
import { getAdapterModes } from '../services/adapters.js';

const CreateUserSchema = z.object({
  name: z.string().min(1).max(100),
  email: z.string().email(),
  password: z.string().min(8).max(128),
  role: z.enum(ROLES),
});

const UpdateUserSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  role: z.enum(ROLES).optional(),
  active: z.boolean().optional(),
});

const UpdateSettingsSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  address: z.string().max(500).optional(),
  phone: z.string().max(20).optional(),
  consultationFee: z.number().nonnegative().optional(),
  languagesEnabled: z.array(z.enum(LANGUAGES)).min(1).optional(),
  currency: z.string().min(1).max(10).optional(),
  tariff: HospitalTariffSchema.partial().optional(),
  displayToken: z.string().min(4).max(64).optional(),
});

const PilotBaselineSchema = z.object({
  receptionToTriage: z.number().nonnegative().optional(),
  triageToDoctor: z.number().nonnegative().optional(),
  doctorConsult: z.number().nonnegative().optional(),
  labTurnaround: z.number().nonnegative().optional(),
  pharmacyDispense: z.number().nonnegative().optional(),
  billingSettlement: z.number().nonnegative().optional(),
});

const UpdateDrugSchema = z.object({
  stock: z.number().int().nonnegative().optional(),
  reorderLevel: z.number().int().nonnegative().optional(),
  unitPrice: z.number().nonnegative().optional(),
  maxSingleMgPerKg: z.number().positive().optional(),
  maxDailyMgPerKg: z.number().positive().optional(),
  minAgeYears: z.number().int().min(0).max(18).optional(),
  batches: z.array(DrugBatchSchema).optional(),
});

const CreateDrugSchema = z.object({
  code: z.string().min(2).max(20).transform((s) => s.toUpperCase()),
  name: z.string().min(1).max(200),
  class: z.string().max(100).optional(),
  maxSingleDoseMg: z.number().positive().optional(),
  maxDailyDoseMg: z.number().positive().optional(),
  maxSingleMgPerKg: z.number().positive().optional(),
  maxDailyMgPerKg: z.number().positive().optional(),
  minAgeYears: z.number().int().min(0).max(18).optional(),
  allergyClasses: z.array(z.string()).default([]),
  interactions: z.array(z.string()).default([]),
  stock: z.number().int().nonnegative().default(0),
  batches: z.array(DrugBatchSchema).default([]),
  reorderLevel: z.number().int().nonnegative().default(10),
  unitPrice: z.number().nonnegative().default(0),
  clinicalStatus: z.enum(['demo_unverified', 'verified', 'deprecated']).default('demo_unverified'),
  formularySource: z.string().max(120).optional(),
});

const ReviewDrugSchema = z.object({
  clinicalStatus: z.enum(['demo_unverified', 'verified', 'deprecated']),
  formularySource: z.string().min(2).max(120).optional(),
  reviewNotes: z.string().max(500).optional(),
});

function parseDateRange(req: Request): { from?: Date; to?: Date } {
  const fromStr = req.query.from as string | undefined;
  const toStr = req.query.to as string | undefined;
  const from = fromStr ? new Date(fromStr) : undefined;
  const to = toStr ? new Date(toStr) : undefined;
  return {
    from: from && !isNaN(from.getTime()) ? from : undefined,
    to: to && !isNaN(to.getTime()) ? to : undefined,
  };
}

// ── Insights & Pilot Report ──
export async function getInsights(req: Request, res: Response, next: NextFunction) {
  try {
    const { from, to } = parseDateRange(req);
    const data = await computeHospitalInsights({ hospitalId: req.user!.hospitalId, from, to });
    res.json(data);
  } catch (err) { next(err); }
}

export async function exportInsightsCsv(req: Request, res: Response, next: NextFunction) {
  try {
    const { from, to } = parseDateRange(req);
    const report = await computeHospitalInsights({ hospitalId: req.user!.hospitalId, from, to });
    const csv = insightsToCsv(report);

    await writeAudit({
      actorId: req.user!.userId,
      role: req.user!.role as any,
      action: 'EXPORT',
      entityType: 'Hospital',
      entityId: req.user!.hospitalId,
      after: { exportType: 'INSIGHTS_CSV' },
      ip: (req.ip || '') as string,
      hospitalId: req.user!.hospitalId,
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="vaidyavani-insights-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send(csv);
  } catch (err) { next(err); }
}

export async function getPilotReport(req: Request, res: Response, next: NextFunction) {
  try {
    const { from, to } = parseDateRange(req);
    const data = await getPilotReportData({ hospitalId: req.user!.hospitalId, from, to });
    res.json(data);
  } catch (err) { next(err); }
}

export async function updatePilotBaseline(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const baseline = PilotBaselineSchema.parse(req.body);
    const hospital = await Hospital.findById(hospitalId);
    if (!hospital) throw createError(404, 'NOT_FOUND', 'Hospital not found.');

    const before = hospital.settings?.pilotBaselineSec ? { ...hospital.settings.pilotBaselineSec } : {};
    hospital.set('settings.pilotBaselineSec', { ...before, ...baseline });
    hospital.markModified('settings');
    await hospital.save();

    await writeAudit({
      actorId: req.user!.userId,
      role: req.user!.role as any,
      action: 'UPDATE',
      entityType: 'Hospital',
      entityId: hospitalId,
      before: { pilotBaselineSec: before },
      after: { pilotBaselineSec: hospital.settings.pilotBaselineSec },
      ip: (req.ip || '') as string,
      hospitalId,
    });

    res.json({ pilotBaselineSec: hospital.settings.pilotBaselineSec });
  } catch (err) { next(err); }
}

// ── Admin Users Management ──
export async function listUsers(req: Request, res: Response, next: NextFunction) {
  try {
    const users = await User.find({ hospitalId: req.user!.hospitalId })
      .select('-passwordHash -refreshTokenHash')
      .sort({ createdAt: -1 })
      .lean();
    res.json(users);
  } catch (err) { next(err); }
}

export async function createUser(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const data = CreateUserSchema.parse(req.body);

    const passwordHash = await bcrypt.hash(data.password, 12);
    const user = await User.create({
      name: data.name,
      email: data.email.toLowerCase().trim(),
      passwordHash,
      role: data.role,
      hospitalId,
    });

    await writeAudit({
      actorId: req.user!.userId,
      role: req.user!.role as any,
      action: 'CREATE',
      entityType: 'User',
      entityId: user._id.toString(),
      after: { name: user.name, email: user.email, role: user.role },
      ip: (req.ip || '') as string,
      hospitalId,
    });

    res.status(201).json({
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      active: user.active,
      createdAt: user.createdAt,
    });
  } catch (err) { next(err); }
}

export async function updateUser(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const targetId = req.params.id as string;
    const data = UpdateUserSchema.parse(req.body);

    if (targetId === req.user!.userId && data.active === false) {
      throw createError(400, 'SELF_DEACTIVATE', 'You cannot deactivate your own active admin account.');
    }

    const user = await User.findOne({ _id: targetId, hospitalId });
    if (!user) throw createError(404, 'NOT_FOUND', 'User not found.');

    const before = { name: user.name, role: user.role, active: user.active };
    if (data.name !== undefined) user.name = data.name;
    if (data.role !== undefined) user.role = data.role;
    if (data.active !== undefined) user.active = data.active;
    await user.save();

    await writeAudit({
      actorId: req.user!.userId,
      role: req.user!.role as any,
      action: 'UPDATE',
      entityType: 'User',
      entityId: user._id.toString(),
      before,
      after: { name: user.name, role: user.role, active: user.active },
      ip: (req.ip || '') as string,
      hospitalId,
    });

    res.json({
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      active: user.active,
      lastLoginAt: user.lastLoginAt,
    });
  } catch (err) { next(err); }
}

// ── Hospital Settings & Formulary Drugs ──
export async function getSettings(req: Request, res: Response, next: NextFunction) {
  try {
    const hospital = await Hospital.findById(req.user!.hospitalId);
    if (!hospital) throw createError(404, 'NOT_FOUND', 'Hospital not found.');
    if (!hospital.settings?.displayToken) {
      hospital.set('settings.displayToken', `VV-${crypto.randomBytes(4).toString('hex').toUpperCase()}`);
      hospital.markModified('settings');
      await hospital.save();
    }
    res.json({ ...hospital.toObject(), adapterModes: getAdapterModes() });
  } catch (err) { next(err); }
}

export async function getDisplayToken(req: Request, res: Response, next: NextFunction) {
  try {
    const hospital = await Hospital.findById(req.user!.hospitalId);
    if (!hospital) throw createError(404, 'NOT_FOUND', 'Hospital not found.');
    if (!hospital.settings?.displayToken) {
      hospital.set('settings.displayToken', `VV-${crypto.randomBytes(4).toString('hex').toUpperCase()}`);
      hospital.markModified('settings');
      await hospital.save();
    }
    res.json({ displayToken: hospital.settings.displayToken, hospitalName: hospital.name });
  } catch (err) { next(err); }
}

export async function updateSettings(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const data = UpdateSettingsSchema.parse(req.body);

    const hospital = await Hospital.findById(hospitalId);
    if (!hospital) throw createError(404, 'NOT_FOUND', 'Hospital not found.');

    const before = { name: hospital.name, settings: hospital.toObject().settings };
    if (typeof data.name === 'string') hospital.name = data.name;
    if (typeof data.address === 'string') hospital.address = data.address;
    if (typeof data.phone === 'string') hospital.phone = data.phone;

    const currentTariff = {
      consultationFee: hospital.settings?.tariff?.consultationFee ?? hospital.settings?.consultationFee ?? 300,
      triageFee: hospital.settings?.tariff?.triageFee ?? 50,
      defaultLabFee: hospital.settings?.tariff?.defaultLabFee ?? 150,
      followUpFreeDays: hospital.settings?.tariff?.followUpFreeDays ?? 7,
      taxRatePercent: hospital.settings?.tariff?.taxRatePercent ?? 0,
    };
    const nextTariff = data.tariff ? { ...currentTariff, ...data.tariff } : currentTariff;
    if (typeof data.consultationFee === 'number' && data.tariff?.consultationFee === undefined) {
      nextTariff.consultationFee = data.consultationFee;
    }

    hospital.set(
      'settings.consultationFee',
      typeof data.consultationFee === 'number' ? data.consultationFee : nextTariff.consultationFee,
    );
    if (Array.isArray(data.languagesEnabled)) {
      hospital.set('settings.languagesEnabled', data.languagesEnabled);
    }
    if (typeof data.currency === 'string') {
      hospital.set('settings.currency', data.currency);
    }
    if (typeof data.displayToken === 'string') {
      hospital.set('settings.displayToken', data.displayToken);
    }
    hospital.set('settings.tariff', nextTariff);
    hospital.markModified('settings');
    await hospital.save();

    await writeAudit({
      actorId: req.user!.userId,
      role: req.user!.role as any,
      action: 'UPDATE',
      entityType: 'Hospital',
      entityId: hospitalId,
      before,
      after: { name: hospital.name, settings: hospital.settings },
      ip: (req.ip || '') as string,
      hospitalId,
    });

    res.json(hospital);
  } catch (err) { next(err); }
}

export async function updateDrugStock(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const data = UpdateDrugSchema.parse(req.body);
    const drug = await Drug.findOne({ _id: req.params.id, hospitalId });
    if (!drug) throw createError(404, 'NOT_FOUND', 'Drug not found.');

    const before = { stock: drug.stock, reorderLevel: drug.reorderLevel, unitPrice: drug.unitPrice };
    if (data.batches !== undefined) {
      drug.batches = data.batches.map((b) => ({
        batchNumber: b.batchNumber,
        expiryDate: new Date(b.expiryDate),
        qty: b.qty,
        receivedAt: b.receivedAt ? new Date(b.receivedAt) : new Date(),
      }));
      const now = Date.now();
      drug.stock = drug.batches
        .filter((b) => new Date(b.expiryDate).getTime() > now)
        .reduce((sum, b) => sum + b.qty, 0);
    } else if (data.stock !== undefined) {
      drug.stock = data.stock;
    }
    if (data.reorderLevel !== undefined) drug.reorderLevel = data.reorderLevel;
    if (data.unitPrice !== undefined) drug.unitPrice = data.unitPrice;
    if (data.maxSingleMgPerKg !== undefined) drug.maxSingleMgPerKg = data.maxSingleMgPerKg;
    if (data.maxDailyMgPerKg !== undefined) drug.maxDailyMgPerKg = data.maxDailyMgPerKg;
    if (data.minAgeYears !== undefined) drug.minAgeYears = data.minAgeYears;
    await drug.save();

    await writeAudit({
      actorId: req.user!.userId,
      role: req.user!.role as any,
      action: 'UPDATE',
      entityType: 'Drug',
      entityId: drug._id.toString(),
      before,
      after: { stock: drug.stock, reorderLevel: drug.reorderLevel, unitPrice: drug.unitPrice },
      ip: (req.ip || '') as string,
      hospitalId,
    });

    res.json(drug);
  } catch (err) { next(err); }
}

export async function createDrug(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const data = CreateDrugSchema.parse(req.body);
    const batches = (data.batches || []).map((b) => ({
      batchNumber: b.batchNumber,
      expiryDate: new Date(b.expiryDate),
      qty: b.qty,
      receivedAt: b.receivedAt ? new Date(b.receivedAt) : new Date(),
    }));
    const stock = batches.length > 0
      ? batches.filter((b) => b.expiryDate.getTime() > Date.now()).reduce((s, b) => s + b.qty, 0)
      : data.stock;

    const drug = await Drug.create({ ...data, batches, stock, hospitalId });

    await writeAudit({
      actorId: req.user!.userId,
      role: req.user!.role as any,
      action: 'CREATE',
      entityType: 'Drug',
      entityId: drug._id.toString(),
      after: { code: drug.code, name: drug.name, stock: drug.stock },
      ip: (req.ip || '') as string,
      hospitalId,
    });

    res.status(201).json(drug);
  } catch (err) { next(err); }
}

export async function reviewDrugFormulary(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const data = ReviewDrugSchema.parse(req.body);
    const drug = await Drug.findOne({ _id: req.params.id, hospitalId });
    if (!drug) throw createError(404, 'NOT_FOUND', 'Drug not found.');

    const reviewer = await User.findById(req.user!.userId).select('name').lean();
    const before = {
      clinicalStatus: drug.clinicalStatus,
      formularySource: drug.formularySource,
    };

    drug.clinicalStatus = data.clinicalStatus;
    if (data.formularySource !== undefined) drug.formularySource = data.formularySource;
    if (data.reviewNotes !== undefined) drug.reviewNotes = data.reviewNotes;
    drug.reviewedBy = req.user!.userId as any;
    drug.reviewedByName = reviewer?.name || req.user!.userId;
    drug.reviewedAt = new Date();
    await drug.save();

    await writeAudit({
      actorId: req.user!.userId,
      role: req.user!.role as any,
      action: 'VERIFY',
      entityType: 'Drug',
      entityId: drug._id.toString(),
      before,
      after: {
        clinicalStatus: drug.clinicalStatus,
        formularySource: drug.formularySource,
        reviewedByName: drug.reviewedByName,
      },
      reason: data.reviewNotes || `Formulary status set to ${data.clinicalStatus}`,
      ip: (req.ip || '') as string,
      hospitalId,
    });

    res.json(drug);
  } catch (err) { next(err); }
}

// ── Audit Log (Strictly Read-Only) ──
export async function listAuditLogs(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const page = Math.max(1, Number(req.query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 25)));
    const action = req.query.action as string | undefined;
    const entityType = req.query.entityType as string | undefined;
    const role = req.query.role as string | undefined;
    const search = req.query.search as string | undefined;

    const filter: Record<string, any> = { hospitalId };
    if (action) filter.action = action;
    if (entityType) filter.entityType = entityType;
    if (role) filter.role = role;
    if (search) {
      filter.$or = [
        { action: { $regex: search, $options: 'i' } },
        { entityType: { $regex: search, $options: 'i' } },
        { role: { $regex: search, $options: 'i' } },
        { reason: { $regex: search, $options: 'i' } },
      ];
    }

    const [data, total] = await Promise.all([
      AuditLog.find(filter)
        .populate('actorId', 'name email role')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      AuditLog.countDocuments(filter),
    ]);

    res.json({
      data,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (err) { next(err); }
}

export async function verifyAuditIntegrity(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await verifyAuditChain(req.user!.hospitalId);
    res.json(result);
  } catch (err) { next(err); }
}

export async function triggerFollowUpReminders(req: Request, res: Response, next: NextFunction) {
  try {
    const summary = await runFollowUpReminders(req.user!.hospitalId);
    res.json(summary);
  } catch (err) { next(err); }
}

// ── Notifications Bell (for logged-in hospital users) ──
export async function listNotifications(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const role = req.user!.role;
    const userId = req.user!.userId;

    const filter: Record<string, any> = { hospitalId };
    if (role !== 'admin') {
      filter.$or = [
        { targetRole: role },
        { targetUserId: userId },
      ];
    }

    const notifications = await Notification.find(filter)
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();
    res.json(notifications);
  } catch (err) { next(err); }
}

export async function markNotificationRead(req: Request, res: Response, next: NextFunction) {
  try {
    const notif = await Notification.findOneAndUpdate(
      { _id: req.params.id, hospitalId: req.user!.hospitalId },
      { $set: { readAt: new Date() } },
      { new: true },
    );
    if (!notif) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Notification not found.' } });
      return;
    }
    res.json(notif);
  } catch (err) { next(err); }
}

// ── Reset Demo Data (Non-Production Only) ──
export async function resetDemoData(_req: Request, res: Response, next: NextFunction) {
  try {
    if (env.NODE_ENV === 'production') {
      throw createError(403, 'FORBIDDEN', 'Demo reset is disabled in production.');
    }
    const summary = await seedHospitalData();
    res.json({ ok: true, summary });
  } catch (err) { next(err); }
}


import type { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import {
  ROLES,
  LANGUAGES,
  DEFAULT_HOSPITAL_TIMEZONE,
  HospitalTariffSchema,
  HospitalFeaturesSchema,
  HospitalBranchSchema,
  DrugBatchSchema,
  formatShortOpToken,
  getHospitalDateKey,
  DOSAGE_FORMS,
  DOSAGE_UNITS,
  STOCK_UNITS,
  type Language,
} from '@vaidyavani/shared';
import { applyBranchFilter, normalizeBranchCode } from '../utils/branch-filter.js';
import { resolveHospitalFeatures } from '../utils/hospital-features.js';
import { User } from '../models/User.js';
import { Hospital } from '../models/Hospital.js';
import { Drug } from '../models/Drug.js';
import { AuditLog } from '../models/AuditLog.js';
import { Notification } from '../models/Notification.js';
import { NotificationOutbox } from '../models/NotificationOutbox.js';
import { Patient } from '../models/Patient.js';
import { Visit } from '../models/Visit.js';
import { Vitals } from '../models/Vitals.js';
import { VoiceEvent } from '../models/VoiceEvent.js';
import { writeAudit, verifyAuditChain } from '../services/audit.js';
import { runFollowUpReminders } from '../services/followup-scheduler.js';
import { computeHospitalInsights, getPilotReportData, insightsToCsv } from '../services/insights.js';
import { allocateUniqueTrackerCode, buildPublicUrl, buildTrackerShortUrl, getPublicBaseUrl } from '../services/short-code.js';
import { syncTwilioWebhooksToBaseUrl } from '../services/webhook-sync.js';
import { recomputeHospitalQueueEtas } from '../services/eta-tracker.js';
import { dispatchOutboxItem, enqueueTurnNotification, formatTurnMessage } from '../services/notification-orchestrator.js';
import { processInboundMessage, processIvrMissedCall } from './webhook.controller.js';
import { emitQueueDelay, emitQueueUpdate, formatNameInitials } from '../sockets/index.js';
import { createError } from '../middleware/error-handler.js';
import { env } from '../config/env.js';
import { seedHospitalData } from '../seed/demo-data.js';
import {
  getAdapterModes,
  getLiveCommsReadiness,
  placeTwilioVoiceCall,
  probeLiveCommsHealth,
  smsAdapter,
} from '../services/adapters.js';
import { collectSystemMetrics, formatPrometheusMetrics } from '../services/metrics.js';

const CreateUserSchema = z.object({
  name: z.string().min(1).max(100),
  email: z.string().email(),
  password: z.string().min(8).max(128),
  role: z.enum(ROLES),
  roomNumber: z.string().max(40).optional(),
  department: z.string().max(80).optional(),
  branchCode: z.string().max(24).optional(),
});

const UpdateUserSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  role: z.enum(ROLES).optional(),
  active: z.boolean().optional(),
  roomNumber: z.string().max(40).optional(),
  department: z.string().max(80).optional(),
  branchCode: z.string().max(24).optional(),
});

const UpdateSettingsSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  address: z.string().max(500).optional(),
  phone: z.string().max(20).optional(),
  consultationFee: z.number().nonnegative().optional(),
  languagesEnabled: z.array(z.enum(LANGUAGES)).min(1).optional(),
  currency: z.string().min(1).max(10).optional(),
  timezone: z.string().min(2).max(64).optional(),
  tariff: HospitalTariffSchema.partial().optional(),
  features: HospitalFeaturesSchema.partial().optional(),
  branches: z.array(HospitalBranchSchema).min(1).optional(),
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
  dosageForm: z.enum(DOSAGE_FORMS).optional(),
  strengthLabel: z.string().max(60).optional(),
  unit: z.enum(DOSAGE_UNITS).optional(),
  stockUnit: z.enum(STOCK_UNITS).optional(),
  packSize: z.number().positive().optional(),
  highAlert: z.boolean().optional(),
  maxSingleMgPerKg: z.number().positive().optional(),
  maxDailyMgPerKg: z.number().positive().optional(),
  minAgeYears: z.number().int().min(0).max(18).optional(),
  batches: z.array(DrugBatchSchema).optional(),
});

const CreateDrugSchema = z.object({
  code: z.string().min(2).max(20).transform((s) => s.toUpperCase()),
  name: z.string().min(1).max(200),
  class: z.string().max(100).optional(),
  dosageForm: z.enum(DOSAGE_FORMS).default('tablet'),
  strengthLabel: z.string().max(60).optional(),
  unit: z.enum(DOSAGE_UNITS).default('tablet'),
  stockUnit: z.enum(STOCK_UNITS).default('tablet'),
  packSize: z.number().positive().default(1),
  highAlert: z.boolean().default(false),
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

function parseTelemetryMode(req: Request): 'live' | 'all' {
  return req.query.telemetry === 'all' ? 'all' : 'live';
}

// ── Insights & Pilot Report ──
export async function getInsights(req: Request, res: Response, next: NextFunction) {
  try {
    const { from, to } = parseDateRange(req);
    const telemetry = parseTelemetryMode(req);
    const branchCode = normalizeBranchCode(req.query.branchCode);
    const data = await computeHospitalInsights({ hospitalId: req.user!.hospitalId, from, to, telemetry, branchCode });
    res.json(data);
  } catch (err) { next(err); }
}

export async function exportInsightsCsv(req: Request, res: Response, next: NextFunction) {
  try {
    const { from, to } = parseDateRange(req);
    const telemetry = parseTelemetryMode(req);
    const branchCode = normalizeBranchCode(req.query.branchCode);
    const report = await computeHospitalInsights({ hospitalId: req.user!.hospitalId, from, to, telemetry, branchCode });
    const csv = insightsToCsv(report);

    await writeAudit({
      actorId: req.user!.userId,
      role: req.user!.role as any,
      action: 'EXPORT',
      entityType: 'Hospital',
      entityId: req.user!.hospitalId,
      after: { exportType: 'INSIGHTS_CSV', telemetry, branchCode: branchCode || 'ALL' },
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
    const telemetry = parseTelemetryMode(req);
    const branchCode = normalizeBranchCode(req.query.branchCode);
    const data = await getPilotReportData({ hospitalId: req.user!.hospitalId, from, to, telemetry, branchCode });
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
    const filter = applyBranchFilter({ hospitalId: req.user!.hospitalId }, req.query.branchCode);
    const users = await User.find(filter)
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
      roomNumber: data.roomNumber?.trim() || undefined,
      department: data.department?.trim() || undefined,
      branchCode: normalizeBranchCode(data.branchCode) || 'MAIN',
      hospitalId,
    });

    await writeAudit({
      actorId: req.user!.userId,
      role: req.user!.role as any,
      action: 'CREATE',
      entityType: 'User',
      entityId: user._id.toString(),
      after: { name: user.name, email: user.email, role: user.role, roomNumber: user.roomNumber, branchCode: user.branchCode },
      ip: (req.ip || '') as string,
      hospitalId,
    });

    res.status(201).json({
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      roomNumber: user.roomNumber,
      department: user.department,
      branchCode: user.branchCode,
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

    const before = {
      name: user.name,
      role: user.role,
      active: user.active,
      roomNumber: user.roomNumber,
      department: user.department,
      branchCode: user.branchCode,
    };
    if (data.name !== undefined) user.name = data.name;
    if (data.role !== undefined) user.role = data.role;
    if (data.active !== undefined) user.active = data.active;
    if (data.roomNumber !== undefined) user.roomNumber = data.roomNumber.trim() || undefined;
    if (data.department !== undefined) user.department = data.department.trim() || undefined;
    if (data.branchCode !== undefined) user.branchCode = normalizeBranchCode(data.branchCode) || 'MAIN';
    await user.save();

    await writeAudit({
      actorId: req.user!.userId,
      role: req.user!.role as any,
      action: 'UPDATE',
      entityType: 'User',
      entityId: user._id.toString(),
      before,
      after: {
        name: user.name,
        role: user.role,
        active: user.active,
        roomNumber: user.roomNumber,
        department: user.department,
        branchCode: user.branchCode,
      },
      ip: (req.ip || '') as string,
      hospitalId,
    });

    res.json({
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      roomNumber: user.roomNumber,
      department: user.department,
      branchCode: user.branchCode,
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
    if (typeof data.timezone === 'string') {
      hospital.set('settings.timezone', data.timezone);
    }
    if (typeof data.displayToken === 'string') {
      hospital.set('settings.displayToken', data.displayToken);
    }
    hospital.set('settings.tariff', nextTariff);
    if (data.features) {
      const currentFeatures = resolveHospitalFeatures(hospital.settings);
      hospital.set('settings.features', { ...currentFeatures, ...data.features });
    }
    if (Array.isArray(data.branches)) {
      hospital.set('settings.branches', data.branches);
    }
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
    const batches = (data.batches || []).map((b: any) => ({
      batchNumber: b.batchNumber,
      expiryDate: new Date(b.expiryDate),
      qty: b.qty,
      receivedAt: b.receivedAt ? new Date(b.receivedAt) : new Date(),
      ...(b.appearance ? { appearance: b.appearance } : {}),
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
    const summary = await runFollowUpReminders(req.user!.hospitalId, {
      bypassQuietHours: Boolean(req.body?.bypassQuietHours),
    });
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

// ── Reset Demo Data & Refresh Stale Seed Timestamps (Non-Production Only) ──
export async function resetDemoData(_req: Request, res: Response, next: NextFunction) {
  try {
    if (env.NODE_ENV === 'production') {
      throw createError(403, 'FORBIDDEN', 'Demo reset is disabled in production.');
    }
    const summary = await seedHospitalData();
    res.json({ ok: true, summary });
  } catch (err) { next(err); }
}

export async function refreshDemoTimestamps(req: Request, res: Response, next: NextFunction) {
  try {
    if (env.NODE_ENV === 'production') {
      throw createError(403, 'FORBIDDEN', 'Demo timestamp refresh is disabled in production.');
    }
    const hospitalId = req.user!.hospitalId;
    const now = Date.now();
    const seededVisits = await Visit.find({ hospitalId, isDemoSeed: true }).sort({ createdAt: 1 }).lean();

    const terminalStates = new Set(['COMPLETED', 'ABANDONED', 'NO_SHOW']);
    const activeVisits = seededVisits.filter((v) => !terminalStates.has(v.state));
    const terminalVisits = seededVisits.filter((v) => terminalStates.has(v.state));

    let updatedVisits = 0;

    // Anchor active demo visits within the last 3m..35m so waits reflect a fresh OPD shift
    for (let idx = 0; idx < activeVisits.length; idx++) {
      const v = activeVisits[idx];
      const tsEntries = Object.entries((v.timestamps || {}) as Record<string, Date>);
      const oldCurrent = new Date(
        (v.timestamps as any)?.[v.state] || v.updatedAt || v.createdAt || now,
      ).getTime();
      const targetAgeMs = Math.max(2, (activeVisits.length - idx) * 2.5) * 60_000;
      const shiftMs = (now - targetAgeMs) - oldCurrent;

      const nextTimestamps: Record<string, Date> = {};
      for (const [k, dt] of tsEntries) {
        nextTimestamps[k] = new Date(Math.min(now, new Date(dt).getTime() + shiftMs));
      }
      const nextCreatedAt = new Date(Math.min(now, new Date(v.createdAt).getTime() + shiftMs));
      await Visit.collection.updateOne(
        { _id: v._id },
        { $set: { timestamps: nextTimestamps, createdAt: nextCreatedAt, updatedAt: new Date(now - targetAgeMs) } },
      );
      updatedVisits += 1;
    }

    // Keep terminal demo visits earlier in today's shift (40m..110m ago)
    for (let idx = 0; idx < terminalVisits.length; idx++) {
      const v = terminalVisits[idx];
      const tsEntries = Object.entries((v.timestamps || {}) as Record<string, Date>);
      const oldCurrent = new Date(
        (v.timestamps as any)?.[v.state] || v.updatedAt || v.createdAt || now,
      ).getTime();
      const targetAgeMs = (40 + (terminalVisits.length - idx) * 6) * 60_000;
      const shiftMs = (now - targetAgeMs) - oldCurrent;

      const nextTimestamps: Record<string, Date> = {};
      for (const [k, dt] of tsEntries) {
        nextTimestamps[k] = new Date(Math.min(now, new Date(dt).getTime() + shiftMs));
      }
      const nextCreatedAt = new Date(Math.min(now, new Date(v.createdAt).getTime() + shiftMs));
      await Visit.collection.updateOne(
        { _id: v._id },
        { $set: { timestamps: nextTimestamps, createdAt: nextCreatedAt, updatedAt: new Date(now - targetAgeMs) } },
      );
      updatedVisits += 1;
    }

    const seededVoice = await VoiceEvent.find({ hospitalId, isDemoSeed: true }).sort({ createdAt: 1 }).lean();
    let updatedVoiceEvents = 0;
    for (let idx = 0; idx < seededVoice.length; idx++) {
      const ve = seededVoice[idx];
      const nextTs = new Date(now - Math.max(2, (seededVoice.length - idx) * 3) * 60_000);
      await VoiceEvent.collection.updateOne({ _id: ve._id }, { $set: { createdAt: nextTs, updatedAt: nextTs } });
      updatedVoiceEvents += 1;
    }

    await writeAudit({
      actorId: req.user!.userId,
      role: req.user!.role as any,
      action: 'UPDATE',
      entityType: 'Hospital',
      entityId: hospitalId,
      after: { refreshedVisits: updatedVisits, refreshedVoiceEvents: updatedVoiceEvents },
      reason: 'Refreshed demo seed timestamps to current shift window',
      ip: (req.ip || '') as string,
      hospitalId,
    });

    res.json({
      ok: true,
      updatedVisits,
      updatedVoiceEvents,
      refreshedAt: new Date(now).toISOString(),
    });
  } catch (err) { next(err); }
}

// ── Notification Outbox Inspector, Retry, Dry-Run, Simulator & Chaos Day ──
export async function listOutbox(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const status = req.query.status as string | undefined;
    const channel = req.query.channel as string | undefined;
    const eventType = req.query.eventType as string | undefined;
    const limit = Math.min(100, Math.max(1, Number(req.query.limit || 50)));

    const filter: Record<string, any> = { hospitalId };
    if (status) filter.status = status;
    if (channel) filter.channel = channel;
    if (eventType) filter.eventType = eventType;

    const [rows, allToday] = await Promise.all([
      NotificationOutbox.find(filter)
        .populate('visitId', 'shortToken dailyToken trackerCode state')
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean(),
      NotificationOutbox.find({ hospitalId }).select('status').lean(),
    ]);

    const summary = { pending: 0, sent: 0, delivered: 0, failed: 0, skipped: 0, stopped: 0 };
    for (const r of allToday) {
      if (r.status in summary) (summary as any)[r.status] += 1;
    }

    res.json({ data: rows, summary });
  } catch (err) { next(err); }
}

export async function retryOutboxItem(req: Request, res: Response, next: NextFunction) {
  try {
    const item = await NotificationOutbox.findOne({ _id: req.params.id, hospitalId: req.user!.hospitalId });
    if (!item) throw createError(404, 'NOT_FOUND', 'Outbox message not found.');
    if (item.status === 'skipped' || item.status === 'stopped') {
      throw createError(400, 'OPTED_OUT', 'Cannot retry an opted-out/skipped notification.');
    }
    item.status = 'pending';
    item.nextAttemptAt = new Date();
    await item.save();
    await dispatchOutboxItem(item);
    res.json(await NotificationOutbox.findById(item._id).lean());
  } catch (err) { next(err); }
}

export async function triggerDryRunOutbox(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const hospital = await Hospital.findById(hospitalId).select('name').lean();
    const visitId = typeof req.body?.visitId === 'string' ? req.body.visitId : undefined;
    const preferredChannel = (['whatsapp', 'sms', 'voice'].includes(req.body?.channel) ? req.body.channel : 'whatsapp') as 'whatsapp' | 'sms' | 'voice';
    const eventType = (['REGISTERED', 'HEADS_UP', 'NEXT_IN_LINE', 'DELAY', 'MISSED_TURN', 'AFTER_CONSULT', 'CAREGIVER_ALERT'].includes(req.body?.eventType)
      ? req.body.eventType
      : 'HEADS_UP') as any;
    const language = (['en', 'hi', 'te'].includes(req.body?.language) ? req.body.language : 'en') as Language;

    const visit = visitId
      ? await Visit.findOne({ _id: visitId, hospitalId }).populate('patientId', 'name token phone').lean()
      : await Visit.findOne({ hospitalId, trackerCode: { $exists: true } }).sort({ createdAt: -1 }).populate('patientId', 'name token phone').lean();

    const shortToken = visit?.shortToken || formatShortOpToken(visit?.opNumber, visit?.dailyToken) || 'OP 1';
    const trackerUrl = visit?.trackerCode ? buildTrackerShortUrl(visit.trackerCode) : buildTrackerShortUrl('DEMO0001');
    const msg = formatTurnMessage({
      eventType,
      language,
      shortToken,
      hospitalName: hospital?.name || 'VaidyaVani Hospital',
      roomNumber: 'Cabin 1',
      positionAhead: 3,
      p50Minutes: 15,
      p80Minutes: 25,
      reason: typeof req.body?.reason === 'string' ? req.body.reason : 'Dry-run test dispatch',
      trackerUrl,
    });

    const recipientPhone = typeof req.body?.phone === 'string' && req.body.phone.trim()
      ? req.body.phone.trim()
      : (visit?.patientId as any)?.phone || '+919900011223';

    const outboxItem = await enqueueTurnNotification({
      hospitalId,
      visitId: visit?._id?.toString(),
      patientId: (visit?.patientId as any)?._id?.toString(),
      idempotencyKey: `dryrun:${hospitalId}:${Date.now()}:${crypto.randomBytes(3).toString('hex')}`,
      eventType,
      preferredChannel,
      recipientPhone,
      recipientLabel: 'Admin Dry-Run Test',
      consentGranted: true,
      language,
      message: msg.message,
      templateId: msg.templateId,
      dryRun: true,
    });

    if (outboxItem) await dispatchOutboxItem(outboxItem);

    res.status(201).json(outboxItem ? await NotificationOutbox.findById(outboxItem._id).lean() : { queued: false });
  } catch (err) { next(err); }
}

export async function simulateInboundWebhook(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const mode = req.body?.mode === 'ivr' ? 'ivr' : 'sms';
    if (mode === 'ivr') {
      const result = await processIvrMissedCall({
        from: typeof req.body?.from === 'string' ? req.body.from : undefined,
        trackerCode: typeof req.body?.trackerCode === 'string' ? req.body.trackerCode : undefined,
        language: ['en', 'hi', 'te'].includes(req.body?.language) ? req.body.language : undefined,
        hospitalId,
      });
      res.json({ ok: true, mode: 'ivr', ...result });
      return;
    }

    const from = typeof req.body?.from === 'string' && req.body.from.trim() ? req.body.from.trim() : '+919876543210';
    const text = typeof req.body?.text === 'string' && req.body.text.trim() ? req.body.text.trim() : 'HELP';
    const result = await processInboundMessage({ from, text, hospitalId });
    res.json({ ok: true, mode: 'sms', ...result });
  } catch (err) { next(err); }
}

export async function getLiveCommsStatus(req: Request, res: Response, next: NextFunction) {
  try {
    const base = getLiveCommsReadiness(req);
    if (req.query.probe === 'true') {
      const diag = await probeLiveCommsHealth();
      res.json({ ...base, ...diag });
      return;
    }
    res.json(base);
  } catch (err) {
    next(err);
  }
}

export async function syncLiveWebhooks(req: Request, res: Response, next: NextFunction) {
  try {
    const requestedUrl = typeof req.body?.baseUrl === 'string' && req.body.baseUrl.trim()
      ? req.body.baseUrl.trim()
      : getPublicBaseUrl(req);
    const result = await syncTwilioWebhooksToBaseUrl(requestedUrl, { force: true });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function sendLiveTestWhatsapp(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const hospital = await Hospital.findById(hospitalId).select('name').lean();
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    if (!phone || phone.replace(/\D/g, '').length < 10) {
      throw createError(400, 'INVALID_PHONE', 'Enter a valid mobile number (10 digits or E.164 e.g. +919876543210).');
    }
    const language = (['en', 'hi', 'te'].includes(req.body?.language) ? req.body.language : 'en') as Language;
    const includeCardImage = req.body?.includeCardImage !== false;
    const customMsg = typeof req.body?.message === 'string' && req.body.message.trim()
      ? req.body.message.trim()
      : `${hospital?.name || 'VaidyaVani Clinic'}: Live WhatsApp + Dawa Saathi Care Card PNG test. Reply TRACK <CODE>, 1, or STOP.`;

    const pngUrl = includeCardImage
      ? buildPublicUrl(`/api/v1/webhooks/sample-whatsapp-card.png?clinic=${encodeURIComponent(hospital?.name || 'VaidyaVani Clinic')}`, req)
      : undefined;

    const delivery = await smsAdapter.send({
      to: phone,
      channel: 'whatsapp',
      message: customMsg,
      mediaUrl: pngUrl,
      language,
      templateId: 'WA_LIVE_TEST',
    });

    const outboxDoc = await NotificationOutbox.create({
      hospitalId,
      idempotencyKey: `livetest:${hospitalId}:${Date.now()}:${crypto.randomBytes(3).toString('hex')}`,
      eventType: 'HEADS_UP',
      channel: 'whatsapp',
      fallbackChannels: ['sms'],
      recipientPhone: delivery.to,
      recipientLabel: 'Admin Live WhatsApp Test',
      language,
      message: customMsg,
      templateId: 'WA_LIVE_TEST',
      status: 'sent',
      attempts: 1,
      provider: delivery.provider,
      badge: delivery.badge,
      externalMessageId: delivery.messageId,
      sentAt: new Date(delivery.sentAt),
      metadata: {
        liveTest: true,
        cardPngUrl: pngUrl,
      },
    });

    res.status(201).json({
      ok: true,
      delivery,
      pngUrl,
      outboxId: outboxDoc._id.toString(),
    });
  } catch (err) {
    next(err);
  }
}

export async function triggerLiveTestVoiceCall(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
    if (!phone || phone.replace(/\D/g, '').length < 10) {
      throw createError(400, 'INVALID_PHONE', 'Enter a valid destination phone number to call (e.g. +919876543210).');
    }
    const language = (['en', 'hi', 'te'].includes(req.body?.language) ? req.body.language : 'en') as Language;
    const readiness = getLiveCommsReadiness(req);
    if (!readiness.twilioVoiceConfigured) {
      throw createError(
        400,
        'TWILIO_NOT_CONFIGURED',
        'Twilio Voice credentials are not set in .env yet (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_VOICE_FROM). Configure them and restart the server to place real PSTN calls.',
      );
    }
    if (!readiness.isPublicHttps) {
      throw createError(
        400,
        'PUBLIC_HTTPS_REQUIRED',
        `Twilio requires a public HTTPS webhook URL (current PUBLIC_BASE_URL is "${readiness.publicBaseUrl}"). Start "pnpm dev:live" or set PUBLIC_BASE_URL in .env.`,
      );
    }

    const webhookUrl = buildPublicUrl(`/api/v1/webhooks/twilio/voice?direction=outbound&language=${language}&hospitalId=${hospitalId}`, req);
    const statusCallbackUrl = buildPublicUrl('/api/v1/webhooks/twilio/voice/status', req);
    const call = await placeTwilioVoiceCall({
      to: phone,
      webhookUrl,
      statusCallbackUrl,
    });

    res.status(201).json({ ok: true, call });
  } catch (err) {
    next(err);
  }
}

export async function triggerChaosDay(req: Request, res: Response, next: NextFunction) {
  try {
    if (env.NODE_ENV === 'production') {
      throw createError(403, 'FORBIDDEN', 'Chaos Day simulation is disabled in production.');
    }
    const hospitalId = req.user!.hospitalId;
    const hospital = await Hospital.findById(hospitalId);
    if (!hospital) throw createError(404, 'NOT_FOUND', 'Hospital not found.');

    const doctors = await User.find({ hospitalId, role: 'doctor', active: true }).sort({ createdAt: 1 });
    const targetDoc = doctors[0];
    const now = new Date();
    const todayKey = getHospitalDateKey(now, hospital.settings?.timezone || DEFAULT_HOSPITAL_TIMEZONE);
    const maxOpDoc = await Visit.findOne({ hospitalId }).sort({ opNumber: -1 }).select('opNumber').lean();
    const opNumber = (maxOpDoc?.opNumber || 25) + 1;
    const dailyToken = `${todayKey}-${String(opNumber).padStart(3, '0')}`;
    const shortToken = formatShortOpToken(opNumber, dailyToken);
    const trackerCode = await allocateUniqueTrackerCode();

    const emergencyPatient = await Patient.create({
      token: dailyToken,
      uhid: `VV-CH-${String(opNumber).padStart(4, '0')}`,
      name: 'Arvind Kumar (P1 Chaos Demo)',
      age: 62,
      sex: 'male',
      phone: '+919900099911',
      preferredLanguage: 'en',
      allergies: [],
      consent: { givenAt: now, method: 'digital', version: '2.0' },
      consents: {
        clinical: { givenAt: now, method: 'digital', version: '2.0' },
        notifications: { granted: true, givenAt: now, method: 'digital', version: '2.0' },
        caregiverSharing: { granted: false, method: 'digital', version: '2.0' },
        voiceReminders: { granted: false, method: 'digital', version: '2.0' },
      },
      hospitalId,
    });

    const emergencyVisit = await Visit.create({
      patientId: emergencyPatient._id,
      hospitalId,
      dailyToken,
      opNumber,
      shortToken,
      trackerCode,
      state: 'TRIAGED',
      priority: 'CRITICAL',
      priorityLevel: 'P1',
      priorityConfirmReason: 'Chaos Day emergency simulation (SpO2 87%)',
      priorityConfirmedAt: now,
      priorityConfirmedBy: req.user!.userId as any,
      complaint: 'Acute breathlessness, SpO2 87% (Chaos Day simulation)',
      assignedDoctor: targetDoc?._id,
      timestamps: { REGISTERED: new Date(now.getTime() - 60_000), TRIAGED: now },
      version: 1,
    });

    await Vitals.create({
      visitId: emergencyVisit._id,
      systolic: 162,
      diastolic: 98,
      pulse: 118,
      spo2: 87,
      temperatureF: 101.2,
      weightKg: 68,
      recordedBy: req.user!.userId as any,
      source: 'typed',
    });

    const delayMinutes = 15;
    const delayReason = 'Chaos Day: P1 emergency arrival + 15m Cabin 1 overrun';
    if (targetDoc) {
      targetDoc.runningLateMinutes = delayMinutes;
      targetDoc.runningLateReason = delayReason;
      targetDoc.runningLateUpdatedAt = now;
      await targetDoc.save();
      emitQueueDelay(hospitalId, {
        doctorId: targetDoc._id.toString(),
        doctorName: targetDoc.name,
        roomNumber: targetDoc.roomNumber,
        delayMinutes,
        reason: delayReason,
        updatedAt: now.toISOString(),
      });
    }

    emitQueueUpdate(hospitalId, {
      visitId: emergencyVisit._id.toString(),
      patientId: emergencyPatient._id.toString(),
      patientName: emergencyPatient.name,
      fromState: 'REGISTERED',
      toState: 'TRIAGED',
      priority: 'CRITICAL',
      priorityLevel: 'P1',
      opNumber,
      shortToken,
      roomNumber: targetDoc?.roomNumber,
      hospitalId,
      timestamp: now.toISOString(),
    });

    const etaMap = await recomputeHospitalQueueEtas({
      hospitalId,
      trigger: 'CHAOS_DAY',
      reason: delayReason,
      affectedVisitId: emergencyVisit._id.toString(),
    });

    await writeAudit({
      actorId: req.user!.userId,
      role: req.user!.role as any,
      action: 'CREATE',
      entityType: 'Visit',
      entityId: emergencyVisit._id.toString(),
      after: { emergencyShortToken: shortToken, trackerCode, delayMinutes, affectedWaitingCount: etaMap.size },
      reason: 'Admin triggered Chaos Day live OPD disruption demo',
      ip: (req.ip || '') as string,
      hospitalId,
    });

    res.status(201).json({
      ok: true,
      emergencyVisitId: emergencyVisit._id.toString(),
      emergencyShortToken: shortToken,
      emergencyTrackerCode: trackerCode,
      emergencyTrackerUrl: buildTrackerShortUrl(trackerCode),
      doctorDelayMinutes: delayMinutes,
      doctorName: targetDoc?.name || 'Cabin 1 Doctor',
      affectedWaitingCount: etaMap.size,
    });
  } catch (err) { next(err); }
}

export async function getSystemMetrics(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const snapshot = await collectSystemMetrics(hospitalId);
    const wantsPrometheus =
      req.query.format === 'prometheus' ||
      String(req.headers.accept || '').includes('text/plain');

    if (wantsPrometheus) {
      res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
      res.send(formatPrometheusMetrics(snapshot));
      return;
    }

    res.json(snapshot);
  } catch (err) { next(err); }
}

function splitCsvRow(line: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

const ImportCsvBodySchema = z.object({
  csv: z.string().min(5).max(200_000),
  formularySource: z.string().max(120).optional(),
});

export async function importFormularyCsv(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const { csv, formularySource } = ImportCsvBodySchema.parse(req.body);
    const lines = csv.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) {
      throw createError(400, 'INVALID_CSV', 'CSV must contain a header row and at least one drug row.');
    }

    const headers = splitCsvRow(lines[0]).map((h) => h.toLowerCase());
    const idxMap = new Map<string, number>();
    headers.forEach((h, i) => idxMap.set(h, i));
    if (!idxMap.has('code') || !idxMap.has('name')) {
      throw createError(400, 'INVALID_CSV_HEADERS', 'CSV header row must include "code" and "name" columns.');
    }

    const cell = (cols: string[], name: string) => {
      const idx = idxMap.get(name.toLowerCase());
      return idx !== undefined ? (cols[idx] || '').trim() : '';
    };
    const optionalNum = (val: string) => (val === '' ? undefined : Number(val));
    const parseList = (val: string) =>
      val ? val.split(/[|;]/).map((s) => s.trim().toLowerCase()).filter(Boolean) : [];

    let createdCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    const errors: Array<{ row: number; code?: string; message: string }> = [];

    for (let r = 1; r < lines.length; r++) {
      const cols = splitCsvRow(lines[r]);
      const rawCode = cell(cols, 'code').toUpperCase();
      const rawObj: Record<string, any> = {
        code: rawCode,
        name: cell(cols, 'name'),
        class: cell(cols, 'class') || undefined,
        dosageForm: (cell(cols, 'dosageform') || cell(cols, 'dosageForm') || 'tablet').toLowerCase(),
        strengthLabel: cell(cols, 'strengthlabel') || cell(cols, 'strengthLabel') || undefined,
        unit: (cell(cols, 'unit') || 'tablet').toLowerCase(),
        stockUnit: (cell(cols, 'stockunit') || cell(cols, 'stockUnit') || 'tablet').toLowerCase(),
        packSize: optionalNum(cell(cols, 'packsize') || cell(cols, 'packSize')) ?? 1,
        highAlert: ['true', '1', 'yes'].includes(cell(cols, 'highalert').toLowerCase()),
        maxSingleDoseMg: optionalNum(cell(cols, 'maxsingledosemg')),
        maxDailyDoseMg: optionalNum(cell(cols, 'maxdailydosemg')),
        maxSingleMgPerKg: optionalNum(cell(cols, 'maxsinglemgperkg')),
        maxDailyMgPerKg: optionalNum(cell(cols, 'maxdailymgperkg')),
        minAgeYears: optionalNum(cell(cols, 'minageyears')),
        allergyClasses: parseList(cell(cols, 'allergyclasses')),
        interactions: cell(cols, 'interactions')
          ? cell(cols, 'interactions').split(/[|;]/).map((s) => s.trim().toUpperCase()).filter(Boolean)
          : [],
        stock: optionalNum(cell(cols, 'stock')) ?? 0,
        reorderLevel: optionalNum(cell(cols, 'reorderlevel')) ?? 10,
        unitPrice: optionalNum(cell(cols, 'unitprice')) ?? 0,
        clinicalStatus: 'demo_unverified',
        formularySource: cell(cols, 'formularysource') || formularySource || 'CSV Onboarding Import (Unverified)',
      };

      const parsed = CreateDrugSchema.safeParse(rawObj);
      if (!parsed.success) {
        skippedCount += 1;
        errors.push({
          row: r + 1,
          code: rawCode || undefined,
          message: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
        });
        continue;
      }

      const existing = await Drug.findOne({ hospitalId, code: parsed.data.code });
      if (existing) {
        existing.name = parsed.data.name;
        if (parsed.data.class !== undefined) existing.class = parsed.data.class;
        existing.dosageForm = parsed.data.dosageForm;
        if (parsed.data.strengthLabel !== undefined) existing.strengthLabel = parsed.data.strengthLabel;
        existing.unit = parsed.data.unit;
        existing.stockUnit = parsed.data.stockUnit;
        existing.packSize = parsed.data.packSize;
        existing.unitPrice = parsed.data.unitPrice;
        existing.reorderLevel = parsed.data.reorderLevel;
        if (parsed.data.stock > 0 && existing.batches.length === 0) {
          existing.stock = parsed.data.stock;
        }
        await existing.save();
        updatedCount += 1;
      } else {
        await Drug.create({ ...parsed.data, hospitalId });
        createdCount += 1;
      }
    }

    await writeAudit({
      actorId: req.user!.userId,
      role: req.user!.role as any,
      action: 'CREATE',
      entityType: 'Drug',
      entityId: hospitalId,
      after: { createdCount, updatedCount, skippedCount, source: formularySource || 'CSV' },
      reason: 'Onboarding CSV formulary import (items start as demo_unverified until pharmacist review)',
      ip: (req.ip || '') as string,
      hospitalId,
    });

    res.status(201).json({
      importedCount: createdCount + updatedCount,
      createdCount,
      updatedCount,
      skippedCount,
      errors,
    });
  } catch (err) { next(err); }
}

export async function completeOnboarding(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const hospital = await Hospital.findById(hospitalId);
    if (!hospital) throw createError(404, 'NOT_FOUND', 'Hospital not found.');

    const completedAt = new Date();
    hospital.set('settings.onboardingCompletedAt', completedAt);
    if (!hospital.settings?.displayToken) {
      hospital.set('settings.displayToken', `VV-${crypto.randomBytes(4).toString('hex').toUpperCase()}`);
    }
    hospital.markModified('settings');
    await hospital.save();

    const [staffCount, drugCount] = await Promise.all([
      User.countDocuments({ hospitalId, active: true }),
      Drug.countDocuments({ hospitalId }),
    ]);

    await writeAudit({
      actorId: req.user!.userId,
      role: req.user!.role as any,
      action: 'UPDATE',
      entityType: 'Hospital',
      entityId: hospitalId,
      after: { onboardingCompletedAt: completedAt.toISOString(), staffCount, drugCount },
      reason: 'Completed clinic onboarding wizard setup',
      ip: (req.ip || '') as string,
      hospitalId,
    });

    res.json({
      ok: true,
      onboardingCompletedAt: completedAt.toISOString(),
      displayToken: hospital.settings.displayToken,
      staffCount,
      drugCount,
      branches: hospital.settings.branches || [],
    });
  } catch (err) { next(err); }
}


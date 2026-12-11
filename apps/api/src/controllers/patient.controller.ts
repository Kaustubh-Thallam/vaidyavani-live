import type { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import crypto from 'node:crypto';
import {
  PatientSchema,
  ExistingPatientVisitSchema,
  PaginationQuerySchema,
  formatShortOpToken,
  getHospitalDateKey,
  normalizePriorityLevel,
  toLegacyPriority,
  type AnyPriority,
} from '@vaidyavani/shared';
import { Patient } from '../models/Patient.js';
import { Visit } from '../models/Visit.js';
import { User } from '../models/User.js';
import { notifyVisitStageWhatsapp } from '../services/whatsapp-journey.js';
import { invalidateCachePrefix } from '../services/cache.js';
import { Hospital } from '../models/Hospital.js';
import { Consultation } from '../models/Consultation.js';
import { writeAudit } from '../services/audit.js';
import { emitQueueUpdate, formatNameInitials } from '../sockets/index.js';
import {
  allocateUniqueTrackerCode,
  allocateUniqueVisitCodes,
  buildMedicineHubShortUrl,
} from '../services/short-code.js';
import {
  flushEtaPlan,
  hydrateQueueParticipants,
  loadQueueComputeContext,
  planQueueEtas,
  recomputeHospitalQueueEtas,
} from '../services/eta-tracker.js';
import { checkDuplicate, type PatientCheckInput } from '../rules/index.js';
import { computePhoneBlindHashes, hmacNameSearchQuery } from '../services/pii-crypto.js';
import { normalizeBranchCode } from '../utils/branch-filter.js';

export async function computeUpfrontFeeEstimate(hospitalId: string, patientId?: string, hospitalArg?: any) {
  const hospital = hospitalArg || (await Hospital.findById(hospitalId).select('settings').lean());
  const rawTariff = hospital?.settings?.tariff;
  const consultationFee = rawTariff?.consultationFee ?? hospital?.settings?.consultationFee ?? 300;
  const triageFee = rawTariff?.triageFee ?? 50;
  const defaultLabFee = rawTariff?.defaultLabFee ?? 150;
  const followUpFreeDays = rawTariff?.followUpFreeDays ?? 7;
  const taxRatePercent = rawTariff?.taxRatePercent ?? 0;

  let followUpWaived = false;
  let daysSinceLastVisit: number | undefined;
  if (patientId && mongoose.Types.ObjectId.isValid(patientId)) {
    const lastCompleted = await Visit.findOne({
      patientId,
      hospitalId,
      state: 'COMPLETED',
    })
      .sort({ createdAt: -1 })
      .lean();
    if (lastCompleted) {
      const prevDate = (lastCompleted.timestamps as any)?.COMPLETED || lastCompleted.createdAt;
      daysSinceLastVisit = Math.max(0, Math.floor((Date.now() - new Date(prevDate).getTime()) / 86400_000));
      if (daysSinceLastVisit <= followUpFreeDays) {
        followUpWaived = true;
      }
    }
  }

  const baseConsult = followUpWaived ? 0 : consultationFee;
  const subtotal = baseConsult + triageFee;
  const taxAmount = taxRatePercent > 0 ? Math.round(((subtotal * taxRatePercent) / 100) * 100) / 100 : 0;
  const estimatedMinTotal = Math.round((subtotal + taxAmount) * 100) / 100;

  return {
    consultationFee: baseConsult,
    standardConsultationFee: consultationFee,
    triageFee,
    defaultLabFee,
    followUpFreeDays,
    taxRatePercent,
    followUpWaived,
    daysSinceLastVisit,
    estimatedTotal: estimatedMinTotal,
    estimatedMinTotal,
    currency: hospital?.settings?.currency || 'INR',
    timezone: hospital?.settings?.timezone || 'Asia/Kolkata',
  };
}

function extractMaxSeqFromTokens(values: Array<string | undefined>, regex: RegExp): number {
  let maxSeq = 0;
  for (const val of values) {
    if (val && regex.test(val)) {
      const seq = Number(val.split('-').pop()) || 0;
      if (seq > maxSeq) maxSeq = seq;
    }
  }
  return maxSeq;
}

function nextUhidFromLatest(latestUhid: string | undefined, hasDocs: boolean): string {
  const match = latestUhid ? /^VV-(\d+)$/.exec(String(latestUhid)) : null;
  if (match) {
    return `VV-${String(Number(match[1]) + 1).padStart(6, '0')}`;
  }
  if (!hasDocs) {
    return 'VV-100001';
  }
  return `VV-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

export async function getNextDailyTokenSeq(hospitalId: string, today: string): Promise<number> {
  const regex = new RegExp(`^${today}-\\d+$`);
  const [existingPatientTokens, existingVisitTokens] = await Promise.all([
    Patient.find({ hospitalId, token: { $regex: regex } }).sort({ _id: -1 }).limit(20).select('token').lean(),
    Visit.find({ hospitalId, dailyToken: { $regex: regex } }).sort({ _id: -1 }).limit(20).select('dailyToken').lean(),
  ]);

  const maxSeq = Math.max(
    extractMaxSeqFromTokens(existingPatientTokens.map((d) => d.token), regex),
    extractMaxSeqFromTokens(existingVisitTokens.map((d) => d.dailyToken), regex),
  );
  return maxSeq + 1;
}

export async function getNextSeqAndUhid(hospitalId: string, today: string, providedUhid?: string): Promise<{ nextSeq: number; uhid: string }> {
  const regex = new RegExp(`^${today}-\\d+$`);
  const [recentPatients, existingVisitTokens] = await Promise.all([
    Patient.find({ hospitalId }).sort({ _id: -1 }).limit(20).select('token uhid').lean(),
    Visit.find({ hospitalId, dailyToken: { $regex: regex } }).sort({ _id: -1 }).limit(20).select('dailyToken').lean(),
  ]);

  const maxSeq = Math.max(
    extractMaxSeqFromTokens(recentPatients.map((d) => d.token), regex),
    extractMaxSeqFromTokens(existingVisitTokens.map((d) => d.dailyToken), regex),
  );
  const latestWithUhid = recentPatients.find((d) => Boolean(d.uhid));
  return {
    nextSeq: maxSeq + 1,
    uhid: providedUhid || nextUhidFromLatest(latestWithUhid?.uhid, recentPatients.length > 0),
  };
}

export async function generateUhid(hospitalId: string): Promise<string> {
  const latest = await Patient.findOne({ hospitalId, uhid: { $exists: true } })
    .sort({ _id: -1 })
    .select('uhid')
    .lean();
  return nextUhidFromLatest(latest?.uhid, Boolean(latest));
}

export async function createPatient(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const data = PatientSchema.omit({ hospitalId: true, token: true }).parse(req.body);
    const defaultTz = 'Asia/Kolkata';
    const defaultToday = getHospitalDateKey(new Date(), defaultTz);

    // Indexed blind-hash duplicate check (avoids full collection scan & plaintext PII queries)
    const phoneHashes = computePhoneBlindHashes(data.phone);
    const nameTokenHash = data.name ? hmacNameSearchQuery(data.name) : undefined;
    const dupOr: Record<string, unknown>[] = [];
    if (phoneHashes.full10Hash) dupOr.push({ phoneHash: phoneHashes.full10Hash });
    if (nameTokenHash) dupOr.push({ nameTokens: nameTokenHash });
    if (data.phone) dupOr.push({ phone: data.phone });
    const [existing, seqAndUhid, visitCodes, queueContext] = await Promise.all([
      dupOr.length > 0
        ? Patient.find({ hospitalId, $or: dupOr }).select('name phone age').limit(20).lean()
        : Promise.resolve([]),
      getNextSeqAndUhid(hospitalId, defaultToday, data.uhid),
      allocateUniqueVisitCodes(),
      loadQueueComputeContext(hospitalId, { sendNotifications: true }),
    ]);
    const hospital = queueContext.hospital;
    const { trackerCode, medicineCode } = visitCodes;
    const { uhid } = seqAndUhid;
    const actualTz = hospital?.settings?.timezone || defaultTz;
    const today = actualTz === defaultTz ? defaultToday : getHospitalDateKey(new Date(), actualTz);
    const nextSeq = today === defaultToday ? seqAndUhid.nextSeq : await getNextDailyTokenSeq(hospitalId, today);
    const existingForCheck: PatientCheckInput[] = existing.map((p: any) => ({
      name: p.name, phone: p.phone, age: p.age,
    }));
    const duplicateFlags = checkDuplicate(
      { name: data.name, phone: data.phone, age: data.age },
      existingForCheck,
    );
    const normalizedConsent = data.consent || (data.consents?.clinical as any) || {
      givenAt: new Date(),
      method: 'digital',
      version: '1.0',
    };

    const createPatientDoc = async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        const opNumber = nextSeq + attempt;
        const issuedToken = `${today}-${String(opNumber).padStart(3, '0')}`;
        try {
          const doc = await Patient.create({
            ...data,
            consent: normalizedConsent,
            uhid,
            token: issuedToken,
            hospitalId,
          });
          return { doc, issuedToken, opNumber };
        } catch (err: any) {
          if (err?.code === 11000 && attempt < 2) continue;
          throw err;
        }
      }
      throw new Error('Failed to allocate unique daily token.');
    };

    const [{ doc: patient, issuedToken, opNumber }, hydratedQueue] = await Promise.all([
      createPatientDoc(),
      hydrateQueueParticipants(hospitalId, queueContext),
    ]);

    const shortToken = formatShortOpToken(opNumber, issuedToken);
    const requestedPriority = (req.body as any)?.priority as AnyPriority | undefined;
    const priorityLevel = normalizePriorityLevel(requestedPriority);
    const priority = toLegacyPriority(priorityLevel);
    const branchCode = normalizeBranchCode((req.body as any)?.branchCode) || 'MAIN';
    const requestedDoctorId = (req.body as any)?.assignedDoctor as string | undefined;
    let validatedDoctorId: string | undefined;
    if (requestedDoctorId) {
      const doc = await User.findOne({ _id: requestedDoctorId, hospitalId, role: 'doctor', active: true })
        .select('_id availabilityStatus name')
        .lean();
      if (!doc) {
        res.status(400).json({ error: { code: 'INVALID_DOCTOR', message: 'Selected doctor not found at this hospital.' } });
        return;
      }
      if (doc.availabilityStatus === 'STOPPED') {
        res.status(409).json({
          error: { code: 'DOCTOR_STOPPED', message: `Dr. ${doc.name} has paused consultations. Pick another doctor.` },
        });
        return;
      }
      validatedDoctorId = doc._id.toString();
    }

    const visitId = new mongoose.Types.ObjectId();
    const registeredAt = new Date();
    const draftVisit = {
      _id: visitId,
      patientId: patient.toObject(),
      hospitalId,
      dailyToken: issuedToken,
      opNumber,
      shortToken,
      trackerCode,
      medicineCode,
      state: 'REGISTERED',
      priority,
      priorityLevel,
      branchCode,
      complaint: (req.body as any).complaint,
      timestamps: { REGISTERED: registeredAt },
      isDemoSeed: false,
    };

    const etaPlan = planQueueEtas({
      hospitalId,
      ctx: queueContext,
      allVisits: [...hydratedQueue.allVisits, draftVisit],
      sampleMap: hydratedQueue.sampleMap,
      trigger: 'REGISTERED',
      affectedVisitId: visitId.toString(),
      sendNotifications: true,
    });
    const newVisitMeta = etaPlan.etaMetaByVisitId.get(visitId.toString());

    const [visit, , , feeEstimate] = await Promise.all([
      Visit.create({
        _id: visitId,
        patientId: patient._id,
        hospitalId,
        dailyToken: issuedToken,
        opNumber,
        shortToken,
        trackerCode,
        medicineCode,
        state: 'REGISTERED',
        priority,
        priorityLevel,
        branchCode,
        ...(validatedDoctorId ? { assignedDoctor: validatedDoctorId } : {}),
        complaint: (req.body as any).complaint,
        timestamps: { REGISTERED: registeredAt },
        ...(newVisitMeta?.etaCache ? { etaCache: newVisitMeta.etaCache } : {}),
        ...(newVisitMeta?.lastDelayReason ? { lastDelayReason: newVisitMeta.lastDelayReason } : {}),
      }),
      flushEtaPlan(etaPlan, { skipVisitId: visitId.toString() }),
      writeAudit({
        actorId: req.user!.userId, role: req.user!.role as any,
        action: 'CREATE', entityType: 'Patient', entityId: patient._id.toString(),
        after: { initials: formatNameInitials(patient.name), token: patient.token, shortToken, trackerCode, medicineCode, uhid: patient.uhid },
        ip: (req.ip || '') as string, hospitalId,
      }),
      computeUpfrontFeeEstimate(hospitalId, undefined, hospital),
    ]);
    const visitPayload = visit.toObject();
    await Promise.all([
      invalidateCachePrefix(`booking:roster:${hospitalId}`),
      notifyVisitStageWhatsapp({
        hospitalId,
        visitId: visit._id.toString(),
        toState: 'REGISTERED',
        timestamp: registeredAt,
        version: visit.version,
      }),
    ]);
    res.status(201).json({
      patient,
      visit: visitPayload,
      dailyToken: issuedToken,
      opNumber,
      shortToken,
      trackerCode,
      trackerUrl: `/t/${trackerCode}`,
      medicineCode,
      medicineHubUrl: buildMedicineHubShortUrl(medicineCode),
      pinUnlockHint: patient.birthYear
        ? `PIN: last 4 digits of phone or birth year (${patient.birthYear})`
        : 'PIN: last 4 digits of registered phone',
      feeEstimate,
      duplicateWarnings: duplicateFlags,
    });
  } catch (err) { next(err); }
}

export async function lookupPatients(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const phone = String(req.query.phone || '').trim();
    const q = String(req.query.q || '').trim();
    if (!phone && !q) {
      res.json([]);
      return;
    }

    const orClauses: Record<string, unknown>[] = [];
    if (phone) {
      const cleanDigits = phone.replace(/\D/g, '').slice(-10);
      const hashes = computePhoneBlindHashes(phone);
      if (hashes.full10Hash) orClauses.push({ phoneHash: hashes.full10Hash });
      if (hashes.last4Hash) orClauses.push({ phoneLast4Hash: hashes.last4Hash });
      if (cleanDigits.length >= 4) {
        orClauses.push({ phone: { $regex: cleanDigits, $options: 'i' } });
      }
    }
    if (q) {
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const nameHash = q.trim().length >= 2 ? hmacNameSearchQuery(q) : '';
      const qHashes = computePhoneBlindHashes(q);
      if (nameHash) orClauses.push({ nameTokens: nameHash });
      if (qHashes.full10Hash) orClauses.push({ phoneHash: qHashes.full10Hash });
      if (qHashes.last4Hash) orClauses.push({ phoneLast4Hash: qHashes.last4Hash });
      orClauses.push(
        { uhid: { $regex: escaped, $options: 'i' } },
        { token: { $regex: escaped, $options: 'i' } },
      );
    }

    const matches = orClauses.length > 0
      ? await Patient.find({ hospitalId, $or: orClauses })
        .sort({ updatedAt: -1 })
        .limit(8)
        .lean()
      : [];

    const patientIds = matches.map((m) => m._id);
    const recentVisits = patientIds.length
      ? await Visit.find({ hospitalId, patientId: { $in: patientIds } })
        .sort({ createdAt: -1 })
        .lean()
      : [];

    const latestVisitByPatient = new Map<string, any>();
    for (const v of recentVisits) {
      const pid = v.patientId.toString();
      if (!latestVisitByPatient.has(pid)) latestVisitByPatient.set(pid, v);
    }

    const visitIds = Array.from(latestVisitByPatient.values()).map((v) => v._id);
    const consultations = visitIds.length
      ? await Consultation.find({ visitId: { $in: visitIds } }).select('visitId diagnosis complaint approvedAt').lean()
      : [];
    const consultByVisit = new Map(consultations.map((c) => [c.visitId.toString(), c]));

    const enriched = matches.map((p) => {
      const lastVisit = latestVisitByPatient.get(p._id.toString());
      const lastConsult = lastVisit ? consultByVisit.get(lastVisit._id.toString()) : undefined;
      return {
        ...p,
        lastVisit: lastVisit
          ? {
            visitId: lastVisit._id,
            state: lastVisit.state,
            date: lastVisit.createdAt,
            complaint: lastConsult?.complaint || lastVisit.complaint,
            diagnosis: lastConsult?.diagnosis,
          }
          : null,
      };
    });

    res.json(enriched);
  } catch (err) { next(err); }
}

export async function createVisitForExistingPatient(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const patientId = req.params.id as string;
    if (!mongoose.Types.ObjectId.isValid(patientId)) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Patient not found.' } });
      return;
    }

    const data = ExistingPatientVisitSchema.parse(req.body || {});
    const patient = await Patient.findOne({ _id: patientId, hospitalId });
    if (!patient) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Patient not found.' } });
      return;
    }

    if (!patient.uhid) {
      patient.uhid = await generateUhid(hospitalId);
    }
    if (data.consent) {
      patient.consent = {
        givenAt: new Date(data.consent.givenAt),
        method: data.consent.method,
        version: data.consent.version,
      };
    }
    if (data.consents) {
      patient.consents = { ...(patient.consents || {}), ...(data.consents as any) };
    }
    if (data.readingHelp !== undefined) patient.readingHelp = data.readingHelp;
    if (data.caregiver !== undefined) patient.caregiver = data.caregiver;
    if (data.accessibilityFlags !== undefined) {
      patient.accessibilityFlags = { ...(patient.accessibilityFlags || {}), ...data.accessibilityFlags };
    }
    if (data.allergies !== undefined) {
      patient.allergies = data.allergies;
    }
    await patient.save();

    const hospital = await Hospital.findById(hospitalId).select('settings').lean();
    const today = getHospitalDateKey(new Date(), hospital?.settings?.timezone);
    const nextSeq = await getNextDailyTokenSeq(hospitalId, today);
    const dailyToken = `${today}-${String(nextSeq).padStart(3, '0')}`;
    const shortToken = formatShortOpToken(nextSeq, dailyToken);
    const trackerCode = await allocateUniqueTrackerCode();

    let returningDoctorId: string | undefined;
    if (data.assignedDoctor) {
      const doc = await User.findOne({ _id: data.assignedDoctor, hospitalId, role: 'doctor', active: true })
        .select('_id availabilityStatus name')
        .lean();
      if (!doc) {
        res.status(400).json({ error: { code: 'INVALID_DOCTOR', message: 'Selected doctor not found at this hospital.' } });
        return;
      }
      if (doc.availabilityStatus === 'STOPPED') {
        res.status(409).json({
          error: { code: 'DOCTOR_STOPPED', message: `Dr. ${doc.name} has paused consultations. Pick another doctor.` },
        });
        return;
      }
      returningDoctorId = doc._id.toString();
    }

    const registeredAt = new Date();
    const visit = await Visit.create({
      patientId: patient._id,
      hospitalId,
      ...(returningDoctorId ? { assignedDoctor: returningDoctorId } : {}),
      dailyToken,
      opNumber: nextSeq,
      shortToken,
      trackerCode,
      state: 'REGISTERED',
      priority: 'ROUTINE',
      priorityLevel: 'P3',
      branchCode: normalizeBranchCode((req.body as any)?.branchCode) || 'MAIN',
      complaint: data.complaint,
      timestamps: { REGISTERED: registeredAt },
    });

    await recomputeHospitalQueueEtas({
      hospitalId,
      trigger: 'REGISTERED',
      affectedVisitId: visit._id.toString(),
    });
    const refreshedVisit = await Visit.findById(visit._id).lean();
    await invalidateCachePrefix(`booking:roster:${hospitalId}`);
    await notifyVisitStageWhatsapp({
      hospitalId,
      visitId: visit._id.toString(),
      toState: 'REGISTERED',
      timestamp: registeredAt,
      version: visit.version,
    });

    emitQueueUpdate(hospitalId, {
      visitId: visit._id.toString(),
      patientId: patient._id.toString(),
      patientName: patient.name,
      fromState: 'REGISTERED',
      toState: 'REGISTERED',
      priority: visit.priority as any,
      priorityLevel: visit.priorityLevel,
      opNumber: nextSeq,
      shortToken,
      hospitalId,
      timestamp: new Date().toISOString(),
    });

    await writeAudit({
      actorId: req.user!.userId,
      role: req.user!.role as any,
      action: 'CREATE',
      entityType: 'Visit',
      entityId: visit._id.toString(),
      after: { patientId: patient._id.toString(), uhid: patient.uhid, dailyToken, shortToken, trackerCode, returningVisit: true },
      ip: (req.ip || '') as string,
      hospitalId,
    });

    const feeEstimate = await computeUpfrontFeeEstimate(hospitalId, patient._id.toString());
    res.status(201).json({
      patient,
      visit: refreshedVisit || visit,
      dailyToken,
      opNumber: nextSeq,
      shortToken,
      trackerCode,
      trackerUrl: `/t/${trackerCode}`,
      feeEstimate,
    });
  } catch (err) { next(err); }
}

export async function getFeeEstimate(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const patientId = typeof req.query.patientId === 'string' ? req.query.patientId : undefined;
    const estimate = await computeUpfrontFeeEstimate(hospitalId, patientId);
    res.json(estimate);
  } catch (err) { next(err); }
}

export async function listPatients(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const { page, limit } = PaginationQuerySchema.parse(req.query);
    const search = req.query.search as string | undefined;

    const filter: any = { hospitalId };
    if (search) {
      const trimmed = search.trim();
      const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const sHashes = computePhoneBlindHashes(trimmed);
      const searchOr: Record<string, unknown>[] = [
        { token: { $regex: escaped, $options: 'i' } },
        { uhid: { $regex: escaped, $options: 'i' } },
      ];
      if (trimmed.length >= 2) searchOr.push({ nameTokens: hmacNameSearchQuery(trimmed) });
      if (sHashes.full10Hash) searchOr.push({ phoneHash: sHashes.full10Hash });
      if (sHashes.last4Hash) searchOr.push({ phoneLast4Hash: sHashes.last4Hash });
      filter.$or = searchOr;
    }

    const [data, total] = await Promise.all([
      Patient.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Patient.countDocuments(filter),
    ]);

    res.json({ data, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
  } catch (err) { next(err); }
}

export async function getPatient(req: Request, res: Response, next: NextFunction) {
  try {
    const patient = await Patient.findOne({ _id: req.params.id, hospitalId: req.user!.hospitalId });
    if (!patient) { res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Patient not found.' } }); return; }
    res.json(patient);
  } catch (err) { next(err); }
}

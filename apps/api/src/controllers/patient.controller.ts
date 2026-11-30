import type { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import crypto from 'node:crypto';
import { PatientSchema, ExistingPatientVisitSchema, PaginationQuerySchema } from '@vaidyavani/shared';
import { Patient } from '../models/Patient.js';
import { Visit } from '../models/Visit.js';
import { Consultation } from '../models/Consultation.js';
import { writeAudit } from '../services/audit.js';
import { emitQueueUpdate } from '../sockets/index.js';
import { checkDuplicate, type PatientCheckInput } from '../rules/index.js';

async function getNextDailyTokenSeq(hospitalId: string, today: string): Promise<number> {
  const regex = new RegExp(`^${today}-\\d+$`);
  const [existingPatientTokens, existingVisitTokens] = await Promise.all([
    Patient.find({ hospitalId, token: { $regex: regex } }).select('token').lean(),
    Visit.find({ hospitalId, dailyToken: { $regex: regex } }).select('dailyToken').lean(),
  ]);

  let maxSeq = 0;
  for (const doc of existingPatientTokens) {
    const seq = Number(String(doc.token).split('-').pop()) || 0;
    if (seq > maxSeq) maxSeq = seq;
  }
  for (const doc of existingVisitTokens) {
    const seq = Number(String(doc.dailyToken).split('-').pop()) || 0;
    if (seq > maxSeq) maxSeq = seq;
  }
  return maxSeq + 1;
}

async function generateUhid(hospitalId: string): Promise<string> {
  const count = await Patient.countDocuments({ hospitalId });
  const candidate = `VV-${String(100001 + count).padStart(6, '0')}`;
  const exists = await Patient.exists({ hospitalId, uhid: candidate });
  if (!exists) return candidate;
  return `VV-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

export async function createPatient(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const data = PatientSchema.omit({ hospitalId: true, token: true }).parse(req.body);

    // Check for duplicates
    const existing = await Patient.find({ hospitalId }).select('name phone age').lean();
    const existingForCheck: PatientCheckInput[] = existing.map((p: any) => ({
      name: p.name, phone: p.phone, age: p.age,
    }));
    const duplicateFlags = checkDuplicate(
      { name: data.name, phone: data.phone, age: data.age },
      existingForCheck,
    );

    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const nextSeq = await getNextDailyTokenSeq(hospitalId, today);
    const uhid = data.uhid || (await generateUhid(hospitalId));

    let patient: any;
    let issuedToken = '';
    for (let attempt = 0; attempt < 3; attempt++) {
      issuedToken = `${today}-${String(nextSeq + attempt).padStart(3, '0')}`;
      try {
        patient = await Patient.create({ ...data, uhid, token: issuedToken, hospitalId });
        break;
      } catch (err: any) {
        if (err?.code === 11000 && attempt < 2) continue;
        throw err;
      }
    }

    // Auto-create visit in REGISTERED state
    const visit = await Visit.create({
      patientId: patient._id,
      hospitalId,
      dailyToken: issuedToken,
      state: 'REGISTERED',
      complaint: (req.body as any).complaint,
      timestamps: { REGISTERED: new Date() },
    });

    await writeAudit({
      actorId: req.user!.userId, role: req.user!.role as any,
      action: 'CREATE', entityType: 'Patient', entityId: patient._id.toString(),
      after: { name: patient.name, token: patient.token, uhid: patient.uhid },
      ip: (req.ip || '') as string, hospitalId,
    });

    res.status(201).json({ patient, visit, duplicateWarnings: duplicateFlags });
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
      if (cleanDigits.length >= 4) {
        orClauses.push({ phone: { $regex: cleanDigits, $options: 'i' } });
      } else {
        orClauses.push({ phone: { $regex: phone.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' } });
      }
    }
    if (q) {
      const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      orClauses.push(
        { name: { $regex: escaped, $options: 'i' } },
        { phone: { $regex: escaped, $options: 'i' } },
        { uhid: { $regex: escaped, $options: 'i' } },
        { token: { $regex: escaped, $options: 'i' } },
      );
    }

    const matches = await Patient.find({ hospitalId, $or: orClauses })
      .sort({ updatedAt: -1 })
      .limit(8)
      .lean();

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
    if (data.allergies !== undefined) {
      patient.allergies = data.allergies;
    }
    await patient.save();

    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const nextSeq = await getNextDailyTokenSeq(hospitalId, today);
    const dailyToken = `${today}-${String(nextSeq).padStart(3, '0')}`;

    const visit = await Visit.create({
      patientId: patient._id,
      hospitalId,
      dailyToken,
      state: 'REGISTERED',
      complaint: data.complaint,
      timestamps: { REGISTERED: new Date() },
    });

    emitQueueUpdate(hospitalId, {
      visitId: visit._id.toString(),
      patientId: patient._id.toString(),
      patientName: patient.name,
      fromState: 'REGISTERED',
      toState: 'REGISTERED',
      priority: visit.priority as any,
      hospitalId,
      timestamp: new Date().toISOString(),
    });

    await writeAudit({
      actorId: req.user!.userId,
      role: req.user!.role as any,
      action: 'CREATE',
      entityType: 'Visit',
      entityId: visit._id.toString(),
      after: { patientId: patient._id.toString(), uhid: patient.uhid, dailyToken, returningVisit: true },
      ip: (req.ip || '') as string,
      hospitalId,
    });

    res.status(201).json({ patient, visit, dailyToken });
  } catch (err) { next(err); }
}

export async function listPatients(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const { page, limit } = PaginationQuerySchema.parse(req.query);
    const search = req.query.search as string | undefined;

    const filter: any = { hospitalId };
    if (search) {
      filter.$or = [
        { name: { $regex: search, $options: 'i' } },
        { token: { $regex: search, $options: 'i' } },
        { uhid: { $regex: search, $options: 'i' } },
        { phone: { $regex: search, $options: 'i' } },
      ];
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

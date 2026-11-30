import type { Request, Response, NextFunction } from 'express';
import { VisitTransitionSchema, PaginationQuerySchema, type DisplayQueueItem, type VisitState } from '@vaidyavani/shared';
import { Visit } from '../models/Visit.js';
import { Patient } from '../models/Patient.js';
import { Hospital } from '../models/Hospital.js';
import { verifyAccessToken } from '../middleware/auth-utils.js';
import { transitionVisit, undoLastTransition } from '../services/state-machine.js';
import { emitQueueUpdate } from '../sockets/index.js';

const PRIORITY_RANK: Record<string, number> = { CRITICAL: 3, URGENT: 2, ROUTINE: 1 };

function sortByPriorityAndWait<T extends { priority?: string; createdAt?: Date | string }>(visits: T[]): T[] {
  return [...visits].sort((a, b) => {
    const pDiff = (PRIORITY_RANK[b.priority || 'ROUTINE'] || 0) - (PRIORITY_RANK[a.priority || 'ROUTINE'] || 0);
    if (pDiff !== 0) return pDiff;
    return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
  });
}

export async function listVisits(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const { page, limit } = PaginationQuerySchema.parse(req.query);
    const state = req.query.state as string | undefined;
    const today = req.query.today === 'true';

    const filter: any = { hospitalId };
    if (state) filter.state = state;
    if (today) {
      const start = new Date(); start.setHours(0, 0, 0, 0);
      filter.createdAt = { $gte: start };
    }

    const [data, total] = await Promise.all([
      Visit.find(filter)
        .populate('patientId', 'name token age sex phone allergies preferredLanguage')
        .populate('assignedDoctor', 'name')
        .sort({ priority: -1, createdAt: 1 })
        .skip((page - 1) * limit).limit(limit).lean(),
      Visit.countDocuments(filter),
    ]);

    res.json({ data, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } });
  } catch (err) { next(err); }
}

export async function getVisit(req: Request, res: Response, next: NextFunction) {
  try {
    const visit = await Visit.findOne({ _id: req.params.id, hospitalId: req.user!.hospitalId })
      .populate('patientId').populate('assignedDoctor', 'name');
    if (!visit) { res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Visit not found.' } }); return; }
    res.json(visit);
  } catch (err) { next(err); }
}

export async function transition(req: Request, res: Response, next: NextFunction) {
  try {
    const { targetState, version } = VisitTransitionSchema.parse(req.body);
    const previousState = req.body.previousState;

    const visit = await transitionVisit({
      visitId: req.params.id as string, targetState,
      actorId: req.user!.userId, actorRole: req.user!.role as any,
      hospitalId: req.user!.hospitalId, version, ip: (req.ip || '') as string,
    });

    const patient = await Patient.findById(visit.patientId).select('name token').lean();
    emitQueueUpdate(req.user!.hospitalId, {
      visitId: visit._id.toString(), patientId: visit.patientId.toString(),
      patientName: patient?.name || 'Unknown', fromState: previousState || 'UNKNOWN',
      toState: visit.state as any, priority: visit.priority as any,
      hospitalId: req.user!.hospitalId, timestamp: new Date().toISOString(),
    });

    res.json(visit);
  } catch (err) { next(err); }
}

export async function undoTransition(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await undoLastTransition({
      visitId: req.params.id as string,
      actorId: req.user!.userId,
      actorRole: req.user!.role as any,
      hospitalId: req.user!.hospitalId,
      ip: (req.ip || '') as string,
    });

    const patient = await Patient.findById(result.visit.patientId).select('name').lean();
    emitQueueUpdate(req.user!.hospitalId, {
      visitId: result.visit._id.toString(),
      patientId: result.visit.patientId.toString(),
      patientName: patient?.name || 'Unknown',
      fromState: result.undoneFrom as any,
      toState: result.restoredTo as any,
      priority: result.visit.priority as any,
      hospitalId: req.user!.hospitalId,
      timestamp: new Date().toISOString(),
    });

    res.json(result);
  } catch (err) { next(err); }
}

export async function getQueue(req: Request, res: Response, next: NextFunction) {
  try {
    const filter: Record<string, any> = {
      hospitalId: req.user!.hospitalId,
      state: req.params.state,
    };
    const assignedDoctor = req.query.assignedDoctor as string | undefined;
    const unassigned = req.query.unassigned === 'true';

    if (unassigned) {
      filter.$or = [{ assignedDoctor: { $exists: false } }, { assignedDoctor: null }];
    } else if (assignedDoctor === 'me') {
      filter.assignedDoctor = req.user!.userId;
    } else if (assignedDoctor) {
      filter.assignedDoctor = assignedDoctor;
    }

    const visits = await Visit.find(filter)
      .populate('patientId', 'name token uhid age sex phone allergies preferredLanguage')
      .populate('assignedDoctor', 'name')
      .sort({ createdAt: 1 }).lean();
    res.json(sortByPriorityAndWait(visits));
  } catch (err) { next(err); }
}

function formatInitial(name?: string): string {
  if (!name) return 'P.';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'P.';
  return parts.map((p) => `${p[0].toUpperCase()}.`).join(' ');
}

export async function getDisplayQueue(req: Request, res: Response, next: NextFunction) {
  try {
    let hospitalId: string | undefined;
    const accessCookie = (req as any).cookies?.access_token as string | undefined;
    if (accessCookie) {
      try {
        const claims = verifyAccessToken(accessCookie);
        hospitalId = claims.hospitalId;
      } catch {
        // fall through to display token
      }
    }

    const displayToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    let hospital: any = null;
    if (hospitalId) {
      hospital = await Hospital.findById(hospitalId).select('name settings.displayToken').lean();
    } else if (displayToken) {
      hospital = await Hospital.findOne({ 'settings.displayToken': displayToken }).select('name settings.displayToken').lean();
      if (hospital) hospitalId = hospital._id.toString();
    }

    if (!hospitalId || !hospital) {
      res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Valid staff session or clinic display token is required.' } });
      return;
    }

    const activeStates: VisitState[] = [
      'REGISTERED', 'TRIAGED', 'WITH_DOCTOR', 'LAB_PENDING', 'DOCTOR_REVIEW', 'PHARMACY', 'BILLING',
    ];
    const visits = await Visit.find({ hospitalId, state: { $in: activeStates } })
      .populate('patientId', 'name token')
      .populate('assignedDoctor', 'name')
      .sort({ createdAt: 1 })
      .lean();

    const sorted = sortByPriorityAndWait(visits);
    const toDisplayItem = (v: any): DisplayQueueItem => ({
      visitId: v._id.toString(),
      dailyToken: v.dailyToken || v.patientId?.token || '—',
      initial: formatInitial(v.patientId?.name),
      state: v.state,
      priority: v.priority || 'ROUTINE',
      assignedDoctorName: v.assignedDoctor?.name ? `Dr. ${String(v.assignedDoctor.name).split(' ').slice(-1)[0]}` : undefined,
      updatedAt: new Date(v.updatedAt || v.createdAt || Date.now()).toISOString(),
    });

    const servingStates = new Set<VisitState>(['WITH_DOCTOR', 'DOCTOR_REVIEW', 'LAB_PENDING', 'PHARMACY']);
    const nowServing = sorted.filter((v) => servingStates.has(v.state as VisitState)).map(toDisplayItem);
    const waiting = sorted.filter((v) => !servingStates.has(v.state as VisitState)).map(toDisplayItem);

    res.json({
      hospitalName: hospital.name,
      nowServing,
      waiting,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) { next(err); }
}

export async function getPipeline(req: Request, res: Response, next: NextFunction) {
  try {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const visits = await Visit.find({ hospitalId: req.user!.hospitalId, createdAt: { $gte: start } })
      .populate('patientId', 'name token age sex').populate('assignedDoctor', 'name')
      .sort({ createdAt: 1 }).lean();

    const pipeline: Record<string, any[]> = {};
    for (const v of sortByPriorityAndWait(visits)) {
      if (!pipeline[v.state]) pipeline[v.state] = [];
      pipeline[v.state].push(v);
    }
    res.json(pipeline);
  } catch (err) { next(err); }
}

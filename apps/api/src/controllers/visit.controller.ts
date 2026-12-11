import type { Request, Response, NextFunction } from 'express';
import {
  BatchReassignSchema,
  DoctorAvailabilitySchema,
  TriageBroadcastSchema,
  VisitTransitionSchema,
  VisitPriorityUpdateSchema,
  PaginationQuerySchema,
  DoctorDelaySchema,
  formatShortOpToken,
  getCurrentStateWaitMinutes,
  getPriorityRank,
  isCarryoverVisit,
  normalizePriorityLevel,
  orderQueue,
  toLegacyPriority,
  type DisplayQueueItem,
  type Language,
  type ScoredQueueEntry,
  type VisitState,
} from '@vaidyavani/shared';
import { Visit } from '../models/Visit.js';
import { Patient } from '../models/Patient.js';
import { Hospital } from '../models/Hospital.js';
import { User } from '../models/User.js';
import { Appointment } from '../models/Appointment.js';
import { Notification } from '../models/Notification.js';
import { NotificationOutbox } from '../models/NotificationOutbox.js';
import { verifyAccessToken } from '../middleware/auth-utils.js';
import { transitionVisit, undoLastTransition } from '../services/state-machine.js';
import { emitQueueDelay, emitQueueUpdate, emitTrackerUpdate, formatNameInitials } from '../sockets/index.js';
import { recomputeHospitalQueueEtas, settleOpenEtaSnapshots } from '../services/eta-tracker.js';
import { enqueueTurnNotification, formatTurnMessage } from '../services/notification-orchestrator.js';
import { emitNotification } from '../sockets/index.js';
import { signMedicineCardPreviewToken } from '../services/whatsapp-journey.js';
import { buildTrackerShortUrl } from '../services/short-code.js';
import { writeAudit } from '../services/audit.js';
import { checkAndNotifyPriorityGaming } from '../services/security-monitor.js';
import { createError } from '../middleware/error-handler.js';
import { applyBranchFilter } from '../utils/branch-filter.js';
import { getCachedJson, invalidateCachePrefix, setCachedJson } from '../services/cache.js';

function formatShortOpFromVisit(v: any): string {
  return v.shortToken || formatShortOpToken(v.opNumber, v.dailyToken || v.patientId?.token);
}

function resolveEffectiveAvailability(
  d: { availabilityStatus?: string; breakUntil?: Date | string; availabilityReason?: string },
  nowMs = Date.now(),
): {
  availabilityStatus: 'AVAILABLE' | 'ON_BREAK' | 'STOPPED';
  breakUntil?: string;
  availabilityReason?: string;
} {
  const raw = (d.availabilityStatus || 'AVAILABLE') as 'AVAILABLE' | 'ON_BREAK' | 'STOPPED';
  const untilMs = d.breakUntil ? new Date(d.breakUntil).getTime() : 0;
  if (raw === 'ON_BREAK' && untilMs > 0 && untilMs <= nowMs) {
    return { availabilityStatus: 'AVAILABLE' };
  }
  return {
    availabilityStatus: raw,
    ...(d.breakUntil ? { breakUntil: new Date(d.breakUntil).toISOString() } : {}),
    ...(d.availabilityReason ? { availabilityReason: d.availabilityReason } : {}),
  };
}

function decorateScoredVisit(entry: ScoredQueueEntry<any>, nowMs = Date.now()) {
  return {
    ...decorateVisitItem(entry.visit, nowMs),
    boostReasons: entry.boostReasons,
    boostPoints: entry.boostPoints,
    agingPoints: entry.agingPoints,
    bumpCount: entry.bumpCount,
    bumpProtected: entry.bumpProtected,
    queueScore: entry.score,
    isSteppedOut: entry.isSteppedOut,
  };
}

function sortByPriorityAndWait<T extends { priority?: string; priorityLevel?: string; createdAt?: Date | string }>(visits: T[]): T[] {
  return [...visits].sort((a, b) => {
    const pDiff = getPriorityRank(b.priorityLevel || b.priority) - getPriorityRank(a.priorityLevel || a.priority);
    if (pDiff !== 0) return pDiff;
    return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
  });
}

function decorateVisitItem<T extends Record<string, any>>(v: T, nowMs = Date.now()): T & {
  shortToken: string;
  priorityLevel: string;
  isCarryover: boolean;
  waitMinutes: number;
} {
  return {
    ...v,
    shortToken: v.shortToken || formatShortOpToken(v.opNumber, v.dailyToken || v.patientId?.token),
    priorityLevel: v.priorityLevel || normalizePriorityLevel(v.priority),
    isCarryover: isCarryoverVisit(v as any, nowMs),
    waitMinutes: getCurrentStateWaitMinutes(v as any, nowMs),
  };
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
    applyBranchFilter(filter, req.query.branchCode);

    const [data, total] = await Promise.all([
      Visit.find(filter)
        .populate('patientId', 'name token uhid age ageMonths sex phone allergies preferredLanguage readingHelp caregiver accessibilityFlags')
        .populate('assignedDoctor', 'name roomNumber department')
        .sort({ priority: -1, createdAt: 1 })
        .skip((page - 1) * limit).limit(limit).lean(),
      Visit.countDocuments(filter),
    ]);

    const nowMs = Date.now();
    res.json({
      data: data.map((v) => decorateVisitItem(v, nowMs)),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (err) { next(err); }
}

export async function getVisit(req: Request, res: Response, next: NextFunction) {
  try {
    const visit = await Visit.findOne({ _id: req.params.id, hospitalId: req.user!.hospitalId })
      .populate('patientId').populate('assignedDoctor', 'name roomNumber department');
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

    if (targetState === 'WITH_DOCTOR') {
      const calledAt = new Date();
      await Visit.updateOne({ _id: visit._id }, { $set: { calledAt } });
      await settleOpenEtaSnapshots(visit._id.toString(), calledAt);
    } else if (targetState === 'NO_SHOW') {
      await Visit.updateOne({ _id: visit._id }, { $set: { noShowAt: new Date(), 'steppedOut.active': false } });
    }

    const populatedDoc = await Visit.findById(visit._id)
      .populate('patientId', 'name token')
      .populate('assignedDoctor', 'name roomNumber')
      .lean();
    const patientName = (populatedDoc?.patientId as any)?.name || 'Unknown';
    const shortToken = visit.shortToken || formatShortOpToken(visit.opNumber, visit.dailyToken || (populatedDoc?.patientId as any)?.token);

    emitQueueUpdate(req.user!.hospitalId, {
      visitId: visit._id.toString(), patientId: visit.patientId.toString(),
      patientName, fromState: previousState || 'UNKNOWN',
      toState: visit.state as any, priority: visit.priority as any,
      priorityLevel: visit.priorityLevel,
      opNumber: visit.opNumber,
      shortToken,
      roomNumber: (populatedDoc?.assignedDoctor as any)?.roomNumber,
      hospitalId: req.user!.hospitalId, timestamp: new Date().toISOString(),
    });

    await recomputeHospitalQueueEtas({
      hospitalId: req.user!.hospitalId,
      trigger: 'TRANSITION',
      affectedVisitId: visit._id.toString(),
    });
    await Promise.all([
      invalidateCachePrefix(`display:queue:${req.user!.hospitalId}`),
      invalidateCachePrefix(`booking:roster:${req.user!.hospitalId}`),
    ]);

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

    const patient = await Patient.findById(result.visit.patientId).select('name token').lean();
    emitQueueUpdate(req.user!.hospitalId, {
      visitId: result.visit._id.toString(),
      patientId: result.visit.patientId.toString(),
      patientName: patient?.name || 'Unknown',
      fromState: result.undoneFrom as any,
      toState: result.restoredTo as any,
      priority: result.visit.priority as any,
      priorityLevel: result.visit.priorityLevel,
      opNumber: result.visit.opNumber,
      shortToken: result.visit.shortToken || formatShortOpToken(result.visit.opNumber, result.visit.dailyToken || patient?.token),
      hospitalId: req.user!.hospitalId,
      timestamp: new Date().toISOString(),
    });

    await recomputeHospitalQueueEtas({
      hospitalId: req.user!.hospitalId,
      trigger: 'TRANSITION',
      affectedVisitId: result.visit._id.toString(),
      sendNotifications: false,
    });

    res.json(result);
  } catch (err) { next(err); }
}

export async function updateVisitPriority(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const { priority: requested, reason, version } = VisitPriorityUpdateSchema.parse(req.body);
    const visit = await Visit.findOne({ _id: req.params.id, hospitalId });
    if (!visit) { res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Visit not found.' } }); return; }

    if (version !== undefined && visit.version !== version) {
      throw createError(409, 'VERSION_CONFLICT', 'Visit updated by another user. Refresh and try again.');
    }

    const before = { priority: visit.priority, priorityLevel: visit.priorityLevel };
    const nextLevel = normalizePriorityLevel(requested);
    const nextLegacy = toLegacyPriority(nextLevel);

    visit.priorityLevel = nextLevel;
    visit.priority = nextLegacy;
    visit.priorityConfirmedBy = req.user!.userId as any;
    visit.priorityConfirmReason = reason;
    visit.priorityConfirmedAt = new Date();
    visit.version += 1;
    await visit.save();

    const patient = await Patient.findById(visit.patientId).select('name token').lean();
    await writeAudit({
      actorId: req.user!.userId,
      role: req.user!.role as any,
      action: 'UPDATE',
      entityType: 'Visit',
      entityId: visit._id.toString(),
      before,
      after: { priority: nextLegacy, priorityLevel: nextLevel },
      reason,
      ip: (req.ip || '') as string,
      hospitalId,
    });
    await checkAndNotifyPriorityGaming(hospitalId, req.user!.userId);

    emitQueueUpdate(hospitalId, {
      visitId: visit._id.toString(),
      patientId: visit.patientId.toString(),
      patientName: patient?.name || 'Unknown',
      fromState: visit.state as any,
      toState: visit.state as any,
      priority: nextLegacy,
      priorityLevel: nextLevel,
      opNumber: visit.opNumber,
      shortToken: visit.shortToken || formatShortOpToken(visit.opNumber, visit.dailyToken || patient?.token),
      hospitalId,
      timestamp: new Date().toISOString(),
    });

    await recomputeHospitalQueueEtas({
      hospitalId,
      trigger: 'PRIORITY_CHANGE',
      reason: nextLevel === 'P1' ? `Emergency priority arrival (${reason})` : reason,
      affectedVisitId: visit._id.toString(),
    });

    res.json(visit);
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
    const includeCarryover = req.query.includeCarryover !== 'false';

    if (unassigned) {
      filter.$or = [{ assignedDoctor: { $exists: false } }, { assignedDoctor: null }];
    } else if (assignedDoctor === 'me') {
      filter.assignedDoctor = req.user!.userId;
    } else if (assignedDoctor) {
      filter.assignedDoctor = assignedDoctor;
    }
    applyBranchFilter(filter, req.query.branchCode);

    const visits = await Visit.find(filter)
      .populate('patientId', 'name token uhid age ageMonths sex phone allergies preferredLanguage readingHelp caregiver accessibilityFlags')
      .populate('assignedDoctor', 'name roomNumber department runningLateMinutes runningLateReason')
      .sort({ createdAt: 1 }).lean();

    const nowMs = Date.now();
    const useTurnPolicy = req.params.state === 'REGISTERED' || req.params.state === 'TRIAGED';
    const decorated = useTurnPolicy
      ? orderQueue(visits as any[], nowMs).map((entry) => decorateScoredVisit(entry, nowMs))
      : sortByPriorityAndWait(visits).map((v) => decorateVisitItem(v, nowMs));

    const filtered = includeCarryover ? decorated : decorated.filter((v) => !v.isCarryover);
    // Present live today's patients ahead of >24h carryover ghosts unless higher priority
    filtered.sort((a, b) => {
      if (a.isCarryover !== b.isCarryover) return a.isCarryover ? 1 : -1;
      return 0;
    });
    res.json(filtered);
  } catch (err) { next(err); }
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

    const displayCacheKey = `display:queue:${hospitalId}`;
    const cachedDisplay = await getCachedJson<Record<string, unknown>>(displayCacheKey);
    if (cachedDisplay) {
      res.json(cachedDisplay);
      return;
    }

    // Separate consultation/pharmacy serving states vs pre-doctor waiting; exclude BILLING & NO_SHOW from doctor wait display
    const activeStates: VisitState[] = [
      'REGISTERED', 'TRIAGED', 'WITH_DOCTOR', 'LAB_PENDING', 'DOCTOR_REVIEW', 'PHARMACY',
    ];
    const nowMs = Date.now();
    const [visits, doctors] = await Promise.all([
      Visit.find({ hospitalId, state: { $in: activeStates } })
        .populate('patientId', 'name token age ageMonths accessibilityFlags')
        .populate('assignedDoctor', 'name roomNumber runningLateMinutes runningLateReason')
        .sort({ createdAt: 1 })
        .lean(),
      User.find({ hospitalId, role: 'doctor', active: true })
        .select('name department roomNumber runningLateMinutes runningLateReason availabilityStatus breakUntil availabilityReason')
        .lean(),
    ]);

    const freshVisits = visits.filter((v) => !isCarryoverVisit(v as any, nowMs));
    const toDisplayItem = (v: any): DisplayQueueItem => ({
      visitId: v._id.toString(),
      dailyToken: v.dailyToken || v.patientId?.token || '—',
      opNumber: v.opNumber,
      shortToken: v.shortToken || formatShortOpToken(v.opNumber, v.dailyToken || v.patientId?.token),
      trackerCode: v.trackerCode,
      initial: formatNameInitials(v.patientId?.name),
      state: v.state,
      priority: v.priority || 'ROUTINE',
      priorityLevel: v.priorityLevel || normalizePriorityLevel(v.priority),
      assignedDoctorName: v.assignedDoctor?.name ? `Dr. ${String(v.assignedDoctor.name).split(' ').slice(-1)[0]}` : undefined,
      roomNumber: v.assignedDoctor?.roomNumber || undefined,
      p50Minutes: v.etaCache?.p50Minutes,
      p80Minutes: v.etaCache?.p80Minutes,
      runningLateMinutes: v.assignedDoctor?.runningLateMinutes || 0,
      steppedOutActive: Boolean(v.steppedOut?.active),
      updatedAt: new Date(v.updatedAt || v.createdAt || nowMs).toISOString(),
    });

    const servingStates = new Set<VisitState>(['WITH_DOCTOR', 'DOCTOR_REVIEW', 'LAB_PENDING', 'PHARMACY']);
    const servingRaw = sortByPriorityAndWait(freshVisits.filter((v) => servingStates.has(v.state as VisitState)));
    const waitingRaw = orderQueue(freshVisits.filter((v) => !servingStates.has(v.state as VisitState)) as any[], nowMs).map((e) => e.visit);
    const nowServing = servingRaw.map(toDisplayItem);
    const waiting = waitingRaw.map(toDisplayItem);

    const emergencyActive = freshVisits.some(
      (v) => (v.priorityLevel === 'P1' || v.priority === 'CRITICAL') && ['REGISTERED', 'TRIAGED', 'WITH_DOCTOR'].includes(v.state),
    );
    const runningLateBanners = doctors
      .filter((d) => (d.runningLateMinutes || 0) >= 5)
      .map((d) => ({
        doctorName: `Dr. ${String(d.name).split(' ').slice(-1)[0]}`,
        roomNumber: d.roomNumber,
        delayMinutes: d.runningLateMinutes || 0,
        reason: d.runningLateReason,
      }));

    const doctorsAvailability = doctors.map((d: any) => ({
      doctorId: d._id.toString(),
      doctorName: d.name,
      department: d.department || 'General OPD',
      roomNumber: d.roomNumber,
      runningLateMinutes: d.runningLateMinutes || 0,
      runningLateReason: d.runningLateReason,
      ...resolveEffectiveAvailability(d, nowMs),
    }));

    const displayPayload = {
      hospitalName: hospital.name,
      nowServing,
      waiting,
      emergencyActive,
      ...(emergencyActive ? { emergencyBanner: 'Emergency priority patient being attended — queue times adjusted respectfully.' } : {}),
      runningLateBanners,
      doctorsAvailability,
      trackerBaseUrl: buildTrackerShortUrl('').replace(/\/$/, ''),
      updatedAt: new Date().toISOString(),
    };
    await setCachedJson(displayCacheKey, displayPayload, 3);
    res.json(displayPayload);
  } catch (err) { next(err); }
}

export async function getPipeline(req: Request, res: Response, next: NextFunction) {
  try {
    const includeCarryover = req.query.includeCarryover === 'true';
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const filter: Record<string, any> = includeCarryover
      ? { hospitalId: req.user!.hospitalId }
      : { hospitalId: req.user!.hospitalId, createdAt: { $gte: cutoff < start ? cutoff : start } };

    const visits = await Visit.find(filter)
      .populate('patientId', 'name token uhid age ageMonths sex')
      .populate('assignedDoctor', 'name roomNumber department')
      .sort({ createdAt: 1 }).lean();

    const nowMs = Date.now();
    const pipeline: Record<string, any[]> = {};
    for (const v of sortByPriorityAndWait(visits)) {
      const item = decorateVisitItem(v, nowMs);
      if (!includeCarryover && item.isCarryover) continue;
      if (!pipeline[item.state]) pipeline[item.state] = [];
      pipeline[item.state].push(item);
    }
    res.json(pipeline);
  } catch (err) { next(err); }
}

export async function callNextPatient(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const nowMs = Date.now();
    const explicitVisitId = typeof req.body?.visitId === 'string' ? req.body.visitId : undefined;
    const requestedDoctorId = typeof req.body?.doctorId === 'string'
      ? req.body.doctorId
      : req.user!.role === 'doctor'
        ? req.user!.userId
        : undefined;

    if (requestedDoctorId) {
      const docState = await User.findOne({ _id: requestedDoctorId, hospitalId })
        .select('name availabilityStatus breakUntil availabilityReason')
        .lean();
      if (docState) {
        const eff = resolveEffectiveAvailability(docState, nowMs);
        if (eff.availabilityStatus === 'STOPPED' || eff.availabilityStatus === 'ON_BREAK') {
          res.status(409).json({
            error: {
              code: 'DOCTOR_NOT_AVAILABLE',
              message: `Dr. ${docState.name} is currently ${eff.availabilityStatus === 'STOPPED' ? 'Paused / Stopped' : 'On Break'}. Resume availability before calling the next patient.`,
            },
          });
          return;
        }
      }
    }

    const candidates = await Visit.find({ hospitalId, state: 'TRIAGED' })
      .populate('patientId', 'name token age ageMonths phone preferredLanguage consents caregiver accessibilityFlags')
      .populate('assignedDoctor', 'name roomNumber department')
      .sort({ createdAt: 1 })
      .lean();

    const pool = explicitVisitId
      ? candidates.filter((v) => v._id.toString() === explicitVisitId)
      : requestedDoctorId
        ? candidates.filter((v) => !v.assignedDoctor || (v.assignedDoctor as any)._id?.toString() === requestedDoctorId || String(v.assignedDoctor) === requestedDoctorId)
        : candidates;

    const activePool = pool.filter((v) => !isCarryoverVisit(v as any, nowMs));
    const ordered = orderQueue((activePool.length > 0 ? activePool : pool) as any[], nowMs);
    if (ordered.length === 0) {
      res.json({ empty: true, visit: null, message: 'No triaged patients waiting in queue.' });
      return;
    }

    const chosen = explicitVisitId
      ? ordered[0]
      : ordered.find((entry) => !entry.isSteppedOut) || ordered[0];

    const bumpedIds = ordered
      .filter((entry) => entry.visitId !== chosen.visitId && !entry.isSteppedOut && entry.arrivalMs < chosen.arrivalMs && entry.priorityLevel !== 'P1')
      .map((entry) => entry.visitId);

    if (bumpedIds.length > 0) {
      await Visit.updateMany(
        { _id: { $in: bumpedIds } },
        {
          $inc: { bumpCount: 1 },
          $set: { lastPriorityBumpReason: chosen.priorityLevel === 'P1' ? 'P1 emergency ahead' : 'Priority/accessibility boost ahead' },
        },
      );
    }

    const updated = await transitionVisit({
      visitId: chosen.visitId,
      targetState: 'WITH_DOCTOR',
      actorId: req.user!.userId,
      actorRole: req.user!.role as any,
      hospitalId,
      version: chosen.visit.version,
      ip: (req.ip || '') as string,
    });

    const calledAt = new Date();
    const doctorToAssign = requestedDoctorId || updated.assignedDoctor || (req.user!.role === 'doctor' ? req.user!.userId : undefined);
    await Visit.updateOne(
      { _id: updated._id },
      {
        $set: {
          calledAt,
          'steppedOut.active': false,
          ...(doctorToAssign && !updated.assignedDoctor ? { assignedDoctor: doctorToAssign } : {}),
        },
      },
    );

    await settleOpenEtaSnapshots(chosen.visitId, calledAt);

    const [hospital, docInfo] = await Promise.all([
      Hospital.findById(hospitalId).select('name').lean(),
      doctorToAssign ? User.findById(doctorToAssign).select('name roomNumber').lean() : Promise.resolve(null),
    ]);

    const patient = chosen.visit.patientId as any;
    const shortToken = updated.shortToken || formatShortOpToken(updated.opNumber, updated.dailyToken || patient?.token);
    if (patient?.consents?.notifications?.granted) {
      const lang = (patient.preferredLanguage || 'en') as Language;
      const msg = formatTurnMessage({
        eventType: 'NEXT_IN_LINE',
        language: lang,
        shortToken,
        hospitalName: hospital?.name || 'Hospital',
        roomNumber: docInfo?.roomNumber || (chosen.visit.assignedDoctor as any)?.roomNumber,
        trackerUrl: updated.trackerCode ? buildTrackerShortUrl(updated.trackerCode) : undefined,
      });
      await enqueueTurnNotification({
        hospitalId,
        visitId: chosen.visitId,
        patientId: patient._id?.toString(),
        idempotencyKey: `${chosen.visitId}:NEXT_IN_LINE:called`,
        eventType: 'NEXT_IN_LINE',
        recipientPhone: patient.phone || patient.caregiver?.phone,
        recipientLabel: `${formatNameInitials(patient.name)} (Patient)`,
        consentGranted: true,
        language: lang,
        message: msg.message,
        templateId: msg.templateId,
      });
    }

    emitQueueUpdate(hospitalId, {
      visitId: chosen.visitId,
      patientId: updated.patientId.toString(),
      patientName: patient?.name || 'Unknown',
      fromState: 'TRIAGED',
      toState: 'WITH_DOCTOR',
      priority: updated.priority as any,
      priorityLevel: updated.priorityLevel,
      opNumber: updated.opNumber,
      shortToken,
      roomNumber: docInfo?.roomNumber,
      hospitalId,
      timestamp: calledAt.toISOString(),
    });

    await Promise.all([
      recomputeHospitalQueueEtas({ hospitalId, trigger: 'TRANSITION', affectedVisitId: chosen.visitId }),
      invalidateCachePrefix(`display:queue:${hospitalId}`),
      invalidateCachePrefix(`booking:roster:${hospitalId}`),
    ]);

    const hydrated = await Visit.findById(updated._id)
      .populate('patientId', 'name token uhid age ageMonths sex phone allergies preferredLanguage readingHelp caregiver accessibilityFlags')
      .populate('assignedDoctor', 'name roomNumber department')
      .lean();

    res.json({
      empty: false,
      visit: hydrated ? decorateVisitItem(hydrated, Date.now()) : updated,
      bumpedCount: bumpedIds.length,
    });
  } catch (err) { next(err); }
}

export async function markPatientAbsent(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const visit = await Visit.findOne({ _id: req.params.id, hospitalId }).populate('patientId', 'name token');
    if (!visit) { res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Visit not found.' } }); return; }

    const prevState = visit.state;
    if (!['REGISTERED', 'TRIAGED', 'WITH_DOCTOR'].includes(prevState)) {
      res.status(400).json({ error: { code: 'INVALID_STATE', message: `Cannot mark absent from state ${prevState}.` } });
      return;
    }

    const updated = await transitionVisit({
      visitId: visit._id.toString(),
      targetState: 'NO_SHOW',
      actorId: req.user!.userId,
      actorRole: req.user!.role as any,
      hospitalId,
      version: req.body?.version ?? visit.version,
      ip: (req.ip || '') as string,
    });

    await Visit.updateOne({ _id: updated._id }, { $set: { noShowAt: new Date(), 'steppedOut.active': false } });
    const p = visit.patientId as any;
    const shortToken = updated.shortToken || formatShortOpToken(updated.opNumber, updated.dailyToken || p?.token);

    emitQueueUpdate(hospitalId, {
      visitId: updated._id.toString(),
      patientId: p?._id?.toString() || updated.patientId.toString(),
      patientName: p?.name || 'Unknown',
      fromState: prevState as any,
      toState: 'NO_SHOW',
      priority: updated.priority as any,
      priorityLevel: updated.priorityLevel,
      opNumber: updated.opNumber,
      shortToken,
      hospitalId,
      timestamp: new Date().toISOString(),
    });

    await recomputeHospitalQueueEtas({ hospitalId, trigger: 'TRANSITION', affectedVisitId: updated._id.toString(), sendNotifications: false });
    res.json({ ok: true, visit: await Visit.findById(updated._id).lean() });
  } catch (err) { next(err); }
}

export async function requeueVisit(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const visit = await Visit.findOne({ _id: req.params.id, hospitalId }).populate('patientId', 'name token');
    if (!visit) { res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Visit not found.' } }); return; }

    const p = visit.patientId as any;
    const shortToken = visit.shortToken || formatShortOpToken(visit.opNumber, visit.dailyToken || p?.token);

    if (visit.state === 'NO_SHOW') {
      const targetState: VisitState = (visit.timestamps as any)?.TRIAGED ? 'TRIAGED' : 'REGISTERED';
      const restored = await transitionVisit({
        visitId: visit._id.toString(),
        targetState,
        actorId: req.user!.userId,
        actorRole: req.user!.role as any,
        hospitalId,
        version: req.body?.version ?? visit.version,
        ip: (req.ip || '') as string,
      });
      await Visit.updateOne({ _id: restored._id }, { $unset: { noShowAt: '' }, $set: { 'steppedOut.active': false } });
      emitQueueUpdate(hospitalId, {
        visitId: restored._id.toString(),
        patientId: p?._id?.toString() || restored.patientId.toString(),
        patientName: p?.name || 'Unknown',
        fromState: 'NO_SHOW',
        toState: targetState,
        priority: restored.priority as any,
        priorityLevel: restored.priorityLevel,
        opNumber: restored.opNumber,
        shortToken,
        hospitalId,
        timestamp: new Date().toISOString(),
      });
      await recomputeHospitalQueueEtas({ hospitalId, trigger: 'REJOIN', affectedVisitId: restored._id.toString(), sendNotifications: false });
      res.json({ ok: true, visit: await Visit.findById(restored._id).lean() });
      return;
    }

    if (visit.steppedOut?.active) {
      await Visit.updateOne({ _id: visit._id }, { $set: { 'steppedOut.active': false, 'steppedOut.returnedAt': new Date() } });
      await recomputeHospitalQueueEtas({ hospitalId, trigger: 'REJOIN', affectedVisitId: visit._id.toString(), sendNotifications: false });
      res.json({ ok: true, visit: await Visit.findById(visit._id).lean() });
      return;
    }

    res.status(400).json({ error: { code: 'INVALID_STATE', message: `Visit in state ${visit.state} does not need requeue.` } });
  } catch (err) { next(err); }
}

export async function recallVisit(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const visit = await Visit.findOne({ _id: req.params.id, hospitalId })
      .populate('patientId', 'name token phone preferredLanguage consents caregiver')
      .populate('assignedDoctor', 'name roomNumber')
      .lean();
    if (!visit) { res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Visit not found.' } }); return; }

    const hospital = await Hospital.findById(hospitalId).select('name').lean();
    const patient = visit.patientId as any;
    const doctor = visit.assignedDoctor as any;
    const shortToken = visit.shortToken || formatShortOpToken(visit.opNumber, visit.dailyToken || patient?.token);
    const trackerUrl = visit.trackerCode ? buildTrackerShortUrl(visit.trackerCode) : undefined;
    const now = new Date();
    const minuteBucket = Math.floor(now.getTime() / 60_000);

    let notificationQueued = false;
    if (patient?.consents?.notifications?.granted) {
      const lang = (patient.preferredLanguage || 'en') as Language;
      const msg = formatTurnMessage({
        eventType: 'NEXT_IN_LINE',
        language: lang,
        shortToken,
        hospitalName: hospital?.name || 'Hospital',
        roomNumber: doctor?.roomNumber || 'OPD Cabin',
        trackerUrl,
      });
      const enq = await enqueueTurnNotification({
        hospitalId,
        visitId: visit._id.toString(),
        patientId: patient._id?.toString(),
        idempotencyKey: `${visit._id.toString()}:RECALL:${minuteBucket}`,
        eventType: 'NEXT_IN_LINE',
        recipientPhone: patient.phone || patient.caregiver?.phone,
        recipientLabel: `${formatNameInitials(patient.name)} (Patient)`,
        consentGranted: true,
        language: lang,
        message: msg.message,
        templateId: msg.templateId,
      });
      notificationQueued = Boolean(enq && enq.status !== 'skipped' && enq.status !== 'stopped');
    }

    emitQueueUpdate(hospitalId, {
      visitId: visit._id.toString(),
      patientId: patient?._id?.toString() || '',
      patientName: patient?.name || 'Unknown',
      fromState: visit.state as any,
      toState: visit.state as any,
      priority: visit.priority as any,
      priorityLevel: visit.priorityLevel,
      opNumber: visit.opNumber,
      shortToken,
      roomNumber: doctor?.roomNumber,
      hospitalId,
      timestamp: now.toISOString(),
    });
    emitTrackerUpdate(visit._id.toString(), {
      visitId: visit._id.toString(),
      trackerCode: visit.trackerCode,
      recalledAt: now.toISOString(),
      roomNumber: doctor?.roomNumber || 'OPD Cabin',
    });

    res.json({ ok: true, shortToken, trackerUrl, notificationQueued });
  } catch (err) { next(err); }
}

export async function setDoctorDelay(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const parsed = DoctorDelaySchema.parse(req.body);
    const targetDoctorId = typeof req.body?.doctorId === 'string' && req.user!.role !== 'doctor'
      ? req.body.doctorId
      : req.user!.role === 'doctor'
        ? req.user!.userId
        : (req.body?.doctorId as string | undefined);

    const doctor = targetDoctorId
      ? await User.findOne({ _id: targetDoctorId, hospitalId, role: 'doctor', active: true })
      : await User.findOne({ hospitalId, role: 'doctor', active: true });
    if (!doctor) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Doctor not found.' } });
      return;
    }

    const beforeDelay = doctor.runningLateMinutes || 0;
    const reason = parsed.delayMinutes > 0
      ? (parsed.reason || `Doctor running ~${parsed.delayMinutes}m behind schedule`)
      : '';
    doctor.runningLateMinutes = parsed.delayMinutes;
    doctor.runningLateReason = reason;
    doctor.runningLateUpdatedAt = new Date();
    await doctor.save();

    await writeAudit({
      actorId: req.user!.userId,
      role: req.user!.role as any,
      action: 'UPDATE',
      entityType: 'User',
      entityId: doctor._id.toString(),
      before: { runningLateMinutes: beforeDelay },
      after: { runningLateMinutes: parsed.delayMinutes, reason },
      reason: reason || 'Cleared cabin delay',
      ip: (req.ip || '') as string,
      hospitalId,
    });

    emitQueueDelay(hospitalId, {
      doctorId: doctor._id.toString(),
      doctorName: doctor.name,
      roomNumber: doctor.roomNumber,
      delayMinutes: parsed.delayMinutes,
      reason,
      updatedAt: new Date().toISOString(),
    });

    await recomputeHospitalQueueEtas({
      hospitalId,
      trigger: 'DELAY',
      reason: parsed.delayMinutes > 0 ? reason : 'Cabin delay cleared',
      sendNotifications: parsed.delayMinutes >= 10,
    });

    res.json({
      ok: true,
      doctorId: doctor._id.toString(),
      doctorName: doctor.name,
      roomNumber: doctor.roomNumber,
      delayMinutes: parsed.delayMinutes,
      reason,
    });
  } catch (err) { next(err); }
}

export async function reassignVisitDoctor(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const doctorId = req.body?.doctorId;
    if (!doctorId || typeof doctorId !== 'string') {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'doctorId is required.' } });
      return;
    }

    const [visit, doctor] = await Promise.all([
      Visit.findOne({ _id: req.params.id, hospitalId }).populate('patientId', 'name token'),
      User.findOne({ _id: doctorId, hospitalId, role: 'doctor', active: true }).select('name roomNumber').lean(),
    ]);
    if (!visit) { res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Visit not found.' } }); return; }
    if (!doctor) { res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Target doctor not found.' } }); return; }

    const prevDoctor = visit.assignedDoctor?.toString();
    visit.assignedDoctor = doctor._id as any;
    await visit.save();

    await writeAudit({
      actorId: req.user!.userId,
      role: req.user!.role as any,
      action: 'UPDATE',
      entityType: 'Visit',
      entityId: visit._id.toString(),
      before: { assignedDoctor: prevDoctor },
      after: { assignedDoctor: doctor._id.toString(), roomNumber: doctor.roomNumber },
      reason: typeof req.body?.reason === 'string' ? req.body.reason : `Reassigned to ${doctor.name}`,
      ip: (req.ip || '') as string,
      hospitalId,
    });

    const p = visit.patientId as any;
    const shortToken = visit.shortToken || formatShortOpToken(visit.opNumber, visit.dailyToken || p?.token);
    emitQueueUpdate(hospitalId, {
      visitId: visit._id.toString(),
      patientId: p?._id?.toString() || visit.patientId.toString(),
      patientName: p?.name || 'Unknown',
      fromState: visit.state as any,
      toState: visit.state as any,
      priority: visit.priority as any,
      priorityLevel: visit.priorityLevel,
      opNumber: visit.opNumber,
      shortToken,
      roomNumber: doctor.roomNumber,
      hospitalId,
      timestamp: new Date().toISOString(),
    });

    await recomputeHospitalQueueEtas({ hospitalId, trigger: 'TRANSITION', affectedVisitId: visit._id.toString(), sendNotifications: false });
    res.json({ ok: true, visitId: visit._id.toString(), assignedDoctor: doctor });
  } catch (err) { next(err); }
}

export async function getQueueHealth(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const nowMs = Date.now();
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const [activeVisits, noShowCount, doctors, outboxRows] = await Promise.all([
      Visit.find({
        hospitalId,
        state: { $in: ['REGISTERED', 'TRIAGED', 'WITH_DOCTOR', 'LAB_PENDING', 'DOCTOR_REVIEW', 'PHARMACY'] },
      })
        .populate('patientId', 'name token age ageMonths accessibilityFlags')
        .populate('assignedDoctor', 'name roomNumber runningLateMinutes runningLateReason')
        .lean(),
      Visit.countDocuments({ hospitalId, state: 'NO_SHOW', createdAt: { $gte: startOfDay } }),
      User.find({ hospitalId, role: 'doctor', active: true }).select('name roomNumber runningLateMinutes runningLateReason').lean(),
      NotificationOutbox.find({ hospitalId, createdAt: { $gte: startOfDay } }).select('status').lean(),
    ]);

    const waiting = activeVisits.filter((v) => v.state === 'REGISTERED' || v.state === 'TRIAGED');
    const orderedWaiting = orderQueue(waiting as any[], nowMs);
    const inConsult = activeVisits.filter((v) => v.state === 'WITH_DOCTOR' || v.state === 'DOCTOR_REVIEW');
    const idleConsults = inConsult
      .filter((v) => v.timestamps?.WITH_DOCTOR && (nowMs - new Date((v.timestamps as any).WITH_DOCTOR).getTime()) >= 25 * 60_000)
      .map((v) => ({
        visitId: v._id.toString(),
        shortToken: v.shortToken || formatShortOpToken(v.opNumber, v.dailyToken || (v.patientId as any)?.token),
        doctorName: (v.assignedDoctor as any)?.name || 'Doctor',
        roomNumber: (v.assignedDoctor as any)?.roomNumber || 'OPD',
        elapsedMinutes: Math.round((nowMs - new Date((v.timestamps as any).WITH_DOCTOR).getTime()) / 60_000),
      }));

    const outboxSummary = { pending: 0, sent: 0, delivered: 0, failed: 0, skipped: 0 };
    for (const row of outboxRows) {
      if (row.status in outboxSummary) {
        (outboxSummary as any)[row.status] += 1;
      }
    }

    res.json({
      waitingCount: waiting.length,
      triageWaitingCount: waiting.filter((v) => v.state === 'REGISTERED').length,
      doctorWaitingCount: waiting.filter((v) => v.state === 'TRIAGED').length,
      inConsultCount: inConsult.length,
      steppedOutCount: waiting.filter((v) => Boolean(v.steppedOut?.active)).length,
      noShowCount,
      oldestWaitMinutes: orderedWaiting.reduce((max, e) => Math.max(max, e.waitMinutes), 0),
      p1ActiveCount: activeVisits.filter((v) => v.priorityLevel === 'P1' || v.priority === 'CRITICAL').length,
      bumpProtectedCount: orderedWaiting.filter((e) => e.bumpProtected).length,
      idleConsults,
      doctors: doctors.map((d) => ({
        doctorId: d._id.toString(),
        name: d.name,
        roomNumber: d.roomNumber || 'OPD',
        runningLateMinutes: d.runningLateMinutes || 0,
        runningLateReason: d.runningLateReason || '',
        queueLength: waiting.filter((v) => (v.assignedDoctor as any)?._id?.toString() === d._id.toString()).length,
        inConsultToken: (() => {
          const active = inConsult.find((v) => (v.assignedDoctor as any)?._id?.toString() === d._id.toString());
          return active ? (active.shortToken || formatShortOpToken(active.opNumber, active.dailyToken)) : null;
        })(),
      })),
      outboxSummary,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) { next(err); }
}

export async function getMarshalBoard(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const nowMs = Date.now();
    const [visits, doctors, outboxRows] = await Promise.all([
      Visit.find({
        hospitalId,
        state: { $in: ['REGISTERED', 'TRIAGED', 'WITH_DOCTOR', 'NO_SHOW'] },
      })
        .populate('patientId', 'name token uhid age ageMonths sex phone allergies preferredLanguage readingHelp caregiver accessibilityFlags')
        .populate('assignedDoctor', 'name roomNumber department runningLateMinutes runningLateReason')
        .sort({ createdAt: 1 })
        .lean(),
      User.find({ hospitalId, role: 'doctor', active: true }).select('name roomNumber department runningLateMinutes runningLateReason availabilityStatus breakUntil availabilityReason').lean(),
      NotificationOutbox.find({ hospitalId }).sort({ createdAt: -1 }).limit(150).select('visitId status channel eventType sentAt createdAt').lean(),
    ]);

    const latestOutboxByVisit = new Map<string, any>();
    for (const row of outboxRows) {
      const vid = row.visitId?.toString();
      if (vid && !latestOutboxByVisit.has(vid)) {
        latestOutboxByVisit.set(vid, row);
      }
    }

    const waitingRaw = visits.filter((v) => v.state === 'REGISTERED' || v.state === 'TRIAGED');
    const orderedWaiting = orderQueue(waitingRaw as any[], nowMs)
      .map((entry) => {
        const base = decorateScoredVisit(entry, nowMs);
        const ob = latestOutboxByVisit.get(entry.visitId);
        return {
          ...base,
          outboxStatus: ob?.status || null,
          outboxChannel: ob?.channel || null,
          outboxEventType: ob?.eventType || null,
        };
      });

    const steppedOutList = orderedWaiting.filter((v) => v.isSteppedOut);
    const noShowList = visits
      .filter((v) => v.state === 'NO_SHOW' && !isCarryoverVisit(v as any, nowMs))
      .map((v) => decorateVisitItem(v, nowMs));

    res.json({
      waitingQueue: orderedWaiting,
      steppedOutList,
      noShowList,
      doctors: doctors.map((d) => ({
        _id: d._id.toString(),
        name: d.name,
        roomNumber: d.roomNumber || 'OPD',
        department: d.department || 'General OPD',
        runningLateMinutes: d.runningLateMinutes || 0,
        runningLateReason: d.runningLateReason || '',
        ...resolveEffectiveAvailability(d, nowMs),
        waitingCount: orderedWaiting.filter((v) => (v.assignedDoctor as any)?._id?.toString() === d._id.toString()).length,
      })),
      updatedAt: new Date().toISOString(),
    });
  } catch (err) { next(err); }
}

export async function setDoctorAvailability(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const parsed = DoctorAvailabilitySchema.parse(req.body || {});
    const targetDoctorId = req.user!.role === 'doctor'
      ? req.user!.userId
      : (parsed.doctorId || req.user!.userId);

    const doctor = await User.findOne({ _id: targetDoctorId, hospitalId, role: 'doctor' });
    if (!doctor) {
      res.status(404).json({ error: { code: 'DOCTOR_NOT_FOUND', message: 'Doctor not found in this hospital.' } });
      return;
    }

    const beforeStatus = doctor.availabilityStatus || 'AVAILABLE';
    const breakMinutes = parsed.status === 'ON_BREAK' ? (parsed.breakMinutes || 15) : 0;
    const breakUntil = parsed.status === 'ON_BREAK' ? new Date(Date.now() + breakMinutes * 60_000) : undefined;
    const reason = parsed.reason || (
      parsed.status === 'ON_BREAK'
        ? `Short break (${breakMinutes} min)`
        : parsed.status === 'STOPPED'
          ? 'Consultations paused for today'
          : 'Back available in cabin'
    );

    doctor.availabilityStatus = parsed.status;
    doctor.breakUntil = breakUntil;
    doctor.availabilityReason = reason;
    doctor.availabilityUpdatedAt = new Date();
    if (parsed.status === 'ON_BREAK' && breakMinutes > 0) {
      doctor.runningLateMinutes = Math.max(doctor.runningLateMinutes || 0, breakMinutes);
      doctor.runningLateReason = reason;
      doctor.runningLateUpdatedAt = new Date();
    } else if (parsed.status === 'AVAILABLE') {
      doctor.runningLateMinutes = 0;
      doctor.runningLateReason = '';
      doctor.runningLateUpdatedAt = new Date();
    }
    await doctor.save();

    const alertMsg = `${doctor.name} (${doctor.roomNumber || 'OPD'}): Status changed to ${parsed.status}${breakUntil ? ` until ${new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: true }).format(breakUntil)}` : ''}. ${reason}`;
    await Promise.all([
      Notification.insertMany([
        { targetRole: 'nurse', type: parsed.status === 'AVAILABLE' ? 'info' : 'warning', message: alertMsg, entityType: 'User', entityId: doctor._id, hospitalId },
        { targetRole: 'receptionist', type: parsed.status === 'AVAILABLE' ? 'info' : 'warning', message: alertMsg, entityType: 'User', entityId: doctor._id, hospitalId },
        { targetRole: 'attendant', type: parsed.status === 'AVAILABLE' ? 'info' : 'warning', message: alertMsg, entityType: 'User', entityId: doctor._id, hospitalId },
      ]),
      writeAudit({
        actorId: req.user!.userId,
        role: req.user!.role as any,
        action: 'TRANSITION',
        entityType: 'User',
        entityId: doctor._id.toString(),
        before: { availabilityStatus: beforeStatus },
        after: { availabilityStatus: parsed.status, breakMinutes, reason },
        reason,
        ip: (req.ip || '') as string,
        hospitalId,
      }),
      invalidateCachePrefix(`display:queue:${hospitalId}`),
      invalidateCachePrefix(`booking:roster:${hospitalId}`),
    ]);

    emitNotification(hospitalId, 'nurse', { type: parsed.status === 'AVAILABLE' ? 'info' : 'warning', message: alertMsg });
    emitQueueDelay(hospitalId, {
      doctorId: doctor._id.toString(),
      doctorName: doctor.name,
      roomNumber: doctor.roomNumber,
      availabilityStatus: parsed.status,
      breakUntil: breakUntil?.toISOString(),
      delayMinutes: doctor.runningLateMinutes || 0,
      reason,
      updatedAt: new Date().toISOString(),
    });

    await recomputeHospitalQueueEtas({
      hospitalId,
      trigger: 'DELAY',
      reason,
      sendNotifications: parsed.status !== 'AVAILABLE',
    });

    res.json({
      ok: true,
      doctorId: doctor._id.toString(),
      doctorName: doctor.name,
      roomNumber: doctor.roomNumber,
      availabilityStatus: doctor.availabilityStatus,
      breakUntil: doctor.breakUntil?.toISOString(),
      availabilityReason: doctor.availabilityReason,
    });
  } catch (err) {
    next(err);
  }
}

export async function broadcastToTriageQueue(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const parsed = TriageBroadcastSchema.parse(req.body || {});
    const doctorId = req.user!.role === 'doctor' ? req.user!.userId : (parsed.doctorId || req.user!.userId);

    const [doctor, hospital] = await Promise.all([
      User.findOne({ _id: doctorId, hospitalId }).select('name roomNumber department').lean(),
      Hospital.findById(hospitalId).select('name').lean(),
    ]);
    if (!doctor) {
      res.status(404).json({ error: { code: 'DOCTOR_NOT_FOUND', message: 'Doctor not found.' } });
      return;
    }

    let waitingVisits = await Visit.find({
      hospitalId,
      assignedDoctor: doctor._id,
      state: { $in: ['REGISTERED', 'TRIAGED'] },
    })
      .populate('patientId', 'name token phone caregiver preferredLanguage consents')
      .limit(40)
      .lean();

    if (waitingVisits.length === 0) {
      waitingVisits = await Visit.find({
        hospitalId,
        state: { $in: ['REGISTERED', 'TRIAGED'] },
        $or: [{ assignedDoctor: null }, { assignedDoctor: { $exists: false } }],
      })
        .populate('patientId', 'name token phone caregiver preferredLanguage consents')
        .limit(40)
        .lean();
    }

    const broadcastKey = Date.now().toString(36);
    let notifiedPatients = 0;
    await Promise.all(
      waitingVisits.map(async (v: any) => {
        const p = v.patientId;
        if (!p) return;
        const phone = p.phone || p.caregiver?.phone;
        const tok = formatShortOpFromVisit(v);
        await enqueueTurnNotification({
          hospitalId,
          visitId: v._id.toString(),
          patientId: p._id?.toString(),
          idempotencyKey: `${v._id.toString()}:DOCTOR_BROADCAST:${broadcastKey}`,
          eventType: 'TRIAGE_BROADCAST',
          preferredChannel: 'whatsapp',
          recipientPhone: phone,
          recipientLabel: `${formatNameInitials(p.name)} (${tok})`,
          consentGranted: Boolean(p.consents?.notifications?.granted ?? true),
          language: (p.preferredLanguage || 'en') as Language,
          message: `${hospital?.name || 'Clinic'} · ${doctor.name} (${doctor.roomNumber || 'OPD'}) update for ${tok}: ${parsed.message}`,
          templateId: 'WA_DOCTOR_BROADCAST',
          metadata: {
            doctorName: doctor.name,
            roomNumber: doctor.roomNumber,
            shortToken: tok,
            broadcastMessage: parsed.message,
          },
        });
        notifiedPatients += 1;
      }),
    );

    if (parsed.notifyTriageNurse) {
      const nurseMsg = `Queue message from ${doctor.name} (${doctor.roomNumber || 'OPD'}): "${parsed.message}" (${notifiedPatients} waiting patients updated)`;
      await Notification.insertMany([
        { targetRole: 'nurse', type: 'info', message: nurseMsg, entityType: 'User', entityId: doctor._id, hospitalId },
        { targetRole: 'attendant', type: 'info', message: nurseMsg, entityType: 'User', entityId: doctor._id, hospitalId },
      ]);
      emitNotification(hospitalId, 'nurse', { type: 'info', message: nurseMsg });
    }

    await writeAudit({
      actorId: req.user!.userId,
      role: req.user!.role as any,
      action: 'UPDATE',
      entityType: 'User',
      entityId: doctor._id.toString(),
      after: { message: parsed.message, notifiedPatients },
      reason: 'Doctor triage queue broadcast',
      ip: (req.ip || '') as string,
      hospitalId,
    });

    res.json({
      ok: true,
      doctorName: doctor.name,
      notifiedPatients,
      message: parsed.message,
      sentAt: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

export async function reassignDoctorQueueBatch(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const parsed = BatchReassignSchema.parse(req.body || {});
    const fromDoctorId = req.user!.role === 'doctor' ? req.user!.userId : (parsed.fromDoctorId || req.user!.userId);

    if (fromDoctorId === parsed.toDoctorId) {
      res.status(400).json({ error: { code: 'SAME_DOCTOR', message: 'Target doctor must be different from source doctor.' } });
      return;
    }

    const toDoctor = await User.findOne({ _id: parsed.toDoctorId, hospitalId, role: 'doctor', active: true })
      .select('name roomNumber department availabilityStatus')
      .lean();
    if (!toDoctor) {
      res.status(404).json({ error: { code: 'DOCTOR_NOT_FOUND', message: 'Target doctor not found.' } });
      return;
    }
    if (toDoctor.availabilityStatus === 'STOPPED') {
      res.status(409).json({ error: { code: 'DOCTOR_STOPPED', message: `Dr. ${toDoctor.name} has stopped consultations.` } });
      return;
    }

    const affectedVisits = await Visit.find({
      hospitalId,
      assignedDoctor: fromDoctorId,
      state: { $in: ['REGISTERED', 'TRIAGED', 'DOCTOR_REVIEW'] },
    })
      .populate('patientId', 'name token phone caregiver preferredLanguage consents')
      .lean();

    const updateRes = await Visit.updateMany(
      {
        hospitalId,
        assignedDoctor: fromDoctorId,
        state: { $in: ['REGISTERED', 'TRIAGED', 'DOCTOR_REVIEW'] },
      },
      { $set: { assignedDoctor: toDoctor._id } },
    );

    const batchTag = Date.now().toString(36);
    await Promise.all([
      ...affectedVisits.slice(0, 30).map((v: any) => {
        const p = v.patientId;
        if (!p) return Promise.resolve();
        const tok = formatShortOpFromVisit(v);
        return enqueueTurnNotification({
          hospitalId,
          visitId: v._id.toString(),
          patientId: p._id?.toString(),
          idempotencyKey: `${v._id.toString()}:REASSIGN:${batchTag}`,
          eventType: 'TRIAGE_BROADCAST',
          preferredChannel: 'whatsapp',
          recipientPhone: p.phone || p.caregiver?.phone,
          recipientLabel: `${formatNameInitials(p.name)} (${tok})`,
          consentGranted: Boolean(p.consents?.notifications?.granted ?? true),
          language: (p.preferredLanguage || 'en') as Language,
          message: `Token ${tok} moved to ${toDoctor.name} (${toDoctor.roomNumber || 'OPD'}, ${toDoctor.department || 'General'}) to avoid wait time.`,
          templateId: 'WA_DOCTOR_REASSIGN',
          metadata: { doctorName: toDoctor.name, roomNumber: toDoctor.roomNumber, shortToken: tok },
        });
      }),
      invalidateCachePrefix(`display:queue:${hospitalId}`),
      invalidateCachePrefix(`booking:roster:${hospitalId}`),
      recomputeHospitalQueueEtas({ hospitalId, trigger: 'TRANSITION', sendNotifications: false }),
      writeAudit({
        actorId: req.user!.userId,
        role: req.user!.role as any,
        action: 'UPDATE',
        entityType: 'User',
        entityId: toDoctor._id.toString(),
        before: { fromDoctorId },
        after: { toDoctorId: toDoctor._id.toString(), reassignedCount: updateRes.modifiedCount, reason: parsed.reason },
        ip: (req.ip || '') as string,
        hospitalId,
      }),
    ]);

    res.json({
      ok: true,
      reassignedCount: updateRes.modifiedCount,
      toDoctor: {
        id: toDoctor._id.toString(),
        name: toDoctor.name,
        roomNumber: toDoctor.roomNumber,
        department: toDoctor.department,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function getVisitWhatsappFeed(req: Request, res: Response, next: NextFunction) {
  try {
    const hospitalId = req.user!.hospitalId;
    const visitId = String(req.params.id || '');
    const visit = await Visit.findOne({ _id: visitId, hospitalId })
      .populate('patientId', 'name phone preferredLanguage readingHelp')
      .lean();
    if (!visit) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Visit not found in this hospital.' } });
      return;
    }

    const linkedBooking = await Appointment.findOne({ hospitalId, linkedVisitId: visit._id })
      .select('bookingCode barcodeValue bookingSource')
      .lean();

    const orFilters: any[] = [{ visitId: visit._id }];
    if (linkedBooking?.bookingCode) {
      orFilters.push({ 'metadata.bookingCode': linkedBooking.bookingCode });
    }

    const items = await NotificationOutbox.find({ hospitalId, $or: orFilters })
      .sort({ createdAt: 1 })
      .limit(50)
      .lean();

    const medicineCode = visit.medicineCode;
    const medicineCardSvgUrl = medicineCode
      ? `/api/v1/medicine-hub/${medicineCode}/card.svg?token=${encodeURIComponent(signMedicineCardPreviewToken(medicineCode, hospitalId))}`
      : undefined;

    res.json({
      visitId: visit._id.toString(),
      shortToken: formatShortOpFromVisit(visit),
      trackerCode: visit.trackerCode,
      medicineCode,
      medicineCardSvgUrl,
      bookingCode: linkedBooking?.bookingCode,
      patient: visit.patientId
        ? {
            initials: formatNameInitials((visit.patientId as any).name),
            maskedPhone: (visit.patientId as any).phone ? `******${String((visit.patientId as any).phone).replace(/\D/g, '').slice(-4)}` : '',
            language: (visit.patientId as any).preferredLanguage || 'en',
            readingHelp: (visit.patientId as any).readingHelp || 'no',
          }
        : null,
      items,
    });
  } catch (err) {
    next(err);
  }
}

import type { ClientSession } from 'mongoose';
import { Visit, type IVisit } from '../models/Visit.js';
import { AuditLog } from '../models/AuditLog.js';
import { Consultation } from '../models/Consultation.js';
import { VISIT_TRANSITIONS, ROLE_TRANSITION_MAP, type VisitState, type Role } from '@vaidyavani/shared';
import { writeAudit } from './audit.js';
import { createError } from '../middleware/error-handler.js';
import { notifyVisitStageWhatsapp } from './whatsapp-journey.js';

interface TransitionParams {
  visitId: string;
  targetState: VisitState;
  actorId: string;
  actorRole: Role;
  hospitalId: string;
  version: number;
  ip?: string;
  session?: ClientSession;
}

const REVERSIBLE_FROM_STATES = new Set<VisitState>([
  'TRIAGED',
  'WITH_DOCTOR',
  'LAB_PENDING',
  'DOCTOR_REVIEW',
  'PHARMACY',
]);

export async function transitionVisit(params: TransitionParams): Promise<IVisit> {
  const { visitId, targetState, actorId, actorRole, hospitalId, version, ip, session } = params;

  const query = Visit.findOne({ _id: visitId, hospitalId });
  if (session) query.session(session);
  const visit = await query;
  if (!visit) throw createError(404, 'NOT_FOUND', 'Visit not found.');

  if (visit.version !== version) {
    throw createError(409, 'VERSION_CONFLICT', 'This visit has been modified by another user. Please refresh and try again.');
  }

  const allowed = VISIT_TRANSITIONS[visit.state as VisitState];
  if (!allowed || !allowed.includes(targetState)) {
    throw createError(400, 'INVALID_TRANSITION', `Cannot transition from ${visit.state} to ${targetState}.`);
  }

  const roleAllowed = ROLE_TRANSITION_MAP[actorRole];
  if (!roleAllowed || !roleAllowed.includes(targetState)) {
    throw createError(403, 'FORBIDDEN', `Role '${actorRole}' cannot trigger transition to ${targetState}.`);
  }

  const previousState = visit.state;
  visit.state = targetState;
  visit.timestamps = { ...visit.timestamps, [targetState]: new Date() };
  if (targetState === 'WITH_DOCTOR' && !visit.assignedDoctor) {
    visit.assignedDoctor = actorId as any;
  }
  visit.version += 1;
  await visit.save(session ? { session } : undefined);

  await writeAudit({
    actorId, role: actorRole, action: 'TRANSITION', entityType: 'Visit', entityId: visitId,
    before: { state: previousState, version }, after: { state: targetState, version: visit.version },
    ip, hospitalId, session,
  });

  if (!session) {
    await notifyVisitStageWhatsapp({
      hospitalId,
      visitId,
      fromState: previousState as VisitState,
      toState: targetState,
      timestamp: visit.timestamps[targetState] as Date,
      version: visit.version,
    });
  } else {
    setImmediate(() => {
      notifyVisitStageWhatsapp({
        hospitalId,
        visitId,
        fromState: previousState as VisitState,
        toState: targetState,
        timestamp: new Date(),
        version: visit.version,
      }).catch(() => {});
    });
  }

  return visit;
}

/**
 * Undo the most recent reversible visit transition within 60 seconds.
 * Writes an explicit audit log entry documenting the clinician undo.
 */
export async function undoLastTransition(params: {
  visitId: string;
  actorId: string;
  actorRole: Role;
  hospitalId: string;
  ip?: string;
}): Promise<{ visit: IVisit; undoneFrom: VisitState; restoredTo: VisitState }> {
  const { visitId, actorId, actorRole, hospitalId, ip } = params;

  const visit = await Visit.findOne({ _id: visitId, hospitalId });
  if (!visit) throw createError(404, 'NOT_FOUND', 'Visit not found.');

  const currentState = visit.state as VisitState;
  if (!REVERSIBLE_FROM_STATES.has(currentState)) {
    throw createError(400, 'UNDO_NOT_ALLOWED', `Cannot undo a visit in '${currentState}' state.`);
  }

  const cutoff = new Date(Date.now() - 60_000);
  const lastAudit = await AuditLog.findOne({
    hospitalId,
    entityType: 'Visit',
    entityId: visit._id,
    action: 'TRANSITION',
    createdAt: { $gte: cutoff },
  }).sort({ createdAt: -1 }).lean();

  if (!lastAudit || !lastAudit.before?.state || !lastAudit.after?.state) {
    throw createError(400, 'UNDO_EXPIRED', 'Undo window expired (60 seconds) or no recent transition found.');
  }

  if (lastAudit.after.state !== currentState) {
    throw createError(409, 'UNDO_STALE', 'Visit has already progressed past the recent action.');
  }

  if (actorRole !== 'admin' && lastAudit.actorId.toString() !== actorId) {
    throw createError(403, 'FORBIDDEN', 'Only the clinician who triggered the transition or an admin can undo it.');
  }

  const restoredTo = lastAudit.before.state as VisitState;
  const previousVersion = visit.version;
  visit.state = restoredTo;
  if (currentState === 'WITH_DOCTOR' && restoredTo === 'TRIAGED') {
    visit.assignedDoctor = undefined;
  }
  visit.version += 1;
  await visit.save();

  // If undoing doctor consultation approval, un-approve the consultation so it can be edited
  if (
    (currentState === 'LAB_PENDING' || currentState === 'PHARMACY') &&
    (restoredTo === 'WITH_DOCTOR' || restoredTo === 'DOCTOR_REVIEW')
  ) {
    await Consultation.updateOne(
      { visitId: visit._id },
      { $unset: { approvedBy: 1, approvedAt: 1 } },
    );
  }

  await writeAudit({
    actorId,
    role: actorRole,
    action: 'TRANSITION',
    entityType: 'Visit',
    entityId: visitId,
    before: { state: currentState, version: previousVersion },
    after: { state: restoredTo, version: visit.version },
    reason: 'Clinician 10s undo action',
    ip,
    hospitalId,
  });

  return { visit, undoneFrom: currentState, restoredTo };
}

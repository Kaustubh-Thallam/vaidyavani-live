import mongoose from 'mongoose';
import {
  computeQueueEta,
  formatShortOpToken,
  getHospitalDateKey,
  isCarryoverVisit,
  normalizePriorityLevel,
  orderQueue,
  type CompletedConsultSample,
  type EtaResult,
  type Language,
  type PublicTrackerResponse,
  type VisitState,
} from '@vaidyavani/shared';
import { Visit } from '../models/Visit.js';
import { Hospital } from '../models/Hospital.js';
import { User } from '../models/User.js';
import { Patient } from '../models/Patient.js';
import { NotificationOutbox } from '../models/NotificationOutbox.js';
import { EtaSnapshot, type EtaSnapshotTrigger } from '../models/EtaSnapshot.js';
import { buildTrackerShortUrl, getPrimaryClientOrigin, isValidTrackerCode, normalizeCrockfordCode } from './short-code.js';
import {
  enqueueTurnNotificationsBatch,
  formatTurnMessage,
  type EnqueueTurnNotificationInput,
} from './notification-orchestrator.js';
import { signCareCardToken } from './care-card.js';
import { createError } from '../middleware/error-handler.js';
import { emitTrackerUpdate, formatNameInitials } from '../sockets/index.js';
import { env } from '../config/env.js';
import { resolveHospitalFeatures } from '../utils/hospital-features.js';

const MAX_STEP_OUT_DEFERRALS = 2;

export async function getDoctorCompletedSamples(
  hospitalId: string,
  doctorId?: string,
): Promise<CompletedConsultSample[]> {
  const filter: Record<string, any> = {
    hospitalId,
    state: { $in: ['LAB_PENDING', 'PHARMACY', 'BILLING', 'COMPLETED'] },
  };
  if (doctorId && mongoose.Types.ObjectId.isValid(doctorId)) {
    filter.assignedDoctor = doctorId;
  }

  const recent = await Visit.find(filter)
    .select('timestamps')
    .sort({ createdAt: -1 })
    .limit(40)
    .lean();

  const samples: CompletedConsultSample[] = [];
  for (const v of recent) {
    const ts = (v.timestamps || {}) as Record<string, Date | string | undefined>;
    const start = ts.WITH_DOCTOR ? new Date(ts.WITH_DOCTOR).getTime() : 0;
    const exitTs = ts.LAB_PENDING || ts.PHARMACY || ts.BILLING || ts.COMPLETED;
    const end = exitTs ? new Date(exitTs).getTime() : 0;
    if (start > 0 && end > start) {
      const durationSec = Math.round((end - start) / 1000);
      if (durationSec >= 60 && durationSec <= 3600) {
        samples.push({ durationSec, isFollowUp: false });
      }
    }
    if (samples.length >= 30) break;
  }
  return samples;
}

export async function settleOpenEtaSnapshots(visitId: string, calledAt: Date = new Date()): Promise<void> {
  const openSnapshots = await EtaSnapshot.find({
    visitId,
    actualCalledAt: { $exists: false },
  });
  for (const snap of openSnapshots) {
    const actualWaitMinutes = Math.max(
      0,
      Math.round(((calledAt.getTime() - snap.createdAt.getTime()) / 60_000) * 10) / 10,
    );
    snap.actualCalledAt = calledAt;
    snap.actualWaitMinutes = actualWaitMinutes;
    snap.errorMinutes = Math.round((actualWaitMinutes - snap.p50Minutes) * 10) / 10;
    snap.withinP80 = actualWaitMinutes <= snap.p80Minutes;
    await snap.save();
  }
}

function getRecipientContact(patient: any): { phone?: string; label?: string; consentGranted: boolean } {
  const phone = patient?.phone || patient?.caregiver?.phone;
  const label = patient?.phone
    ? `${formatNameInitials(patient?.name)} (Patient)`
    : patient?.caregiver?.phone
      ? `${patient?.caregiver?.name || 'Caregiver'}`
      : undefined;
  const consentGranted = Boolean(patient?.consents?.notifications?.granted);
  return { phone, label, consentGranted };
}

export interface QueueComputeContext {
  nowMs: number;
  hospital: { _id?: any; name: string; settings?: any } | null;
  doctors: any[];
  doctorsById: Map<string, any>;
  activeVisits: any[];
  clinicSamples: CompletedConsultSample[];
  existingNotifKeys: Set<string>;
}

export interface HydratedQueueParticipants {
  allVisits: any[];
  sampleMap: Map<string, CompletedConsultSample[]>;
}

export interface QueueEtaPlan {
  results: Map<string, EtaResult>;
  etaMetaByVisitId: Map<string, { etaCache: Record<string, any>; lastDelayReason?: string }>;
  visitBulkOps: Array<{ updateOne: { filter: { _id: any }; update: { $set: Record<string, any> } } }>;
  snapshotsToInsert: Array<Record<string, any>>;
  freshNotifications: EnqueueTurnNotificationInput[];
  trackerEvents: Array<{ visitId: string; payload: any }>;
}

export async function loadQueueComputeContext(
  hospitalId: string,
  opts?: { hospitalDoc?: { name: string; settings?: any } | null; sendNotifications?: boolean; nowMs?: number },
): Promise<QueueComputeContext> {
  const nowMs = opts?.nowMs ?? Date.now();
  const sendNotifications = opts?.sendNotifications ?? true;
  const [hospital, allDoctors, activeVisits, clinicSamples, recentAlerts] = await Promise.all([
    opts?.hospitalDoc !== undefined
      ? Promise.resolve(opts.hospitalDoc)
      : Hospital.findById(hospitalId).select('name settings').lean(),
    User.find({ hospitalId, role: 'doctor' })
      .select('name roomNumber department runningLateMinutes runningLateReason active')
      .lean(),
    Visit.find({
      hospitalId,
      state: { $in: ['REGISTERED', 'TRIAGED', 'WITH_DOCTOR', 'LAB_PENDING', 'DOCTOR_REVIEW'] },
    }).lean(),
    getDoctorCompletedSamples(hospitalId),
    sendNotifications
      ? NotificationOutbox.find({
          hospitalId,
          eventType: { $in: ['HEADS_UP', 'DELAY'] },
          createdAt: { $gte: new Date(nowMs - 24 * 60 * 60_000) },
        })
          .select('idempotencyKey')
          .lean()
      : Promise.resolve([]),
  ]);

  const doctors = allDoctors.filter((d: any) => d.active !== false);
  const doctorsById = new Map<string, any>(allDoctors.map((d: any) => [d._id.toString(), d]));
  const existingNotifKeys = new Set<string>(recentAlerts.map((a: any) => a.idempotencyKey));

  return {
    nowMs,
    hospital: (hospital as any) || null,
    doctors,
    doctorsById,
    activeVisits,
    clinicSamples,
    existingNotifKeys,
  };
}

export async function hydrateQueueParticipants(
  hospitalId: string,
  ctx: QueueComputeContext,
): Promise<HydratedQueueParticipants> {
  const patientIds = Array.from(
    new Set(
      ctx.activeVisits
        .map((v: any) => (v.patientId ? String(v.patientId) : ''))
        .filter(Boolean),
    ),
  );

  const [patients, ...docSamplesList] = await Promise.all([
    patientIds.length > 0
      ? Patient.find({ _id: { $in: patientIds } })
          .select('name token age ageMonths phone preferredLanguage consents caregiver accessibilityFlags')
          .lean()
      : Promise.resolve([]),
    ...ctx.doctors.map((doc) => getDoctorCompletedSamples(hospitalId, doc._id.toString())),
  ]);

  const patientsById = new Map<string, any>(patients.map((p: any) => [p._id.toString(), p]));
  for (const v of ctx.activeVisits as any[]) {
    if (v.patientId && typeof v.patientId !== 'object') {
      v.patientId = patientsById.get(String(v.patientId)) || v.patientId;
    } else if (v.patientId && !v.patientId.name && patientsById.has(String(v.patientId))) {
      v.patientId = patientsById.get(String(v.patientId));
    }
    if (v.assignedDoctor) {
      v.assignedDoctor = ctx.doctorsById.get(String(v.assignedDoctor)) || v.assignedDoctor;
    }
  }

  const sampleMap = new Map<string, CompletedConsultSample[]>();
  ctx.doctors.forEach((doc, i) => {
    const s = docSamplesList[i] || [];
    sampleMap.set(doc._id.toString(), s.length >= 10 ? s : ctx.clinicSamples);
  });

  return {
    allVisits: ctx.activeVisits,
    sampleMap,
  };
}

export function planQueueEtas(params: {
  hospitalId: string;
  ctx: QueueComputeContext;
  allVisits: any[];
  sampleMap: Map<string, CompletedConsultSample[]>;
  trigger: EtaSnapshotTrigger;
  reason?: string;
  affectedVisitId?: string;
  sendNotifications?: boolean;
}): QueueEtaPlan {
  const { hospitalId, ctx, allVisits, sampleMap, trigger, reason, affectedVisitId, sendNotifications = true } = params;
  const { nowMs, hospital, doctors, clinicSamples, existingNotifKeys } = ctx;
  const results = new Map<string, EtaResult>();
  const etaMetaByVisitId = new Map<string, { etaCache: Record<string, any>; lastDelayReason?: string }>();
  const visitBulkOps: Array<{ updateOne: { filter: { _id: any }; update: { $set: Record<string, any> } } }> = [];
  const snapshotsToInsert: Array<Record<string, any>> = [];
  const notificationPayloads: EnqueueTurnNotificationInput[] = [];
  const trackerEvents: Array<{ visitId: string; payload: any }> = [];

  if (!hospital) {
    return { results, etaMetaByVisitId, visitBulkOps, snapshotsToInsert, freshNotifications: [], trackerEvents };
  }

  // Group queued visits per doctor (unassigned grouped together on clinic pool)
  const queued = allVisits.filter((v) => v.state === 'REGISTERED' || v.state === 'TRIAGED');
  const inConsult = allVisits.filter((v) => v.state === 'WITH_DOCTOR' || v.state === 'DOCTOR_REVIEW');

  const bucketKeys = Array.from(
    new Set(
      queued.map((v) =>
        v.assignedDoctor ? (typeof v.assignedDoctor === 'object' ? (v.assignedDoctor as any)._id.toString() : String(v.assignedDoctor)) : 'unassigned',
      ),
    ),
  );

  for (const key of bucketKeys) {
    const bucketQueued = queued.filter((v) => {
      const id = v.assignedDoctor
        ? (typeof v.assignedDoctor === 'object' ? (v.assignedDoctor as any)._id.toString() : String(v.assignedDoctor))
        : 'unassigned';
      return id === key;
    });

    const ordered = orderQueue(bucketQueued as any[], nowMs);
    const activeDocVisit = key === 'unassigned'
      ? inConsult[0]
      : inConsult.find((v) => {
          const id = v.assignedDoctor
            ? (typeof v.assignedDoctor === 'object' ? (v.assignedDoctor as any)._id.toString() : String(v.assignedDoctor))
            : '';
          return id === key;
        });

    const docObj = key !== 'unassigned' ? doctors.find((d) => d._id.toString() === key) : doctors[0];
    const docSamples = (key !== 'unassigned' ? sampleMap.get(key) : clinicSamples) || clinicSamples;
    const activeElapsedSec = activeDocVisit?.timestamps?.WITH_DOCTOR
      ? Math.max(0, Math.round((nowMs - new Date((activeDocVisit.timestamps as any).WITH_DOCTOR).getTime()) / 1000))
      : null;

    for (let idx = 0; idx < ordered.length; idx++) {
      const entry = ordered[idx];
      const v = entry.visit as any;
      if (isCarryoverVisit(v, nowMs) && entry.priorityLevel !== 'P1') continue;

      const ahead = ordered.slice(0, idx).map((a) => ({ priorityLevel: a.priorityLevel }));
      const eta = computeQueueEta({
        ahead,
        activeConsultElapsedSec: activeElapsedSec,
        doctorSamples: docSamples,
        doctorDelayMinutes: docObj?.runningLateMinutes || 0,
        expectedP1PerHour: 0.4,
        patientPriorityLevel: entry.priorityLevel,
        steppedOutDeferralSlots: entry.isSteppedOut ? 3 : 0,
        nowMs,
      });

      results.set(entry.visitId, eta);

      const prevCache = v.etaCache as {
        p50Minutes?: number;
        p80Minutes?: number;
        positionAhead?: number;
        confidence?: string;
        reason?: string;
      } | undefined;
      const isInitial = !prevCache || typeof prevCache.p50Minutes !== 'number';
      const shiftMinutes = prevCache?.p50Minutes !== undefined ? eta.p50Minutes - prevCache.p50Minutes : 0;
      const shouldSnapshot =
        isInitial ||
        Math.abs(shiftMinutes) >= 10 ||
        trigger === 'DELAY' ||
        trigger === 'CHAOS_DAY' ||
        (affectedVisitId && affectedVisitId === entry.visitId);

      const delayNote =
        reason ||
        (docObj?.runningLateMinutes ? docObj.runningLateReason || `Doctor running ~${docObj.runningLateMinutes}m late` : undefined);
      const nextEtaCache = {
        ...eta,
        computedAt: new Date(nowMs),
        ...(delayNote ? { reason: delayNote } : {}),
      };
      etaMetaByVisitId.set(entry.visitId, {
        etaCache: nextEtaCache,
        ...(delayNote ? { lastDelayReason: delayNote } : {}),
      });

      const etaChanged =
        isInitial ||
        prevCache?.p50Minutes !== eta.p50Minutes ||
        prevCache?.p80Minutes !== eta.p80Minutes ||
        prevCache?.positionAhead !== eta.positionAhead ||
        prevCache?.confidence !== eta.confidence ||
        (delayNote !== undefined && prevCache?.reason !== delayNote);

      if (etaChanged) {
        visitBulkOps.push({
          updateOne: {
            filter: { _id: v._id },
            update: {
              $set: {
                etaCache: nextEtaCache,
                ...(delayNote ? { lastDelayReason: delayNote } : {}),
              },
            },
          },
        });
      }

      if (shouldSnapshot) {
        snapshotsToInsert.push({
          hospitalId,
          visitId: v._id,
          assignedDoctor: docObj?._id,
          p50Minutes: eta.p50Minutes,
          p80Minutes: eta.p80Minutes,
          confidence: eta.confidence,
          positionAhead: eta.positionAhead,
          trigger,
          reason: delayNote,
          isDemoSeed: Boolean(v.isDemoSeed),
        });
      }

      if (sendNotifications && resolveHospitalFeatures(hospital.settings).turnTracker && !v.isDemoSeed) {
        const patient = v.patientId;
        const lang = (patient?.preferredLanguage || 'en') as Language;
        const shortToken = v.shortToken || formatShortOpToken(v.opNumber, v.dailyToken || patient?.token);
        const trackerUrl = v.trackerCode ? buildTrackerShortUrl(v.trackerCode) : undefined;
        const contact = getRecipientContact(patient);

        if (isInitial) {
          const msg = formatTurnMessage({
            eventType: 'REGISTERED',
            language: lang,
            shortToken,
            hospitalName: hospital.name,
            roomNumber: docObj?.roomNumber,
            positionAhead: eta.positionAhead,
            p50Minutes: eta.p50Minutes,
            p80Minutes: eta.p80Minutes,
            windowStartIso: eta.windowStartIso,
            windowEndIso: eta.windowEndIso,
            trackerUrl,
          });
          notificationPayloads.push({
            hospitalId,
            visitId: entry.visitId,
            patientId: patient?._id?.toString(),
            idempotencyKey: `${entry.visitId}:REGISTERED:init`,
            eventType: 'REGISTERED',
            recipientPhone: contact.phone,
            recipientLabel: contact.label,
            consentGranted: contact.consentGranted,
            language: lang,
            message: msg.message,
            templateId: msg.templateId,
          });
        } else if (shiftMinutes >= 10 || trigger === 'DELAY' || trigger === 'CHAOS_DAY') {
          const minuteBucket = Math.floor(nowMs / (10 * 60_000));
          const msg = formatTurnMessage({
            eventType: 'DELAY',
            language: lang,
            shortToken,
            hospitalName: hospital.name,
            roomNumber: docObj?.roomNumber,
            p50Minutes: eta.p50Minutes,
            p80Minutes: eta.p80Minutes,
            windowStartIso: eta.windowStartIso,
            windowEndIso: eta.windowEndIso,
            reason: delayNote || 'emergency priority arrival',
            trackerUrl,
          });
          notificationPayloads.push({
            hospitalId,
            visitId: entry.visitId,
            patientId: patient?._id?.toString(),
            idempotencyKey: `${entry.visitId}:DELAY:${minuteBucket}`,
            eventType: 'DELAY',
            recipientPhone: contact.phone,
            recipientLabel: contact.label,
            consentGranted: contact.consentGranted,
            language: lang,
            message: msg.message,
            templateId: msg.templateId,
          });
        } else if (
          eta.positionAhead > 0 &&
          eta.positionAhead <= 5 &&
          eta.positionAhead < (prevCache?.positionAhead ?? 999)
        ) {
          const msg = formatTurnMessage({
            eventType: 'HEADS_UP',
            language: lang,
            shortToken,
            hospitalName: hospital.name,
            roomNumber: docObj?.roomNumber,
            positionAhead: eta.positionAhead,
            trackerUrl,
          });
          notificationPayloads.push({
            hospitalId,
            visitId: entry.visitId,
            patientId: patient?._id?.toString(),
            idempotencyKey: `${entry.visitId}:HEADS_UP:5`,
            eventType: 'HEADS_UP',
            recipientPhone: contact.phone,
            recipientLabel: contact.label,
            consentGranted: contact.consentGranted,
            language: lang,
            message: msg.message,
            templateId: msg.templateId,
          });
        }
      }

      if (etaChanged || (affectedVisitId && affectedVisitId === entry.visitId)) {
        trackerEvents.push({
          visitId: entry.visitId,
          payload: {
            visitId: entry.visitId,
            trackerCode: v.trackerCode,
            ...eta,
            state: v.state,
            roomNumber: docObj?.roomNumber || null,
            lastDelayReason: delayNote || v.lastDelayReason,
          },
        });
      }
    }
  }

  return {
    results,
    etaMetaByVisitId,
    visitBulkOps,
    snapshotsToInsert,
    freshNotifications: notificationPayloads.filter((p) => !existingNotifKeys.has(p.idempotencyKey)),
    trackerEvents,
  };
}

export async function flushEtaPlan(plan: QueueEtaPlan, opts?: { skipVisitId?: string }): Promise<void> {
  const bulkOps = opts?.skipVisitId
    ? plan.visitBulkOps.filter((op) => String(op.updateOne.filter._id) !== opts.skipVisitId)
    : plan.visitBulkOps;

  const batchDbOps: Promise<unknown>[] = [];
  if (bulkOps.length > 0) {
    batchDbOps.push(Visit.bulkWrite(bulkOps as any, { ordered: false }));
  }
  if (plan.snapshotsToInsert.length > 0) {
    batchDbOps.push(EtaSnapshot.insertMany(plan.snapshotsToInsert, { ordered: false }));
  }
  if (plan.freshNotifications.length > 0) {
    batchDbOps.push(enqueueTurnNotificationsBatch(plan.freshNotifications, { skipPrecheck: true }));
  }

  if (batchDbOps.length > 0) {
    await Promise.all(batchDbOps);
  }

  for (const evt of plan.trackerEvents) {
    emitTrackerUpdate(evt.visitId, evt.payload);
  }
}

export async function recomputeHospitalQueueEtas(params: {
  hospitalId: string;
  trigger: EtaSnapshotTrigger;
  reason?: string;
  affectedVisitId?: string;
  sendNotifications?: boolean;
  hospitalDoc?: { name: string; settings?: any } | null;
}): Promise<Map<string, EtaResult>> {
  const ctx = await loadQueueComputeContext(params.hospitalId, {
    hospitalDoc: params.hospitalDoc,
    sendNotifications: params.sendNotifications,
  });
  if (!ctx.hospital) return new Map();

  const hydrated = await hydrateQueueParticipants(params.hospitalId, ctx);
  const plan = planQueueEtas({
    hospitalId: params.hospitalId,
    ctx,
    allVisits: hydrated.allVisits,
    sampleMap: hydrated.sampleMap,
    trigger: params.trigger,
    reason: params.reason,
    affectedVisitId: params.affectedVisitId,
    sendNotifications: params.sendNotifications ?? true,
  });
  await flushEtaPlan(plan);
  return plan.results;
}

const JOURNEY_SEQUENCE: Array<{ key: string; label: string; states: VisitState[] }> = [
  { key: 'REGISTERED', label: 'Registered', states: ['REGISTERED'] },
  { key: 'TRIAGED', label: 'Vitals', states: ['TRIAGED'] },
  { key: 'WITH_DOCTOR', label: 'Doctor', states: ['WITH_DOCTOR', 'DOCTOR_REVIEW'] },
  { key: 'LAB_PENDING', label: 'Lab', states: ['LAB_PENDING'] },
  { key: 'PHARMACY', label: 'Pharmacy', states: ['PHARMACY'] },
  { key: 'BILLING', label: 'Billing', states: ['BILLING'] },
  { key: 'COMPLETED', label: 'Done', states: ['COMPLETED'] },
];

export function buildJourneySteps(currentState: VisitState): PublicTrackerResponse['journeySteps'] {
  const rankMap: Record<string, number> = {
    REGISTERED: 0,
    TRIAGED: 1,
    WITH_DOCTOR: 2,
    LAB_PENDING: 3,
    DOCTOR_REVIEW: 2,
    PHARMACY: 4,
    BILLING: 5,
    COMPLETED: 6,
  };
  const currentRank = rankMap[currentState] ?? 0;
  return JOURNEY_SEQUENCE.map((step, idx) => ({
    key: step.key,
    label: step.label,
    status: step.states.includes(currentState) ? 'current' : idx < currentRank ? 'done' : 'upcoming',
  }));
}

export async function getPublicTrackerData(rawCode: string): Promise<PublicTrackerResponse> {
  const code = normalizeCrockfordCode(rawCode);
  if (!isValidTrackerCode(code)) {
    throw createError(400, 'INVALID_TRACKER_CODE', 'Tracker code must be an 8-character Crockford Base32 code.');
  }

  const visit = await Visit.findOne({ trackerCode: code })
    .populate('patientId', 'name token age ageMonths phone preferredLanguage accessibilityFlags')
    .populate('assignedDoctor', 'name roomNumber department runningLateMinutes runningLateReason')
    .lean();

  if (!visit) {
    throw createError(404, 'NOT_FOUND', 'Turn Tracker link not found.');
  }

  const hospital = await Hospital.findById(visit.hospitalId).select('name phone settings').lean();
  if (!hospital) throw createError(404, 'NOT_FOUND', 'Hospital not found.');
  if (!resolveHospitalFeatures(hospital.settings).turnTracker) {
    throw createError(403, 'FEATURE_DISABLED', 'Turn Tracker is disabled by clinic administration.');
  }

  const tz = hospital.settings?.timezone || 'Asia/Kolkata';
  const createdKey = getHospitalDateKey(visit.createdAt, tz);
  const todayKey = getHospitalDateKey(new Date(), tz);
  const isTerminal = ['COMPLETED', 'ABANDONED', 'NO_SHOW'].includes(visit.state);
  if (isTerminal && (createdKey !== todayKey || isCarryoverVisit(visit as any))) {
    throw createError(410, 'TRACKER_EXPIRED', 'This Turn Tracker code expired at the end of that clinic day.');
  }

  const nowMs = Date.now();
  const docObj = typeof visit.assignedDoctor === 'object' ? (visit.assignedDoctor as any) : null;

  let eta: EtaResult = {
    p50Minutes: visit.etaCache?.p50Minutes ?? 0,
    p80Minutes: visit.etaCache?.p80Minutes ?? 5,
    confidence: visit.etaCache?.confidence ?? 'low',
    confidenceReason: visit.etaCache?.confidenceReason ?? 'Computed from live clinic queue',
    positionAhead: visit.etaCache?.positionAhead ?? 0,
    sampleCount: 0,
    windowStartIso: visit.etaCache?.windowStartIso || new Date(nowMs).toISOString(),
    windowEndIso: visit.etaCache?.windowEndIso || new Date(nowMs + 5 * 60_000).toISOString(),
  };

  if (visit.state === 'REGISTERED' || visit.state === 'TRIAGED') {
    const queueFilter: Record<string, any> = {
      hospitalId: visit.hospitalId,
      state: { $in: ['REGISTERED', 'TRIAGED'] },
    };
    if (docObj?._id) {
      queueFilter.assignedDoctor = docObj._id;
    } else {
      queueFilter.$or = [{ assignedDoctor: { $exists: false } }, { assignedDoctor: null }];
    }

    const [peers, docSamples, activeConsult] = await Promise.all([
      Visit.find(queueFilter)
        .populate('patientId', 'age ageMonths accessibilityFlags')
        .lean(),
      getDoctorCompletedSamples(visit.hospitalId.toString(), docObj?._id?.toString()),
      docObj?._id
        ? Visit.findOne({ hospitalId: visit.hospitalId, assignedDoctor: docObj._id, state: 'WITH_DOCTOR' })
            .select('timestamps')
            .lean()
        : Promise.resolve(null),
    ]);
    const ordered = orderQueue(peers as any[], nowMs);
    const myIdx = ordered.findIndex((e) => e.visitId === visit._id.toString());
    const ahead = myIdx >= 0 ? ordered.slice(0, myIdx).map((e) => ({ priorityLevel: e.priorityLevel })) : [];
    const activeElapsedSec = activeConsult?.timestamps?.WITH_DOCTOR
      ? Math.max(0, Math.round((nowMs - new Date((activeConsult.timestamps as any).WITH_DOCTOR).getTime()) / 1000))
      : null;

    eta = computeQueueEta({
      ahead,
      activeConsultElapsedSec: activeElapsedSec,
      doctorSamples: docSamples,
      doctorDelayMinutes: docObj?.runningLateMinutes || 0,
      patientPriorityLevel: visit.priorityLevel,
      steppedOutDeferralSlots: visit.steppedOut?.active ? 3 : 0,
      nowMs,
    });
  } else if (visit.state === 'WITH_DOCTOR' || visit.state === 'COMPLETED') {
    eta = {
      ...eta,
      p50Minutes: 0,
      p80Minutes: 5,
      positionAhead: 0,
      windowStartIso: new Date(nowMs).toISOString(),
      windowEndIso: new Date(nowMs + 5 * 60_000).toISOString(),
    };
  }

  const latestOutbox = await NotificationOutbox.findOne({
    visitId: visit._id,
    hospitalId: visit.hospitalId,
    status: { $in: ['sent', 'delivered'] },
  })
    .sort({ createdAt: -1 })
    .lean();

  const patientObj = visit.patientId as any;
  const shortToken = visit.shortToken || formatShortOpToken(visit.opNumber, visit.dailyToken || patientObj?.token);

  // Care card quick link when approved or discharged
  let careCardUrl: string | undefined;
  if (['PHARMACY', 'BILLING', 'COMPLETED', 'LAB_PENDING'].includes(visit.state) && patientObj?._id) {
    const { token } = signCareCardToken({
      visitId: visit._id.toString(),
      patientId: patientObj._id.toString(),
      hospitalId: visit.hospitalId.toString(),
    });
    careCardUrl = `${getPrimaryClientOrigin()}/care-card/${token}`;
  }

  const tariff = hospital.settings?.tariff;
  const consultationFee = tariff?.consultationFee ?? hospital.settings?.consultationFee ?? 300;
  const triageFee = tariff?.triageFee ?? 50;

  return {
    trackerCode: code,
    hospitalName: hospital.name,
    hospitalPhone: hospital.phone,
    opNumber: visit.opNumber,
    shortToken,
    dailyToken: visit.dailyToken || patientObj?.token || shortToken,
    initials: formatNameInitials(patientObj?.name),
    state: visit.state as VisitState,
    priorityLevel: normalizePriorityLevel(visit.priorityLevel || visit.priority),
    assignedDoctorName: docObj?.name || null,
    roomNumber: docObj?.roomNumber || null,
    department: docObj?.department || null,
    positionAhead: eta.positionAhead,
    p50Minutes: eta.p50Minutes,
    p80Minutes: eta.p80Minutes,
    windowStartIso: eta.windowStartIso,
    windowEndIso: eta.windowEndIso,
    confidence: eta.confidence,
    confidenceReason: eta.confidenceReason,
    runningLateMinutes: docObj?.runningLateMinutes || 0,
    steppedOut: {
      active: Boolean(visit.steppedOut?.active),
      untilAt: visit.steppedOut?.untilAt ? new Date(visit.steppedOut.untilAt).toISOString() : undefined,
      deferralsUsed: visit.steppedOut?.deferralsUsed || 0,
      maxDeferrals: MAX_STEP_OUT_DEFERRALS,
    },
    lastDelayReason: visit.lastDelayReason || docObj?.runningLateReason,
    lastNotice: latestOutbox
      ? {
          eventType: latestOutbox.eventType,
          message: latestOutbox.message,
          channel: latestOutbox.channel,
          sentAt: (latestOutbox.sentAt || latestOutbox.createdAt).toISOString(),
        }
      : undefined,
    careCardUrl,
    feeEstimate: {
      consultationFee,
      triageFee,
      estimatedTotal: consultationFee + triageFee,
      followUpWaived: false,
    },
    journeySteps: buildJourneySteps(visit.state as VisitState),
    updatedAt: new Date(nowMs).toISOString(),
  };
}

export async function stepOutByTrackerCode(rawCode: string, minutes: number): Promise<PublicTrackerResponse> {
  const code = normalizeCrockfordCode(rawCode);
  if (!isValidTrackerCode(code)) {
    throw createError(400, 'INVALID_TRACKER_CODE', 'Invalid tracker code.');
  }
  const visit = await Visit.findOne({ trackerCode: code });
  if (!visit) throw createError(404, 'NOT_FOUND', 'Turn Tracker link not found.');
  const stepHospital = await Hospital.findById(visit.hospitalId).select('settings.features').lean();
  if (!resolveHospitalFeatures(stepHospital?.settings).turnTracker) {
    throw createError(403, 'FEATURE_DISABLED', 'Turn Tracker is disabled by clinic administration.');
  }
  if (!['REGISTERED', 'TRIAGED'].includes(visit.state)) {
    throw createError(400, 'INVALID_STATE', 'Step-out is only available while waiting for your turn.');
  }

  const now = Date.now();
  const prevDeferrals = visit.steppedOut?.deferralsUsed || 0;
  if (prevDeferrals >= MAX_STEP_OUT_DEFERRALS) {
    throw createError(400, 'DEFERRAL_LIMIT_REACHED', 'Maximum step-out deferrals reached. Please stay near the clinic desk.');
  }

  visit.steppedOut = {
    active: true,
    steppedOutAt: new Date(now),
    untilAt: new Date(now + minutes * 60_000),
    deferralsUsed: prevDeferrals + 1,
  };
  await visit.save();

  await recomputeHospitalQueueEtas({
    hospitalId: visit.hospitalId.toString(),
    trigger: 'STEP_OUT',
    affectedVisitId: visit._id.toString(),
    reason: `Patient stepped out for ${minutes} min`,
  });

  return getPublicTrackerData(code);
}

export async function rejoinByTrackerCode(rawCode: string): Promise<PublicTrackerResponse> {
  const code = normalizeCrockfordCode(rawCode);
  if (!isValidTrackerCode(code)) {
    throw createError(400, 'INVALID_TRACKER_CODE', 'Invalid tracker code.');
  }
  const visit = await Visit.findOne({ trackerCode: code });
  if (!visit) throw createError(404, 'NOT_FOUND', 'Turn Tracker link not found.');
  const rejoinHospital = await Hospital.findById(visit.hospitalId).select('settings.features').lean();
  if (!resolveHospitalFeatures(rejoinHospital?.settings).turnTracker) {
    throw createError(403, 'FEATURE_DISABLED', 'Turn Tracker is disabled by clinic administration.');
  }

  if (visit.state === 'NO_SHOW') {
    visit.state = 'TRIAGED';
    visit.timestamps = { ...visit.timestamps, TRIAGED: new Date() };
    visit.noShowAt = undefined;
  }
  visit.steppedOut = {
    active: false,
    untilAt: undefined,
    steppedOutAt: visit.steppedOut?.steppedOutAt,
    deferralsUsed: visit.steppedOut?.deferralsUsed || 0,
  };
  visit.version += 1;
  await visit.save();

  await recomputeHospitalQueueEtas({
    hospitalId: visit.hospitalId.toString(),
    trigger: 'REJOIN',
    affectedVisitId: visit._id.toString(),
    reason: 'Patient checked back in ("I\'m here")',
  });

  const patient = await Patient.findById(visit.patientId).select('name phone caregiver').lean();
  emitTrackerUpdate(visit._id.toString(), { visitId: visit._id.toString(), rejoined: true });
  void patient;
  return getPublicTrackerData(code);
}

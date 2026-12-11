import type { PriorityLevel, VisitState } from './constants/index.js';
import { getCurrentStateWaitMinutes, isCarryoverVisit, normalizePriorityLevel } from './utils/index.js';

export interface QueuePolicyConfig {
  childMaxAgeYears: number;
  elderMinAgeYears: number;
  singleBoostPts: number;
  maxBoostPts: number;
  agingPerMin: number;
  agingCap: number;
  maxNonP1Bumps: number;
  bumpProtectionPts: number;
  bandBase: Record<PriorityLevel, number>;
}

export const DEFAULT_QUEUE_POLICY_CONFIG: QueuePolicyConfig = {
  childMaxAgeYears: 5,
  elderMinAgeYears: 70,
  singleBoostPts: 40,
  maxBoostPts: 60,
  agingPerMin: 2,
  agingCap: 90,
  maxNonP1Bumps: 3,
  bumpProtectionPts: 150,
  bandBase: {
    P1: 10000,
    P2: 400,
    P3: 300,
    P4: 200,
    P5: 100,
  },
};

export interface QueuePatientRef {
  age?: number | null;
  ageMonths?: number | null;
  accessibilityFlags?: {
    pregnancy?: boolean;
    mobilityOrSensory?: boolean;
    visionOrHearing?: boolean;
    livesAlone?: boolean;
  } | null;
}

export interface QueueVisitInput {
  _id?: string | { toString(): string };
  id?: string;
  state?: VisitState | string;
  priority?: string;
  priorityLevel?: string;
  bumpCount?: number;
  createdAt?: Date | string;
  updatedAt?: Date | string;
  timestamps?: Record<string, Date | string>;
  patientId?: QueuePatientRef | string | null;
  patient?: QueuePatientRef | null;
  steppedOut?: {
    active?: boolean;
    untilAt?: Date | string | null;
    deferralsUsed?: number;
  } | null;
}

export interface ScoredQueueEntry<T extends QueueVisitInput = QueueVisitInput> {
  visit: T;
  visitId: string;
  priorityLevel: PriorityLevel;
  score: number;
  waitMinutes: number;
  agingPoints: number;
  boostPoints: number;
  boostReasons: string[];
  bumpCount: number;
  bumpProtected: boolean;
  isCarryover: boolean;
  isSteppedOut: boolean;
  arrivalMs: number;
}

export function computeBoostPoints(
  patient: QueuePatientRef | null | undefined,
  cfg: QueuePolicyConfig = DEFAULT_QUEUE_POLICY_CONFIG,
): { points: number; reasons: string[] } {
  if (!patient) return { points: 0, reasons: [] };
  const reasons: string[] = [];

  const age = typeof patient.age === 'number' && Number.isFinite(patient.age) ? patient.age : undefined;
  if (age !== undefined && age <= cfg.childMaxAgeYears) {
    reasons.push('Child (<=5y)');
  }
  if (age !== undefined && age >= cfg.elderMinAgeYears) {
    reasons.push('Elder (>=70y)');
  }
  if (patient.accessibilityFlags?.pregnancy) {
    reasons.push('Pregnancy');
  }
  if (patient.accessibilityFlags?.mobilityOrSensory) {
    reasons.push('Mobility/sensory support');
  }
  if (patient.accessibilityFlags?.visionOrHearing) {
    reasons.push('Vision/hearing aid');
  }

  if (reasons.length === 0) return { points: 0, reasons: [] };
  const points = Math.min(cfg.maxBoostPts, reasons.length * cfg.singleBoostPts);
  return { points, reasons };
}

function getVisitIdString(v: QueueVisitInput): string {
  if (typeof v.id === 'string' && v.id) return v.id;
  if (v._id) return typeof v._id === 'string' ? v._id : v._id.toString();
  return '';
}

function getPatientObj(v: QueueVisitInput): QueuePatientRef | undefined {
  if (v.patient && typeof v.patient === 'object') return v.patient;
  if (v.patientId && typeof v.patientId === 'object') return v.patientId;
  return undefined;
}

/**
 * Computes deterministic queue priority score with strict P1 head-of-line isolation,
 * cohort separation (P2-P5), bounded wait aging (+2/min cap +90), vulnerability boosts (+40..+60),
 * and bump-limit lock (+150 after N non-P1 deferrals).
 */
export function scoreQueueVisit<T extends QueueVisitInput>(
  visit: T,
  nowMs: number = Date.now(),
  partialCfg?: Partial<QueuePolicyConfig>,
): ScoredQueueEntry<T> {
  const cfg: QueuePolicyConfig = {
    ...DEFAULT_QUEUE_POLICY_CONFIG,
    ...partialCfg,
    bandBase: { ...DEFAULT_QUEUE_POLICY_CONFIG.bandBase, ...(partialCfg?.bandBase || {}) },
  };

  const priorityLevel = normalizePriorityLevel(visit.priorityLevel || visit.priority);
  const waitMinutes = getCurrentStateWaitMinutes(visit, nowMs);
  const isCarryover = isCarryoverVisit(visit, nowMs);
  const patientObj = getPatientObj(visit);
  const boost = computeBoostPoints(patientObj, cfg);
  const bumpCount = Math.max(0, Number(visit.bumpCount || 0));
  const bumpProtected = priorityLevel !== 'P1' && bumpCount >= cfg.maxNonP1Bumps;

  // Bounded wait aging (disabled from inflating stale >24h carryover ghosts)
  const agingPoints = isCarryover
    ? 0
    : Math.min(cfg.agingCap, Math.floor(waitMinutes * cfg.agingPerMin));

  let score = cfg.bandBase[priorityLevel] + agingPoints + boost.points;
  if (bumpProtected) {
    score += cfg.bumpProtectionPts;
  }

  const steppedOutUntil = visit.steppedOut?.untilAt ? new Date(visit.steppedOut.untilAt).getTime() : 0;
  const isSteppedOut = Boolean(visit.steppedOut?.active) && (!steppedOutUntil || steppedOutUntil > nowMs);
  const arrivalMs = new Date(visit.createdAt || visit.updatedAt || nowMs).getTime() || nowMs;

  return {
    visit,
    visitId: getVisitIdString(visit),
    priorityLevel,
    score,
    waitMinutes,
    agingPoints,
    boostPoints: boost.points,
    boostReasons: boost.reasons,
    bumpCount,
    bumpProtected,
    isCarryover,
    isSteppedOut,
    arrivalMs,
  };
}

/**
 * Orders an active OPD queue deterministically.
 * Rule order: P1 head-of-line -> live today before >24h non-P1 carryover -> descending score -> ascending arrival -> lexical id.
 */
export function orderQueue<T extends QueueVisitInput>(
  visits: T[],
  nowMs: number = Date.now(),
  partialCfg?: Partial<QueuePolicyConfig>,
): ScoredQueueEntry<T>[] {
  const scored = visits.map((v) => scoreQueueVisit(v, nowMs, partialCfg));
  scored.sort((a, b) => {
    const aP1 = a.priorityLevel === 'P1';
    const bP1 = b.priorityLevel === 'P1';
    if (aP1 !== bP1) return aP1 ? -1 : 1;

    if (!aP1 && a.isCarryover !== b.isCarryover) {
      return a.isCarryover ? 1 : -1;
    }

    if (b.score !== a.score) return b.score - a.score;
    if (a.arrivalMs !== b.arrivalMs) return a.arrivalMs - b.arrivalMs;
    return a.visitId.localeCompare(b.visitId);
  });
  return scored;
}

/**
 * Compares previous vs newly ordered visit IDs and returns IDs whose position moved backward.
 */
export function computePositionDiffs(previousIds: string[], nextIds: string[]): {
  movedBackIds: string[];
  movedForwardIds: string[];
} {
  const prevIndex = new Map<string, number>();
  previousIds.forEach((id, idx) => prevIndex.set(id, idx));

  const movedBackIds: string[] = [];
  const movedForwardIds: string[] = [];
  nextIds.forEach((id, nextIdx) => {
    const oldIdx = prevIndex.get(id);
    if (oldIdx === undefined) return;
    if (nextIdx > oldIdx) movedBackIds.push(id);
    else if (nextIdx < oldIdx) movedForwardIds.push(id);
  });
  return { movedBackIds, movedForwardIds };
}

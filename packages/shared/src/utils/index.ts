import {
  DEFAULT_HOSPITAL_TIMEZONE,
  PRIORITY_META,
  type Priority,
  type PriorityLevel,
} from '../constants/index.js';

const LEGACY_TO_V2: Record<string, PriorityLevel> = {
  CRITICAL: 'P1',
  URGENT: 'P2',
  ROUTINE: 'P3',
  P1: 'P1',
  P2: 'P2',
  P3: 'P3',
  P4: 'P4',
  P5: 'P5',
};

/**
 * Normalizes any legacy ('CRITICAL'|'URGENT'|'ROUTINE') or V2 ('P1'..'P5')
 * priority value into the canonical 5-level scale.
 */
export function normalizePriorityLevel(input?: string | null): PriorityLevel {
  if (!input) return 'P3';
  const key = String(input).trim().toUpperCase();
  return LEGACY_TO_V2[key] ?? 'P3';
}

/**
 * Converts a 5-level priority or legacy priority into the legacy 3-level enum
 * preserved for V1 API & rules compatibility.
 */
export function toLegacyPriority(input?: string | null): Priority {
  const level = normalizePriorityLevel(input);
  return PRIORITY_META[level].legacy;
}

/**
 * Numeric sorting rank (5 = P1/CRITICAL highest, 1 = P5 lowest).
 */
export function getPriorityRank(input?: string | null): number {
  const level = normalizePriorityLevel(input);
  return PRIORITY_META[level].rank;
}

/**
 * Computes YYYYMMDD date key in the clinic's local timezone (defaults to Asia/Kolkata).
 */
export function getHospitalDateKey(
  date: Date | string | number = new Date(),
  timeZone: string = DEFAULT_HOSPITAL_TIMEZONE,
): string {
  const d = date instanceof Date ? date : new Date(date);
  const validDate = Number.isFinite(d.getTime()) ? d : new Date();
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || DEFAULT_HOSPITAL_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(validDate);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (y && m && day) return `${y}${m}${day}`;
  } catch {
    // Fall back to IST fixed +05:30 offset if Intl timezone identifier is unavailable
  }
  const istMs = validDate.getTime() + 330 * 60_000;
  return new Date(istMs).toISOString().slice(0, 10).replace(/-/g, '');
}

/**
 * Formats an integer daily OP number as a human-friendly short token ("OP 23").
 */
export function formatShortOpToken(opNumber?: number | null, fallbackToken?: string): string {
  if (typeof opNumber === 'number' && Number.isFinite(opNumber) && opNumber > 0) {
    return `OP ${Math.floor(opNumber)}`;
  }
  if (fallbackToken) {
    const m = String(fallbackToken).match(/-(\d+)$/);
    if (m) return `OP ${Number(m[1])}`;
    return fallbackToken;
  }
  return 'OP —';
}

/**
 * Formats patient age concisely including infant months when present.
 */
export function formatPatientAge(ageYears?: number | null, ageMonths?: number | null): string {
  const y = typeof ageYears === 'number' && Number.isFinite(ageYears) ? Math.max(0, Math.floor(ageYears)) : null;
  const m = typeof ageMonths === 'number' && Number.isFinite(ageMonths) ? Math.max(0, Math.min(11, Math.floor(ageMonths))) : null;
  if (y === null && m === null) return '—';
  if ((y === null || y === 0) && m !== null && m > 0) return `${m}m`;
  if (y !== null && m !== null && m > 0 && y < 5) return `${y}y ${m}m`;
  return `${y ?? 0}y`;
}

export const CARRYOVER_THRESHOLD_MS = 24 * 60 * 60 * 1000;

/**
 * Computes age in minutes since the visit entered its current state.
 */
export function getCurrentStateWaitMinutes(
  visit: { state?: string; timestamps?: Record<string, Date | string>; updatedAt?: Date | string; createdAt?: Date | string },
  nowMs: number = Date.now(),
): number {
  const ts =
    (visit?.state && visit?.timestamps?.[visit.state]) ||
    visit?.updatedAt ||
    visit?.createdAt;
  if (!ts) return 0;
  const parsed = new Date(ts).getTime();
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.floor((nowMs - parsed) / 60_000));
}

/**
 * Returns true if an active pre-completion visit has been sitting > 24h (stale/carryover).
 */
export function isCarryoverVisit(
  visit: { state?: string; timestamps?: Record<string, Date | string>; updatedAt?: Date | string; createdAt?: Date | string },
  nowMs: number = Date.now(),
): boolean {
  if (!visit?.state || visit.state === 'COMPLETED' || visit.state === 'ABANDONED') return false;
  const ts =
    visit.timestamps?.[visit.state] ||
    visit.createdAt ||
    visit.updatedAt;
  if (!ts) return false;
  const parsed = new Date(ts).getTime();
  if (!Number.isFinite(parsed)) return false;
  return nowMs - parsed > CARRYOVER_THRESHOLD_MS;
}

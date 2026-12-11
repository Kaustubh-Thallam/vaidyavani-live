export type EtaConfidence = 'low' | 'medium' | 'high';

export interface CompletedConsultSample {
  durationSec: number;
  isFollowUp?: boolean;
  complaintCategory?: string;
}

export interface DurationStats {
  medianSec: number;
  p80Sec: number;
  meanSec: number;
  stdSec: number;
  sampleCount: number;
  confidence: EtaConfidence;
}

export interface AheadQueueMember {
  isFollowUp?: boolean;
  priorityLevel?: string;
}

export interface ComputeEtaInput {
  ahead: AheadQueueMember[];
  activeConsultElapsedSec?: number | null;
  activeConsultIsFollowUp?: boolean;
  doctorSamples?: CompletedConsultSample[];
  doctorDelayMinutes?: number;
  expectedP1PerHour?: number;
  patientPriorityLevel?: string;
  isPatientFollowUp?: boolean;
  steppedOutDeferralSlots?: number;
  nowMs?: number;
}

export interface EtaResult {
  p50Minutes: number;
  p80Minutes: number;
  confidence: EtaConfidence;
  confidenceReason: string;
  positionAhead: number;
  sampleCount: number;
  windowStartIso: string;
  windowEndIso: string;
}

const COLD_START_NEW_MEDIAN_SEC = 8 * 60; // 8 min default for new visits
const COLD_START_FOLLOWUP_MEDIAN_SEC = 5 * 60; // 5 min default for follow-ups
const MIN_SAMPLE_FOR_MEDIUM = 10;
const MIN_SAMPLE_FOR_HIGH = 20;
const CONSULT_ELAPSED_CAP_MULTIPLIER = 2.5;

export function roundTo5Minutes(minutes: number): number {
  if (!Number.isFinite(minutes) || minutes <= 0) return 0;
  return Math.max(0, Math.round(minutes / 5) * 5);
}

function ceilTo5Minutes(minutes: number): number {
  if (!Number.isFinite(minutes) || minutes <= 0) return 5;
  return Math.max(5, Math.ceil(minutes / 5) * 5);
}

function quantile(sortedAsc: number[], q: number): number {
  if (sortedAsc.length === 0) return 0;
  if (sortedAsc.length === 1) return sortedAsc[0];
  const pos = (sortedAsc.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sortedAsc[base + 1] !== undefined) {
    return sortedAsc[base] + rest * (sortedAsc[base + 1] - sortedAsc[base]);
  }
  return sortedAsc[base];
}

export function computeDoctorDurationStats(
  samples: CompletedConsultSample[] = [],
  isFollowUp: boolean = false,
): DurationStats {
  const validAll = samples
    .filter((s) => Number.isFinite(s.durationSec) && s.durationSec >= 60 && s.durationSec <= 3600)
    .slice(0, 30);

  const subset = validAll.filter((s) => Boolean(s.isFollowUp) === isFollowUp);
  const effectivePool = subset.length >= MIN_SAMPLE_FOR_MEDIUM ? subset : validAll;

  if (effectivePool.length < MIN_SAMPLE_FOR_MEDIUM) {
    const medianSec = isFollowUp ? COLD_START_FOLLOWUP_MEDIAN_SEC : COLD_START_NEW_MEDIAN_SEC;
    return {
      medianSec,
      p80Sec: Math.round(medianSec * 1.48),
      meanSec: Math.round(medianSec * 1.12),
      stdSec: Math.round(medianSec * 0.58),
      sampleCount: effectivePool.length,
      confidence: 'low',
    };
  }

  const durations = effectivePool.map((s) => s.durationSec).sort((a, b) => a - b);
  const medianSec = quantile(durations, 0.5);
  const p80Sec = Math.max(medianSec * 1.2, quantile(durations, 0.8));
  const meanSec = durations.reduce((sum, x) => sum + x, 0) / durations.length;
  const variance = durations.reduce((sum, x) => sum + (x - meanSec) ** 2, 0) / durations.length;
  const stdSec = Math.max(medianSec * 0.35, Math.sqrt(variance));

  return {
    medianSec: Math.round(medianSec),
    p80Sec: Math.round(p80Sec),
    meanSec: Math.round(meanSec),
    stdSec: Math.round(stdSec),
    sampleCount: effectivePool.length,
    confidence: effectivePool.length >= MIN_SAMPLE_FOR_HIGH ? 'high' : 'medium',
  };
}

/**
 * Pure TypeScript OPD wait-range estimator returning honest 5-minute-rounded P50-P80 bands.
 * Caps open-consult elapsed duration at 2.5x median to prevent forgotten clicks from breaking ETAs.
 */
export function computeQueueEta(input: ComputeEtaInput): EtaResult {
  const {
    ahead,
    activeConsultElapsedSec,
    activeConsultIsFollowUp = false,
    doctorSamples = [],
    doctorDelayMinutes = 0,
    expectedP1PerHour = 0.4,
    patientPriorityLevel = 'P3',
    steppedOutDeferralSlots = 0,
    nowMs = Date.now(),
  } = input;

  const newStats = computeDoctorDurationStats(doctorSamples, false);
  const followStats = computeDoctorDurationStats(doctorSamples, true);
  const positionAhead = ahead.length + Math.max(0, steppedOutDeferralSlots);

  let remMeanSec = 0;
  let remVarSec = 0;

  if (typeof activeConsultElapsedSec === 'number' && activeConsultElapsedSec >= 0) {
    const activeStats = activeConsultIsFollowUp ? followStats : newStats;
    const capSec = activeStats.medianSec * CONSULT_ELAPSED_CAP_MULTIPLIER;
    const cappedElapsed = Math.min(activeConsultElapsedSec, capSec);

    if (activeConsultElapsedSec >= capSec) {
      // Forgotten consult transition safety fallback: bounded short transition remaining buffer
      remMeanSec = 120;
      remVarSec = 120 ** 2;
    } else {
      const rem = Math.max(90, activeStats.meanSec - cappedElapsed);
      remMeanSec = rem;
      remVarSec = (Math.max(90, activeStats.stdSec * 0.7)) ** 2;
    }
  }

  let aheadMeanSec = 0;
  let aheadVarSec = 0;

  for (const item of ahead) {
    const stats = item.isFollowUp ? followStats : newStats;
    aheadMeanSec += stats.meanSec;
    aheadVarSec += stats.stdSec ** 2;
  }

  for (let s = 0; s < Math.max(0, steppedOutDeferralSlots); s++) {
    aheadMeanSec += newStats.meanSec;
    aheadVarSec += newStats.stdSec ** 2;
  }

  // Cobham-style non-preemptive higher-tier arrival allowance + expected P1 emergency inflow
  const baseHorizonSec = remMeanSec + aheadMeanSec;
  const p1ConsultSec = Math.max(newStats.meanSec, 540);
  const baseWaitHours = baseHorizonSec / 3600;
  const expectedP1Arrivals = Math.max(0, expectedP1PerHour) * baseWaitHours;
  const p1ExtraMeanSec = expectedP1Arrivals * p1ConsultSec;
  const p1ExtraVarSec = expectedP1Arrivals * (p1ConsultSec ** 2);

  // Higher-tier (P1..k-1) future arrivals that can pre-empt non-P1 queued visits during their wait
  const prioUpper = String(patientPriorityLevel || 'P3').toUpperCase();
  const tierRho =
    positionAhead === 0
      ? 0
      : prioUpper === 'P1'
        ? 0
        : prioUpper === 'P2'
          ? 0.08
          : prioUpper === 'P3'
            ? 0.2
            : 0.34;
  const scaledWaitSec = (baseHorizonSec + p1ExtraMeanSec) / Math.max(0.55, 1 - tierRho);

  // Include modest correlated doctor-pace variance across queued patients
  const paceDriftStdSec = 0.18 * scaledWaitSec;
  const delaySec = Math.max(0, doctorDelayMinutes) * 60;
  const totalMeanSec = scaledWaitSec + delaySec;
  const totalStdSec = Math.sqrt(remVarSec + aheadVarSec + p1ExtraVarSec + paceDriftStdSec ** 2);

  let p50Minutes: number;
  let p80Minutes: number;

  if (positionAhead === 0 && remMeanSec === 0 && delaySec === 0) {
    p50Minutes = 0;
    p80Minutes = 5;
  } else {
    const rawP50Min = (totalMeanSec * 0.94) / 60;
    const rawP80Min = (totalMeanSec + 0.95 * totalStdSec) / 60;
    p50Minutes = roundTo5Minutes(rawP50Min);
    p80Minutes = Math.max(p50Minutes + 5, ceilTo5Minutes(rawP80Min));
  }

  const sampleCount = newStats.sampleCount;
  const confidence = newStats.confidence;
  const confidenceReason =
    confidence === 'low'
      ? `Low confidence (${sampleCount} recent consults; using ${Math.round(newStats.medianSec / 60)}m clinic baseline until >=10 consults)`
      : confidence === 'medium'
        ? `Moderate confidence (${sampleCount} completed consults in rolling window)`
        : `High confidence (${sampleCount} recent consults measured)`;

  const windowStartIso = new Date(nowMs + p50Minutes * 60_000).toISOString();
  const windowEndIso = new Date(nowMs + p80Minutes * 60_000).toISOString();

  return {
    p50Minutes,
    p80Minutes,
    confidence,
    confidenceReason,
    positionAhead,
    sampleCount,
    windowStartIso,
    windowEndIso,
  };
}

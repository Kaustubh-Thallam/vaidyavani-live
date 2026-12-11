// ══════════════════════════════════════════════
// Monte-Carlo OPD Queue & ETA Simulation (`pnpm sim:queue`)
// Uses @vaidyavani/shared orderQueue() + computeQueueEta() across:
// - 2 doctors (Cabin 1, Cabin 2)
// - Log-normal consultation durations (new & follow-up)
// - 7% P1 emergency inflow, 10% temporary step-out / no-show recovery
// Target acceptance: >= 80% of seen patients called within shown P80 bound.
// ══════════════════════════════════════════════
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  computeQueueEta,
  orderQueue,
  type CompletedConsultSample,
  type PriorityLevel,
} from '@vaidyavani/shared';

function createPrng(seed = 20261207) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function sampleNormal(rand: () => number): number {
  const u1 = Math.max(1e-7, rand());
  const u2 = rand();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function sampleLogNormalMinutes(rand: () => number, medianMin: number, sigma = 0.4): number {
  const z = sampleNormal(rand);
  return Math.max(2, Math.min(35, medianMin * Math.exp(sigma * z)));
}

export interface SimulationReport {
  seed: number;
  totalArrivals: number;
  seenCount: number;
  withinP80Count: number;
  waitPromiseAccuracyPct: number;
  meanAbsErrorMin: number;
  maxWaitMin: number;
  p1Count: number;
  stepOutRecoveryCount: number;
  noShowCount: number;
  passed: boolean;
}

interface SimPatient {
  _id: string;
  doctorIdx: number;
  state: 'TRIAGED' | 'WITH_DOCTOR' | 'COMPLETED' | 'NO_SHOW';
  priorityLevel: PriorityLevel;
  bumpCount: number;
  isFollowUp: boolean;
  willStepOut: boolean;
  willReturn: boolean;
  serviceMin: number;
  createdAt: Date;
  timestamps: Record<string, Date>;
  patientId: { age: number };
  steppedOut: { active: boolean; deferralsUsed: number; untilAt?: Date };
  initialP50: number;
  initialP80: number;
  actualCalledMin?: number;
}

export function runQueueSimulation(seed = 20261207, totalArrivals = 120): SimulationReport {
  const rand = createPrng(seed);
  const startMs = new Date('2026-12-07T09:00:00.000+05:30').getTime();

  const doctors = [0, 1].map((idx) => ({
    idx,
    busyUntilMin: 0,
    activeStartedMin: null as number | null,
    activeIsFollowUp: false,
    samples: [] as CompletedConsultSample[],
  }));

  const pendingArrivals: SimPatient[] = [];
  let tArrivalMin = 0;

  for (let i = 0; i < totalArrivals; i++) {
    // 2 doctors serving busy ~92% utilization clinic day (~1 arrival every 4.1 min)
    tArrivalMin += 2.5 + rand() * 3.2;
    const rPrio = rand();
    const priorityLevel: PriorityLevel =
      rPrio < 0.07 ? 'P1' : rPrio < 0.22 ? 'P2' : rPrio < 0.77 ? 'P3' : rPrio < 0.92 ? 'P4' : 'P5';
    const isFollowUp = rand() < 0.3;
    const age = rand() < 0.12 ? 4 : rand() < 0.22 ? 74 : 20 + Math.floor(rand() * 42);
    const willStepOut = priorityLevel !== 'P1' && rand() < 0.1;
    const willReturn = willStepOut && rand() < 0.7;
    const medianMin = isFollowUp ? 5 : 8;
    const serviceMin = sampleLogNormalMinutes(rand, medianMin, 0.38);

    const arrivalDate = new Date(startMs + tArrivalMin * 60_000);
    pendingArrivals.push({
      _id: `sim-${i + 1}`,
      doctorIdx: i % doctors.length,
      state: 'TRIAGED',
      priorityLevel,
      bumpCount: 0,
      isFollowUp,
      willStepOut,
      willReturn,
      serviceMin,
      createdAt: arrivalDate,
      timestamps: { TRIAGED: arrivalDate },
      patientId: { age },
      steppedOut: { active: false, deferralsUsed: 0 },
      initialP50: 0,
      initialP80: 5,
    });
  }

  let arrivalCursor = 0;
  const activeQueue: SimPatient[] = [];
  const finishedPatients: SimPatient[] = [];
  let stepOutRecoveryCount = 0;
  let noShowCount = 0;
  let p1Count = 0;

  // Step 1-minute resolution discrete simulation through 14 hours max
  for (let min = 0; min <= 840; min++) {
    const nowMs = startMs + min * 60_000;

    // 1. Complete finished doctor consults
    for (const doc of doctors) {
      if (doc.activeStartedMin !== null && min >= doc.busyUntilMin) {
        doc.samples.unshift({
          durationSec: Math.round((min - doc.activeStartedMin) * 60),
          isFollowUp: doc.activeIsFollowUp,
        });
        if (doc.samples.length > 30) doc.samples.length = 30;
        doc.activeStartedMin = null;
      }
    }

    // 2. Admit arrivals at this minute and record honest initial P50/P80 shown on Registration/Triage
    while (arrivalCursor < pendingArrivals.length) {
      const arrivalMin = (pendingArrivals[arrivalCursor].createdAt.getTime() - startMs) / 60_000;
      if (arrivalMin > min) break;

      const p = pendingArrivals[arrivalCursor++];
      if (p.priorityLevel === 'P1') p1Count += 1;

      const doc = doctors[p.doctorIdx];
      // Bump counter update for non-P1 patients pushed backward when higher tier arrives
      const prevOrder = orderQueue(
        activeQueue.filter((q) => q.doctorIdx === doc.idx && q.state === 'TRIAGED'),
        nowMs,
      ).map((e) => e.visitId);
      activeQueue.push(p);
      const docQueue = orderQueue(
        activeQueue.filter((q) => q.doctorIdx === doc.idx && q.state === 'TRIAGED'),
        nowMs,
      );
      if (p.priorityLevel !== 'P1') {
        const nextOrder = docQueue.map((e) => e.visitId);
        for (let idx = 0; idx < prevOrder.length; idx++) {
          const vid = prevOrder[idx];
          if (nextOrder.indexOf(vid) > idx) {
            const victim = activeQueue.find((q) => q._id === vid);
            if (victim) victim.bumpCount += 1;
          }
        }
      }
      const posIdx = docQueue.findIndex((entry) => entry.visitId === p._id);
      const ahead = docQueue.slice(0, Math.max(0, posIdx)).map((entry) => ({
        isFollowUp: entry.visit.isFollowUp,
        priorityLevel: entry.priorityLevel,
      }));
      const activeElapsedSec = doc.activeStartedMin !== null ? (min - doc.activeStartedMin) * 60 : null;
      const eta = computeQueueEta({
        ahead,
        activeConsultElapsedSec: activeElapsedSec,
        activeConsultIsFollowUp: doc.activeIsFollowUp,
        doctorSamples: doc.samples,
        expectedP1PerHour: 0.6,
        patientPriorityLevel: p.priorityLevel,
        isPatientFollowUp: p.isFollowUp,
        nowMs,
      });
      p.initialP50 = eta.p50Minutes;
      p.initialP80 = eta.p80Minutes;
    }

    // 3. Rejoin stepped-out patients cleanly before calling next
    for (const q of activeQueue) {
      if (q.steppedOut.active && q.steppedOut.untilAt && q.steppedOut.untilAt.getTime() <= nowMs) {
        if (q.willReturn) {
          q.steppedOut.active = false;
          stepOutRecoveryCount += 1;
        }
      }
    }

    // 4. Free doctors call next ordered patient
    for (const doc of doctors) {
      if (doc.activeStartedMin !== null) continue;
      const docWaiting = orderQueue(
        activeQueue.filter((q) => q.doctorIdx === doc.idx && q.state === 'TRIAGED'),
        nowMs,
      );
      for (const entry of docWaiting) {
        const candidate = entry.visit;
        if (candidate.willStepOut && !candidate.steppedOut.active && candidate.steppedOut.deferralsUsed === 0) {
          // Patient temporarily absent at first call -> deferred 1 slot
          candidate.steppedOut = {
            active: true,
            deferralsUsed: 1,
            untilAt: new Date(nowMs + 8 * 60_000),
          };
          candidate.bumpCount += 1;
          continue;
        }
        if (candidate.steppedOut.active) {
          if (!candidate.willReturn && candidate.steppedOut.deferralsUsed >= 1) {
            candidate.state = 'NO_SHOW';
            noShowCount += 1;
            const idx = activeQueue.indexOf(candidate);
            if (idx >= 0) activeQueue.splice(idx, 1);
          }
          continue;
        }

        // Patient ready -> start consult
        const waitActual = min - (candidate.createdAt.getTime() - startMs) / 60_000;
        candidate.state = 'WITH_DOCTOR';
        candidate.actualCalledMin = Math.max(0, waitActual);
        const idx = activeQueue.indexOf(candidate);
        if (idx >= 0) activeQueue.splice(idx, 1);
        finishedPatients.push(candidate);

        doc.activeStartedMin = min;
        doc.busyUntilMin = min + candidate.serviceMin;
        doc.activeIsFollowUp = candidate.isFollowUp;
        break;
      }
    }

    if (arrivalCursor >= pendingArrivals.length && activeQueue.length === 0 && doctors.every((d) => d.activeStartedMin === null)) {
      break;
    }
  }

  const seenCount = finishedPatients.length;
  const withinP80Count = finishedPatients.filter((p) => (p.actualCalledMin ?? 0) <= p.initialP80).length;
  const waitPromiseAccuracyPct = seenCount > 0 ? Math.round((withinP80Count / seenCount) * 1000) / 10 : 0;
  const totalAbsError = finishedPatients.reduce(
    (sum, p) => sum + Math.abs((p.actualCalledMin ?? 0) - p.initialP50),
    0,
  );
  const meanAbsErrorMin = seenCount > 0 ? Math.round((totalAbsError / seenCount) * 10) / 10 : 0;
  const maxWaitMin = Math.round(
    finishedPatients.reduce((m, p) => Math.max(m, p.actualCalledMin ?? 0), 0) * 10,
  ) / 10;

  return {
    seed,
    totalArrivals,
    seenCount,
    withinP80Count,
    waitPromiseAccuracyPct,
    meanAbsErrorMin,
    maxWaitMin,
    p1Count,
    stepOutRecoveryCount,
    noShowCount,
    passed: waitPromiseAccuracyPct >= 80,
  };
}

const isCli =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isCli) {
  const report = runQueueSimulation();
  console.log('VaidyaVani Monte-Carlo OPD Queue Simulation (`pnpm sim:queue`):');
  console.log(JSON.stringify(report, null, 2));
  if (!report.passed) {
    console.error(`FAILED: Wait-promise accuracy ${report.waitPromiseAccuracyPct}% is below 80% target.`);
    process.exit(1);
  }
  console.log(`PASS: ${report.waitPromiseAccuracyPct}% of ${report.seenCount} patients called within shown P80.`);
}

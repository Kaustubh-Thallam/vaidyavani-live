import { describe, it, expect } from 'vitest';
import {
  orderQueue,
  scoreQueueVisit,
  computePositionDiffs,
  computeBoostPoints,
  computeDoctorDurationStats,
  computeQueueEta,
  roundTo5Minutes,
} from '../src/index.js';

describe('queuePolicy', () => {
  const nowMs = new Date('2026-12-07T10:00:00.000Z').getTime();

  it('always places P1 strictly ahead of P2..P5 regardless of age/aging', () => {
    const routineStaleElder = {
      _id: 'v1',
      state: 'TRIAGED',
      priorityLevel: 'P4',
      bumpCount: 5,
      createdAt: new Date(nowMs - 120 * 60_000),
      timestamps: { TRIAGED: new Date(nowMs - 120 * 60_000) },
      patientId: { age: 82, accessibilityFlags: { pregnancy: false, mobilityOrSensory: true } },
    };
    const criticalFresh = {
      _id: 'v2',
      state: 'TRIAGED',
      priorityLevel: 'P1',
      createdAt: new Date(nowMs - 60_000),
      timestamps: { TRIAGED: new Date(nowMs - 60_000) },
      patientId: { age: 30 },
    };

    const ordered = orderQueue([routineStaleElder, criticalFresh], nowMs);
    expect(ordered[0].visitId).toBe('v2');
    expect(ordered[0].priorityLevel).toBe('P1');
    expect(ordered[1].bumpProtected).toBe(true);
  });

  it('caps boost points at +60 even when multiple vulnerability criteria match', () => {
    const res = computeBoostPoints({
      age: 75,
      accessibilityFlags: { pregnancy: true, mobilityOrSensory: true, visionOrHearing: true },
    });
    expect(res.points).toBe(60);
    expect(res.reasons.length).toBeGreaterThanOrEqual(3);

    const single = computeBoostPoints({ age: 4 });
    expect(single.points).toBe(40);
    expect(single.reasons).toContain('Child (<=5y)');
  });

  it('prevents non-boosted P4 wait aging (+2/min cap +90) from leaping over fresh P3, while protecting bumped P4', () => {
    const staleP4 = {
      _id: 'p4_long',
      state: 'TRIAGED',
      priorityLevel: 'P4',
      createdAt: new Date(nowMs - 180 * 60_000),
      timestamps: { TRIAGED: new Date(nowMs - 180 * 60_000) },
      patientId: { age: 35 },
    };
    const freshP3 = {
      _id: 'p3_fresh',
      state: 'TRIAGED',
      priorityLevel: 'P3',
      createdAt: new Date(nowMs),
      timestamps: { TRIAGED: new Date(nowMs) },
      patientId: { age: 30 },
    };

    // Unboosted stale P4 max score = 200 + 90 = 290 < fresh P3 (300)
    const sP4 = scoreQueueVisit(staleP4, nowMs);
    const sP3 = scoreQueueVisit(freshP3, nowMs);
    expect(sP4.score).toBe(290);
    expect(sP3.score).toBe(300);

    // Once P4 hits bumpCount >= 3, bump protection (+150) elevates it cleanly
    const bumpedP4 = { ...staleP4, bumpCount: 3 };
    const ordered = orderQueue([freshP3, bumpedP4], nowMs);
    expect(ordered[0].visitId).toBe('p4_long');
  });

  it('keeps deterministic tie-break on arrival time and detects backward position shifts', () => {
    const a = { _id: 'a', state: 'TRIAGED', priorityLevel: 'P3', createdAt: new Date(nowMs - 10 * 60_000), timestamps: { TRIAGED: new Date(nowMs) } };
    const b = { _id: 'b', state: 'TRIAGED', priorityLevel: 'P3', createdAt: new Date(nowMs - 5 * 60_000), timestamps: { TRIAGED: new Date(nowMs) } };
    const ordered = orderQueue([b, a], nowMs);
    expect(ordered.map((x) => x.visitId)).toEqual(['a', 'b']);

    const diff = computePositionDiffs(['a', 'b'], ['p1', 'a', 'b']);
    expect(diff.movedBackIds).toEqual(['a', 'b']);
  });
});

describe('etaEngine', () => {
  it('uses low-confidence 8m new / 5m follow-up cold start defaults below 10 samples and rounds to 5m', () => {
    expect(roundTo5Minutes(13)).toBe(15);
    expect(roundTo5Minutes(12)).toBe(10);

    const low = computeDoctorDurationStats([{ durationSec: 420 }], false);
    expect(low.confidence).toBe('low');
    expect(low.medianSec).toBe(480);

    const idleEta = computeQueueEta({ ahead: [], doctorSamples: [] });
    expect(idleEta.p50Minutes).toBe(0);
    expect(idleEta.p80Minutes).toBe(5);
    expect(idleEta.confidence).toBe('low');
  });

  it('caps forgotten open-consult elapsed timer at 2.5x median so downstream ETAs never blow up', () => {
    const samples = Array.from({ length: 12 }, () => ({ durationSec: 480 })); // 8m median -> cap 20m
    const eta = computeQueueEta({
      ahead: [{ isFollowUp: false }, { isFollowUp: false }],
      activeConsultElapsedSec: 3 * 3600, // 3 hours forgotten
      doctorSamples: samples,
      doctorDelayMinutes: 0,
    });
    expect(eta.confidence).toBe('medium');
    expect(eta.p50Minutes).toBeLessThan(35);
    expect(eta.p80Minutes).toBeGreaterThanOrEqual(eta.p50Minutes + 5);
  });

  it('incorporates doctor runningLateMinutes delay directly into output bounds', () => {
    const base = computeQueueEta({ ahead: [{ isFollowUp: false }] });
    const delayed = computeQueueEta({ ahead: [{ isFollowUp: false }], doctorDelayMinutes: 20 });
    expect(delayed.p50Minutes).toBeGreaterThanOrEqual(base.p50Minutes + 15);
    expect(delayed.p80Minutes).toBeGreaterThanOrEqual(base.p80Minutes + 15);
  });
});

// ══════════════════════════════════════════════
// Phase 1 Truth & Foundations Test Suite:
// - P1-P5 priority scale, IST hospital date rollover, OP tokens, pediatric ageMonths format
// - Carryover (>24h) queue detection & current-state wait anchor
// - Pediatric ageMonths clinical safety checks & WebSocket display room PII sanitization
// - Upfront Reception fee estimate + V2 caregiver/consents/readingHelp + PII-free AuditLog
// - Priority confirm/adjust API + Display BILLING/NO_SHOW separation + Pre-consult Care Card
// - Pharmacist clinical formulary verify RBAC + Live vs Demo telemetry + timestamp refresh
// ══════════════════════════════════════════════
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import supertest from 'supertest';
import bcrypt from 'bcrypt';
import {
  CARRYOVER_THRESHOLD_MS,
  formatPatientAge,
  formatShortOpToken,
  getCurrentStateWaitMinutes,
  getHospitalDateKey,
  getPriorityRank,
  isCarryoverVisit,
  normalizePriorityLevel,
  toLegacyPriority,
} from '@vaidyavani/shared';
import app from '../src/app.js';
import { Hospital } from '../src/models/Hospital.js';
import { User } from '../src/models/User.js';
import { Patient } from '../src/models/Patient.js';
import { Visit } from '../src/models/Visit.js';
import { Consultation } from '../src/models/Consultation.js';
import { Drug } from '../src/models/Drug.js';
import { VoiceEvent } from '../src/models/VoiceEvent.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { checkPediatricDose, type DrugInfo } from '../src/rules/index.js';
import { buildSanitizedDisplayEvent, formatNameInitials } from '../src/sockets/index.js';

const request = supertest(app);

async function loginWithCsrf(email: string, password: string) {
  const loginRes = await request.post('/api/v1/auth/login').send({ email, password });
  const rawCookies = loginRes.headers['set-cookie'];
  const cStr = (Array.isArray(rawCookies) ? rawCookies : [rawCookies])
    .map((c: string) => c.split(';')[0])
    .join('; ');
  const csrfRes = await request.get('/api/v1/auth/csrf').set('Cookie', cStr);
  const csrfCookies = csrfRes.headers['set-cookie'];
  const cookie =
    cStr +
    '; ' +
    (Array.isArray(csrfCookies) ? csrfCookies : [csrfCookies])
      .map((c: string) => c.split(';')[0])
      .join('; ');
  return { cookie, csrf: csrfRes.body.csrfToken as string };
}

describe('Phase 1 Truth & Foundations', () => {
  let hospId: string;
  let adminCookie = '';
  let adminCsrf = '';
  let nurseCookie = '';
  let nurseCsrf = '';
  let docCookie = '';
  let docCsrf = '';
  let pharmCookie = '';
  let pharmCsrf = '';

  beforeAll(async () => {
    const base = process.env.MONGODB_URI || 'mongodb://localhost:27017/vaidyavani-test';
    const uri = base.replace(/\/[^/?]+(\?|$)/, '/vaidyavani-test-phase1$1');
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(uri);
    }
  });

  afterAll(async () => {
    if (mongoose.connection.db) {
      await mongoose.connection.db.dropDatabase();
    }
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    const db = mongoose.connection.db!;
    const cols = await db.listCollections().toArray();
    await Promise.all(cols.map((c) => db.collection(c.name).deleteMany({})));

    const hosp = await Hospital.create({
      name: 'VaidyaVani Phase1 Clinic',
      settings: {
        consultationFee: 300,
        languagesEnabled: ['en', 'hi', 'te'],
        currency: 'INR',
        timezone: 'Asia/Kolkata',
        displayToken: 'P1-TV-TOKEN',
        tariff: {
          consultationFee: 300,
          triageFee: 50,
          defaultLabFee: 150,
          followUpFreeDays: 7,
          taxRatePercent: 0,
        },
      },
    });
    hospId = hosp._id.toString();

    const hash = await bcrypt.hash('Demo@1234', 10);
    await User.insertMany([
      { name: 'Admin P1', email: 'admin@p1.test', passwordHash: hash, role: 'admin', hospitalId: hosp._id },
      { name: 'Nurse P1', email: 'nurse@p1.test', passwordHash: hash, role: 'nurse', hospitalId: hosp._id },
      { name: 'Dr. Kavitha Rao', email: 'doc@p1.test', passwordHash: hash, role: 'doctor', roomNumber: 'Cabin 2', department: 'Pediatrics', hospitalId: hosp._id },
      { name: 'Anitha Pharm', email: 'pharm@p1.test', passwordHash: hash, role: 'pharmacist', hospitalId: hosp._id },
    ]);

    ({ cookie: adminCookie, csrf: adminCsrf } = await loginWithCsrf('admin@p1.test', 'Demo@1234'));
    ({ cookie: nurseCookie, csrf: nurseCsrf } = await loginWithCsrf('nurse@p1.test', 'Demo@1234'));
    ({ cookie: docCookie, csrf: docCsrf } = await loginWithCsrf('doc@p1.test', 'Demo@1234'));
    ({ cookie: pharmCookie, csrf: pharmCsrf } = await loginWithCsrf('pharm@p1.test', 'Demo@1234'));
  });

  it('1. Shared utilities: P1-P5 mapping, IST date key boundary, OP tokens, ageMonths formatting, carryover >24h', () => {
    expect(normalizePriorityLevel('CRITICAL')).toBe('P1');
    expect(normalizePriorityLevel('URGENT')).toBe('P2');
    expect(normalizePriorityLevel('ROUTINE')).toBe('P3');
    expect(toLegacyPriority('P1')).toBe('CRITICAL');
    expect(toLegacyPriority('P2')).toBe('URGENT');
    expect(toLegacyPriority('P5')).toBe('ROUTINE');
    expect(getPriorityRank('P1')).toBeGreaterThan(getPriorityRank('P2'));
    expect(getPriorityRank('P2')).toBeGreaterThan(getPriorityRank('P3'));

    // 19:00 UTC on Dec 7 is 00:30 IST on Dec 8
    const rolloverInstant = new Date('2026-12-07T19:00:00.000Z');
    expect(getHospitalDateKey(rolloverInstant, 'UTC')).toBe('20261207');
    expect(getHospitalDateKey(rolloverInstant, 'Asia/Kolkata')).toBe('20261208');

    expect(formatShortOpToken(12)).toBe('OP 12');
    expect(formatShortOpToken(undefined, '20261208-007')).toBe('OP 7');

    expect(formatPatientAge(0, 6)).toBe('6m');
    expect(formatPatientAge(1, 6)).toBe('1y 6m');
    expect(formatPatientAge(45)).toBe('45y');

    const nowMs = Date.now();
    const recentStateVisit = {
      state: 'WITH_DOCTOR',
      createdAt: new Date(nowMs - CARRYOVER_THRESHOLD_MS - 10 * 60_000).toISOString(),
      timestamps: {
        WITH_DOCTOR: new Date(nowMs - 8 * 60_000).toISOString(),
      },
    };
    expect(isCarryoverVisit(recentStateVisit, nowMs)).toBe(false);
    expect(getCurrentStateWaitMinutes(recentStateVisit, nowMs)).toBe(8);

    const staleVisit = {
      state: 'TRIAGED',
      timestamps: { TRIAGED: new Date(nowMs - CARRYOVER_THRESHOLD_MS - 60_000).toISOString() },
    };
    expect(isCarryoverVisit(staleVisit, nowMs)).toBe(true);
  });

  it('2. Pediatric ageMonths clinical safety checks & WebSocket non-PII display sanitization', () => {
    const cipro: DrugInfo = {
      code: 'CIPRO500',
      name: 'Ciprofloxacin 500mg',
      minAgeYears: 12,
      allergyClasses: [],
      interactions: [],
      stock: 50,
      reorderLevel: 10,
      clinicalStatus: 'verified',
    };
    const para: DrugInfo = {
      code: 'PARA500',
      name: 'Paracetamol 500mg',
      maxSingleMgPerKg: 15,
      allergyClasses: [],
      interactions: [],
      stock: 50,
      reorderLevel: 10,
      clinicalStatus: 'verified',
    };

    const flagsAge = checkPediatricDose(
      { ageYears: 1, ageMonths: 6, weightKg: 10 },
      { drugCode: 'CIPRO500', name: 'Ciprofloxacin 500mg', doseMg: 250, frequency: 'BD', days: 3 },
      cipro,
    );
    expect(flagsAge.some((f) => f.severity === 'BLOCK' && f.rule === 'pediatric_min_age' && f.message.includes('1y 6m'))).toBe(true);

    const flagsInfantWeight = checkPediatricDose(
      { ageYears: 0, ageMonths: 6, weightKg: 7 },
      { drugCode: 'PARA500', name: 'Paracetamol 500mg', doseMg: 200, frequency: 'TDS', days: 3 },
      para,
    );
    expect(flagsInfantWeight.some((f) => f.severity === 'BLOCK' && f.rule === 'pediatric_mg_per_kg_single' && f.message.includes('200mg'))).toBe(true);

    expect(formatNameInitials('Sita Devi')).toBe('S. D.');
    const sanitized = buildSanitizedDisplayEvent({
      visitId: 'v123',
      patientId: 'p123',
      patientName: 'Sita Devi',
      fromState: 'TRIAGED',
      toState: 'WITH_DOCTOR',
      priority: 'URGENT',
      priorityLevel: 'P2',
      opNumber: 4,
      shortToken: 'OP 4',
      roomNumber: 'Cabin 2',
      hospitalId: hospId,
      timestamp: new Date().toISOString(),
    });
    expect((sanitized as any).patientName).toBeUndefined();
    expect(sanitized.initial).toBe('S. D.');
    expect(sanitized.shortToken).toBe('OP 4');
    expect(sanitized.roomNumber).toBe('Cabin 2');
    expect(sanitized.priorityLevel).toBe('P2');
  });

  it('3. Reception fee estimate, V2 caregiver/consents/readingHelp, OP token, and PII-free AuditLog', async () => {
    const estNew = await request.get('/api/v1/patients/fee-estimate').set('Cookie', adminCookie);
    expect(estNew.status).toBe(200);
    expect(estNew.body.consultationFee).toBe(300);
    expect(estNew.body.triageFee).toBe(50);
    expect(estNew.body.estimatedTotal).toBe(350);
    expect(estNew.body.followUpWaived).toBe(false);

    const reg = await request
      .post('/api/v1/patients')
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', adminCsrf)
      .send({
        name: 'Baby Aarav Reddy',
        age: 0,
        ageMonths: 6,
        birthYear: 2026,
        sex: 'male',
        phone: '+919848022200',
        preferredLanguage: 'te',
        readingHelp: 'yes',
        caregiver: { name: 'Kavya Reddy', phone: '+919848022201', relationship: 'Mother' },
        consents: {
          clinical: { givenAt: new Date().toISOString(), method: 'digital', version: '2.0' },
          notifications: { granted: true, channel: 'sms', method: 'digital', version: '2.0' },
          caregiverSharing: { granted: true, method: 'digital', version: '2.0' },
        },
        accessibilityFlags: { mobilityOrSensory: true },
        complaint: 'Fever and irritable cry',
      });
    expect(reg.status).toBe(201);
    expect(reg.body.visit.opNumber).toBe(1);
    expect(reg.body.visit.shortToken).toBe('OP 1');
    expect(reg.body.visit.priorityLevel).toBe('P3');
    expect(reg.body.patient.ageMonths).toBe(6);
    expect(reg.body.patient.readingHelp).toBe('yes');
    expect(reg.body.patient.caregiver.name).toBe('Kavya Reddy');

    // AuditLog must store initials + token/uhid without raw patient full name
    const audit = await AuditLog.findOne({ entityType: 'Patient', entityId: reg.body.patient._id }).lean();
    expect(audit?.after?.name).toBeUndefined();
    expect(audit?.after?.initials).toBe('B. A. R.');
    expect(audit?.after?.shortToken).toBe('OP 1');

    // Once the visit is COMPLETED within followUpFreeDays, next returning fee estimate waives consultation fee
    await Visit.updateOne({ _id: reg.body.visit._id }, { $set: { state: 'COMPLETED' } });
    const estReturn = await request
      .get(`/api/v1/patients/fee-estimate?patientId=${reg.body.patient._id}`)
      .set('Cookie', adminCookie);
    expect(estReturn.status).toBe(200);
    expect(estReturn.body.followUpWaived).toBe(true);
    expect(estReturn.body.consultationFee).toBe(0);
    expect(estReturn.body.estimatedTotal).toBe(50);
  });

  it('4. Priority P1-P5 confirm/override with audit, Display BILLING exclusion, and honest pre-consult Care Card', async () => {
    const reg = await request
      .post('/api/v1/patients')
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', adminCsrf)
      .send({ name: 'Lakshmi Devi', age: 58, sex: 'female', complaint: 'Chest tightness' });
    const visitId = reg.body.visit._id as string;

    // Public Care Card BEFORE consultation should NOT claim "Attending Doctor"
    const linkRes = await request
      .post(`/api/v1/visits/${visitId}/care-card-link`)
      .set('Cookie', docCookie)
      .set('X-CSRF-Token', docCsrf)
      .send({});
    const ccRes = await request.get(`/api/v1/care-card?token=${linkRes.body.token}`);
    expect(ccRes.status).toBe(200);
    expect(ccRes.body.visit.consultationApproved).toBe(false);
    expect(ccRes.body.visit.doctorName).toBeNull();
    expect(ccRes.body.visit.shortToken).toBe('OP 1');

    // Reject missing/short reason for priority override
    const badPrio = await request
      .post(`/api/v1/visits/${visitId}/priority`)
      .set('Cookie', nurseCookie)
      .set('X-CSRF-Token', nurseCsrf)
      .send({ priority: 'P2', reason: 'ok' });
    expect(badPrio.status).toBe(400);

    // Confirm P2 Emergency with reason
    const goodPrio = await request
      .post(`/api/v1/visits/${visitId}/priority`)
      .set('Cookie', nurseCookie)
      .set('X-CSRF-Token', nurseCsrf)
      .send({ priority: 'P2', reason: 'Triage chest symptom red-flag' });
    expect(goodPrio.status).toBe(200);
    expect(goodPrio.body.priorityLevel).toBe('P2');
    expect(goodPrio.body.priority).toBe('URGENT');

    // Create a second patient already in BILLING and a third in NO_SHOW, plus move OP 1 to WITH_DOCTOR (claims Cabin 2)
    await request
      .post(`/api/v1/visits/${visitId}/transition`)
      .set('Cookie', nurseCookie)
      .set('X-CSRF-Token', nurseCsrf)
      .send({ targetState: 'TRIAGED', version: goodPrio.body.version });
    const docVisit = await Visit.findById(visitId).lean();
    await request
      .post(`/api/v1/visits/${visitId}/transition`)
      .set('Cookie', docCookie)
      .set('X-CSRF-Token', docCsrf)
      .send({ targetState: 'WITH_DOCTOR', version: docVisit!.version });

    const billingP = await Patient.create({ token: '20261208-002', name: 'Billing Patient', age: 40, sex: 'male', hospitalId: hospId });
    await Visit.create({ patientId: billingP._id, hospitalId: hospId, dailyToken: '20261208-002', opNumber: 2, shortToken: 'OP 2', state: 'BILLING', priority: 'ROUTINE', priorityLevel: 'P4' });
    const noshowP = await Patient.create({ token: '20261208-003', name: 'NoShow Patient', age: 30, sex: 'male', hospitalId: hospId });
    await Visit.create({ patientId: noshowP._id, hospitalId: hospId, dailyToken: '20261208-003', opNumber: 3, shortToken: 'OP 3', state: 'NO_SHOW', priority: 'ROUTINE', priorityLevel: 'P4' });

    const tvRes = await request.get('/api/v1/visits/display-queue?token=P1-TV-TOKEN');
    expect(tvRes.status).toBe(200);
    expect(tvRes.body.nowServing.length).toBe(1);
    expect(tvRes.body.nowServing[0].shortToken).toBe('OP 1');
    expect(tvRes.body.nowServing[0].roomNumber).toBe('Cabin 2');
    expect(tvRes.body.nowServing[0].priorityLevel).toBe('P2');
    // BILLING and NO_SHOW must never appear in Now Serving / Doctor Waiting display
    const allDisplayTokens = [...tvRes.body.nowServing, ...tvRes.body.waiting].map((x: any) => x.shortToken);
    expect(allDisplayTokens).not.toContain('OP 2');
    expect(allDisplayTokens).not.toContain('OP 3');
  });

  it('5. Pharmacist clinical formulary verify RBAC, Live vs Demo insights split, and Refresh Demo Timestamps', async () => {
    const drug = await Drug.create({
      hospitalId: hospId,
      code: 'PARA500',
      name: 'Paracetamol 500mg',
      stock: 100,
      reorderLevel: 10,
      unitPrice: 2,
      clinicalStatus: 'demo_unverified',
    });

    // Doctor cannot verify formulary on clinical endpoint
    const docAttempt = await request
      .patch(`/api/v1/clinical/drugs/${drug._id}/review`)
      .set('Cookie', docCookie)
      .set('X-CSRF-Token', docCsrf)
      .send({ clinicalStatus: 'verified' });
    expect(docAttempt.status).toBe(403);

    // Pharmacist CAN verify on /clinical/drugs/:id/review, while staying blocked (403) on /admin/*
    const pharmVerify = await request
      .patch(`/api/v1/clinical/drugs/${drug._id}/review`)
      .set('Cookie', pharmCookie)
      .set('X-CSRF-Token', pharmCsrf)
      .send({ clinicalStatus: 'verified', formularySource: 'Hospital P&T Verification' });
    expect(pharmVerify.status).toBe(200);
    expect(pharmVerify.body.clinicalStatus).toBe('verified');

    const pharmAdminDeny = await request
      .patch(`/api/v1/admin/drugs/${drug._id}/review`)
      .set('Cookie', pharmCookie)
      .set('X-CSRF-Token', pharmCsrf)
      .send({ clinicalStatus: 'verified' });
    expect(pharmAdminDeny.status).toBe(403);

    // Telemetry Live vs All split
    const p = await Patient.create({ token: '20261208-010', name: 'Seed Carryover', age: 50, sex: 'male', hospitalId: hospId });
    const oldMs = Date.now() - 195 * 3600_000;
    const oldVisit = await Visit.create({
      patientId: p._id,
      hospitalId: hospId,
      dailyToken: '20261208-010',
      opNumber: 10,
      shortToken: 'OP 10',
      state: 'TRIAGED',
      priority: 'ROUTINE',
      priorityLevel: 'P4',
      isDemoSeed: true,
      timestamps: { REGISTERED: new Date(oldMs - 120_000), TRIAGED: new Date(oldMs) },
      createdAt: new Date(oldMs - 120_000),
    });

    const userDoc = await User.findOne({ email: 'nurse@p1.test' }).lean();
    await VoiceEvent.create([
      {
        visitId: oldVisit._id,
        desk: 'reception',
        transcript: 'seed demo sample',
        language: 'en',
        extractedJson: { name: 'Seed' },
        confidenceByField: { name: 0.9 },
        editedFields: [],
        latencyMs: 10,
        provider: 'wispr-flow',
        inputSource: 'wispr_flow',
        fieldsFilledCount: 5,
        estimatedTapsSaved: 80,
        isDemoSeed: true,
        userId: userDoc!._id,
        hospitalId: hospId,
      },
      {
        visitId: oldVisit._id,
        desk: 'reception',
        transcript: 'live clinic event',
        language: 'en',
        extractedJson: { name: 'Live' },
        confidenceByField: { name: 0.9 },
        editedFields: [],
        latencyMs: 12,
        provider: 'wispr-flow',
        inputSource: 'wispr_flow',
        fieldsFilledCount: 4,
        estimatedTapsSaved: 8,
        isDemoSeed: false,
        userId: userDoc!._id,
        hospitalId: hospId,
      },
    ]);

    const liveIns = await request.get('/api/v1/admin/insights').set('Cookie', adminCookie);
    expect(liveIns.status).toBe(200);
    expect(liveIns.body.telemetryMode).toBe('live');
    expect(liveIns.body.voiceVsTyped.totalTapsSaved).toBe(8);
    expect(liveIns.body.demoSeedCounts.voiceEvents).toBe(1);
    expect(liveIns.body.demoSeedCounts.visits).toBe(1);
    expect(liveIns.body.summary.carryoverActiveVisits).toBe(0);
    expect(liveIns.body.stockHealth.verifiedPct).toBe(100);

    const allIns = await request.get('/api/v1/admin/insights?telemetry=all').set('Cookie', adminCookie);
    expect(allIns.status).toBe(200);
    expect(allIns.body.telemetryMode).toBe('all');
    expect(allIns.body.summary.carryoverActiveVisits).toBe(1);
    expect(allIns.body.voiceVsTyped.totalTapsSaved).toBe(88);

    // Refresh demo timestamps eliminates carryover >24h active timers
    const refreshRes = await request
      .post('/api/v1/admin/refresh-demo-timestamps')
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', adminCsrf)
      .send({});
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.updatedVisits).toBe(1);

    const refreshedQueue = await request.get('/api/v1/visits/queue/TRIAGED').set('Cookie', adminCookie);
    expect(refreshedQueue.status).toBe(200);
    expect(refreshedQueue.body[0].isCarryover).toBe(false);
    expect(refreshedQueue.body[0].waitMinutes).toBeLessThan(60);

    // Consultation Care Card warning when unverified drug present
    const docConsult = await Consultation.create({
      visitId: oldVisit._id,
      complaint: 'Fever',
      diagnosis: 'Viral Fever',
      medications: [{ drugCode: 'PARA500', name: 'Paracetamol 500mg', doseMg: 500, frequency: 'BD', days: 3 }],
      labOrders: [],
      approvedAt: new Date(),
    });
    expect(docConsult).toBeTruthy();
    await Drug.updateOne({ _id: drug._id }, { $set: { clinicalStatus: 'demo_unverified' } });
    const linkRes = await request
      .post(`/api/v1/visits/${oldVisit._id}/care-card-link`)
      .set('Cookie', docCookie)
      .set('X-CSRF-Token', docCsrf)
      .send({});
    const ccUnverified = await request.get(`/api/v1/care-card?token=${linkRes.body.token}`);
    expect(ccUnverified.status).toBe(200);
    expect(ccUnverified.body.visit.hasUnverifiedFormulary).toBe(true);
    expect(ccUnverified.body.visit.consultationApproved).toBe(true);
  });
});

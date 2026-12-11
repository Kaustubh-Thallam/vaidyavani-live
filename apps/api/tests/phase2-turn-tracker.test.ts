// ══════════════════════════════════════════════
// Phase 2 Turn Tracker & Queue Orchestration Test Suite:
// - Monte-Carlo queue simulation >= 80% wait-promise accuracy invariant
// - Public zero-PII Turn Tracker (/api/v1/tracker/:code), step-out/rejoin, deferral limit & 410 expiry
// - Doctor Call-Next fairness bumpCount + Absent (NO_SHOW) + Requeue + Delay ETA shift + Snapshot settlement
// - Attendant Floor Marshal RBAC + Reassign cabin + Outbox delivery badge
// - NotificationOutbox idempotencyKey dedupe + consent STOP opt-out + vendor payload inspection
// - Multi-tenant per-hospital followup-scheduler isolation (D14)
// - Signed Inbound SMS (TRACK / 1 / STOP), Missed-Call IVR readout & Admin Chaos Day trigger
// ══════════════════════════════════════════════
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import supertest from 'supertest';
import bcrypt from 'bcrypt';
import app from '../src/app.js';
import { Hospital } from '../src/models/Hospital.js';
import { User } from '../src/models/User.js';
import { Patient } from '../src/models/Patient.js';
import { Visit } from '../src/models/Visit.js';
import { Consultation } from '../src/models/Consultation.js';
import { NotificationOutbox } from '../src/models/NotificationOutbox.js';
import { EtaSnapshot } from '../src/models/EtaSnapshot.js';
import { runQueueSimulation } from '../src/scripts/sim-queue.js';
import { enqueueTurnNotification, processOutboxBatch } from '../src/services/notification-orchestrator.js';
import { runFollowUpReminders } from '../src/services/followup-scheduler.js';
import { env } from '../src/config/env.js';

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

describe('Phase 2 Turn Tracker, Queue Policy & Outbox', () => {
  let hospId: string;
  let doctorId: string;
  let doctor2Id: string;
  let adminCookie = '';
  let adminCsrf = '';
  let nurseCookie = '';
  let nurseCsrf = '';
  let docCookie = '';
  let docCsrf = '';
  let attendantCookie = '';
  let attendantCsrf = '';

  beforeAll(async () => {
    const base = process.env.MONGODB_URI || 'mongodb://localhost:27017/vaidyavani-test';
    const uri = base.replace(/\/[^/?]+(\?|$)/, '/vaidyavani-test-phase2$1');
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
      name: 'VaidyaVani Phase2 Clinic',
      phone: '+91-40-5555-1234',
      settings: {
        consultationFee: 300,
        languagesEnabled: ['en', 'hi', 'te'],
        currency: 'INR',
        timezone: 'Asia/Kolkata',
        displayToken: 'P2-TV-TOKEN',
        tariff: { consultationFee: 300, triageFee: 50, defaultLabFee: 150, followUpFreeDays: 7, taxRatePercent: 0 },
      },
    });
    hospId = hosp._id.toString();

    const hash = await bcrypt.hash('TestPass123!', 10);
    const [, , doc1, doc2] = await User.insertMany([
      { name: 'Admin P2', email: 'admin@p2.test', passwordHash: hash, role: 'admin', hospitalId: hosp._id },
      { name: 'Nurse P2', email: 'nurse@p2.test', passwordHash: hash, role: 'nurse', hospitalId: hosp._id },
      { name: 'Dr. Kavita P2', email: 'doc@p2.test', passwordHash: hash, role: 'doctor', roomNumber: 'Cabin 1', department: 'OPD', hospitalId: hosp._id },
      { name: 'Dr. Anand P2', email: 'doc2@p2.test', passwordHash: hash, role: 'doctor', roomNumber: 'Cabin 2', department: 'Pediatrics', hospitalId: hosp._id },
      { name: 'Marshal Ravi', email: 'attendant@p2.test', passwordHash: hash, role: 'attendant', hospitalId: hosp._id },
    ]);
    doctorId = doc1._id.toString();
    doctor2Id = doc2._id.toString();

    ({ cookie: adminCookie, csrf: adminCsrf } = await loginWithCsrf('admin@p2.test', 'TestPass123!'));
    ({ cookie: nurseCookie, csrf: nurseCsrf } = await loginWithCsrf('nurse@p2.test', 'TestPass123!'));
    ({ cookie: docCookie, csrf: docCsrf } = await loginWithCsrf('doc@p2.test', 'TestPass123!'));
    ({ cookie: attendantCookie, csrf: attendantCsrf } = await loginWithCsrf('attendant@p2.test', 'TestPass123!'));
  });

  it('1. Monte-Carlo OPD simulation proves >= 80% Wait-Promise accuracy (p80)', () => {
    const sim = runQueueSimulation();
    expect(sim.seenCount).toBeGreaterThan(80);
    expect(sim.waitPromiseAccuracyPct).toBeGreaterThanOrEqual(80);
    expect(sim.passed).toBe(true);
    expect(sim.p1Count).toBeGreaterThanOrEqual(1);
    expect(sim.stepOutRecoveryCount).toBeGreaterThanOrEqual(1);
  });

  it('2. Issues trackerCode on registration, serves zero-PII /tracker/:code, enforces step-out deferrals & 410 expiry', async () => {
    const reg = await request
      .post('/api/v1/patients')
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', adminCsrf)
      .send({
        name: 'Ramesh Sensitive FullName',
        age: 72,
        sex: 'male',
        phone: '+919876500001',
        preferredLanguage: 'hi',
        allergies: ['penicillin'],
        complaint: 'Persistent knee ache',
        consents: {
          clinical: { givenAt: new Date().toISOString(), method: 'digital', version: '2.0' },
          notifications: { granted: true, givenAt: new Date().toISOString(), method: 'digital', version: '2.0' },
        },
      });

    expect(reg.status).toBe(201);
    const code = reg.body.trackerCode as string;
    const visitId = reg.body.visit._id as string;
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{8}$/);
    expect(reg.body.trackerUrl).toContain(`/t/${code}`);

    // Public unauthenticated fetch returns strictly zero PII
    const trkRes = await request.get(`/api/v1/tracker/${code.toLowerCase()}`);
    expect(trkRes.status).toBe(200);
    expect(trkRes.body.trackerCode).toBe(code);
    expect(trkRes.body.hospitalPhone).toBe('+91-40-5555-1234');
    expect(JSON.stringify(trkRes.body)).not.toContain('Ramesh Sensitive FullName');
    expect(JSON.stringify(trkRes.body)).not.toContain('penicillin');
    expect(JSON.stringify(trkRes.body)).not.toContain('Persistent knee ache');
    expect(trkRes.body.p50Minutes).toBeGreaterThanOrEqual(0);
    expect(trkRes.body.p80Minutes).toBeGreaterThanOrEqual(trkRes.body.p50Minutes);

    // Inline Outbox dispatch created & sent notification with vendor payload
    const outboxRows = await NotificationOutbox.find({ visitId }).lean();
    expect(outboxRows.length).toBeGreaterThanOrEqual(1);
    expect(outboxRows[0].status).toBe('sent');
    expect(outboxRows[0].vendorPayload).toBeTruthy();

    // Standalone worker batch processes queued pending retry items cleanly
    await NotificationOutbox.create({
      hospitalId: hospId,
      visitId,
      idempotencyKey: `${visitId}:WORKER_BATCH_TEST`,
      eventType: 'HEADS_UP',
      channel: 'sms',
      recipientPhone: '+919876500001',
      language: 'hi',
      message: 'Worker batch test',
      status: 'pending',
      attempts: 0,
      maxAttempts: 3,
      nextAttemptAt: new Date(Date.now() - 1000),
    });
    const batch = await processOutboxBatch(10);
    expect(batch.processed).toBe(1);
    expect(batch.sent).toBe(1);

    // Duplicate idempotencyKey must be ignored silently without error or duplicate row
    const dup = await enqueueTurnNotification({
      hospitalId: hospId,
      visitId,
      patientId: reg.body.patient._id,
      idempotencyKey: outboxRows[0].idempotencyKey,
      eventType: 'REGISTERED',
      consentGranted: true,
      recipientPhone: '+919876500001',
      language: 'hi',
      message: 'Duplicate check',
    });
    expect(dup?._id?.toString()).toBe(outboxRows[0]._id.toString());

    // Step-out deferral #1 -> rejoin -> step-out #2 -> rejoin -> #3 rejected (max 2)
    const s1 = await request.post(`/api/v1/tracker/${code}/step-out`).send({ minutes: 20 });
    expect(s1.status).toBe(200);
    expect(s1.body.steppedOut.active).toBe(true);
    expect(s1.body.steppedOut.deferralsUsed).toBe(1);

    const r1 = await request.post(`/api/v1/tracker/${code}/rejoin`).send({});
    expect(r1.status).toBe(200);
    expect(r1.body.steppedOut.active).toBe(false);

    const s2 = await request.post(`/api/v1/tracker/${code}/step-out`).send({ minutes: 15 });
    expect(s2.status).toBe(200);
    expect(s2.body.steppedOut.deferralsUsed).toBe(2);

    await request.post(`/api/v1/tracker/${code}/rejoin`).send({});
    const s3 = await request.post(`/api/v1/tracker/${code}/step-out`).send({ minutes: 15 });
    expect(s3.status).toBe(400);
    expect(s3.body.error.code).toBe('DEFERRAL_LIMIT_REACHED');

    // Past-completed visit from >24h ago returns 410 GONE
    const yesterday = new Date(Date.now() - 26 * 3600_000);
    await Visit.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(visitId) },
      { $set: { state: 'COMPLETED', createdAt: yesterday, 'timestamps.COMPLETED': yesterday } },
    );
    const expired = await request.get(`/api/v1/tracker/${code}`);
    expect(expired.status).toBe(410);
  });

  it('3. Orders queue with P1 head-of-line & boosts, tracks bumpCount, shifts ETA on doctor delay & settles EtaSnapshot', async () => {
    const makeTriagedVisit = async (name: string, age: number, systolic: number, spo2: number, override?: { level: string; reason: string }) => {
      const reg = await request
        .post('/api/v1/patients')
        .set('Cookie', adminCookie)
        .set('X-CSRF-Token', adminCsrf)
        .send({ name, age, sex: 'male', phone: '+919800000011', allergies: [] });
      const visitId = reg.body.visit._id as string;
      const tri = await request
        .post('/api/v1/clinical/vitals')
        .set('Cookie', nurseCookie)
        .set('X-CSRF-Token', nurseCsrf)
        .send({
          visitId,
          systolic,
          diastolic: 80,
          pulse: 80,
          spo2,
          temperatureF: 98.6,
          weightKg: 65,
          ...(override ? { priorityLevel: override.level, priorityConfirmReason: override.reason } : {}),
        });
      expect(tri.status).toBe(201);
      return visitId;
    };

    const routineEarlyId = await makeTriagedVisit('Routine Early', 35, 118, 99);
    const p1LateId = await makeTriagedVisit('Critical Late', 55, 118, 86); // SpO2 86 -> auto P1 CRITICAL

    const qRes = await request.get('/api/v1/visits/queue/TRIAGED').set('Cookie', docCookie);
    expect(qRes.status).toBe(200);
    expect(qRes.body[0]._id).toBe(p1LateId);
    expect(qRes.body[0].priorityLevel).toBe('P1');

    // Doctor triggers Call-Next -> must pick P1 ahead of Routine Early and increment Routine Early bumpCount
    const callRes = await request
      .post('/api/v1/visits/call-next')
      .set('Cookie', docCookie)
      .set('X-CSRF-Token', docCsrf)
      .send({});
    expect(callRes.status).toBe(200);
    expect(callRes.body.empty).toBe(false);
    expect(callRes.body.visit._id).toBe(p1LateId);

    const earlyAfter = await Visit.findById(routineEarlyId).lean();
    expect(earlyAfter?.bumpCount).toBe(1);

    // P1 EtaSnapshot settled upon being called
    const settled = await EtaSnapshot.find({ visitId: p1LateId, actualCalledAt: { $exists: true } }).lean();
    expect(settled.length).toBeGreaterThanOrEqual(1);

    // Insights reports "Needs more data" honestly below n=30 settled samples
    const insRes = await request.get('/api/v1/admin/insights').set('Cookie', adminCookie);
    expect(insRes.status).toBe(200);
    expect(insRes.body.waitPromiseAccuracy.sampleSize).toBeLessThan(30);
    expect(insRes.body.waitPromiseAccuracy.withinP80Pct).toBeNull();

    // Doctor reports +15m running late -> routine patient etaCache increases & display queue includes banner
    const beforeEta = earlyAfter?.etaCache?.p50Minutes ?? 0;
    const delayRes = await request
      .post('/api/v1/visits/doctor-delay')
      .set('Cookie', docCookie)
      .set('X-CSRF-Token', docCsrf)
      .send({ delayMinutes: 15, reason: 'Managing acute hypoxemia case' });
    expect(delayRes.status).toBe(200);
    expect(delayRes.body.delayMinutes).toBe(15);

    const earlyAfterDelay = await Visit.findById(routineEarlyId).lean();
    expect((earlyAfterDelay?.etaCache?.p50Minutes ?? 0)).toBeGreaterThanOrEqual(beforeEta + 10);

    const tvRes = await request.get('/api/v1/visits/display-queue?token=P2-TV-TOKEN');
    expect(tvRes.status).toBe(200);
    expect(tvRes.body.emergencyActive).toBe(true);
    expect(tvRes.body.runningLateBanners.length).toBeGreaterThanOrEqual(1);
    expect(tvRes.body.runningLateBanners[0].delayMinutes).toBe(15);
  });

  it('4. Attendant RBAC on marshal vs doctor/admin, absent NO_SHOW + requeue + reassign cabin, signed SMS/IVR webhooks & Chaos Day', async () => {
    // Attendant cannot access /doctor or /admin endpoints
    const denyAdmin = await request.get('/api/v1/admin/outbox').set('Cookie', attendantCookie);
    expect(denyAdmin.status).toBe(403);

    const reg = await request
      .post('/api/v1/patients')
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', adminCsrf)
      .send({
        name: 'Marshal Target',
        age: 29,
        sex: 'female',
        phone: '+919911223344',
        preferredLanguage: 'te',
        consents: {
          clinical: { givenAt: new Date().toISOString(), method: 'digital', version: '2.0' },
          notifications: { granted: true, givenAt: new Date().toISOString(), method: 'digital', version: '2.0' },
        },
      });
    const visitId = reg.body.visit._id as string;
    const trackerCode = reg.body.trackerCode as string;

    // Triage into queue
    await request
      .post('/api/v1/clinical/vitals')
      .set('Cookie', nurseCookie)
      .set('X-CSRF-Token', nurseCsrf)
      .send({ visitId, systolic: 118, diastolic: 76, pulse: 74, spo2: 99, temperatureF: 98.4, weightKg: 55 });

    // Attendant can view Marshal board, reassign cabin, mark absent (NO_SHOW), and requeue
    const board = await request.get('/api/v1/visits/marshal').set('Cookie', attendantCookie);
    expect(board.status).toBe(200);
    expect(board.body.waitingQueue.some((v: any) => v._id === visitId)).toBe(true);

    const reassign = await request
      .post(`/api/v1/visits/${visitId}/reassign`)
      .set('Cookie', attendantCookie)
      .set('X-CSRF-Token', attendantCsrf)
      .send({ doctorId: doctor2Id, reason: 'Load balance Cabin 2' });
    expect(reassign.status).toBe(200);

    const absent = await request
      .post(`/api/v1/visits/${visitId}/absent`)
      .set('Cookie', attendantCookie)
      .set('X-CSRF-Token', attendantCsrf)
      .send({});
    expect(absent.status).toBe(200);
    expect(absent.body.visit.state).toBe('NO_SHOW');

    const requeue = await request
      .post(`/api/v1/visits/${visitId}/requeue`)
      .set('Cookie', attendantCookie)
      .set('X-CSRF-Token', attendantCsrf)
      .send({});
    expect(requeue.status).toBe(200);
    expect(requeue.body.visit.state).toBe('TRIAGED');

    // Signed Inbound SMS: TRACK <CODE> then STOP opt-out
    const secret = env.MESSAGING_WEBHOOK_SECRET || env.PAYMENT_WEBHOOK_SECRET;
    const trackBody = JSON.stringify({ from: '+919911223344', text: `TRACK ${trackerCode}`, hospitalId: hospId });
    const trackSig = crypto.createHmac('sha256', secret).update(trackBody).digest('hex');
    const trackWebhook = await request
      .post('/api/v1/webhooks/messaging-inbound')
      .set('x-messaging-signature', trackSig)
      .set('Content-Type', 'application/json')
      .send(trackBody);
    expect(trackWebhook.status).toBe(200);
    expect(trackWebhook.body.action).toBe('TRACK');
    expect(trackWebhook.body.matched).toBe(true);

    // Missed-call IVR in Telugu ('te') via Admin simulator
    const ivrSim = await request
      .post('/api/v1/admin/simulate-inbound')
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', adminCsrf)
      .send({ mode: 'ivr', from: '+919911223344', language: 'te' });
    expect(ivrSim.status).toBe(200);
    expect(ivrSim.body.matched).toBe(true);
    expect(ivrSim.body.speechScript).toContain('నమస్కారం');

    // STOP opt-out revokes patient notification consent cleanly
    const stopBody = JSON.stringify({ from: '+919911223344', text: 'STOP', hospitalId: hospId });
    const stopSig = crypto.createHmac('sha256', secret).update(stopBody).digest('hex');
    const stopWebhook = await request
      .post('/api/v1/webhooks/messaging-inbound')
      .set('x-messaging-signature', stopSig)
      .set('Content-Type', 'application/json')
      .send(stopBody);
    expect(stopWebhook.status).toBe(200);
    expect(stopWebhook.body.action).toBe('OPT_OUT');
    const updatedPatient = await Patient.findById(reg.body.patient._id).lean();
    expect(updatedPatient?.consents?.notifications?.granted).toBe(false);

    // Admin Chaos Day live demo + Dry-run outbox inspector
    const chaos = await request
      .post('/api/v1/admin/chaos-day')
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', adminCsrf)
      .send({});
    expect(chaos.status).toBe(201);
    expect(chaos.body.doctorDelayMinutes).toBe(15);
    expect(chaos.body.emergencyTrackerCode).toMatch(/^[0-9A-HJKMNP-TV-Z]{8}$/);

    const dry = await request
      .post('/api/v1/admin/outbox/dry-run')
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', adminCsrf)
      .send({ channel: 'sms', language: 'en', eventType: 'DELAY' });
    expect(dry.status).toBe(201);
    expect(dry.body.dryRun).toBe(true);
    expect(dry.body.vendorPayload.provider).toBe('dlt_sms');
  });

  it('5. Enforces per-hospital multi-tenant followup-scheduler isolation (D14)', async () => {
    const hospB = await Hospital.create({
      name: 'Hospital B Tenant',
      settings: { timezone: 'Asia/Kolkata' },
    });
    const pastDate = new Date(Date.now() - 10 * 86400_000);

    const makeDueVisit = async (hId: string, name: string) => {
      const p = await Patient.create({
        token: `T-${name}`,
        name,
        age: 40,
        sex: 'male',
        phone: '+919876543299',
        hospitalId: hId,
        consents: { clinical: { method: 'digital', version: '2.0' }, notifications: { granted: true, method: 'digital', version: '2.0' } },
      });
      const v = await Visit.create({ patientId: p._id, hospitalId: hId, state: 'COMPLETED', priority: 'ROUTINE', createdAt: pastDate });
      await Consultation.create({
        visitId: v._id,
        complaint: 'Follow up due',
        diagnosis: 'Viral recovery',
        medications: [],
        followUpDays: 5,
        approvedAt: pastDate,
        version: 1,
      });
    };

    await makeDueVisit(hospId, 'PatientA');
    await makeDueVisit(hospB._id.toString(), 'PatientB');

    const resA = await runFollowUpReminders(hospId, { bypassQuietHours: true });
    expect(resA.checkedCount).toBe(1);
    expect(resA.sentCount).toBe(1);
    expect(resA.dispatched).toHaveLength(1);
    // AuditLog / summary never exposes raw patient name
    expect(resA.dispatched[0].initials).toBe('P.');
    expect(resA.dispatched[0].phoneMask).toContain('***3299');

    const resB = await runFollowUpReminders(hospB._id.toString(), { bypassQuietHours: true });
    expect(resB.checkedCount).toBe(1);
    expect(resB.sentCount).toBe(1);
  });
});

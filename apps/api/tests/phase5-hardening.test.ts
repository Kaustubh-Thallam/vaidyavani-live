// ══════════════════════════════════════════════
// Phase 5 Hardening, Encryption, Scale & Security Monitor Tests
// ══════════════════════════════════════════════

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import supertest from 'supertest';
import bcrypt from 'bcrypt';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { Hospital } from '../src/models/Hospital.js';
import { User } from '../src/models/User.js';
import { Patient } from '../src/models/Patient.js';
import { Visit } from '../src/models/Visit.js';
import { Drug } from '../src/models/Drug.js';
import { Bill } from '../src/models/Bill.js';
import { Notification } from '../src/models/Notification.js';
import { NotificationOutbox } from '../src/models/NotificationOutbox.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { isEncryptedPii } from '../src/services/pii-crypto.js';
import { isReplicaSetUnsupportedError, runWithOptionalTransaction } from '../src/utils/db-transaction.js';
import { getSocketStatus, isClinicLanOrigin } from '../src/sockets/index.js';
import { dispatchOutboxItem, enqueueTurnNotification } from '../src/services/notification-orchestrator.js';
import { processInboundMessage, processIvrMissedCall } from '../src/controllers/webhook.controller.js';
import { verifyAuditChain } from '../src/services/audit.js';

const request = supertest(app);

function signHmac(body: object, secret: string): { raw: string; sig: string } {
  const raw = JSON.stringify(body);
  const sig = crypto.createHmac('sha256', secret).update(raw).digest('hex');
  return { raw, sig };
}

describe('Phase 5 Scale, PII Blind-Index Encryption, Transactions & Security Hardening', () => {
  let hospitalId = '';
  let hospitalBId = '';
  let adminCookie = '';
  let adminCsrf = '';
  let docCookie = '';
  let docCsrf = '';
  let drugId = '';

  async function loginAs(email: string) {
    const loginRes = await request.post('/api/v1/auth/login').send({ email, password: 'Test@1234' });
    const rawCookies = loginRes.headers['set-cookie'];
    const base = (Array.isArray(rawCookies) ? rawCookies : [rawCookies]).map((c: string) => c.split(';')[0]).join('; ');
    const csrfRes = await request.get('/api/v1/auth/csrf').set('Cookie', base);
    const csrfCookies = csrfRes.headers['set-cookie'];
    const csrfToken = csrfRes.body.csrfToken;
    const cookie = base + '; ' + (Array.isArray(csrfCookies) ? csrfCookies : [csrfCookies]).map((c: string) => c.split(';')[0]).join('; ');
    return { cookie, csrfToken, user: loginRes.body.user };
  }

  beforeAll(async () => {
    const base = process.env.MONGODB_URI || 'mongodb://localhost:27017/vaidyavani-test';
    const uri = base.replace(/(\?|$)/, '-phase5$1');
    await mongoose.connect(uri);
  });

  afterAll(async () => {
    await Promise.all([
      Hospital.deleteMany({}),
      User.deleteMany({}),
      Patient.deleteMany({}),
      Visit.deleteMany({}),
      Drug.deleteMany({}),
      Bill.deleteMany({}),
      Notification.deleteMany({}),
      NotificationOutbox.deleteMany({}),
      AuditLog.deleteMany({}),
    ]);
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    process.env.CLINIC_EDGE_MODE = 'false';
    await Promise.all([
      Hospital.deleteMany({}),
      User.deleteMany({}),
      Patient.deleteMany({}),
      Visit.deleteMany({}),
      Drug.deleteMany({}),
      Bill.deleteMany({}),
      Notification.deleteMany({}),
      NotificationOutbox.deleteMany({}),
      AuditLog.deleteMany({}),
    ]);

    const [hospA, hospB] = await Hospital.create([
      { name: 'Phase 5 Primary Clinic' },
      { name: 'Phase 5 Tenant B Clinic' },
    ]);
    hospitalId = hospA._id.toString();
    hospitalBId = hospB._id.toString();

    const hash = await bcrypt.hash('Test@1234', 12);
    await User.insertMany([
      { name: 'Admin P5', email: 'admin@p5.test', passwordHash: hash, role: 'admin', hospitalId: hospA._id },
      { name: 'Dr. Kavita Rao', email: 'doc@p5.test', passwordHash: hash, role: 'doctor', roomNumber: 'Cabin 1', hospitalId: hospA._id },
      { name: 'Admin TenantB', email: 'adminB@p5.test', passwordHash: hash, role: 'admin', hospitalId: hospB._id },
    ]);

    const drug = await Drug.create({
      code: 'AMOX500',
      name: 'Amoxicillin 500mg',
      class: 'Penicillin',
      stock: 50,
      clinicalStatus: 'verified',
      hospitalId: hospA._id,
    });
    drugId = drug._id.toString();

    const adm = await loginAs('admin@p5.test');
    adminCookie = adm.cookie;
    adminCsrf = adm.csrfToken;

    const doc = await loginAs('doc@p5.test');
    docCookie = doc.cookie;
    docCsrf = doc.csrfToken;
  });

  it('1. Encrypts name/phone/caregiver/abhaId with AES-256-GCM at rest while preserving blind-indexed lookup, IVR/STOP, and DPDP erasure', async () => {
    const createRes = await request
      .post('/api/v1/patients')
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', adminCsrf)
      .send({
        name: 'Satyam Reddy',
        age: 56,
        sex: 'male',
        phone: '+919848011223',
        allergies: ['Penicillin'],
        abhaId: '91-4455-6677-8899',
        caregiver: { name: 'Anita Reddy', phone: '+919848099887', relationship: 'spouse' },
        consents: {
          notifications: { granted: true, channel: 'whatsapp' },
          caregiverSharing: { granted: true },
        },
        consent: { givenAt: new Date().toISOString(), method: 'digital', version: '1.0' },
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.patient.name).toBe('Satyam Reddy');
    expect(createRes.body.patient.phone).toBe('+919848011223');
    expect(createRes.body.patient.caregiver.name).toBe('Anita Reddy');

    const patientId = createRes.body.patient._id;

    // Raw MongoDB document MUST contain versioned v1 AES-256-GCM ciphertext and zero plaintext PII
    const rawMongoDoc = await mongoose.connection.db!.collection('patients').findOne({
      _id: new mongoose.Types.ObjectId(patientId),
    });
    expect(rawMongoDoc).toBeTruthy();
    expect(isEncryptedPii(rawMongoDoc!.name)).toBe(true);
    expect(isEncryptedPii(rawMongoDoc!.phone)).toBe(true);
    expect(isEncryptedPii(rawMongoDoc!.caregiver.name)).toBe(true);
    expect(isEncryptedPii(rawMongoDoc!.caregiver.phone)).toBe(true);
    expect(isEncryptedPii(rawMongoDoc!.abhaId)).toBe(true);
    expect(JSON.stringify(rawMongoDoc)).not.toContain('Satyam');
    expect(JSON.stringify(rawMongoDoc)).not.toContain('9848011223');
    expect(JSON.stringify(rawMongoDoc)).not.toContain('91-4455-6677-8899');
    expect(rawMongoDoc!.phoneHash).toMatch(/^[0-9a-f]{64}$/);
    expect(rawMongoDoc!.caregiverPhoneHash).toMatch(/^[0-9a-f]{64}$/);
    expect(Array.isArray(rawMongoDoc!.nameTokens) && rawMongoDoc!.nameTokens.length).toBeGreaterThan(3);

    // Mongoose .populate() and .lean() transparently decrypt
    const populatedVisit = await Visit.findOne({ patientId })
      .populate('patientId', 'name phone caregiver')
      .lean();
    expect((populatedVisit as any)?.patientId?.name).toBe('Satyam Reddy');
    expect((populatedVisit as any)?.patientId?.phone).toBe('+919848011223');

    // Blind-indexed returning lookup works via lowercase name prefix & phone last4 / full10
    const byPrefix = await request
      .get('/api/v1/patients/lookup?q=sat')
      .set('Cookie', adminCookie);
    expect(byPrefix.status).toBe(200);
    expect(byPrefix.body.some((p: any) => p._id === patientId && p.name === 'Satyam Reddy')).toBe(true);

    const byLast4 = await request
      .get('/api/v1/patients/lookup?phone=1223')
      .set('Cookie', adminCookie);
    expect(byLast4.status).toBe(200);
    expect(byLast4.body.some((p: any) => p._id === patientId)).toBe(true);

    // IVR lookup & inbound STOP opt-out match encrypted phoneHash cleanly
    const ivr = await processIvrMissedCall({ from: '9848011223', hospitalId });
    expect(ivr.matched).toBe(true);
    expect(ivr.trackerCode).toBeTruthy();
    expect(ivr.speechScript).toContain('Your token is');

    const stopRes = await processInboundMessage({ from: '+91 98480 99887', text: 'STOP', hospitalId });
    expect(stopRes.matched).toBe(true);
    expect(stopRes.action).toBe('OPT_OUT');

    // DPDP erasure scrubs PII + clears blind indexes without breaking SHA-256 AuditLog chain
    const delRes = await request
      .delete(`/api/v1/patients/${patientId}`)
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', adminCsrf);
    expect(delRes.status).toBe(200);

    const afterEraseLookup = await request
      .get('/api/v1/patients/lookup?q=satyam')
      .set('Cookie', adminCookie);
    expect(afterEraseLookup.status).toBe(200);
    expect(afterEraseLookup.body).toEqual([]);

    const rawAfterErase = await mongoose.connection.db!.collection('patients').findOne({
      _id: new mongoose.Types.ObjectId(patientId),
    });
    expect(rawAfterErase?.phoneHash ?? null).toBeNull();
    expect(rawAfterErase?.nameTokens).toEqual([]);

    const auditCheck = await verifyAuditChain(hospitalId);
    expect(auditCheck.intact).toBe(true);
  });

  it('2. Enforces webhook timestamp replay window (<=5m) & duplicate replay rejection + Clinic-Edge LAN buffering', async () => {
    const patientRes = await request
      .post('/api/v1/patients')
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', adminCsrf)
      .send({
        name: 'LAN Replay Patient',
        age: 41,
        sex: 'female',
        phone: '+919800112233',
        consents: { notifications: { granted: true, channel: 'whatsapp' } },
        consent: { givenAt: new Date().toISOString(), method: 'digital', version: '1.0' },
      });
    const visitId = patientRes.body.visit._id;
    const patientId = patientRes.body.patient._id;

    // 1. Stale webhook timestamp (-10 minutes) rejected with 401 REPLAY_WINDOW_EXCEEDED
    const msgPayload = { messageId: 'sim_msg_replay_1', status: 'delivered', channel: 'whatsapp' };
    const { raw, sig } = signHmac(msgPayload, env.MESSAGING_WEBHOOK_SECRET || env.PAYMENT_WEBHOOK_SECRET);
    const staleTs = String(Math.floor(Date.now() / 1000) - 600);

    const staleRes = await request
      .post('/api/v1/webhooks/messaging')
      .set('Content-Type', 'application/json')
      .set('x-messaging-signature', sig)
      .set('x-webhook-timestamp', staleTs)
      .send(raw);
    expect(staleRes.status).toBe(401);
    expect(staleRes.body.error.code).toBe('REPLAY_WINDOW_EXCEEDED');

    // 2. Fresh timestamp accepted, then identical duplicate replay rejected with REPLAY_DETECTED
    const freshTs = String(Math.floor(Date.now() / 1000));
    const freshRes = await request
      .post('/api/v1/webhooks/messaging')
      .set('Content-Type', 'application/json')
      .set('x-messaging-signature', sig)
      .set('x-webhook-timestamp', freshTs)
      .send(raw);
    expect(freshRes.status).toBe(200);

    const dupRes = await request
      .post('/api/v1/webhooks/messaging')
      .set('Content-Type', 'application/json')
      .set('x-messaging-signature', sig)
      .set('x-webhook-timestamp', freshTs)
      .send(raw);
    expect(dupRes.status).toBe(401);
    expect(dupRes.body.error.code).toBe('REPLAY_DETECTED');

    // 3. Clinic-Edge LAN mode buffers outbound outbox items instead of discarding/failing WAN calls
    process.env.CLINIC_EDGE_MODE = 'true';
    const buffered = await enqueueTurnNotification({
      hospitalId,
      visitId,
      patientId,
      idempotencyKey: `${visitId}:LAN_TEST`,
      eventType: 'REGISTERED',
      recipientPhone: '+919800112233',
      consentGranted: true,
      language: 'en',
      message: 'Token OP 1',
    });
    expect(buffered?.status).toBe('pending');
    expect(buffered?.attempts).toBe(0);
    expect(buffered?.lastError).toMatch(/Clinic-Edge LAN/i);

    const healthEdge = await request.get('/api/v1/health');
    expect(healthEdge.status).toBe(200);
    expect(healthEdge.body.clinicEdgeMode).toBe(true);

    // Disable LAN mode -> queued item drains cleanly
    process.env.CLINIC_EDGE_MODE = 'false';
    const drained = await dispatchOutboxItem(buffered!);
    expect(drained.status).toBe('sent');

    // LAN CORS helper & socket adapter inspection
    expect(isClinicLanOrigin('http://192.168.1.44:4000')).toBe(true);
    expect(isClinicLanOrigin('https://untrusted.example.com')).toBe(false);
    expect(getSocketStatus().adapterMode).toBe('in-memory');
  });

  it('3. Detects priority gaming (>30% P1/P2 across >=10 visits) & excessive safety overrides (>=3/shift), exposes /admin/metrics & Prometheus', async () => {
    // Verify replica-set unsupported error helper & standalone optimistic fallback
    expect(isReplicaSetUnsupportedError({ code: 20, message: 'IllegalOperation' })).toBe(true);
    const txOut = await runWithOptionalTransaction(async () => 'ok-fallback');
    expect(txOut.mode).toBe('optimistic_fallback');
    expect(txOut.result).toBe('ok-fallback');

    // Simulate clinician upgrading 4/10 visits to P1/P2 (40% > 30%) + 3 safety overrides
    const { user: docUser } = await loginAs('doc@p5.test');
    const now = new Date();
    const auditBatch: any[] = [];
    for (let i = 0; i < 10; i++) {
      auditBatch.push({
        hospitalId,
        actorId: docUser.id,
        role: 'doctor',
        action: 'UPDATE',
        entityType: 'Visit',
        before: { priorityLevel: 'P3' },
        after: { priorityLevel: i < 4 ? 'P1' : 'P3' },
        reason: 'Urgent upgrade check',
        createdAt: now,
      });
    }
    await AuditLog.insertMany(auditBatch);

    // Register 1 allergic visit as admin and push 3 safety overrides as doctor through real saveConsultation API
    const pRes = await request
      .post('/api/v1/patients')
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', adminCsrf)
      .send({
        name: 'Override Test Patient',
        age: 34,
        sex: 'male',
        allergies: ['Penicillin'],
        consent: { givenAt: now.toISOString(), method: 'digital', version: '1.0' },
      });
    const visitId = pRes.body.visit._id;
    // Move to WITH_DOCTOR
    await Visit.updateOne({ _id: visitId }, { $set: { state: 'WITH_DOCTOR' } });

    for (let k = 1; k <= 3; k++) {
      const ovRes = await request
        .post('/api/v1/clinical/consultations')
        .set('Cookie', docCookie)
        .set('X-CSRF-Token', docCsrf)
        .send({
          visitId,
          complaint: 'Ear pain',
          diagnosis: 'Otitis media',
          medications: [{ drugCode: 'AMOX500', name: 'Amoxicillin 500mg', doseMg: 500, frequency: 'BD', days: 5 }],
          overrideReason: `Allergy desensitized override #${k}`,
        });
      expect(ovRes.status).toBe(200);
    }

    // Non-admin role denied /api/v1/admin/metrics
    const denied = await request.get('/api/v1/admin/metrics').set('Cookie', docCookie);
    expect(denied.status).toBe(403);

    // Admin /api/v1/admin/metrics includes X-Request-Id, both security alerts, encryption & http p95
    const mRes = await request
      .get('/api/v1/admin/metrics')
      .set('Cookie', adminCookie)
      .set('X-Request-Id', 'req-phase5-trace-001');
    expect(mRes.status).toBe(200);
    expect(mRes.headers['x-request-id']).toBe('req-phase5-trace-001');
    expect(mRes.body.encryption.enabled).toBe(true);
    expect(mRes.body.database.transactionMode).toBe('optimistic_fallback');
    expect(mRes.body.security.alerts.some((a: any) => a.rule === 'PRIORITY_GAMING_SPIKE')).toBe(true);
    expect(mRes.body.security.alerts.some((a: any) => a.rule === 'EXCESSIVE_SAFETY_OVERRIDES')).toBe(true);

    // Cross-tenant isolation: Tenant B admin must NOT see Tenant A security alerts or visits
    const tenantB = await loginAs('adminB@p5.test');
    const mResB = await request.get('/api/v1/admin/metrics').set('Cookie', tenantB.cookie);
    expect(mResB.status).toBe(200);
    expect(mResB.body.security.alerts).toEqual([]);
    expect(mResB.body.queue.activeDepth).toBe(0);

    // Prometheus exposition format check
    const promRes = await request
      .get('/api/v1/admin/metrics?format=prometheus')
      .set('Cookie', adminCookie);
    expect(promRes.status).toBe(200);
    expect(promRes.headers['content-type']).toContain('text/plain');
    expect(promRes.text).toContain('vaidyavani_http_requests_total');
    expect(promRes.text).toContain('vaidyavani_security_alerts_total 2');
    expect(drugId).toBeTruthy();
  });
});

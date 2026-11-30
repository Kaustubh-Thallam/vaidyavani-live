// ══════════════════════════════════════════════
// HMAC-SHA256 Webhooks, Formulary Governance & Voice Benchmarks Tests
// ══════════════════════════════════════════════
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import supertest from 'supertest';
import bcrypt from 'bcrypt';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { verifyHmacSignature, getAdapterModes } from '../src/services/adapters.js';
import { checkFormularyStatus, runPrescriptionSafetyChecks, type DrugInfo } from '../src/rules/index.js';
import { Hospital } from '../src/models/Hospital.js';
import { User } from '../src/models/User.js';
import { Drug } from '../src/models/Drug.js';
import { Patient } from '../src/models/Patient.js';
import { Visit } from '../src/models/Visit.js';
import { Bill } from '../src/models/Bill.js';
import { VoiceEvent } from '../src/models/VoiceEvent.js';
import { AuditLog } from '../src/models/AuditLog.js';

const request = supertest(app);

function signPayload(body: object, secret: string): { raw: string; hex: string } {
  const raw = JSON.stringify(body);
  const hex = crypto.createHmac('sha256', secret).update(raw).digest('hex');
  return { raw, hex };
}

describe('HMAC Webhooks, Formulary Governance & Benchmarks', () => {
  let hospitalId: string;
  let adminCookie = '';
  let adminCsrf = '';
  let doctorCookie = '';
  let doctorCsrf = '';
  let visitId = '';
  let billId = '';
  let drugId = '';

  async function loginRole(email: string) {
    const loginRes = await request.post('/api/v1/auth/login').send({ email, password: 'Test@1234' });
    const rawCookies = loginRes.headers['set-cookie'];
    const cookieStr = (Array.isArray(rawCookies) ? rawCookies : [rawCookies]).map((c: string) => c.split(';')[0]).join('; ');
    const csrfRes = await request.get('/api/v1/auth/csrf').set('Cookie', cookieStr);
    const csrfCookies = csrfRes.headers['set-cookie'];
    const csrfToken = csrfRes.body.csrfToken;
    const allCookies = cookieStr + '; ' + (Array.isArray(csrfCookies) ? csrfCookies : [csrfCookies]).map((c: string) => c.split(';')[0]).join('; ');
    return { cookie: allCookies, csrfToken, user: loginRes.body.user };
  }

  beforeAll(async () => {
    const base = process.env.MONGODB_URI || 'mongodb://localhost:27017/vaidyavani-test';
    const wfUri = base.replace(/(\?|$)/, '-webhooks$1');
    await mongoose.connect(wfUri);
  });

  afterAll(async () => {
    await Promise.all([
      Hospital.deleteMany({}),
      User.deleteMany({}),
      Drug.deleteMany({}),
      Patient.deleteMany({}),
      Visit.deleteMany({}),
      Bill.deleteMany({}),
      VoiceEvent.deleteMany({}),
      AuditLog.deleteMany({}),
    ]);
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await Promise.all([
      Hospital.deleteMany({}),
      User.deleteMany({}),
      Drug.deleteMany({}),
      Patient.deleteMany({}),
      Visit.deleteMany({}),
      Bill.deleteMany({}),
      VoiceEvent.deleteMany({}),
      AuditLog.deleteMany({}),
    ]);

    const hospital = await Hospital.create({ name: 'Webhook & Governance Hospital' });
    hospitalId = hospital._id.toString();

    const passwordHash = await bcrypt.hash('Test@1234', 12);
    const [admin] = await User.insertMany([
      { name: 'Admin Gov', email: 'admin@gov.test', passwordHash, role: 'admin', hospitalId: hospital._id },
      { name: 'Doctor Gov', email: 'doc@gov.test', passwordHash, role: 'doctor', hospitalId: hospital._id },
    ]);

    const drug = await Drug.create({
      code: 'PARA500',
      name: 'Paracetamol 500mg',
      stock: 100,
      reorderLevel: 10,
      unitPrice: 5,
      clinicalStatus: 'demo_unverified',
      hospitalId: hospital._id,
    });
    drugId = drug._id.toString();

    const patient = await Patient.create({
      token: '20261129-001',
      name: 'Kiran Rao',
      age: 34,
      sex: 'male',
      hospitalId: hospital._id,
    });
    const visit = await Visit.create({
      patientId: patient._id,
      hospitalId: hospital._id,
      state: 'BILLING',
      priority: 'ROUTINE',
      timestamps: { REGISTERED: new Date(), BILLING: new Date() },
    });
    visitId = visit._id.toString();

    const bill = await Bill.create({
      visitId: visit._id,
      hospitalId: hospital._id,
      items: [{ description: 'Consultation fee', amount: 300, qty: 1 }],
      total: 300,
      status: 'PENDING',
    });
    billId = bill._id.toString();

    await VoiceEvent.create({
      visitId: visit._id,
      desk: 'doctor',
      transcript: 'fever paracetamol 500',
      language: 'hi',
      extractedJson: { diagnosis: 'Viral fever', followUpDays: 5 },
      confidenceByField: { diagnosis: 0.65, followUpDays: 0.9 },
      editedFields: ['diagnosis'],
      latencyMs: 120,
      provider: 'rule',
      userId: admin._id,
      hospitalId: hospital._id,
    });

    ({ cookie: adminCookie, csrfToken: adminCsrf } = await loginRole('admin@gov.test'));
    ({ cookie: doctorCookie, csrfToken: doctorCsrf } = await loginRole('doc@gov.test'));
  });

  it('rejects invalid payment/messaging webhook HMAC signatures (401) and settles idempotently on valid HMAC', async () => {
    // Unit check for timingSafeEqual helper
    expect(verifyHmacSignature({ payload: '{"a":1}', signature: 'bad', secret: 'sec' })).toBe(false);
    const valid = signPayload({ a: 1 }, 'sec');
    expect(verifyHmacSignature({ payload: valid.raw, signature: `sha256=${valid.hex}`, secret: 'sec' })).toBe(true);

    // Invalid signature -> 401
    const badRes = await request
      .post('/api/v1/webhooks/payments')
      .set('x-payment-signature', 'deadbeef')
      .send({ event: 'payment.captured', billId, paymentId: 'pay_1', amount: 300 });
    expect(badRes.status).toBe(401);

    // Messaging invalid signature -> 401
    const badMsg = await request
      .post('/api/v1/webhooks/messaging')
      .set('x-messaging-signature', 'invalid')
      .send({ messageId: 'm1', status: 'delivered' });
    expect(badMsg.status).toBe(401);

    // Underpayment -> 400
    const underBody = { event: 'payment.captured', billId, paymentId: 'pay_under', amount: 100 };
    const underSig = signPayload(underBody, env.PAYMENT_WEBHOOK_SECRET);
    const underRes = await request
      .post('/api/v1/webhooks/payments')
      .set('Content-Type', 'application/json')
      .set('x-payment-signature', underSig.hex)
      .send(underSig.raw);
    expect(underRes.status).toBe(400);

    // Valid signature -> 200 settles bill + transitions visit BILLING -> COMPLETED + writes AuditLog
    const okBody = { event: 'payment.captured', billId, paymentId: 'pay_rzp_999', paymentMethod: 'upi', amount: 300 };
    const okSig = signPayload(okBody, env.PAYMENT_WEBHOOK_SECRET);
    const okRes = await request
      .post('/api/v1/webhooks/payments')
      .set('Content-Type', 'application/json')
      .set('x-payment-signature', `sha256=${okSig.hex}`)
      .send(okSig.raw);
    expect(okRes.status).toBe(200);
    expect(okRes.body.idempotent).toBe(false);
    expect(okRes.body.status).toBe('PAID');

    const updatedVisit = await Visit.findById(visitId).lean();
    expect(updatedVisit?.state).toBe('COMPLETED');

    // Replay same webhook -> idempotent 200
    const replayRes = await request
      .post('/api/v1/webhooks/payments')
      .set('Content-Type', 'application/json')
      .set('x-payment-signature', okSig.hex)
      .send(okSig.raw);
    expect(replayRes.status).toBe(200);
    expect(replayRes.body.idempotent).toBe(true);
  });

  it('governs formulary status with VERIFY audit log and enforces deprecated block in rules engine', async () => {
    const deprecatedInfo: DrugInfo = {
      code: 'OLD1',
      name: 'Deprecated Drug',
      allergyClasses: [],
      interactions: [],
      stock: 50,
      reorderLevel: 5,
      clinicalStatus: 'deprecated',
    };
    const depFlags = checkFormularyStatus(deprecatedInfo);
    expect(depFlags[0].severity).toBe('BLOCK');
    expect(depFlags[0].rule).toBe('deprecated_drug');

    const map = new Map<string, DrugInfo>([['OLD1', deprecatedInfo]]);
    const combined = runPrescriptionSafetyChecks([], [{ drugCode: 'OLD1', name: 'Deprecated Drug', doseMg: 100, frequency: 'OD', days: 3 }], map);
    expect(combined.some((f) => f.severity === 'BLOCK' && f.rule === 'deprecated_drug')).toBe(true);

    // Non-admin rejected
    const forbidden = await request
      .patch(`/api/v1/admin/drugs/${drugId}/review`)
      .set('Cookie', doctorCookie)
      .set('x-csrf-token', doctorCsrf)
      .send({ clinicalStatus: 'verified' });
    expect(forbidden.status).toBe(403);

    // Admin verifies formulary item
    const verifyRes = await request
      .patch(`/api/v1/admin/drugs/${drugId}/review`)
      .set('Cookie', adminCookie)
      .set('x-csrf-token', adminCsrf)
      .send({ clinicalStatus: 'verified', formularySource: 'NLEM India 2022', reviewNotes: 'Approved by P&T' });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.clinicalStatus).toBe('verified');
    expect(verifyRes.body.formularySource).toBe('NLEM India 2022');

    const verifyAudit = await AuditLog.findOne({ hospitalId, action: 'VERIFY', entityType: 'Drug' }).lean();
    expect(verifyAudit).not.toBeNull();
  });

  it('reports adapter modes on /health and voice benchmarks by language & desk on /admin/insights', async () => {
    const modes = getAdapterModes();
    expect(modes.payment.webhookEndpoint).toBe('/api/v1/webhooks/payments');

    const healthRes = await request.get('/api/v1/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.adapters).toBeDefined();

    const insightsRes = await request.get('/api/v1/admin/insights').set('Cookie', adminCookie);
    expect(insightsRes.status).toBe(200);
    expect(insightsRes.body.stockHealth.unverifiedCount).toBe(1);
    const hiBucket = insightsRes.body.voiceBenchmarks.byLanguage.find((b: any) => b.language === 'hi');
    expect(hiBucket.events).toBe(1);
    expect(hiBucket.avgLatencyMs).toBe(120);
    expect(hiBucket.lowConfidenceEvents).toBe(1);
    const teBucket = insightsRes.body.voiceBenchmarks.byLanguage.find((b: any) => b.language === 'te');
    expect(teBucket.avgLatencyMs).toBeNull();
  });
});


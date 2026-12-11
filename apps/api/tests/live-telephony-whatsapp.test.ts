import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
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
import { Appointment } from '../src/models/Appointment.js';
import { NotificationOutbox } from '../src/models/NotificationOutbox.js';
import { Drug } from '../src/models/Drug.js';
import { signCareCardToken } from '../src/services/care-card.js';
import { signMedicineCardPreviewToken } from '../src/services/whatsapp-journey.js';
import { getPublicBaseUrl } from '../src/services/short-code.js';
import { syncTwilioWebhooksToBaseUrl } from '../src/services/webhook-sync.js';
import { buildTestSampleWhatsAppCardSvg } from '../src/services/png-card-renderer.js';
import {
  MetaWhatsAppCloudAdapter,
  TwilioMessagingAdapter,
  placeTwilioVoiceCall,
  verifyTwilioSignature,
  normalizePhoneE164,
} from '../src/services/adapters.js';

const request = supertest(app);

let hospitalId = '';
let adminAuth = { cookie: '', csrf: '' };
const trackerCode = 'TESTTRK1';
const medicineCode = 'TESTMED1';
let careCardToken = '';
let medCardToken = '';

async function loginAs(email: string, password = 'Password123!') {
  const res = await request.post('/api/v1/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  const rawCookies = res.headers['set-cookie'];
  const base = (Array.isArray(rawCookies) ? rawCookies : [rawCookies])
    .filter(Boolean)
    .map((c: string) => c.split(';')[0])
    .join('; ');
  const csrfRes = await request.get('/api/v1/auth/csrf').set('Cookie', base);
  const csrfCookies = csrfRes.headers['set-cookie'];
  const csrf = csrfRes.body.csrfToken as string;
  const csrfCookieStr = (Array.isArray(csrfCookies) ? csrfCookies : [csrfCookies])
    .filter(Boolean)
    .map((c: string) => c.split(';')[0])
    .join('; ');
  return { cookie: `${base}; ${csrfCookieStr}`, csrf };
}

beforeAll(async () => {
  const base = process.env.MONGODB_URI || 'mongodb://localhost:27017/vaidyavani-test';
  const uri = base.replace(/\/[^/]+$/, '/vaidyavani-test-livecomms');
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(uri);
  }

  await Promise.all([
    Hospital.deleteMany({}),
    User.deleteMany({}),
    Patient.deleteMany({}),
    Visit.deleteMany({}),
    Consultation.deleteMany({}),
    Appointment.deleteMany({}),
    NotificationOutbox.deleteMany({}),
    Drug.deleteMany({}),
  ]);

  const hospital = await Hospital.create({
    name: 'VaidyaVani Live Test Hospital',
    address: 'Hyderabad Main Rd',
    phone: '+914011223344',
    departments: ['General Medicine', 'Pediatrics'],
    settings: {
      consultationFee: 300,
      languagesEnabled: ['en', 'hi', 'te'],
      features: { kitWorkflow: true, turnTracker: true, whatsappMedicineCards: true },
    },
  });
  hospitalId = hospital._id.toString();

  const passwordHash = await bcrypt.hash('Password123!', 10);
  await User.create({
    name: 'Admin Tester',
    email: 'admin-live@test.org',
    passwordHash,
    role: 'admin',
    hospitalId,
    active: true,
  });
  const doc = await User.create({
    name: 'Dr. Kavita Rao',
    email: 'doc-live@test.org',
    passwordHash,
    role: 'doctor',
    department: 'General Medicine',
    roomNumber: 'Cabin 1',
    availabilityStatus: 'AVAILABLE',
    hospitalId,
    active: true,
  });

  await Drug.create({
    hospitalId,
    code: 'PARA500',
    name: 'Paracetamol 500mg',
    dosageForm: 'tablet',
    unit: 'tablet',
    packSize: 10,
    stock: 200,
    unitPrice: 2,
    clinicalStatus: 'verified',
  });

  const patient = await Patient.create({
    hospitalId,
    token: 'OP-101',
    uhid: 'VV-LIVE-101',
    name: 'Suresh Kumar',
    age: 42,
    sex: 'male',
    phone: '9876543210',
    preferredLanguage: 'en',
    pinHash: await bcrypt.hash('1234', 10),
    consents: {
      notifications: { granted: true, updatedAt: new Date() },
      reminders: { granted: true, updatedAt: new Date() },
    },
  });

  const visit = await Visit.create({
    hospitalId,
    patientId: patient._id,
    state: 'PHARMACY',
    dailyToken: '2026-001',
    opNumber: 1,
    shortToken: 'OP 1',
    priority: 'ROUTINE',
    priorityLevel: 'P3',
    assignedDoctor: doc._id,
    trackerCode,
    medicineCode,
    complaint: 'Fever and cold',
  });

  await Consultation.create({
    hospitalId,
    visitId: visit._id,
    patientId: patient._id,
    complaint: 'Fever and body pain',
    diagnosis: 'Acute Viral Fever',
    approvedBy: doc._id,
    approvedAt: new Date(),
    medications: [
      {
        drugCode: 'PARA500',
        name: 'Paracetamol 500mg',
        doseMg: 500,
        frequency: '1-0-1',
        days: 3,
        instructions: 'After food',
      },
    ],
  });

  careCardToken = signCareCardToken({
    visitId: visit._id.toString(),
    patientId: patient._id.toString(),
    hospitalId,
  }).token;
  medCardToken = signMedicineCardPreviewToken(medicineCode, hospitalId);

  adminAuth = await loginAs('admin-live@test.org');
});

afterAll(async () => {
  vi.restoreAllMocks();
  await mongoose.disconnect();
});

describe('Live Telephony (Twilio TwiML), Real WhatsApp Cloud & Raster PNG Cards', () => {
  it('renders crisp binary PNG images for Sample, Care Card & Medicine Hub cards', async () => {
    const sampleRes = await request.get('/api/v1/webhooks/sample-whatsapp-card.png');
    expect(sampleRes.status).toBe(200);
    expect(sampleRes.headers['content-type']).toContain('image/png');
    expect(Buffer.isBuffer(sampleRes.body)).toBe(true);
    expect(sampleRes.body.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));

    const careMissing = await request.get('/api/v1/care-card/card.png');
    expect(careMissing.status).toBe(400);

    const carePng = await request.get(`/api/v1/care-card/card.png?token=${encodeURIComponent(careCardToken)}`);
    expect(carePng.status).toBe(200);
    expect(carePng.headers['content-type']).toContain('image/png');
    expect(carePng.body.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));

    const medUnauthorized = await request.get(`/api/v1/medicine-hub/${medicineCode}/card.png`);
    expect(medUnauthorized.status).toBe(401);

    const medPng = await request.get(`/api/v1/medicine-hub/${medicineCode}/card.png?token=${encodeURIComponent(medCardToken)}`);
    expect(medPng.status).toBe(200);
    expect(medPng.headers['content-type']).toContain('image/png');
    expect(medPng.body.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  });

  it('sends genuine Meta WhatsApp Cloud v21.0 PNG & template fallback requests', async () => {
    expect(normalizePhoneE164('9876543210')).toBe('+919876543210');

    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ messages: [{ id: 'wamid.test123' }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const adapter = new MetaWhatsAppCloudAdapter('meta-token-xyz', '1020304050', 'v21.0', 'vaidyavani_opd_turn');
    const res = await adapter.send({
      to: '9876543210',
      channel: 'whatsapp',
      message: 'OP 1 Ready — Cabin 1',
      mediaUrl: 'https://clinic.example.com/api/v1/medicine-hub/TESTMED1/card.png',
    });

    expect(res.simulated).toBe(false);
    expect(res.provider).toBe('meta_whatsapp');
    expect(res.messageId).toBe('wamid.test123');
    expect(res.to).toBe('+919876543210');

    const [url, init] = fetchSpy.mock.calls[0];
    expect(String(url)).toBe('https://graph.facebook.com/v21.0/1020304050/messages');
    const body = JSON.parse(String(init?.body));
    expect(body.to).toBe('919876543210');
    expect(body.type).toBe('image');
    expect(body.image.link).toContain('card.png');

    // Test 131047 re-engagement window closed -> auto-fallback to approved template
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { code: 131047, message: 'Re-engagement message' } }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ messages: [{ id: 'wamid.tmpl456' }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const fallbackRes = await adapter.send({
      to: '+919876543210',
      channel: 'whatsapp',
      message: 'Turn reminder',
      language: 'hi',
    });
    expect(fallbackRes.messageId).toBe('wamid.tmpl456');
    const templateBody = JSON.parse(String(fetchSpy.mock.calls[2][1]?.body));
    expect(templateBody.type).toBe('template');
    expect(templateBody.template.language.code).toBe('hi');

    fetchSpy.mockRestore();
  });

  it('sends genuine Twilio WhatsApp MediaUrl & Outbound Programmable Voice calls + validates X-Twilio-Signature', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ sid: 'SM_twilio_999', status: 'queued' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    const twilioWa = new TwilioMessagingAdapter('AC123', 'auth_tok_999', 'whatsapp:+14155238886', '+14150001111');
    const waRes = await twilioWa.send({
      to: '9876543210',
      channel: 'whatsapp',
      message: 'Care card ready!',
      mediaUrl: 'https://clinic.example.com/card.png',
    });

    expect(waRes.provider).toBe('twilio');
    expect(waRes.messageId).toBe('SM_twilio_999');
    const [url, init] = fetchSpy.mock.calls[0];
    expect(String(url)).toBe('https://api.twilio.com/2010-04-01/Accounts/AC123/Messages.json');
    expect(String(init?.body)).toContain('To=whatsapp%3A%2B919876543210');
    expect(String(init?.body)).toContain('MediaUrl=https%3A%2F%2Fclinic.example.com%2Fcard.png');

    // Outbound Twilio Voice Call
    process.env.TWILIO_ACCOUNT_SID = 'AC_VOICE_1';
    process.env.TWILIO_AUTH_TOKEN = 'secret_voice_tok';
    process.env.TWILIO_VOICE_FROM = '+14155550000';
    try {
      fetchSpy.mockResolvedValueOnce(
        new Response(JSON.stringify({ sid: 'CA_live_888', status: 'queued' }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
      const callRes = await placeTwilioVoiceCall({
        to: '9876543210',
        webhookUrl: 'https://clinic.example.com/api/v1/webhooks/twilio/voice?language=en',
      });
      expect(callRes.callSid).toBe('CA_live_888');
      expect(callRes.to).toBe('+919876543210');
    } finally {
      delete process.env.TWILIO_ACCOUNT_SID;
      delete process.env.TWILIO_AUTH_TOKEN;
      delete process.env.TWILIO_VOICE_FROM;
      fetchSpy.mockRestore();
    }

    // Twilio HMAC-SHA1 signature validation check
    const targetUrl = 'https://clinic.example.com/api/v1/webhooks/twilio/voice';
    const params = { CallSid: 'CA123', From: '+919876543210' };
    const authToken = 'my_twilio_secret';
    const validSig = crypto
      .createHmac('sha1', authToken)
      .update(`${targetUrl}CallSidCA123From+919876543210`, 'utf8')
      .digest('base64');
    expect(
      verifyTwilioSignature({
        candidateUrls: [targetUrl],
        body: params,
        signature: validSig,
        authToken,
      }),
    ).toBe(true);
    expect(
      verifyTwilioSignature({
        candidateUrls: [targetUrl],
        body: params,
        signature: 'bad-sig==',
        authToken,
      }),
    ).toBe(false);
  });

  it('answers real Twilio Programmable Voice TwiML multi-turn call and books OP appointment + WhatsApp pass', async () => {
    const callSid = 'CA_TEST_FLOW_101';

    // Turn 1: Incoming PSTN call triggers interactive EN/HI/TE <Gather>
    const t1 = await request
      .post('/api/v1/webhooks/twilio/voice')
      .type('form')
      .send({ CallSid: callSid, From: '+919876511223', To: '+14155550000' });
    expect(t1.status).toBe(200);
    expect(t1.headers['content-type']).toContain('text/xml');
    expect(t1.text).toContain('<Gather');
    expect(t1.text).toContain('/api/v1/webhooks/twilio/voice/gather');

    // Turn 2: Caller presses 1 for English
    const t2 = await request
      .post('/api/v1/webhooks/twilio/voice/gather')
      .type('form')
      .send({ CallSid: callSid, Digits: '1', From: '+919876511223' });
    expect(t2.status).toBe(200);
    expect(t2.text).toContain('<Say language="en-IN">');

    // Turn 3: Caller speaks name, age, fever + verbal consent in natural speech
    const t3 = await request
      .post('/api/v1/webhooks/twilio/voice/gather')
      .type('form')
      .send({
        CallSid: callSid,
        From: '+919876511223',
        SpeechResult: 'My name is Kiran Rao, age 44 years male, high fever and cough since 2 days, yes confirm booking',
      });
    expect(t3.status).toBe(200);
    expect(t3.text).toContain('<Hangup/>');
    expect(t3.text).toContain('booked');

    const appt = await Appointment.findOne({ hospitalId, bookingSource: 'voice_agent' });
    expect(appt).toBeTruthy();
    expect(appt?.patientName).toBe('Kiran Rao');
    expect(appt?.status).toBe('BOOKED');

    const statusAck = await request
      .post('/api/v1/webhooks/twilio/voice/status')
      .type('form')
      .send({ CallSid: callSid, CallStatus: 'completed' });
    expect(statusAck.status).toBe(200);
    expect(statusAck.body.ok).toBe(true);
  });

  it('handles Meta WhatsApp verification challenge, status receipts, inbound messages & Twilio WhatsApp TwiML', async () => {
    const challengeRes = await request
      .get('/api/v1/webhooks/meta-whatsapp')
      .query({ 'hub.mode': 'subscribe', 'hub.verify_token': 'vaidyavani-wa-verify', 'hub.challenge': 'META_CHALLENGE_777' });
    expect(challengeRes.status).toBe(200);
    expect(challengeRes.text).toBe('META_CHALLENGE_777');

    const badVerify = await request
      .get('/api/v1/webhooks/meta-whatsapp')
      .query({ 'hub.mode': 'subscribe', 'hub.verify_token': 'wrong', 'hub.challenge': 'x' });
    expect(badVerify.status).toBe(403);

    const outbox = await NotificationOutbox.create({
      hospitalId,
      idempotencyKey: 'meta-status-test-1',
      eventType: 'HEADS_UP',
      channel: 'whatsapp',
      recipientPhone: '+919876543210',
      language: 'en',
      message: 'Turn soon',
      status: 'sent',
      externalMessageId: 'wamid.track_999',
    });

    const metaInboundRes = await request
      .post('/api/v1/webhooks/meta-whatsapp')
      .send({
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                value: {
                  statuses: [{ id: 'wamid.track_999', status: 'delivered' }],
                  messages: [{ from: '919876543210', text: { body: `TRACK ${trackerCode}` } }],
                },
              },
            ],
          },
        ],
      });
    expect(metaInboundRes.status).toBe(200);
    expect(metaInboundRes.body.processed).toBe(1);
    expect(metaInboundRes.body.results[0].action).toBe('TRACK');

    const refreshedOutbox = await NotificationOutbox.findById(outbox._id).lean();
    expect(refreshedOutbox?.status).toBe('delivered');

    const twilioWaInbound = await request
      .post('/api/v1/webhooks/twilio/whatsapp')
      .type('form')
      .send({ From: 'whatsapp:+919876543210', Body: `TRACK ${trackerCode}` });
    expect(twilioWaInbound.status).toBe(200);
    expect(twilioWaInbound.headers['content-type']).toContain('text/xml');
    expect(twilioWaInbound.text).toContain('<Message>');
    expect(twilioWaInbound.text).toContain('OP 1');
  });

  it('exposes Admin Live Comms status & 1-click test WhatsApp dispatch', async () => {
    const statusRes = await request
      .get('/api/v1/admin/live-comms/status')
      .set('Cookie', adminAuth.cookie);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.webhookUrls.twilioVoiceInbound).toContain('/api/v1/webhooks/twilio/voice');
    expect(statusRes.body.webhookUrls.metaWhatsappWebhook).toContain('/api/v1/webhooks/meta-whatsapp');

    const testWaRes = await request
      .post('/api/v1/admin/live-comms/test-whatsapp')
      .set('Cookie', adminAuth.cookie)
      .set('X-CSRF-Token', adminAuth.csrf)
      .send({ phone: '9876543210', language: 'en', includeCardImage: true });
    expect(testWaRes.status).toBe(201);
    expect(testWaRes.body.ok).toBe(true);
    expect(testWaRes.body.pngUrl).toContain('/api/v1/webhooks/sample-whatsapp-card.png');

    const hadVoiceFrom = Object.prototype.hasOwnProperty.call(process.env, 'TWILIO_VOICE_FROM');
    const prevVoiceFrom = process.env.TWILIO_VOICE_FROM;
    process.env.TWILIO_VOICE_FROM = '';
    try {
      const unconfiguredCallRes = await request
        .post('/api/v1/admin/live-comms/test-call')
        .set('Cookie', adminAuth.cookie)
        .set('X-CSRF-Token', adminAuth.csrf)
        .send({ phone: '9876543210', language: 'en' });
      expect(unconfiguredCallRes.status).toBe(400);
      expect(unconfiguredCallRes.body.error.code).toBe('TWILIO_NOT_CONFIGURED');
    } finally {
      if (hadVoiceFrom) process.env.TWILIO_VOICE_FROM = prevVoiceFrom;
      else delete process.env.TWILIO_VOICE_FROM;
    }
  });

  it('executes full 8-stage Real End-to-End Application Simulation and cleans up cleanly on reset', async () => {
    let ctx: Record<string, any> = {};
    let lastRes: any = null;

    for (let step = 0; step < 8; step += 1) {
      const stepRes = await request
        .post('/api/v1/simulation/step')
        .send({ scenarioId: 'fever_lab', stepIndex: step, context: ctx, preferredLanguage: 'en' });
      expect(stepRes.status, `Step ${step} failed: ${JSON.stringify(stepRes.body)}`).toBe(200);
      expect(stepRes.body.ok).toBe(true);
      expect(stepRes.body.stepIndex).toBe(step);
      ctx = stepRes.body.context;
      lastRes = stepRes.body;
    }

    expect(ctx.bookingCode).toBeTruthy();
    expect(ctx.visitId).toBeTruthy();
    expect(ctx.trackerCode).toBeTruthy();
    expect(ctx.medicineCode).toBeTruthy();
    expect(ctx.careCardToken).toBeTruthy();
    expect(lastRes.stageSummary.medicineHubUnlocked).toBe(true);
    expect(lastRes.whatsappThread.length).toBeGreaterThanOrEqual(4);

    const resetRes = await request
      .post('/api/v1/simulation/reset')
      .send({ createdIds: ctx.createdIds });
    expect(resetRes.status).toBe(200);
    expect(resetRes.body.ok).toBe(true);
    expect(resetRes.body.deletedCounts).toBeGreaterThan(0);

    const remainingVisit = await Visit.findById(ctx.visitId).lean();
    expect(remainingVisit).toBeNull();
  });

  it('enforces webhook signatures (Meta X-Hub-Signature-256, Twilio X-Twilio-Signature, production fail-closed)', async () => {
    const prevAppSecret = process.env.META_WA_APP_SECRET;
    const prevNodeEnv = process.env.NODE_ENV;
    const prevTwilioTok = process.env.TWILIO_AUTH_TOKEN;

    try {
      // 1. Meta secret set -> missing or bad signature must 401; valid SHA-256 HMAC must 200
      process.env.META_WA_APP_SECRET = 'test-meta-webhook-secret-123';
      const bodyObj = { entry: [] };
      const rawJson = JSON.stringify(bodyObj);

      const badMetaRes = await request
        .post('/api/v1/webhooks/meta-whatsapp')
        .set('Content-Type', 'application/json')
        .set('X-Hub-Signature-256', 'sha256=deadbeef')
        .send(rawJson);
      expect(badMetaRes.status).toBe(401);
      expect(badMetaRes.body.error.code).toBe('INVALID_SIGNATURE');

      const validSig = 'sha256=' + crypto.createHmac('sha256', process.env.META_WA_APP_SECRET).update(rawJson).digest('hex');
      const okMetaRes = await request
        .post('/api/v1/webhooks/meta-whatsapp')
        .set('Content-Type', 'application/json')
        .set('X-Hub-Signature-256', validSig)
        .send(rawJson);
      expect(okMetaRes.status).toBe(200);

      // 2. Production fail-closed when secrets are unset
      process.env.NODE_ENV = 'production';
      delete process.env.META_WA_APP_SECRET;
      const prodMissingMeta = await request
        .post('/api/v1/webhooks/meta-whatsapp')
        .send({ entry: [] });
      expect(prodMissingMeta.status).toBe(401);
      expect(prodMissingMeta.body.error.code).toBe('META_APP_SECRET_MISSING');

      delete process.env.TWILIO_AUTH_TOKEN;
      const prodMissingTwilio = await request
        .post('/api/v1/webhooks/twilio/voice')
        .type('form')
        .send({ CallSid: 'CA_prod_fail' });
      expect(prodMissingTwilio.status).toBe(401);
      expect(prodMissingTwilio.body.error.code).toBe('TWILIO_AUTH_MISSING');

      // 3. Invalid X-Twilio-Signature rejected with 401
      process.env.NODE_ENV = 'test';
      process.env.TWILIO_AUTH_TOKEN = 'twilio-secret-xyz';
      const badTwilioSig = await request
        .post('/api/v1/webhooks/twilio/voice')
        .set('X-Twilio-Signature', 'forged-signature')
        .type('form')
        .send({ CallSid: 'CA_bad_sig', From: '+919876543210' });
      expect(badTwilioSig.status).toBe(401);
      expect(badTwilioSig.body.error.code).toBe('INVALID_TWILIO_SIGNATURE');
    } finally {
      if (prevAppSecret !== undefined) process.env.META_WA_APP_SECRET = prevAppSecret;
      else delete process.env.META_WA_APP_SECRET;
      if (prevNodeEnv !== undefined) process.env.NODE_ENV = prevNodeEnv;
      else process.env.NODE_ENV = 'test';
      if (prevTwilioTok !== undefined) process.env.TWILIO_AUTH_TOKEN = prevTwilioTok;
      else delete process.env.TWILIO_AUTH_TOKEN;
    }
  });

  it('prevents XML/TwiML injection, malformed ObjectId crash, NoSQL regex injection, and enforces RBAC + CSRF', async () => {
    // 1. Malformed hospitalId query must not 500 CastError
    const badHospVoice = await request
      .post('/api/v1/webhooks/twilio/voice?hospitalId=not-an-objectid&language=en')
      .type('form')
      .send({
        CallSid: 'CA_inject_1',
        From: '+919876543210',
        SpeechResult: 'Name <Say>HACKED</Say> & "quoted" fever',
      });
    expect(badHospVoice.status).toBe(200);
    expect(badHospVoice.text).not.toContain('<Say>HACKED</Say>');

    // 2. Sample Care Card SVG/PNG neutralizes XSS and renders cleanly with PNG magic header
    const unsafeSvg = buildTestSampleWhatsAppCardSvg('<script>alert(1)</script>');
    expect(unsafeSvg).not.toContain('<script>');

    const t0 = Date.now();
    const pngRes = await request
      .get('/api/v1/webhooks/sample-whatsapp-card.png?clinic=%3Cscript%3Ealert(1)%3C/script%3E')
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(pngRes.status).toBe(200);
    expect(pngRes.headers['content-type']).toContain('image/png');
    expect((pngRes.body as Buffer).subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    expect(Date.now() - t0).toBeLessThan(3000);

    // 3. NoSQL regex injection guard on /simulation/reset
    const nosqlReset = await request
      .post('/api/v1/simulation/reset')
      .send({ createdIds: { appointmentId: '.*', visitId: 'bad-id' } });
    expect(nosqlReset.status).toBe(400);

    // 4. RBAC + CSRF enforcement on /admin/live-comms/*
    const unauthStatus = await request.get('/api/v1/admin/live-comms/status');
    expect(unauthStatus.status).toBe(401);

    const docAuth = await loginAs('doc-live@test.org');
    const docStatus = await request.get('/api/v1/admin/live-comms/status').set('Cookie', docAuth.cookie);
    expect(docStatus.status).toBe(403);

    const noCsrfSync = await request
      .post('/api/v1/admin/live-comms/sync-webhooks')
      .set('Cookie', adminAuth.cookie)
      .send({});
    expect(noCsrfSync.status).toBe(403);
  });

  it('auto-detects cloud host URLs when PUBLIC_BASE_URL=auto and auto-syncs Twilio webhooks safely', async () => {
    const prevPub = process.env.PUBLIC_BASE_URL;
    const prevRender = process.env.RENDER_EXTERNAL_URL;
    const prevRailway = process.env.RAILWAY_PUBLIC_DOMAIN;
    const prevFly = process.env.FLY_APP_NAME;
    const prevSid = process.env.TWILIO_ACCOUNT_SID;
    const prevTok = process.env.TWILIO_AUTH_TOKEN;
    const prevFrom = process.env.TWILIO_VOICE_FROM;

    try {
      process.env.PUBLIC_BASE_URL = 'auto';
      process.env.RENDER_EXTERNAL_URL = 'https://vaidyavani-opd.onrender.com/';
      expect(getPublicBaseUrl()).toBe('https://vaidyavani-opd.onrender.com');

      delete process.env.RENDER_EXTERNAL_URL;
      process.env.RAILWAY_PUBLIC_DOMAIN = 'vaidyavani.up.railway.app';
      expect(getPublicBaseUrl()).toBe('https://vaidyavani.up.railway.app');

      delete process.env.RAILWAY_PUBLIC_DOMAIN;
      process.env.FLY_APP_NAME = 'vaidyavani-clinic';
      expect(getPublicBaseUrl()).toBe('https://vaidyavani-clinic.fly.dev');

      delete process.env.FLY_APP_NAME;
      expect(
        getPublicBaseUrl({
          protocol: 'http',
          get: (h) => (
            h.toLowerCase() === 'x-forwarded-host'
              ? 'clinic.example.in'
              : h.toLowerCase() === 'x-forwarded-proto'
                ? 'https'
                : undefined
          ),
        }),
      ).toBe('https://clinic.example.in');

      // Localhost skips safely without calling Twilio
      const skipped = await syncTwilioWebhooksToBaseUrl('http://localhost:4000');
      expect(skipped.skipped).toBe(true);

      // Public HTTPS triggers mocked Twilio IncomingPhoneNumbers lookup & update
      process.env.TWILIO_ACCOUNT_SID = 'AC_TEST_123';
      process.env.TWILIO_AUTH_TOKEN = 'tok_test_456';
      process.env.TWILIO_VOICE_FROM = '+19795897383';

      const calls: Array<{ url: string; method: string; body?: string }> = [];
      vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({
          url: String(url),
          method: String(init?.method || 'GET'),
          body: init?.body ? String(init.body) : undefined,
        });
        if (!init?.method || init.method === 'GET') {
          return new Response(JSON.stringify({ incoming_phone_numbers: [{ sid: 'PN_MOCK_1' }] }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ sid: 'PN_MOCK_1', voice_url: 'https://clinic.example.in/api/v1/webhooks/twilio/voice' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }));

      const synced = await syncTwilioWebhooksToBaseUrl('https://clinic.example.in', { force: true });
      expect(synced.ok).toBe(true);
      expect(synced.voiceUrl).toBe('https://clinic.example.in/api/v1/webhooks/twilio/voice');
      expect(calls).toHaveLength(2);
      expect(calls[1].method).toBe('POST');
      expect(calls[1].body).toContain(encodeURIComponent('https://clinic.example.in/api/v1/webhooks/twilio/voice'));
    } finally {
      vi.unstubAllGlobals();
      const restore = (k: string, v: string | undefined) => {
        if (v !== undefined) process.env[k] = v;
        else delete process.env[k];
      };
      restore('PUBLIC_BASE_URL', prevPub);
      restore('RENDER_EXTERNAL_URL', prevRender);
      restore('RAILWAY_PUBLIC_DOMAIN', prevRailway);
      restore('FLY_APP_NAME', prevFly);
      restore('TWILIO_ACCOUNT_SID', prevSid);
      restore('TWILIO_AUTH_TOKEN', prevTok);
      restore('TWILIO_VOICE_FROM', prevFrom);
    }
  });

  it('exposes telephony info on public roster and supports free PSTN AI voice-callback with cooldown', async () => {
    const rosterRes = await request.get('/api/v1/booking/public/roster');
    expect(rosterRes.status).toBe(200);
    expect(rosterRes.body.telephony).toBeDefined();
    expect(rosterRes.body.telephony.whatsappProvider).toBeTypeOf('string');

    const badPhone = await request
      .post('/api/v1/booking/public/voice-callback')
      .send({ phone: '123', language: 'en' });
    expect(badPhone.status).toBe(400);
    expect(badPhone.body.error.code).toBe('INVALID_PHONE');

    const prevSid = process.env.TWILIO_ACCOUNT_SID;
    const prevTok = process.env.TWILIO_AUTH_TOKEN;
    const prevFrom = process.env.TWILIO_VOICE_FROM;
    const prevPub = process.env.PUBLIC_BASE_URL;

    try {
      process.env.TWILIO_ACCOUNT_SID = 'AC_CB_1';
      process.env.TWILIO_AUTH_TOKEN = 'tok_cb_1';
      process.env.TWILIO_VOICE_FROM = '+19795897383';
      process.env.PUBLIC_BASE_URL = 'https://vaidyavani-live.onrender.com';

      vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ sid: 'CA_CB_MOCK_1', status: 'queued' }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      })));

      const okRes = await request
        .post('/api/v1/booking/public/voice-callback')
        .send({ phone: '9000746870', language: 'hi' });
      expect(okRes.status).toBe(201);
      expect(okRes.body.ok).toBe(true);
      expect(okRes.body.call.callSid).toBe('CA_CB_MOCK_1');

      const cooldownRes = await request
        .post('/api/v1/booking/public/voice-callback')
        .send({ phone: '+919000746870', language: 'hi' });
      expect(cooldownRes.status).toBe(429);
      expect(cooldownRes.body.error.code).toBe('CALLBACK_COOLDOWN');
    } finally {
      vi.unstubAllGlobals();
      const restore = (k: string, v: string | undefined) => {
        if (v !== undefined) process.env[k] = v;
        else delete process.env[k];
      };
      restore('TWILIO_ACCOUNT_SID', prevSid);
      restore('TWILIO_AUTH_TOKEN', prevTok);
      restore('TWILIO_VOICE_FROM', prevFrom);
      restore('PUBLIC_BASE_URL', prevPub);
    }
  });
});

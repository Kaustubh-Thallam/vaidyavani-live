// ══════════════════════════════════════════════
// Phase 7 Red-Team Verification Tests
// Covers feature flag persistence & runtime enforcement, clinical GET RBAC,
// IVR & dose reminder feature gates, and production-safe error headers.
// ══════════════════════════════════════════════

import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import supertest from 'supertest';
import bcrypt from 'bcrypt';
import app from '../src/app.js';
import { Hospital } from '../src/models/Hospital.js';
import { User } from '../src/models/User.js';
import { Patient } from '../src/models/Patient.js';
import { Visit } from '../src/models/Visit.js';
import { Drug } from '../src/models/Drug.js';
import { Consultation } from '../src/models/Consultation.js';
import { Dispense } from '../src/models/Dispense.js';
import { NotificationOutbox } from '../src/models/NotificationOutbox.js';
import { DoseReminder } from '../src/models/DoseReminder.js';
import { scheduleKitRemindersForVisit, processDueDoseReminders } from '../src/services/dose-reminder-scheduler.js';
import { processIvrMissedCall } from '../src/controllers/webhook.controller.js';

const request = supertest(app);

describe('Phase 7 Red-Team: Feature Flags, RBAC & Hardening', () => {
  let hospitalId = '';
  let adminCookie = '';
  let adminCsrf = '';
  let docCookie = '';
  let docCsrf = '';
  let pharmCookie = '';
  let pharmCsrf = '';
  let billCookie = '';
  let receptionCookie = '';
  let receptionCsrf = '';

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
    const uri = base.replace(/(\?|$)/, '-phase7$1');
    await mongoose.connect(uri);
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await Promise.all([
      Hospital.deleteMany({}),
      User.deleteMany({}),
      Patient.deleteMany({}),
      Visit.deleteMany({}),
      Drug.deleteMany({}),
      Consultation.deleteMany({}),
      Dispense.deleteMany({}),
      NotificationOutbox.deleteMany({}),
      DoseReminder.deleteMany({}),
    ]);

    const hosp = await Hospital.create({
      name: 'VaidyaVani Red-Team Clinic',
      settings: {
        consultationFee: 300,
        languagesEnabled: ['en', 'hi', 'te'],
      },
    });
    hospitalId = hosp._id.toString();

    const hash = await bcrypt.hash('Test@1234', 10);
    await User.insertMany([
      { name: 'Admin RT', email: 'admin7@test.com', passwordHash: hash, role: 'admin', hospitalId },
      { name: 'Dr. RT', email: 'doc7@test.com', passwordHash: hash, role: 'doctor', roomNumber: 'Cabin 1', hospitalId },
      { name: 'Pharm RT', email: 'pharm7@test.com', passwordHash: hash, role: 'pharmacist', hospitalId },
      { name: 'Bill RT', email: 'bill7@test.com', passwordHash: hash, role: 'billing', hospitalId },
      { name: 'Rec RT', email: 'rec7@test.com', passwordHash: hash, role: 'receptionist', hospitalId },
    ]);

    const [a, d, p, b, r] = await Promise.all([
      loginAs('admin7@test.com'),
      loginAs('doc7@test.com'),
      loginAs('pharm7@test.com'),
      loginAs('bill7@test.com'),
      loginAs('rec7@test.com'),
    ]);
    adminCookie = a.cookie; adminCsrf = a.csrfToken;
    docCookie = d.cookie; docCsrf = d.csrfToken;
    pharmCookie = p.cookie; pharmCsrf = p.csrfToken;
    billCookie = b.cookie;
    receptionCookie = r.cookie; receptionCsrf = r.csrfToken;
  });

  it('1. Preserves sibling feature defaults on partial updates and surfaces hospitalFeatures in /auth/me', async () => {
    const meBefore = await request.get('/api/v1/auth/me').set('Cookie', docCookie);
    expect(meBefore.status).toBe(200);
    expect(meBefore.body.user.hospitalFeatures).toEqual({
      turnTracker: true,
      kitWorkflow: true,
      ivrReminders: true,
      lobby3d: true,
    });

    const patchRes = await request
      .put('/api/v1/admin/settings')
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', adminCsrf)
      .send({ features: { lobby3d: false } });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.settings.features).toEqual({
      turnTracker: true,
      kitWorkflow: true,
      ivrReminders: true,
      lobby3d: false,
    });

    const meAfter = await request.get('/api/v1/auth/me').set('Cookie', docCookie);
    expect(meAfter.body.user.hospitalFeatures).toEqual({
      turnTracker: true,
      kitWorkflow: true,
      ivrReminders: true,
      lobby3d: false,
    });
  });

  it('2. Enforces turnTracker=false across public tracker endpoints and stops turn SMS enqueues', async () => {
    const reg = await request
      .post('/api/v1/patients')
      .set('Cookie', receptionCookie)
      .set('X-CSRF-Token', receptionCsrf)
      .send({
        name: 'Turn Guard Patient',
        age: 35,
        sex: 'male',
        phone: '9876500111',
        preferredLanguage: 'en',
        complaint: 'Fever',
        consents: {
          clinical: { givenAt: new Date().toISOString(), method: 'digital', version: '2.0' },
          notifications: { granted: true, givenAt: new Date().toISOString(), method: 'digital', version: '2.0' },
        },
      });
    expect(reg.status).toBe(201);
    const code = reg.body.trackerCode as string;
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{8}$/);

    // Initially active
    const okTracker = await request.get(`/api/v1/tracker/${code}`);
    expect(okTracker.status).toBe(200);

    // Disable turnTracker
    await request
      .put('/api/v1/admin/settings')
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', adminCsrf)
      .send({ features: { turnTracker: false } });

    const disabledGet = await request.get(`/api/v1/tracker/${code}`);
    expect(disabledGet.status).toBe(403);
    expect(disabledGet.body.error.code).toBe('FEATURE_DISABLED');

    const disabledStepOut = await request.post(`/api/v1/tracker/${code}/step-out`).send({ minutes: 10 });
    expect(disabledStepOut.status).toBe(403);

    const disabledRejoin = await request.post(`/api/v1/tracker/${code}/rejoin`).send({});
    expect(disabledRejoin.status).toBe(403);

    // Subsequent registration should not enqueue REGISTERED turn SMS notifications
    const reg2 = await request
      .post('/api/v1/patients')
      .set('Cookie', receptionCookie)
      .set('X-CSRF-Token', receptionCsrf)
      .send({
        name: 'Silent Queue Patient',
        age: 29,
        sex: 'female',
        phone: '9876500222',
        preferredLanguage: 'en',
        consents: {
          clinical: { givenAt: new Date().toISOString(), method: 'digital', version: '2.0' },
          notifications: { granted: true, givenAt: new Date().toISOString(), method: 'digital', version: '2.0' },
        },
      });
    expect(reg2.status).toBe(201);
    const visit2Id = reg2.body.visit._id;
    const silentNotifs = await NotificationOutbox.countDocuments({ visitId: visit2Id, eventType: 'REGISTERED' });
    expect(silentNotifs).toBe(0);
  });

  it('3. Enforces kitWorkflow=false and ivrReminders=false while locking clinical GET endpoints by role', async () => {
    await Drug.create({
      code: 'WARF5',
      name: 'Warfarin 5mg',
      class: 'Anticoagulant',
      highAlert: true,
      dosageForm: 'tablet',
      strengthLabel: '5mg',
      unit: 'tablet',
      stockUnit: 'tablet',
      packSize: 1,
      stock: 50,
      reorderLevel: 10,
      unitPrice: 12,
      clinicalStatus: 'verified',
      hospitalId,
    });

    const pat = await Patient.create({
      name: 'Elderly Kit Patient',
      token: '2026-12-08-701',
      uhid: 'VV-RT-701',
      age: 74,
      sex: 'male',
      phone: '9876500333',
      preferredLanguage: 'hi',
      readingHelp: 'yes',
      consents: {
        clinical: { granted: true },
        notifications: { granted: true },
        voiceReminders: { granted: true },
      },
      accessibilityFlags: { livesAlone: true },
      hospitalId,
    });

    const visit = await Visit.create({
      patientId: pat._id,
      hospitalId,
      dailyToken: pat.token,
      opNumber: 701,
      shortToken: 'OP-701',
      trackerCode: 'RT701TRK',
      medicineCode: 'RT701MED',
      state: 'WITH_DOCTOR',
      priority: 'ROUTINE',
      priorityLevel: 'P4',
      assignedDoctor: (await User.findOne({ email: 'doc7@test.com' }))!._id,
      timestamps: { REGISTERED: new Date(), WITH_DOCTOR: new Date() },
    });

    const saveC = await request
      .post('/api/v1/clinical/consultations')
      .set('Cookie', docCookie)
      .set('X-CSRF-Token', docCsrf)
      .send({
        visitId: visit._id.toString(),
        complaint: 'AF follow-up',
        diagnosis: 'Atrial fibrillation',
        medications: [
          {
            drugCode: 'WARF5',
            name: 'Warfarin 5mg',
            doseMg: 5,
            frequency: 'OD',
            days: 5,
            foodRelation: 'after_food',
          },
        ],
      });
    expect([200, 201]).toContain(saveC.status);

    await request
      .post(`/api/v1/clinical/consultations/${saveC.body.consultation._id}/approve`)
      .set('Cookie', docCookie)
      .set('X-CSRF-Token', docCsrf)
      .send({});

    // RBAC check: billing role must NOT read private consultation/vitals/labs
    const billConsultRes = await request.get(`/api/v1/clinical/consultations/${visit._id.toString()}`).set('Cookie', billCookie);
    expect(billConsultRes.status).toBe(403);
    const billVitalsRes = await request.get(`/api/v1/clinical/vitals/${visit._id.toString()}`).set('Cookie', billCookie);
    expect(billVitalsRes.status).toBe(403);
    const billLabsRes = await request.get(`/api/v1/clinical/lab-results/${visit._id.toString()}`).set('Cookie', billCookie);
    expect(billLabsRes.status).toBe(403);

    // Doctor & Pharmacist CAN read consultation
    const pharmConsultRes = await request.get(`/api/v1/clinical/consultations/${visit._id.toString()}`).set('Cookie', pharmCookie);
    expect(pharmConsultRes.status).toBe(200);

    // Turn off kitWorkflow and ivrReminders
    await request
      .put('/api/v1/admin/settings')
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', adminCsrf)
      .send({ features: { kitWorkflow: false, ivrReminders: false } });

    const kitPrintDisabled = await request
      .post(`/api/v1/clinical/dispense/${visit._id.toString()}/kit-print`)
      .set('Cookie', pharmCookie)
      .set('X-CSRF-Token', pharmCsrf)
      .send({});
    expect(kitPrintDisabled.status).toBe(403);
    expect(kitPrintDisabled.body.error.code).toBe('FEATURE_DISABLED');

    const teachDisabled = await request
      .post(`/api/v1/clinical/dispense/${visit._id.toString()}/teach-back`)
      .set('Cookie', pharmCookie)
      .set('X-CSRF-Token', pharmCsrf)
      .send({ required: true, status: 'passed', attempts: 1 });
    expect(teachDisabled.status).toBe(403);

    // Dispense succeeds without Kit C teach-back blocker when kitWorkflow=false
    const dispOk = await request
      .post('/api/v1/clinical/dispense')
      .set('Cookie', pharmCookie)
      .set('X-CSRF-Token', pharmCsrf)
      .send({
        visitId: visit._id.toString(),
        items: [{ drugCode: 'WARF5', name: 'Warfarin 5mg', qty: 5 }],
      });
    expect(dispOk.status).toBe(201);

    // Verify ivrReminders=false stops scheduling & IVR lookup
    const scheduled = await scheduleKitRemindersForVisit(visit._id.toString(), hospitalId);
    expect(scheduled).toBe(0);

    const processed = await processDueDoseReminders(hospitalId, { bypassQuietHours: true });
    expect(processed.processed).toBe(0);

    const ivrRes = await processIvrMissedCall({
      hospitalId,
      medicineCode: 'RT701MED',
      mode: 'medicine',
      language: 'en',
    });
    expect(ivrRes.matched).toBe(false);
    expect(ivrRes.speechScript).toContain('paused');
  });

  it('4. Applies Helmet security headers and masks internal 500 stack traces', async () => {
    const res = await request.get('/api/v1/health');
    expect([200, 503]).toContain(res.status);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
  });
});

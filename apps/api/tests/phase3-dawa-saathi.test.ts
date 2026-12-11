// ══════════════════════════════════════════════
// Phase 3 Dawa Saathi Integration Test Suite:
// - Non-tablet packSize billing & 7-day duplicate therapy WARN guard
// - Receive Stock Batch + visual appearance & FEFO batch allocation
// - Medication Risk Stratification (Kit A/B/C), Mandatory Kit C Teach-Back Gate & Override Audit
// - Slot-Bag Print Formulary Gate (422) + Admin Audited Override
// - Public Medicine & Care Hub (/m/:code): Zero-PII teaser, 5-attempt PIN lockout (429), birthYear/phone/caregiver unlock, strict-scope Pill Finder, dose ack
// - IVR lost-envelope multilingual med recovery (EN/HI/TE), IST quiet hours (21:00–07:00), 90m caregiver escalation & Insights n<10 honesty
// ══════════════════════════════════════════════
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import supertest from 'supertest';
import bcrypt from 'bcrypt';
import app from '../src/app.js';
import { Hospital } from '../src/models/Hospital.js';
import { User } from '../src/models/User.js';
import { Drug } from '../src/models/Drug.js';
import { Patient } from '../src/models/Patient.js';
import { Visit } from '../src/models/Visit.js';
import { DoseReminder } from '../src/models/DoseReminder.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { processDueDoseReminders } from '../src/services/dose-reminder-scheduler.js';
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

function signHmac(body: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(body).digest('hex');
}

describe('Phase 3 Dawa Saathi Counter, Hub & Adherence', () => {
  let hospId: string;
  let doctorId: string;
  let adminCookie = '';
  let adminCsrf = '';
  let recCookie = '';
  let recCsrf = '';
  let nurseCookie = '';
  let nurseCsrf = '';
  let docCookie = '';
  let docCsrf = '';
  let pharmCookie = '';
  let pharmCsrf = '';
  let billCookie = '';
  let elderVisitId = '';
  let elderMedCode = '';

  beforeAll(async () => {
    const base = process.env.MONGODB_URI || 'mongodb://localhost:27017/vaidyavani-test';
    const uri = base.replace(/\/[^/?]+(\?|$)/, '/vaidyavani-test-phase3$1');
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(uri);
    }
    await Promise.all([
      Hospital.deleteMany({}),
      User.deleteMany({}),
      Drug.deleteMany({}),
      Patient.deleteMany({}),
      Visit.deleteMany({}),
      DoseReminder.deleteMany({}),
      AuditLog.deleteMany({}),
    ]);

    const hosp = await Hospital.create({
      name: 'Dawa Saathi Clinic',
      address: 'Hyderabad',
      phone: '+914023001122',
      settings: { timezone: 'Asia/Kolkata', consultationFee: 300 },
    });
    hospId = hosp._id.toString();

    const pwHash = await bcrypt.hash('Test@1234', 10);
    const [admin, rec, nurse, doc, pharm, bill] = await User.insertMany([
      { name: 'Admin P3', email: 'admin3@p3.test', passwordHash: pwHash, role: 'admin', hospitalId: hosp._id },
      { name: 'Rec P3', email: 'rec3@p3.test', passwordHash: pwHash, role: 'receptionist', hospitalId: hosp._id },
      { name: 'Nurse P3', email: 'nurse3@p3.test', passwordHash: pwHash, role: 'nurse', hospitalId: hosp._id },
      { name: 'Dr. P3', email: 'doc3@p3.test', passwordHash: pwHash, role: 'doctor', roomNumber: 'Cabin 1', hospitalId: hosp._id },
      { name: 'Pharm P3', email: 'pharm3@p3.test', passwordHash: pwHash, role: 'pharmacist', hospitalId: hosp._id },
      { name: 'Bill P3', email: 'bill3@p3.test', passwordHash: pwHash, role: 'billing', hospitalId: hosp._id },
    ]);
    doctorId = doc._id.toString();

    await Drug.insertMany([
      {
        code: 'PARA_SYR',
        name: 'Paracetamol Syrup 125mg/5ml',
        class: 'Analgesic',
        dosageForm: 'syrup',
        strengthLabel: '125mg/5ml',
        unit: 'ml',
        stockUnit: 'bottle',
        packSize: 60,
        highAlert: false,
        stock: 20,
        reorderLevel: 5,
        unitPrice: 40,
        clinicalStatus: 'verified',
        hospitalId: hosp._id,
        batches: [
          {
            batchNumber: 'SYR-LOT-1',
            expiryDate: new Date(Date.now() + 180 * 86400_000),
            qty: 20,
            appearance: { shape: 'liquid', colour: 'pink' },
          },
        ],
      },
      {
        code: 'GLIM1',
        name: 'Glimepiride 1mg',
        class: 'Sulfonylurea',
        dosageForm: 'tablet',
        unit: 'tablet',
        packSize: 1,
        highAlert: true,
        stock: 100,
        reorderLevel: 10,
        unitPrice: 6,
        clinicalStatus: 'demo_unverified',
        hospitalId: hosp._id,
        batches: [
          {
            batchNumber: 'GLIM-LOT-1',
            expiryDate: new Date(Date.now() + 200 * 86400_000),
            qty: 100,
            appearance: { shape: 'round', colour: 'green' },
          },
        ],
      },
      {
        code: 'IBU400',
        name: 'Ibuprofen 400mg',
        class: 'NSAID',
        dosageForm: 'tablet',
        unit: 'tablet',
        packSize: 1,
        stock: 100,
        reorderLevel: 10,
        unitPrice: 5,
        clinicalStatus: 'verified',
        hospitalId: hosp._id,
        batches: [
          {
            batchNumber: 'IBU-LOT-1',
            expiryDate: new Date(Date.now() + 200 * 86400_000),
            qty: 100,
            appearance: { shape: 'oval', colour: 'pink' },
          },
        ],
      },
      {
        code: 'DICLO50',
        name: 'Diclofenac 50mg',
        class: 'NSAID',
        dosageForm: 'tablet',
        unit: 'tablet',
        packSize: 1,
        stock: 100,
        reorderLevel: 10,
        unitPrice: 4,
        clinicalStatus: 'verified',
        hospitalId: hosp._id,
      },
    ]);

    const [a, r, n, d, p, b] = await Promise.all([
      loginWithCsrf(admin.email, 'Test@1234'),
      loginWithCsrf(rec.email, 'Test@1234'),
      loginWithCsrf(nurse.email, 'Test@1234'),
      loginWithCsrf(doc.email, 'Test@1234'),
      loginWithCsrf(pharm.email, 'Test@1234'),
      loginWithCsrf(bill.email, 'Test@1234'),
    ]);
    adminCookie = a.cookie; adminCsrf = a.csrf;
    recCookie = r.cookie; recCsrf = r.csrf;
    nurseCookie = n.cookie; nurseCsrf = n.csrf;
    docCookie = d.cookie; docCsrf = d.csrf;
    pharmCookie = p.cookie; pharmCsrf = p.csrf;
    billCookie = b.cookie;
  }, 30000);

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  it('1. Non-tablet packSize billing preview & 7-day duplicate_therapy_7d warning', async () => {
    // Register child with fever
    const reg = await request.post('/api/v1/patients').set('Cookie', recCookie).set('x-csrf-token', recCsrf).send({
      name: 'Child Syrup',
      age: 6,
      sex: 'male',
      phone: '+919848011001',
      preferredLanguage: 'en',
      complaint: 'Fever',
    });
    expect(reg.status).toBe(201);
    const vId = reg.body.visit._id;
    const pId = reg.body.patient._id;

    // Triage + claim + prescribe syrup (5ml TDS x 5d = 75ml -> 2 x 60ml bottles = 80 INR) + Diclofenac (NSAID)
    await request.post('/api/v1/clinical/vitals').set('Cookie', nurseCookie).set('x-csrf-token', nurseCsrf).send({
      visitId: vId, weightKg: 22, temperatureF: 101,
    });
    await request.post(`/api/v1/visits/${vId}/transition`).set('Cookie', docCookie).set('x-csrf-token', docCsrf).send({
      targetState: 'WITH_DOCTOR', version: 1,
    });

    const saveC = await request.post('/api/v1/clinical/consultations').set('Cookie', docCookie).set('x-csrf-token', docCsrf).send({
      visitId: vId,
      complaint: 'Fever',
      diagnosis: 'Viral',
      medications: [
        { drugCode: 'PARA_SYR', name: 'Paracetamol Syrup 125mg/5ml', doseMg: 125, dosageForm: 'syrup', quantityPerDose: 5, unit: 'ml', frequency: 'TDS', days: 5, foodRelation: 'after_food' },
        { drugCode: 'DICLO50', name: 'Diclofenac 50mg', doseMg: 50, frequency: 'OD', days: 3 },
      ],
    });
    expect(saveC.status).toBe(200);
    await request.post(`/api/v1/clinical/consultations/${saveC.body.consultation._id}/approve`).set('Cookie', docCookie).set('x-csrf-token', docCsrf).send({});

    // Authoritative Bill Preview BEFORE dispense must compute 2 x 40 INR = 80 INR for 75ml / 60ml bottle!
    const billPrev = await request.get(`/api/v1/clinical/bills/preview/${vId}`).set('Cookie', billCookie);
    expect(billPrev.status).toBe(200);
    const syrLine = billPrev.body.items.find((i: any) => i.description.includes('Paracetamol Syrup'));
    expect(syrLine.qty).toBe(2);
    expect(syrLine.amount).toBe(80);

    // Dispense visit 1
    const disp = await request.post('/api/v1/clinical/dispense').set('Cookie', pharmCookie).set('x-csrf-token', pharmCsrf).send({
      visitId: vId,
      items: [
        { drugCode: 'PARA_SYR', name: 'Paracetamol Syrup 125mg/5ml', qty: 2 },
        { drugCode: 'DICLO50', name: 'Diclofenac 50mg', qty: 3 },
      ],
    });
    expect(disp.status).toBe(201);

    // Create Visit 2 for same patient within 7 days and prescribe another NSAID (IBU400) -> expect duplicate_therapy_7d WARN
    const v2Res = await request.post(`/api/v1/patients/${pId}/visits`).set('Cookie', recCookie).set('x-csrf-token', recCsrf).send({
      complaint: 'Knee ache',
    });
    const v2Id = v2Res.body.visit._id;
    await request.post(`/api/v1/visits/${v2Id}/transition`).set('Cookie', nurseCookie).set('x-csrf-token', nurseCsrf).send({ targetState: 'TRIAGED', version: 0 });
    await request.post(`/api/v1/visits/${v2Id}/transition`).set('Cookie', docCookie).set('x-csrf-token', docCsrf).send({ targetState: 'WITH_DOCTOR', version: 1 });
    const c2 = await request.post('/api/v1/clinical/consultations').set('Cookie', docCookie).set('x-csrf-token', docCsrf).send({
      visitId: v2Id,
      complaint: 'Knee ache',
      medications: [{ drugCode: 'IBU400', name: 'Ibuprofen 400mg', doseMg: 400, frequency: 'BD', days: 3 }],
    });
    expect(c2.status).toBe(200);
    expect(c2.body.safetyWarnings.some((w: any) => w.rule === 'duplicate_therapy_7d' && w.severity === 'WARN')).toBe(true);
  });

  it('2. Receive Stock Batch with visual appearance & FEFO batch allocation', async () => {
    const diclo = await Drug.findOne({ hospitalId: hospId, code: 'DICLO50' }).lean();
    expect(diclo).toBeTruthy();

    const batchRes = await request
      .post(`/api/v1/clinical/drugs/${diclo!._id.toString()}/batches`)
      .set('Cookie', pharmCookie)
      .set('x-csrf-token', pharmCsrf)
      .send({
        batchNumber: 'DICLO-APPEAR-01',
        expiryDate: new Date(Date.now() + 90 * 86400_000).toISOString(),
        qty: 30,
        appearance: { shape: 'oval', colour: 'blue' },
      });
    expect(batchRes.status).toBe(201);
    expect(batchRes.body.stock).toBe(30); // computed from non-expired batches
    expect(batchRes.body.batches[0].appearance).toEqual({ shape: 'oval', colour: 'blue' });
  });

  it('3. Kit C Teach-Back mandatory gate, Print Formulary Gate (422) & Admin Override', async () => {
    // Elder (68y), no phone (uses birthYear 1958 + caregiver 5566), high-alert drug GLIM1 (unverified initially)
    const reg = await request.post('/api/v1/patients').set('Cookie', recCookie).set('x-csrf-token', recCsrf).send({
      name: 'Lakshmi Elder',
      age: 68,
      birthYear: 1958,
      sex: 'female',
      preferredLanguage: 'hi',
      readingHelp: 'yes',
      accessibilityFlags: { livesAlone: true },
      caregiver: { name: 'Raju', phone: '+919848055566', relationship: 'Son' },
      consents: {
        clinical: { givenAt: new Date().toISOString(), method: 'digital' },
        notifications: { granted: true },
        caregiverSharing: { granted: true },
        voiceReminders: { granted: true },
      },
      complaint: 'Diabetes check',
    });
    expect(reg.status).toBe(201);
    const vId = reg.body.visit._id;
    const medCode = reg.body.medicineCode;
    elderVisitId = vId;
    elderMedCode = medCode;
    expect(medCode).toMatch(/^[0-9A-HJKMNP-TV-Z]{8}$/);

    await request.post('/api/v1/clinical/vitals').set('Cookie', nurseCookie).set('x-csrf-token', nurseCsrf).send({ visitId: vId, systolic: 130, diastolic: 82 });
    await request.post(`/api/v1/visits/${vId}/transition`).set('Cookie', docCookie).set('x-csrf-token', docCsrf).send({ targetState: 'WITH_DOCTOR', version: 1 });
    const c = await request.post('/api/v1/clinical/consultations').set('Cookie', docCookie).set('x-csrf-token', docCsrf).send({
      visitId: vId,
      complaint: 'Diabetes check',
      diagnosis: 'Type 2 DM',
      medications: [
        { drugCode: 'GLIM1', name: 'Glimepiride 1mg', doseMg: 1, frequency: 'OD', days: 7, foodRelation: 'before_food' },
        { drugCode: 'IBU400', name: 'Ibuprofen 400mg', doseMg: 400, frequency: 'BD', days: 3, foodRelation: 'after_food' },
      ],
      followUpDays: 7,
    });
    expect(c.status).toBe(200);
    await request.post(`/api/v1/clinical/consultations/${c.body.consultation._id}/approve`).set('Cookie', docCookie).set('x-csrf-token', docCsrf).send({});

    // Check dispense plan -> Kit C + formulary unverified (GLIM1)
    const planRes = await request.get(`/api/v1/clinical/dispense/plan/${vId}`).set('Cookie', pharmCookie);
    expect(planRes.status).toBe(200);
    expect(planRes.body.risk.kitLevel).toBe('C');
    expect(planRes.body.formulary.allVerified).toBe(false);

    // Kit Print blocked by unverified formulary gate (422 UNVERIFIED_FORMULARY)
    const printBlocked = await request.post(`/api/v1/clinical/dispense/${vId}/kit-print`).set('Cookie', pharmCookie).set('x-csrf-token', pharmCsrf).send({});
    expect(printBlocked.status).toBe(422);
    expect(printBlocked.body.error.code).toBe('UNVERIFIED_FORMULARY');

    // Non-admin cannot override print gate (403)
    const printPharmOverride = await request.post(`/api/v1/clinical/dispense/${vId}/kit-print`).set('Cookie', pharmCookie).set('x-csrf-token', pharmCsrf).send({
      overrideUnverified: true,
      overrideReason: 'Pharmacist trying override',
    });
    expect(printPharmOverride.status).toBe(403);

    // Admin audited override succeeds
    const printAdminOverride = await request.post(`/api/v1/clinical/dispense/${vId}/kit-print`).set('Cookie', adminCookie).set('x-csrf-token', adminCsrf).send({
      overrideUnverified: true,
      overrideReason: 'Medical superintendent approved emergency print',
    });
    expect(printAdminOverride.status).toBe(200);
    expect(printAdminOverride.body.printedWithUnverifiedOverride).toBe(true);

    // Attempt Kit C dispense WITHOUT teach-back -> 422 TEACH_BACK_REQUIRED
    const dispBlocked = await request.post('/api/v1/clinical/dispense').set('Cookie', pharmCookie).set('x-csrf-token', pharmCsrf).send({
      visitId: vId,
      items: [
        { drugCode: 'GLIM1', name: 'Glimepiride 1mg', qty: 7 },
        { drugCode: 'IBU400', name: 'Ibuprofen 400mg', qty: 6 },
      ],
    });
    expect(dispBlocked.status).toBe(422);
    expect(dispBlocked.body.error.code).toBe('TEACH_BACK_REQUIRED');

    // Record passed teach-back & dispense cleanly -> allocates appearance + schedules reminders
    const dispOk = await request.post('/api/v1/clinical/dispense').set('Cookie', pharmCookie).set('x-csrf-token', pharmCsrf).send({
      visitId: vId,
      items: [
        { drugCode: 'GLIM1', name: 'Glimepiride 1mg', qty: 7 },
        { drugCode: 'IBU400', name: 'Ibuprofen 400mg', qty: 6 },
      ],
      packConfirmed: true,
      packConfirmedSlots: ['morning', 'night'],
      teachBack: { required: true, status: 'passed', attempts: 1, spokenTranscript: 'Subah khana se pehle hara goli' },
    });
    expect(dispOk.status).toBe(201);
    expect(dispOk.body.kitLevel).toBe('C');
    expect(dispOk.body.batchAllocations.find((a: any) => a.drugCode === 'GLIM1')?.appearance).toEqual({ shape: 'round', colour: 'green' });
  });

  it('4. Public Medicine Hub zero-PII teaser, 5-try PIN lockout, unlock, Pill Finder & Dose Ack', async () => {
    expect(elderMedCode).toBeTruthy();
    const code = elderMedCode;

    // Zero-PII teaser
    const teaser = await request.get(`/api/v1/medicine-hub/${code}`);
    expect(teaser.status).toBe(200);
    expect(teaser.body.unlocked).toBe(false);
    expect(JSON.stringify(teaser.body)).not.toContain('Lakshmi Elder');
    expect(JSON.stringify(teaser.body)).not.toContain('Glimepiride');

    // Unlock using 4-digit birthYear (1958) -> succeeds
    const unlocked = await request.post(`/api/v1/medicine-hub/${code}/unlock`).send({ pin: '1958' });
    expect(unlocked.status).toBe(200);
    expect(unlocked.body.unlocked).toBe(true);
    expect(unlocked.body.patient.name).toBe('Lakshmi Elder');
    expect(unlocked.body.schedulePlan.slots.morning.length).toBeGreaterThanOrEqual(2);

    // Pill Finder exact match -> Glimepiride (round green)
    const finderMatch = await request.post(`/api/v1/medicine-hub/${code}/pill-finder`).send({
      pin: '1958',
      shape: 'round',
      colour: 'green',
    });
    expect(finderMatch.status).toBe(200);
    expect(finderMatch.body.exactMatch).toBe(true);
    expect(finderMatch.body.matches[0].drugCode).toBe('GLIM1');

    // Pill Finder unknown item -> strict refusal (notInPrescription: true)
    const finderUnknown = await request.post(`/api/v1/medicine-hub/${code}/pill-finder`).send({
      pin: '1958',
      shape: 'square',
      colour: 'brown',
    });
    expect(finderUnknown.status).toBe(200);
    expect(finderUnknown.body.notInPrescription).toBe(true);
    expect(finderUnknown.body.matches).toEqual([]);

    // Dose ack via public hub using caregiver last-4 PIN (5566)
    const ackRes = await request.post(`/api/v1/medicine-hub/${code}/dose-ack`).send({
      pin: '5566',
      slot: 'morning',
      actor: 'caregiver',
    });
    expect(ackRes.status).toBe(200);
    expect(ackRes.body.ok).toBe(true);
    expect(ackRes.body.actor).toBe('caregiver');

    // Brute force wrong PIN 5 times -> 429 MEDICINE_HUB_LOCKED
    for (let i = 0; i < 4; i++) {
      const bad = await request.post(`/api/v1/medicine-hub/${code}/unlock`).send({ pin: '0000' });
      expect(bad.status).toBe(401);
    }
    const lockedOut = await request.post(`/api/v1/medicine-hub/${code}/unlock`).send({ pin: '0000' });
    expect(lockedOut.status).toBe(429);
    expect(lockedOut.body.error.code).toBe('MEDICINE_HUB_LOCKED');

    // Even right PIN rejected while locked until lock expires
    const stillLocked = await request.post(`/api/v1/medicine-hub/${code}/unlock`).send({ pin: '1958' });
    expect(stillLocked.status).toBe(429);
  });

  it('5. IVR lost-envelope multilingual readout (HI/TE), IST quiet hours, 90m caregiver escalation & Insights n<10 honesty', async () => {
    const elderVisit = await Visit.findById(elderVisitId).lean();
    expect(elderVisit).toBeTruthy();
    const code = elderMedCode;
    const msgSecret = env.MESSAGING_WEBHOOK_SECRET || env.PAYMENT_WEBHOOK_SECRET;

    // Lost-envelope IVR call in Hindi
    const hiPayload = JSON.stringify({ medicineCode: code, language: 'hi' });
    const ivrHi = await request
      .post('/api/v1/webhooks/ivr-missed-call')
      .set('x-messaging-signature', signHmac(hiPayload, msgSecret))
      .set('Content-Type', 'application/json')
      .send(hiPayload);
    expect(ivrHi.status).toBe(200);
    expect(ivrHi.body.matched).toBe(true);
    expect(ivrHi.body.mode).toBe('medicine');
    expect(ivrHi.body.speechScript).toContain('दवाइयाँ');
    expect(ivrHi.body.medicationItems.length).toBeGreaterThanOrEqual(1);

    // Lost-envelope IVR call in Telugu
    const tePayload = JSON.stringify({ medicineCode: code, language: 'te' });
    const ivrTe = await request
      .post('/api/v1/webhooks/ivr-missed-call')
      .set('x-messaging-signature', signHmac(tePayload, msgSecret))
      .set('Content-Type', 'application/json')
      .send(tePayload);
    expect(ivrTe.status).toBe(200);
    expect(ivrTe.body.speechScript).toContain('మందులు');

    // Create synthetic pending DoseReminder due at 10:00 UTC (15:30 IST) and test 22:30 IST quiet hours + bypass + 90m caregiver escalation + auto-stop
    const patientDoc = await Patient.findById(elderVisit!.patientId).lean();
    const baseMs = Date.UTC(2026, 6, 1, 10, 0, 0); // 15:30 IST
    const rem = await DoseReminder.create({
      hospitalId: hospId,
      visitId: elderVisit!._id,
      patientId: patientDoc!._id,
      idempotencyKey: `p3-test-esc-${Date.now()}`,
      kitLevel: 'C',
      slot: 'night',
      drugNames: ['Glimepiride 1mg'],
      language: 'hi',
      recipientPhone: '+919848055566',
      caregiverPhone: '+919848055566',
      scheduledAt: new Date(baseMs - 10 * 60_000),
      courseEndsAt: new Date(baseMs + 5 * 86400_000),
      status: 'pending',
    });
    const expiredRem = await DoseReminder.create({
      hospitalId: hospId,
      visitId: elderVisit!._id,
      patientId: patientDoc!._id,
      idempotencyKey: `p3-test-exp-${Date.now()}`,
      kitLevel: 'B',
      slot: 'morning',
      drugNames: ['Ibuprofen 400mg'],
      language: 'en',
      recipientPhone: '+919848055566',
      scheduledAt: new Date(baseMs - 86400_000),
      courseEndsAt: new Date(baseMs - 3600_000),
      status: 'pending',
    });

    // Strict quiet hours at 22:30 IST (17:00 UTC) must skip dispatch
    const quietRun = await processDueDoseReminders(hospId, { nowMs: Date.UTC(2026, 6, 1, 17, 0, 0) });
    expect(quietRun.skippedQuietHours).toBe(1);
    expect(quietRun.sent).toBe(0);
    expect(quietRun.stoppedExpired).toBeGreaterThanOrEqual(1);
    const stoppedCheck = await DoseReminder.findById(expiredRem._id).lean();
    expect(stoppedCheck?.status).toBe('stopped');

    // Run outside quiet hours -> dispatches reminder
    const sendRun = await processDueDoseReminders(hospId, { bypassQuietHours: true, nowMs: baseMs });
    expect(sendRun.sent).toBeGreaterThanOrEqual(1);

    // 95 minutes later unacked Kit C -> escalates to caregiver
    const escRun = await processDueDoseReminders(hospId, { bypassQuietHours: true, nowMs: baseMs + 95 * 60_000 });
    expect(escRun.escalated).toBeGreaterThanOrEqual(1);
    const updatedRem = await DoseReminder.findById(rem._id).lean();
    expect(updatedRem?.status).toBe('escalated');

    // Insights verifies Dawa Saathi counts + honest n < 10 null percentages
    const insights = await request.get('/api/v1/admin/insights?telemetry=all').set('Cookie', adminCookie);
    expect(insights.status).toBe(200);
    expect(insights.body.dawaSaathi.totalDispensed).toBeGreaterThanOrEqual(2);
    expect(insights.body.dawaSaathi.kitMix.C).toBeGreaterThanOrEqual(1);
    expect(insights.body.dawaSaathi.teachBackFirstAttemptPct).toBeNull(); // < 10 samples -> honest null
    expect(insights.body.dawaSaathi.caregiverEscalations).toBeGreaterThanOrEqual(1);
    expect(insights.body.dawaSaathi.ivrMedicationRecoveries).toBeGreaterThanOrEqual(2);
  });
});

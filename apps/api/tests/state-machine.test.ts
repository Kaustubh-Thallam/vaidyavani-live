// ══════════════════════════════════════════════
// Visit State Machine & Safety Override Tests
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
import { AuditLog } from '../src/models/AuditLog.js';
import { transitionVisit, undoLastTransition } from '../src/services/state-machine.js';

const request = supertest(app);

describe('Visit State Machine & Clinical Safety Overrides', () => {
  let hospitalId: string;
  let patientId: string;
  let nurseId: string;
  let doctorId: string;
  let labId: string;
  let pharmId: string;
  let billingId: string;
  let doctorCookie = '';
  let doctorCsrf = '';

  beforeAll(async () => {
    const base = process.env.MONGODB_URI || 'mongodb://localhost:27017/vaidyavani-test';
    const smUri = base.replace(/(\?|$)/, '-statemachine$1');
    await mongoose.connect(smUri);
  });

  afterAll(async () => {
    await Promise.all([
      Hospital.deleteMany({}), User.deleteMany({}), Patient.deleteMany({}),
      Visit.deleteMany({}), Drug.deleteMany({}), Consultation.deleteMany({}), AuditLog.deleteMany({}),
    ]);
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await Promise.all([
      Hospital.deleteMany({}), User.deleteMany({}), Patient.deleteMany({}),
      Visit.deleteMany({}), Drug.deleteMany({}), Consultation.deleteMany({}), AuditLog.deleteMany({}),
    ]);

    const hospital = await Hospital.create({ name: 'SM Hospital' });
    hospitalId = hospital._id.toString();

    const hash = await bcrypt.hash('Test@1234', 12);
    const [nurse, doc, lab, pharm, billing] = await User.insertMany([
      { name: 'Nurse', email: 'nurse@sm.test', passwordHash: hash, role: 'nurse', hospitalId: hospital._id },
      { name: 'Doctor', email: 'doc@sm.test', passwordHash: hash, role: 'doctor', hospitalId: hospital._id },
      { name: 'Lab', email: 'lab@sm.test', passwordHash: hash, role: 'lab_technician', hospitalId: hospital._id },
      { name: 'Pharm', email: 'pharm@sm.test', passwordHash: hash, role: 'pharmacist', hospitalId: hospital._id },
      { name: 'Bill', email: 'bill@sm.test', passwordHash: hash, role: 'billing', hospitalId: hospital._id },
    ]);
    nurseId = nurse._id.toString();
    doctorId = doc._id.toString();
    labId = lab._id.toString();
    pharmId = pharm._id.toString();
    billingId = billing._id.toString();

    const patient = await Patient.create({
      token: 'SM-001', name: 'SM Patient', age: 40, sex: 'male', allergies: ['penicillin'], hospitalId: hospital._id,
    });
    patientId = patient._id.toString();

    await Drug.create({
      code: 'AMOX500', name: 'Amoxicillin 500mg', allergyClasses: ['penicillin'],
      maxSingleDoseMg: 1000, maxDailyDoseMg: 3000, stock: 100, hospitalId: hospital._id,
    });

    const loginRes = await request.post('/api/v1/auth/login').send({ email: 'doc@sm.test', password: 'Test@1234' });
    const rawCookies = loginRes.headers['set-cookie'];
    const cStr = (Array.isArray(rawCookies) ? rawCookies : [rawCookies]).map((c: string) => c.split(';')[0]).join('; ');
    const csrfRes = await request.get('/api/v1/auth/csrf').set('Cookie', cStr);
    const csrfCookies = csrfRes.headers['set-cookie'];
    doctorCsrf = csrfRes.body.csrfToken;
    doctorCookie = cStr + '; ' + (Array.isArray(csrfCookies) ? csrfCookies : [csrfCookies]).map((c: string) => c.split(';')[0]).join('; ');
  });

  it('walks full lifecycle with lab path and rejects illegal transitions + wrong roles + stale versions', async () => {
    const visit = await Visit.create({ patientId, hospitalId, state: 'REGISTERED', timestamps: { REGISTERED: new Date() }, version: 0 });
    const vid = visit._id.toString();

    // Doctor cannot triage
    await expect(transitionVisit({ visitId: vid, targetState: 'TRIAGED', actorId: doctorId, actorRole: 'doctor', hospitalId, version: 0 }))
      .rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });

    // Illegal skip REGISTERED -> PHARMACY
    await expect(transitionVisit({ visitId: vid, targetState: 'PHARMACY', actorId: nurseId, actorRole: 'nurse', hospitalId, version: 0 }))
      .rejects.toMatchObject({ statusCode: 400, code: 'INVALID_TRANSITION' });

    // Valid step 1: REGISTERED -> TRIAGED
    const v1 = await transitionVisit({ visitId: vid, targetState: 'TRIAGED', actorId: nurseId, actorRole: 'nurse', hospitalId, version: 0 });
    expect(v1.state).toBe('TRIAGED');
    expect(v1.version).toBe(1);

    // Stale version conflict (409)
    await expect(transitionVisit({ visitId: vid, targetState: 'WITH_DOCTOR', actorId: doctorId, actorRole: 'doctor', hospitalId, version: 0 }))
      .rejects.toMatchObject({ statusCode: 409, code: 'VERSION_CONFLICT' });

    // Lab path
    const v2 = await transitionVisit({ visitId: vid, targetState: 'WITH_DOCTOR', actorId: doctorId, actorRole: 'doctor', hospitalId, version: 1 });
    const v3 = await transitionVisit({ visitId: vid, targetState: 'LAB_PENDING', actorId: doctorId, actorRole: 'doctor', hospitalId, version: v2.version });
    const v4 = await transitionVisit({ visitId: vid, targetState: 'DOCTOR_REVIEW', actorId: labId, actorRole: 'lab_technician', hospitalId, version: v3.version });
    const v5 = await transitionVisit({ visitId: vid, targetState: 'PHARMACY', actorId: doctorId, actorRole: 'doctor', hospitalId, version: v4.version });
    const v6 = await transitionVisit({ visitId: vid, targetState: 'BILLING', actorId: pharmId, actorRole: 'pharmacist', hospitalId, version: v5.version });
    const v7 = await transitionVisit({ visitId: vid, targetState: 'COMPLETED', actorId: billingId, actorRole: 'billing', hospitalId, version: v6.version });
    expect(v7.state).toBe('COMPLETED');
  });

  it('allows lab-skip (WITH_DOCTOR -> PHARMACY) and 60s clinician undo', async () => {
    const visit = await Visit.create({ patientId, hospitalId, state: 'TRIAGED', timestamps: { TRIAGED: new Date() }, version: 1 });
    const vid = visit._id.toString();

    const v2 = await transitionVisit({ visitId: vid, targetState: 'WITH_DOCTOR', actorId: doctorId, actorRole: 'doctor', hospitalId, version: 1 });
    const v3 = await transitionVisit({ visitId: vid, targetState: 'PHARMACY', actorId: doctorId, actorRole: 'doctor', hospitalId, version: v2.version });
    expect(v3.state).toBe('PHARMACY');

    // Undo within window reverts PHARMACY -> WITH_DOCTOR
    const undone = await undoLastTransition({ visitId: vid, actorId: doctorId, actorRole: 'doctor', hospitalId });
    expect(undone.restoredTo).toBe('WITH_DOCTOR');
  });

  it('blocks allergy medication with 422 unless authorized clinician supplies overrideReason, logging OVERRIDE audit', async () => {
    const visit = await Visit.create({ patientId, hospitalId, state: 'WITH_DOCTOR', version: 0 });
    const payload = {
      visitId: visit._id.toString(),
      complaint: 'Ear infection',
      diagnosis: 'Otitis media',
      medications: [{ drugCode: 'AMOX500', name: 'Amoxicillin 500mg', doseMg: 500, frequency: 'BD', days: 5 }],
    };

    const blocked = await request.post('/api/v1/clinical/consultations').set('Cookie', doctorCookie).set('X-CSRF-Token', doctorCsrf).send(payload);
    expect(blocked.status).toBe(422);
    expect(blocked.body.error.code).toBe('SAFETY_BLOCK');

    // Override with typed reason
    const overridden = await request
      .post('/api/v1/clinical/consultations')
      .set('Cookie', doctorCookie)
      .set('X-CSRF-Token', doctorCsrf)
      .send({ ...payload, overrideReason: 'Patient previously tolerated mild penicillin challenge; monitor closely.' });
    expect(overridden.status).toBe(200);
    expect(overridden.body.safetyWarnings.some((w: any) => w.severity === 'BLOCK')).toBe(true);

    const audit = await AuditLog.findOne({ hospitalId, action: 'OVERRIDE', entityType: 'Consultation' });
    expect(audit).toBeTruthy();
    expect(audit?.reason).toContain('tolerated');
  });

  it('serves OpenAPI spec at /api/docs and /api/docs.json and detailed /api/v1/health', async () => {
    const [docsJson, docsHtml, health] = await Promise.all([
      request.get('/api/docs.json'),
      request.get('/api/docs'),
      request.get('/api/v1/health'),
    ]);
    expect(docsJson.status).toBe(200);
    expect(docsJson.body.openapi).toBe('3.0.3');
    expect(docsHtml.status).toBe(200);
    expect(docsHtml.text).toContain('VaidyaVani OPD API');
    expect(health.status).toBe(200);
    expect(health.body.database).toBe('connected');
  });
});


// ══════════════════════════════════════════════
// Interoperability, FHIR R4, Signed Care Card,
// Simulated Adapters, and DPDP Workflow Tests
// ══════════════════════════════════════════════
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import supertest from 'supertest';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { LOINC } from '@vaidyavani/shared';
import app from '../src/app.js';
import { env } from '../src/config/env.js';
import { Hospital } from '../src/models/Hospital.js';
import { User } from '../src/models/User.js';
import { Patient } from '../src/models/Patient.js';
import { Visit } from '../src/models/Visit.js';
import { Vitals } from '../src/models/Vitals.js';
import { Consultation } from '../src/models/Consultation.js';
import { LabResult } from '../src/models/LabResult.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { assembleFhirR4Bundle } from '../src/services/fhir.js';
import { signCareCardToken, verifyCareCardToken, mapFrequencyToSchedule } from '../src/services/care-card.js';
import { normalizeAbhaId, abhaAdapter, smsAdapter, upiAdapter } from '../src/services/adapters.js';

const request = supertest(app);

// ══════════════════════════════════════════════
// 1. PURE FHIR R4 MAPPER UNIT TESTS
// ══════════════════════════════════════════════
describe('FHIR R4 Bundle Assembler', () => {
  it('assembles Patient, Encounter, Vitals Observations (LOINC), Lab Observations, Condition, MedicationRequest, and Consent', () => {
    const bundle = assembleFhirR4Bundle({
      patient: {
        _id: 'pat1',
        token: '20261129-001',
        name: 'Ramesh Kumar',
        age: 45,
        sex: 'male',
        phone: '+919876543210',
        preferredLanguage: 'hi',
        abhaId: '91-1234-5678-9012',
        consent: { givenAt: '2026-11-29T05:00:00.000Z', method: 'digital', version: '1.0' },
      },
      visit: {
        _id: 'vis1',
        state: 'COMPLETED',
        priority: 'URGENT',
        complaint: 'Fever for 3 days',
        timestamps: { REGISTERED: '2026-11-29T05:00:00.000Z', COMPLETED: '2026-11-29T05:45:00.000Z' },
      },
      vitals: {
        _id: 'vit1',
        systolic: 145,
        diastolic: 92,
        pulse: 98,
        weightKg: 72,
        temperatureF: 101.2,
        spo2: 96,
      },
      consultation: {
        _id: 'con1',
        complaint: 'Fever and body ache',
        diagnosis: 'Viral Fever',
        approvedAt: '2026-11-29T05:20:00.000Z',
        medications: [
          { drugCode: 'PARA500', name: 'Paracetamol 500mg', doseMg: 500, frequency: 'BD', days: 5, instructions: 'After food' },
        ],
      },
      labResults: [
        { _id: 'lab1', test: 'CBC', value: 14.2, unit: 'x10^3/uL', refLow: 4.5, refHigh: 11.0, flag: 'high' },
      ],
    });

    expect(bundle.resourceType).toBe('Bundle');
    expect(bundle.type).toBe('collection');
    expect(String(bundle.meta.profileNote)).toContain('Not validated against ABDM');

    const resources = bundle.entry.map((e) => e.resource);
    const byType = (rt: string) => resources.filter((r) => r.resourceType === rt);

    // Patient
    const patients = byType('Patient');
    expect(patients).toHaveLength(1);
    expect((patients[0] as any).identifier).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ value: '20261129-001' }),
        expect.objectContaining({ system: 'https://abdm.gov.in/abha', value: '91-1234-5678-9012' }),
      ]),
    );

    // Encounter
    const encounters = byType('Encounter');
    expect(encounters).toHaveLength(1);
    expect(encounters[0].status).toBe('finished');

    // Observations (6 vitals + 1 lab = 7)
    const obs = byType('Observation');
    expect(obs).toHaveLength(7);
    const loincCodes = obs.map((o: any) => o.code?.coding?.[0]?.code);
    expect(loincCodes).toContain(LOINC.SYSTOLIC);
    expect(loincCodes).toContain(LOINC.DIASTOLIC);
    expect(loincCodes).toContain(LOINC.PULSE);
    expect(loincCodes).toContain(LOINC.WEIGHT);
    expect(loincCodes).toContain(LOINC.TEMPERATURE);
    expect(loincCodes).toContain(LOINC.SPO2);
    expect(loincCodes).toContain('58410-2'); // CBC LOINC

    // Condition
    const conditions = byType('Condition');
    expect(conditions).toHaveLength(1);
    expect((conditions[0] as any).code.text).toBe('Viral Fever');

    // MedicationRequest
    const meds = byType('MedicationRequest');
    expect(meds).toHaveLength(1);
    expect(meds[0].status).toBe('active');
    expect((meds[0] as any).dosageInstruction[0].timing.repeat.frequency).toBe(2); // BD

    // Consent
    const consents = byType('Consent');
    expect(consents).toHaveLength(1);
    expect(consents[0].status).toBe('active');
  });
});

// ══════════════════════════════════════════════
// 2. CARE CARD TOKEN & SCHEDULE UNIT TESTS
// ══════════════════════════════════════════════
describe('Care Card Tokens & Schedule Mapping', () => {
  it('signs and verifies valid care card token', () => {
    const { token, expiresAt } = signCareCardToken({
      visitId: '650000000000000000000001',
      patientId: '650000000000000000000002',
      hospitalId: '650000000000000000000003',
    });
    expect(new Date(expiresAt).getTime()).toBeGreaterThan(Date.now());
    const claims = verifyCareCardToken(token);
    expect(claims.purpose).toBe('care_card');
    expect(claims.visitId).toBe('650000000000000000000001');
  });

  it('rejects expired or wrong-purpose tokens', () => {
    const expired = jwt.sign(
      { purpose: 'care_card', visitId: '1', patientId: '2', hospitalId: '3' },
      env.JWT_ACCESS_SECRET,
      { expiresIn: -10 },
    );
    expect(() => verifyCareCardToken(expired)).toThrow(/expired/i);

    const wrongPurpose = jwt.sign(
      { userId: '1', role: 'doctor', hospitalId: '3' },
      env.JWT_ACCESS_SECRET,
      { expiresIn: '1h' },
    );
    expect(() => verifyCareCardToken(wrongPurpose)).toThrow();
  });

  it('maps OD/BD/TDS/SOS into Morning/Noon/Night pictorial flags', () => {
    expect(mapFrequencyToSchedule('OD')).toEqual({ morning: true, noon: false, night: false, asNeeded: false });
    expect(mapFrequencyToSchedule('BD')).toEqual({ morning: true, noon: false, night: true, asNeeded: false });
    expect(mapFrequencyToSchedule('TDS')).toEqual({ morning: true, noon: true, night: true, asNeeded: false });
    expect(mapFrequencyToSchedule('SOS')).toEqual({ morning: false, noon: false, night: false, asNeeded: true });
  });
});

// ══════════════════════════════════════════════
// 3. SIMULATED ADAPTER UNIT TESTS
// ══════════════════════════════════════════════
describe('Simulated Interop Adapters', () => {
  it('normalizes 14-digit ABHA numbers and rejects invalid length', async () => {
    const norm = normalizeAbhaId('91123456789012');
    expect(norm.abhaId).toBe('91-1234-5678-9012');
    expect(() => normalizeAbhaId('12345')).toThrow();

    const linked = await abhaAdapter.linkPatient({ abhaInput: 'ramesh@sbx', patientName: 'Ramesh' });
    expect(linked.simulated).toBe(true);
    expect(linked.badge).toBe('Simulated adapter');
    expect(linked.abhaAddress).toBe('ramesh@sbx');
  });

  it('simulates SMS/WhatsApp dispatch and UPI QR intent cleanly', async () => {
    const sms = await smsAdapter.send({ to: '+919876543210', message: 'Hello', channel: 'whatsapp' });
    expect(sms.simulated).toBe(true);
    expect(sms.badge).toBe('Simulated adapter');

    const upi = await upiAdapter.createPaymentIntent({
      billId: '650000000000000000000099',
      hospitalName: 'VaidyaVani Demo',
      amount: 450,
      token: '20261129-001',
    });
    expect(upi.simulated).toBe(true);
    expect(upi.upiUri).toContain('upi://pay?');
    expect(upi.upiUri).toContain('am=450.00');
  });
});

// ══════════════════════════════════════════════
// 4. INTEROP HTTP API INTEGRATION TESTS
// ══════════════════════════════════════════════
describe('Interop API Integration', () => {
  let hospitalId: string;
  let doctorCookie = '';
  let adminCookie = '';
  let billingCookie = '';
  let doctorCsrf = '';
  let adminCsrf = '';
  let patientId: string;
  let visitId: string;

  async function loginRole(email: string) {
    const loginRes = await request.post('/api/v1/auth/login').send({ email, password: 'Test@1234' });
    const rawCookies = loginRes.headers['set-cookie'];
    const cookieStr = (Array.isArray(rawCookies) ? rawCookies : [rawCookies]).map((c: string) => c.split(';')[0]).join('; ');
    const csrfRes = await request.get('/api/v1/auth/csrf').set('Cookie', cookieStr);
    const csrfCookies = csrfRes.headers['set-cookie'];
    const csrfToken = csrfRes.body.csrfToken;
    const allCookies = cookieStr + '; ' + (Array.isArray(csrfCookies) ? csrfCookies : [csrfCookies]).map((c: string) => c.split(';')[0]).join('; ');
    return { cookie: allCookies, csrfToken };
  }

  beforeAll(async () => {
    const base = process.env.MONGODB_URI || 'mongodb://localhost:27017/vaidyavani-test';
    const interopUri = base.replace(/(\?|$)/, '-interop$1');
    await mongoose.connect(interopUri);
  });

  afterAll(async () => {
    await Promise.all([
      Hospital.deleteMany({}),
      User.deleteMany({}),
      Patient.deleteMany({}),
      Visit.deleteMany({}),
      Vitals.deleteMany({}),
      Consultation.deleteMany({}),
      LabResult.deleteMany({}),
      AuditLog.deleteMany({}),
    ]);
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await Promise.all([
      Hospital.deleteMany({}),
      User.deleteMany({}),
      Patient.deleteMany({}),
      Visit.deleteMany({}),
      Vitals.deleteMany({}),
      Consultation.deleteMany({}),
      LabResult.deleteMany({}),
      AuditLog.deleteMany({}),
    ]);

    const hospital = await Hospital.create({
      name: 'Interop Test Hospital',
      settings: { consultationFee: 300, languagesEnabled: ['en', 'hi', 'te'], currency: 'INR' },
    });
    hospitalId = hospital._id.toString();

    const passwordHash = await bcrypt.hash('Test@1234', 12);
    const [adminUser, docUser] = await User.insertMany([
      { name: 'Admin', email: 'admin@interop.test', passwordHash, role: 'admin', hospitalId: hospital._id },
      { name: 'Dr Test', email: 'doctor@interop.test', passwordHash, role: 'doctor', hospitalId: hospital._id },
      { name: 'Billing Test', email: 'billing@interop.test', passwordHash, role: 'billing', hospitalId: hospital._id },
    ]);

    const patient = await Patient.create({
      token: '20261129-007',
      name: 'Lakshmi Devi',
      age: 34,
      sex: 'female',
      phone: '+919900112233',
      preferredLanguage: 'te',
      allergies: ['penicillin'],
      consent: { givenAt: new Date(), method: 'digital', version: '1.0' },
      hospitalId: hospital._id,
    });
    patientId = patient._id.toString();

    const visit = await Visit.create({
      patientId: patient._id,
      hospitalId: hospital._id,
      state: 'COMPLETED',
      priority: 'ROUTINE',
      complaint: 'Fever',
      assignedDoctor: docUser._id,
      timestamps: { REGISTERED: new Date() },
    });
    visitId = visit._id.toString();

    await Vitals.create({
      visitId: visit._id,
      systolic: 118,
      diastolic: 76,
      pulse: 74,
      temperatureF: 100.8,
      spo2: 98,
      recordedBy: adminUser._id,
      source: 'voice',
    });

    await Consultation.create({
      visitId: visit._id,
      complaint: 'Fever for 2 days',
      diagnosis: 'Viral Fever',
      medications: [{ drugCode: 'PARA500', name: 'Paracetamol 500mg', doseMg: 500, frequency: 'BD', days: 3 }],
      labOrders: [{ test: 'CBC' }],
      followUpDays: 5,
      approvedBy: docUser._id,
      approvedAt: new Date(),
    });

    await LabResult.create({
      visitId: visit._id,
      test: 'CBC',
      value: 8.2,
      unit: 'x10^3/uL',
      refLow: 4.5,
      refHigh: 11.0,
      flag: 'normal',
      recordedBy: adminUser._id,
    });

    ({ cookie: adminCookie, csrfToken: adminCsrf } = await loginRole('admin@interop.test'));
    ({ cookie: doctorCookie, csrfToken: doctorCsrf } = await loginRole('doctor@interop.test'));
    ({ cookie: billingCookie } = await loginRole('billing@interop.test'));
  });

  it('exports FHIR R4 bundle for allowed roles, writes EXPORT audit log, and denies billing role (403)', async () => {
    const denied = await request.get(`/api/v1/visits/${visitId}/fhir`).set('Cookie', billingCookie);
    expect(denied.status).toBe(403);

    const res = await request.get(`/api/v1/visits/${visitId}/fhir`).set('Cookie', doctorCookie);
    expect(res.status).toBe(200);
    expect(res.body.resourceType).toBe('Bundle');
    expect(res.body.entry.length).toBeGreaterThanOrEqual(8);

    const exportAudit = await AuditLog.findOne({ hospitalId, action: 'EXPORT', entityType: 'Visit' });
    expect(exportAudit).toBeTruthy();
  });

  it('creates signed Care Card link, fetches it publicly without cookies, and validates teach-back', async () => {
    const linkRes = await request
      .post(`/api/v1/visits/${visitId}/care-card-link`)
      .set('Cookie', doctorCookie)
      .set('X-CSRF-Token', doctorCsrf);

    expect(linkRes.status).toBe(200);
    expect(linkRes.body.token).toBeTruthy();

    // Public unauthenticated fetch!
    const cardRes = await request.get(`/api/v1/care-card?token=${encodeURIComponent(linkRes.body.token)}`);
    expect(cardRes.status).toBe(200);
    expect(cardRes.body.patient.name).toBe('Lakshmi Devi');
    expect(cardRes.body.medications[0].schedule).toEqual({
      morning: true, noon: false, night: true, asNeeded: false,
    });

    // Teach-back correct vs wrong
    const okTb = await request.post('/api/v1/care-card/teach-back').send({
      token: linkRes.body.token,
      selectedAnswer: 'morning+night',
    });
    expect(okTb.status).toBe(200);
    expect(okTb.body.correct).toBe(true);

    const badTb = await request.post('/api/v1/care-card/teach-back').send({
      token: linkRes.body.token,
      selectedAnswer: 'sos',
    });
    expect(badTb.body.correct).toBe(false);
  });

  it('links ABHA ID via simulated adapter, sends Care Card message, and supports Admin DPDP export + erasure', async () => {
    // Link ABHA
    const abhaRes = await request
      .post(`/api/v1/patients/${patientId}/abha`)
      .set('Cookie', doctorCookie)
      .set('X-CSRF-Token', doctorCsrf)
      .send({ abhaId: '91123456789012' });
    expect(abhaRes.status).toBe(200);
    expect(abhaRes.body.patient.abhaId).toBe('91-1234-5678-9012');
    expect(abhaRes.body.abha.simulated).toBe(true);

    // Send simulated Care Card SMS/WhatsApp
    const sendRes = await request
      .post(`/api/v1/visits/${visitId}/send-care-card`)
      .set('Cookie', doctorCookie)
      .set('X-CSRF-Token', doctorCsrf)
      .send({ channel: 'whatsapp' });
    expect(sendRes.status).toBe(200);
    expect(sendRes.body.delivery.simulated).toBe(true);
    expect(sendRes.body.delivery.to).toBe('+919900112233');

    // Doctor cannot call admin-only DPDP export/erasure
    const forbiddenExport = await request.get(`/api/v1/patients/${patientId}/export`).set('Cookie', doctorCookie);
    expect(forbiddenExport.status).toBe(403);

    // Admin DPDP export
    const exportRes = await request.get(`/api/v1/patients/${patientId}/export`).set('Cookie', adminCookie);
    expect(exportRes.status).toBe(200);
    expect(exportRes.body.visits).toHaveLength(1);

    // Admin DPDP erasure
    const delRes = await request
      .delete(`/api/v1/patients/${patientId}`)
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', adminCsrf);
    expect(delRes.status).toBe(200);

    const erased = await Patient.findById(patientId);
    expect(erased?.name).toContain('Erased Patient');
    expect(erased?.phone).toBeUndefined();
    expect(erased?.abhaId).toBeUndefined();
  });
});


// ══════════════════════════════════════════════
// Enhancement Suite Tests:
// - Cross-tenant clinical isolation (404)
// - Returning patient lookup + new visit + UHID
// - Native Devanagari (hi-IN) & Telugu (te-IN) extraction + Indic digits
// - Pediatric mg/kg safety checks
// - Atomic concurrent FEFO pharmacy dispense
// - Authoritative tariff preview + follow-up waiver
// - Multi-doctor claiming + sanitized /display-queue
// - ConsultationTemplate CRUD + Voice ROI insights
// - SHA-256 AuditLog hash chain verification + tamper detection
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
import { Vitals } from '../src/models/Vitals.js';
import { Drug } from '../src/models/Drug.js';
import { Consultation } from '../src/models/Consultation.js';
import { ConsultationTemplate } from '../src/models/ConsultationTemplate.js';
import { Dispense } from '../src/models/Dispense.js';
import { Bill } from '../src/models/Bill.js';
import { VoiceEvent } from '../src/models/VoiceEvent.js';
import { AuditLog } from '../src/models/AuditLog.js';
import { Notification } from '../src/models/Notification.js';
import { RuleExtractionProvider } from '../src/ai/rule-extraction.js';
import { runPrescriptionSafetyChecks, type DrugInfo } from '../src/rules/index.js';

const request = supertest(app);
const ruleExtractor = new RuleExtractionProvider();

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

describe('VaidyaVani Next-Level Enhancements', () => {
  let hospAId: string;
  let hospBId: string;
  let adminCookie = '';
  let adminCsrf = '';
  let docCookie = '';
  let docCsrf = '';
  let docBUserId = '';
  let hospBAdminCookie = '';

  beforeAll(async () => {
    const base = process.env.MONGODB_URI || 'mongodb://localhost:27017/vaidyavani-test';
    const uri = base.replace(/(\?|$)/, '-enhancements$1');
    await mongoose.connect(uri);
  });

  afterAll(async () => {
    await Promise.all([
      Hospital.deleteMany({}), User.deleteMany({}), Patient.deleteMany({}),
      Visit.deleteMany({}), Vitals.deleteMany({}), Drug.deleteMany({}),
      Consultation.deleteMany({}), ConsultationTemplate.deleteMany({}),
      Dispense.deleteMany({}), Bill.deleteMany({}), VoiceEvent.deleteMany({}),
      AuditLog.deleteMany({}), Notification.deleteMany({}),
    ]);
    await mongoose.disconnect();
  });

  beforeEach(async () => {
    await Promise.all([
      Hospital.deleteMany({}), User.deleteMany({}), Patient.deleteMany({}),
      Visit.deleteMany({}), Vitals.deleteMany({}), Drug.deleteMany({}),
      Consultation.deleteMany({}), ConsultationTemplate.deleteMany({}),
      Dispense.deleteMany({}), Bill.deleteMany({}), VoiceEvent.deleteMany({}),
      AuditLog.deleteMany({}), Notification.deleteMany({}),
    ]);

    const [hospA, hospB] = await Hospital.insertMany([
      {
        name: 'Clinic Alpha',
        settings: {
          consultationFee: 300,
          languagesEnabled: ['en', 'hi', 'te'],
          currency: 'INR',
          displayToken: 'ALPHA-DISPLAY-KEY',
          tariff: {
            consultationFee: 300,
            triageFee: 50,
            defaultLabFee: 150,
            followUpFreeDays: 7,
            taxRatePercent: 5,
          },
        },
      },
      { name: 'Clinic Beta' },
    ]);
    hospAId = hospA._id.toString();
    hospBId = hospB._id.toString();

    const hash = await bcrypt.hash('Test@1234', 12);
    const [, , docB] = await User.insertMany([
      { name: 'Admin A', email: 'admin@alpha.test', passwordHash: hash, role: 'admin', hospitalId: hospA._id },
      { name: 'Doctor A', email: 'doc@alpha.test', passwordHash: hash, role: 'doctor', hospitalId: hospA._id },
      { name: 'Admin B', email: 'admin@beta.test', passwordHash: hash, role: 'admin', hospitalId: hospB._id },
    ]);
    docBUserId = docB._id.toString();

    const aAuth = await loginWithCsrf('admin@alpha.test', 'Test@1234');
    adminCookie = aAuth.cookie;
    adminCsrf = aAuth.csrf;

    const dAuth = await loginWithCsrf('doc@alpha.test', 'Test@1234');
    docCookie = dAuth.cookie;
    docCsrf = dAuth.csrf;

    const bAuth = await loginWithCsrf('admin@beta.test', 'Test@1234');
    hospBAdminCookie = bAuth.cookie;
  });

  it('1. Enforces multi-tenant hospital isolation (404) across child clinical endpoints', async () => {
    const patB = await Patient.create({
      token: 'B-001', name: 'Beta Secret Patient', age: 30, sex: 'female', hospitalId: hospBId,
    });
    const visitB = await Visit.create({
      patientId: patB._id, hospitalId: hospBId, state: 'WITH_DOCTOR', timestamps: { REGISTERED: new Date() },
    });
    await Vitals.create({ visitId: visitB._id, systolic: 120, diastolic: 80, recordedBy: docBUserId });
    await Consultation.create({ visitId: visitB._id, complaint: 'Secret complaint' });

    const vid = visitB._id.toString();
    const vRes = await request.get(`/api/v1/clinical/vitals/${vid}`).set('Cookie', adminCookie);
    expect(vRes.status).toBe(404);

    const cRes = await request.get(`/api/v1/clinical/consultations/${vid}`).set('Cookie', adminCookie);
    expect(cRes.status).toBe(404);

    const lRes = await request.get(`/api/v1/clinical/lab-results/${vid}`).set('Cookie', adminCookie);
    expect(lRes.status).toBe(404);

    const pRes = await request.get(`/api/v1/clinical/bills/preview/${vid}`).set('Cookie', adminCookie);
    expect(pRes.status).toBe(404);

    const dRes = await request
      .post('/api/v1/clinical/dispense')
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', adminCsrf)
      .send({ visitId: vid, items: [{ drugCode: 'PARA500', name: 'Paracetamol', qty: 2 }] });
    expect(dRes.status).toBe(404);

    // Sanity check owner can read
    const okRes = await request.get(`/api/v1/clinical/vitals/${vid}`).set('Cookie', hospBAdminCookie);
    expect(okRes.status).toBe(200);
  });

  it('2. Supports returning patient lookup, persistent UHID, and new visit creation', async () => {
    const reg = await request
      .post('/api/v1/patients')
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', adminCsrf)
      .send({
        name: 'Kiran Kumar',
        age: 34,
        sex: 'male',
        phone: '+919876501234',
        allergies: ['penicillin'],
        complaint: 'Fever',
      });
    expect(reg.status).toBe(201);
    expect(reg.body.patient.uhid).toMatch(/^VV-/);

    const lookup = await request
      .get('/api/v1/patients/lookup?phone=9876501234')
      .set('Cookie', adminCookie);
    expect(lookup.status).toBe(200);
    expect(lookup.body.length).toBe(1);
    expect(lookup.body[0]._id).toBe(reg.body.patient._id);
    expect(lookup.body[0].lastVisit.complaint).toBe('Fever');

    const revisit = await request
      .post(`/api/v1/patients/${reg.body.patient._id}/visits`)
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', adminCsrf)
      .send({ complaint: 'Follow-up cough' });
    expect(revisit.status).toBe(201);
    expect(revisit.body.dailyToken).toMatch(/^\d{8}-\d{3}$/);

    const totalPatients = await Patient.countDocuments({ hospitalId: hospAId });
    const totalVisits = await Visit.countDocuments({ patientId: reg.body.patient._id });
    expect(totalPatients).toBe(1);
    expect(totalVisits).toBe(2);
  });

  it('3. Extracts native Devanagari (hi-IN) & Telugu (te-IN) Unicode transcripts + Indic digits', async () => {
    const hiRec = await ruleExtractor.extract(
      'नाम सुनीता देवी उम्र ३५ साल महिला बुखार और खांसी',
      'reception',
      'hi',
    );
    expect(hiRec.data.name).toBe('सुनीता देवी');
    expect(hiRec.data.age).toBe(35);
    expect(hiRec.data.sex).toBe('female');
    expect(String(hiRec.data.complaint)).toContain('Fever');
    expect(String(hiRec.data.complaint)).toContain('Cough');

    const teRec = await ruleExtractor.extract(
      'పేరు రాము వయస్సు ౪౦ సంవత్సరాలు మగ జ్వరం మరియు దగ్గు',
      'reception',
      'te',
    );
    expect(teRec.data.name).toBe('రాము');
    expect(teRec.data.age).toBe(40);
    expect(teRec.data.sex).toBe('male');
    expect(String(teRec.data.complaint)).toContain('Fever');
    expect(String(teRec.data.complaint)).toContain('Cough');

    const hiTriage = await ruleExtractor.extract(
      'बीपी १३०/८० पल्स ८४ वजन ६४ किलो तापमान १००.४ ऑक्सीजन ९८',
      'triage',
      'hi',
    );
    expect(hiTriage.data.systolic).toBe(130);
    expect(hiTriage.data.diastolic).toBe(80);
    expect(hiTriage.data.pulse).toBe(84);
    expect(hiTriage.data.weightKg).toBe(64);
    expect(hiTriage.data.temperatureF).toBe(100.4);
    expect(hiTriage.data.spo2).toBe(98);

    const tePharm = await ruleExtractor.extract('అన్ని మందులు ఇవ్వు', 'pharmacy', 'te');
    expect(tePharm.data.dispensed).toBe(true);
  });

  it('4. Enforces pediatric mg/kg dose BLOCK, minAge BLOCK, and missing-weight WARN', () => {
    const drugMap = new Map<string, DrugInfo>([
      ['PARA500', {
        code: 'PARA500', name: 'Paracetamol 500mg',
        maxSingleDoseMg: 1000, maxDailyDoseMg: 4000,
        maxSingleMgPerKg: 15, maxDailyMgPerKg: 60,
        allergyClasses: [], interactions: [], stock: 100, reorderLevel: 10, clinicalStatus: 'verified',
      }],
      ['CIPRO500', {
        code: 'CIPRO500', name: 'Ciprofloxacin 500mg',
        minAgeYears: 12,
        allergyClasses: [], interactions: [], stock: 100, reorderLevel: 10, clinicalStatus: 'verified',
      }],
    ]);

    // 10kg child given 500mg Paracetamol (max single = 15 * 10 = 150mg) -> BLOCK
    const flagsOver = runPrescriptionSafetyChecks(
      [],
      [{ drugCode: 'PARA500', name: 'Paracetamol 500mg', doseMg: 500, frequency: 'BD', days: 3 }],
      drugMap,
      { ageYears: 3, weightKg: 10 },
    );
    expect(flagsOver.some((f) => f.severity === 'BLOCK' && f.rule === 'pediatric_mg_per_kg_single')).toBe(true);

    // 8y child given Ciprofloxacin (minAge 12) -> BLOCK
    const flagsAge = runPrescriptionSafetyChecks(
      [],
      [{ drugCode: 'CIPRO500', name: 'Ciprofloxacin 500mg', doseMg: 250, frequency: 'BD', days: 5 }],
      drugMap,
      { ageYears: 8, weightKg: 25 },
    );
    expect(flagsAge.some((f) => f.severity === 'BLOCK' && f.rule === 'pediatric_min_age')).toBe(true);

    // 5y child with missing weight -> WARN
    const flagsNoWt = runPrescriptionSafetyChecks(
      [],
      [{ drugCode: 'PARA500', name: 'Paracetamol 500mg', doseMg: 120, frequency: 'BD', days: 3 }],
      drugMap,
      { ageYears: 5 },
    );
    expect(flagsNoWt.some((f) => f.severity === 'WARN' && f.rule === 'pediatric_weight_missing')).toBe(true);
  });

  it('5. Dispenses batches in FEFO order and prevents concurrent stock oversell atomically', async () => {
    const now = Date.now();
    await Drug.create({
      code: 'FEFO1',
      name: 'FEFO Test Drug',
      stock: 16,
      reorderLevel: 2,
      unitPrice: 10,
      hospitalId: hospAId,
      batches: [
        { batchNumber: 'LOT-LATE', expiryDate: new Date(now + 200 * 86400_000), qty: 10 },
        { batchNumber: 'LOT-EARLY', expiryDate: new Date(now + 20 * 86400_000), qty: 6 },
      ],
    });

    const pat = await Patient.create({ token: 'F-01', name: 'FEFO Pat', age: 30, sex: 'male', hospitalId: hospAId });
    const visit1 = await Visit.create({ patientId: pat._id, hospitalId: hospAId, state: 'PHARMACY' });
    const visit2 = await Visit.create({ patientId: pat._id, hospitalId: hospAId, state: 'PHARMACY' });
    const visit3 = await Visit.create({ patientId: pat._id, hospitalId: hospAId, state: 'PHARMACY' });

    // First dispense 8 units: should exhaust LOT-EARLY (6) first, then take 2 from LOT-LATE
    const d1 = await request
      .post('/api/v1/clinical/dispense')
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', adminCsrf)
      .send({ visitId: visit1._id.toString(), items: [{ drugCode: 'FEFO1', name: 'FEFO Test Drug', qty: 8 }] });
    expect(d1.status).toBe(201);
    expect(d1.body.batchAllocations[0].batchNumber).toBe('LOT-EARLY');
    expect(d1.body.batchAllocations[0].qty).toBe(6);
    expect(d1.body.batchAllocations[1].batchNumber).toBe('LOT-LATE');
    expect(d1.body.batchAllocations[1].qty).toBe(2);

    // Remaining stock is 8. Two concurrent dispenses of 6 each -> exactly one succeeds (201) & one fails (422)
    const [r2, r3] = await Promise.all([
      request
        .post('/api/v1/clinical/dispense')
        .set('Cookie', adminCookie)
        .set('X-CSRF-Token', adminCsrf)
        .send({ visitId: visit2._id.toString(), items: [{ drugCode: 'FEFO1', name: 'FEFO Test Drug', qty: 6 }] }),
      request
        .post('/api/v1/clinical/dispense')
        .set('Cookie', adminCookie)
        .set('X-CSRF-Token', adminCsrf)
        .send({ visitId: visit3._id.toString(), items: [{ drugCode: 'FEFO1', name: 'FEFO Test Drug', qty: 6 }] }),
    ]);

    const statuses = [r2.status, r3.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 422]);

    const finalDrug = await Drug.findOne({ hospitalId: hospAId, code: 'FEFO1' }).lean();
    expect(finalDrug?.stock).toBe(2);
  });

  it('6. Computes authoritative billing tariff preview with follow-up free waiver', async () => {
    const pat = await Patient.create({ token: 'B-01', name: 'Repeat Pat', age: 40, sex: 'female', hospitalId: hospAId });
    // Prior completed visit 2 days ago (within 7-day followUpFreeDays)
    await Visit.create({
      patientId: pat._id,
      hospitalId: hospAId,
      state: 'COMPLETED',
      createdAt: new Date(Date.now() - 2 * 86400_000),
      timestamps: { COMPLETED: new Date(Date.now() - 2 * 86400_000) },
    });

    const curVisit = await Visit.create({
      patientId: pat._id,
      hospitalId: hospAId,
      state: 'BILLING',
    });
    await Vitals.create({ visitId: curVisit._id, systolic: 120, diastolic: 80, recordedBy: docBUserId });

    const prev = await request
      .get(`/api/v1/clinical/bills/preview/${curVisit._id.toString()}`)
      .set('Cookie', adminCookie);
    expect(prev.status).toBe(200);
    expect(prev.body.followUpWaived).toBe(true);
    // Triage fee 50 + 5% tax (2.5) = 52.5 (Consultation fee 300 waived to 0!)
    expect(prev.body.total).toBe(52.5);
  });

  it('7. Claims assignedDoctor on TRIAGED->WITH_DOCTOR and serves sanitized /display-queue', async () => {
    const pat = await Patient.create({
      token: 'D-01', uhid: 'VV-999001', name: 'Ramesh Verma', age: 50, sex: 'male', phone: '+919999988888', hospitalId: hospAId,
    });
    const visit = await Visit.create({
      patientId: pat._id, hospitalId: hospAId, dailyToken: '20261130-099', state: 'TRIAGED', version: 0,
    });

    const tr = await request
      .post(`/api/v1/visits/${visit._id.toString()}/transition`)
      .set('Cookie', docCookie)
      .set('X-CSRF-Token', docCsrf)
      .send({ targetState: 'WITH_DOCTOR', version: 0 });
    expect(tr.status).toBe(200);
    expect(tr.body.assignedDoctor).toBeTruthy();

    // Queue filter ?assignedDoctor=me
    const mine = await request
      .get('/api/v1/visits/queue/WITH_DOCTOR?assignedDoctor=me')
      .set('Cookie', docCookie);
    expect(mine.status).toBe(200);
    expect(mine.body.length).toBe(1);

    // Public display queue with token (no cookie, zero PII)
    const badDisp = await request.get('/api/v1/visits/display-queue?token=WRONG');
    expect(badDisp.status).toBe(401);

    const disp = await request.get('/api/v1/visits/display-queue?token=ALPHA-DISPLAY-KEY');
    expect(disp.status).toBe(200);
    expect(disp.body.nowServing.length).toBe(1);
    expect(disp.body.nowServing[0].dailyToken).toBe('20261130-099');
    expect(disp.body.nowServing[0].initial).toBe('R. V.');
    expect(JSON.stringify(disp.body)).not.toContain('Ramesh Verma');
    expect(JSON.stringify(disp.body)).not.toContain('9999988888');
  });

  it('8. Manages ConsultationTemplates, tracks Voice ROI in insights, and detects AuditLog tampering', async () => {
    // Template CRUD
    const tmpl = await request
      .post('/api/v1/clinical/templates')
      .set('Cookie', docCookie)
      .set('X-CSRF-Token', docCsrf)
      .send({
        name: 'Pediatric Fever',
        diagnosis: 'Viral Fever',
        medications: [{ drugCode: 'PARA500', name: 'Paracetamol 500mg', doseMg: 250, frequency: 'TDS', days: 3 }],
        labOrders: [{ test: 'CBC' }],
        followUpDays: 4,
      });
    expect(tmpl.status).toBe(201);

    const listT = await request.get('/api/v1/clinical/templates').set('Cookie', docCookie);
    expect(listT.status).toBe(200);
    expect(listT.body.some((t: any) => t.name === 'Pediatric Fever')).toBe(true);

    // Voice ROI Insights
    const pat = await Patient.create({ token: 'V-01', name: 'Voice Pat', age: 28, sex: 'female', hospitalId: hospAId });
    await Visit.create({ patientId: pat._id, hospitalId: hospAId, state: 'REGISTERED' });
    await request
      .post('/api/v1/voice/events')
      .set('Cookie', docCookie)
      .set('X-CSRF-Token', docCsrf)
      .send({
        desk: 'reception',
        transcript: 'Voice Pat age 28 female fever',
        language: 'en',
        extractedJson: { name: 'Voice Pat', age: 28, sex: 'female', complaint: 'Fever' },
        inputSource: 'wispr_flow',
        provider: 'wispr-flow',
        fieldsFilledCount: 4,
        estimatedTapsSaved: 10,
      });

    const ins = await request.get('/api/v1/admin/insights').set('Cookie', adminCookie);
    expect(ins.status).toBe(200);
    expect(ins.body.voiceVsTyped.wisprFlowEvents).toBeGreaterThanOrEqual(1);
    expect(ins.body.voiceVsTyped.totalTapsSaved).toBeGreaterThanOrEqual(10);

    // Audit SHA-256 chain verification + raw DB tamper detection
    const verifyOk = await request.get('/api/v1/admin/audit/verify').set('Cookie', adminCookie);
    expect(verifyOk.status).toBe(200);
    expect(verifyOk.body.intact).toBe(true);
    expect(verifyOk.body.verifiedCount).toBeGreaterThanOrEqual(1);

    // Tamper directly via Mongo collection driver (simulating raw DB attack)
    const firstLog = await AuditLog.findOne({ hospitalId: hospAId, seq: 1 }).lean();
    expect(firstLog).toBeTruthy();
    await AuditLog.collection.updateOne(
      { _id: firstLog!._id },
      { $set: { action: 'DELETE' } },
    );

    const verifyTampered = await request.get('/api/v1/admin/audit/verify').set('Cookie', adminCookie);
    expect(verifyTampered.status).toBe(200);
    expect(verifyTampered.body.intact).toBe(false);
    expect(verifyTampered.body.brokenAtSeq).toBe(1);
  });
});

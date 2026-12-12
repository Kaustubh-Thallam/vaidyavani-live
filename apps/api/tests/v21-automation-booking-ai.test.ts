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
import { Appointment } from '../src/models/Appointment.js';
import { NotificationOutbox } from '../src/models/NotificationOutbox.js';
import { invalidateCachePrefix } from '../src/services/cache.js';

const request = supertest(app);

let hospitalId = '';
let otherHospitalId = '';
let doctor1Id = '';
let doctor2Id = '';
let adminAuth = { cookie: '', csrf: '' };
let doctor1Auth = { cookie: '', csrf: '' };
let receptionAuth = { cookie: '', csrf: '' };
let pharmacistAuth = { cookie: '', csrf: '' };
let otherAdminAuth = { cookie: '', csrf: '' };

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
  const uri = base.replace(/\/[^/]+$/, '/vaidyavani-test-v21');
  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(uri);
  }
});

afterAll(async () => {
  if (mongoose.connection.db) {
    await mongoose.connection.dropDatabase();
  }
  await mongoose.disconnect();
});

beforeEach(async () => {
  await mongoose.connection.dropDatabase();
  await invalidateCachePrefix('');

  const h = await Hospital.create({
    name: 'VaidyaVani Community CHC',
    address: 'NH-44 Main Road',
    phone: '+919900001111',
    onboardingCompleted: true,
    settings: { displayToken: 'DISPLAY-V21-TOK', whatsappJourney: { everyStage: true, includeMedicineCard: true, includeTimestamps: true } },
  });
  hospitalId = h._id.toString();

  const h2 = await Hospital.create({
    name: 'Other District PHC',
    onboardingCompleted: true,
  });
  otherHospitalId = h2._id.toString();

  const hash = await bcrypt.hash('Password123!', 10);
  const [admin, doc1, doc2, rec, pharm, otherAdmin] = await User.create([
    { name: 'Admin V21', email: 'admin@v21.test', passwordHash: hash, role: 'admin', hospitalId },
    {
      name: 'Dr. Kavitha Rao',
      email: 'doc1@v21.test',
      passwordHash: hash,
      role: 'doctor',
      department: 'General Medicine',
      roomNumber: 'Cabin 1',
      availabilityStatus: 'AVAILABLE',
      hospitalId,
    },
    {
      name: 'Dr. Arjun Reddy',
      email: 'doc2@v21.test',
      passwordHash: hash,
      role: 'doctor',
      department: 'Pediatrics',
      roomNumber: 'Cabin 2',
      availabilityStatus: 'AVAILABLE',
      hospitalId,
    },
    { name: 'Priya Desk', email: 'rec@v21.test', passwordHash: hash, role: 'receptionist', hospitalId },
    { name: 'Suresh Counter', email: 'pharm@v21.test', passwordHash: hash, role: 'pharmacist', hospitalId },
    { name: 'Other Admin', email: 'other@v21.test', passwordHash: hash, role: 'admin', hospitalId: otherHospitalId },
  ]);

  doctor1Id = doc1._id.toString();
  doctor2Id = doc2._id.toString();

  await Drug.create([
    {
      code: 'PCM500',
      name: 'Paracetamol 500mg',
      class: 'Analgesic',
      dosageForm: 'tablet',
      unit: 'tablet',
      stockUnit: 'tablet',
      packSize: 10,
      maxSingleDoseMg: 1000,
      maxDailyDoseMg: 4000,
      allergyClasses: [],
      stock: 500,
      reorderLevel: 50,
      unitPrice: 2,
      clinicalStatus: 'verified',
      hospitalId,
      batches: [{ batchNumber: 'PCM-B1', expiryDate: new Date(Date.now() + 365 * 86400_000), qty: 500, appearance: { shape: 'oval', colour: 'white' } }],
    },
    {
      code: 'AMOX500',
      name: 'Amoxicillin 500mg',
      class: 'Penicillin',
      dosageForm: 'capsule',
      unit: 'capsule',
      stockUnit: 'capsule',
      packSize: 10,
      maxSingleDoseMg: 500,
      maxDailyDoseMg: 1500,
      allergyClasses: ['penicillin'],
      stock: 200,
      reorderLevel: 20,
      unitPrice: 5,
      clinicalStatus: 'verified',
      hospitalId,
      batches: [{ batchNumber: 'AMX-B1', expiryDate: new Date(Date.now() + 365 * 86400_000), qty: 200, appearance: { shape: 'capsule', colour: 'two-tone' } }],
    },
    {
      code: 'CET10',
      name: 'Cetirizine 10mg',
      class: 'Antihistamine',
      dosageForm: 'tablet',
      unit: 'tablet',
      stockUnit: 'tablet',
      packSize: 10,
      maxSingleDoseMg: 10,
      maxDailyDoseMg: 20,
      allergyClasses: [],
      stock: 300,
      reorderLevel: 25,
      unitPrice: 1.5,
      clinicalStatus: 'verified',
      hospitalId,
      batches: [{ batchNumber: 'CET-B1', expiryDate: new Date(Date.now() + 365 * 86400_000), qty: 300, appearance: { shape: 'round', colour: 'white' } }],
    },
  ]);

  void admin;
  void rec;
  void pharm;
  void otherAdmin;
  adminAuth = await loginAs('admin@v21.test');
  doctor1Auth = await loginAs('doc1@v21.test');
  receptionAuth = await loginAs('rec@v21.test');
  pharmacistAuth = await loginAs('pharm@v21.test');
  otherAdminAuth = await loginAs('other@v21.test');
});

describe('V2.1 Automation: QR Booking, Voice Agent, Reception Scan, Doctor Availability, AI Advisor & WhatsApp E2E', () => {
  it('completes public roster -> specialist recommendation -> QR booking -> OTP lockout guard -> valid OTP -> WhatsApp outbox', async () => {
    const rosterRes = await request.get(`/api/v1/booking/public/roster?hospitalId=${hospitalId}`);
    expect(rosterRes.status).toBe(200);
    expect(rosterRes.body.doctors.length).toBe(2);

    const recRes = await request.post('/api/v1/booking/public/recommend').send({
      hospitalId,
      complaint: 'Infant child fever and cough since yesterday',
      age: 4,
      sex: 'female',
    });
    expect(recRes.status).toBe(200);
    expect(recRes.body.recommendation.department).toBe('Pediatrics');
    expect(recRes.body.recommendedDoctor._id).toBe(doctor2Id);

    const bookRes = await request.post('/api/v1/booking/public').send({
      hospitalId,
      bookingSource: 'qr',
      patientName: 'Ananya Verma',
      age: 4,
      sex: 'female',
      phone: '9876501234',
      preferredLanguage: 'hi',
      complaint: 'Child fever and runny nose',
      readingHelp: 'yes',
      consentMethod: 'digital',
      notifyConsent: true,
    });
    expect(bookRes.status).toBe(201);
    expect(bookRes.body.appointment.status).toBe('PENDING_CHECKIN');
    expect(bookRes.body.barcodeValue).toMatch(/^VV-BK-/);
    expect(bookRes.body.demoOtp).toMatch(/^\d{4}$/);

    // Verify PII encryption at rest in raw appointments collection
    const rawAppt = await mongoose.connection.db!.collection('appointments').findOne({
      bookingCode: bookRes.body.appointment.bookingCode,
    });
    expect(rawAppt).toBeTruthy();
    expect(String(rawAppt!.phone)).not.toContain('9876501234');

    // Valid OTP verification transitions PENDING_CHECKIN -> BOOKED + enqueues BOOKED WhatsApp
    const verifyRes = await request
      .post(`/api/v1/booking/public/${bookRes.body.appointment.bookingCode}/verify-otp`)
      .send({ otp: bookRes.body.demoOtp });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.appointment.status).toBe('BOOKED');

    const waRows = await NotificationOutbox.find({
      hospitalId,
      'metadata.bookingCode': bookRes.body.appointment.bookingCode,
    }).lean();
    expect(waRows.map((r) => r.eventType)).toEqual(expect.arrayContaining(['BOOKING_OTP', 'BOOKED']));

    // Separate booking to verify brute-force 5-attempt OTP lockout (429)
    const lockBook = await request.post('/api/v1/booking/public').send({
      hospitalId,
      bookingSource: 'qr',
      patientName: 'Lock Test',
      age: 30,
      sex: 'male',
      phone: '9876509999',
      preferredLanguage: 'en',
      complaint: 'Headache',
    });
    const wrongOtp = lockBook.body.demoOtp === '0000' ? '1111' : '0000';
    for (let i = 0; i < 4; i++) {
      const bad = await request
        .post(`/api/v1/booking/public/${lockBook.body.appointment.bookingCode}/verify-otp`)
        .send({ otp: wrongOtp });
      expect(bad.status).toBe(401);
    }
    const fifth = await request
      .post(`/api/v1/booking/public/${lockBook.body.appointment.bookingCode}/verify-otp`)
      .send({ otp: wrongOtp });
    expect(fifth.status).toBe(429);
    expect(fifth.body.error.code).toBe('OTP_LOCKED');
  });

  it('handles conversational Voice Calling Agent booking, Reception fast scan (with modification, double-scan 409 guard & cross-tenant 404), and rejection', async () => {
    // Voice Turn 1: partial details
    const t1 = await request.post('/api/v1/booking/public/voice-turn').send({
      hospitalId,
      language: 'en',
      transcript: 'Hello my name is Ramesh Nair phone 9876543210',
    });
    expect(t1.status).toBe(200);
    expect(t1.body.status).toBe('COLLECTING');
    expect(t1.body.missingFields).toEqual(expect.arrayContaining(['age', 'complaint']));

    // Voice Turn 2: completes age, complaint & verbal consent -> automatically books
    const t2 = await request.post('/api/v1/booking/public/voice-turn').send({
      hospitalId,
      language: 'en',
      transcript: 'I am 52 years old, high fever and cough since 3 days, yes I confirm booking',
      sessionState: t1.body.sessionState,
    });
    expect(t2.status).toBe(201);
    expect(t2.body.status).toBe('BOOKED');
    const code = t2.body.appointment.bookingCode;
    const apptId = t2.body.appointment.id;

    // Cross-hospital reception MUST get 404
    const crossScan = await request
      .get(`/api/v1/booking/staff/scan/${code}`)
      .set('Cookie', otherAdminAuth.cookie);
    expect(crossScan.status).toBe(404);

    // Reception scans barcode string (VV-BK-...) -> gets editable confirmation payload
    const scanRes = await request
      .get(`/api/v1/booking/staff/scan/VV-BK-${code}`)
      .set('Cookie', receptionAuth.cookie);
    expect(scanRes.status).toBe(200);
    expect(scanRes.body.appointment.patientName).toBe('Ramesh Nair');

    // Reception approves with modified complaint & doctor -> enters REGISTERED + WhatsApp update
    const checkInRes = await request
      .post(`/api/v1/booking/staff/${apptId}/check-in`)
      .set('Cookie', receptionAuth.cookie)
      .set('X-CSRF-Token', receptionAuth.csrf)
      .send({
        complaint: 'High fever + persistent cough (verified at desk)',
        doctorId: doctor1Id,
        skipOtpByStaff: true,
      });
    expect(checkInRes.status).toBe(201);
    expect(checkInRes.body.shortToken).toMatch(/^OP /);

    // Double-scan / concurrent check-in MUST fail cleanly with 409 ALREADY_PROCESSED
    const dupCheckIn = await request
      .post(`/api/v1/booking/staff/${apptId}/check-in`)
      .set('Cookie', receptionAuth.cookie)
      .set('X-CSRF-Token', receptionAuth.csrf)
      .send({ skipOtpByStaff: true });
    expect(dupCheckIn.status).toBe(409);
    expect(dupCheckIn.body.error.code).toBe('ALREADY_PROCESSED');

    // Verify WhatsApp Journey Feed includes REGISTERED timestamp update
    const feedRes = await request
      .get(`/api/v1/visits/${checkInRes.body.visit._id}/whatsapp-feed`)
      .set('Cookie', receptionAuth.cookie);
    expect(feedRes.status).toBe(200);
    expect(feedRes.body.items.some((m: any) => m.eventType === 'REGISTERED')).toBe(true);

    // Booking rejection test
    const b2 = await request.post('/api/v1/booking/public').send({
      hospitalId,
      patientName: 'Reject Candidate',
      age: 29,
      sex: 'male',
      phone: '9876543219',
      preferredLanguage: 'en',
      complaint: 'Mild cold',
    });
    const rejRes = await request
      .post(`/api/v1/booking/staff/${b2.body.appointment.id}/reject`)
      .set('Cookie', receptionAuth.cookie)
      .set('X-CSRF-Token', receptionAuth.csrf)
      .send({ reason: 'Duplicate booking requested by patient' });
    expect(rejRes.status).toBe(200);
    expect(rejRes.body.status).toBe('CANCELLED');
  });

  it('enforces Doctor Availability (Break/Stop blocking call-next), Triage Broadcast, Batch Reassign, AI Suggestions, 422 Safety Block & PIN-locked Medicine Card SVG', async () => {
    // Register patient allergic to penicillin assigned to doctor1
    const regRes = await request
      .post('/api/v1/patients')
      .set('Cookie', receptionAuth.cookie)
      .set('X-CSRF-Token', receptionAuth.csrf)
      .send({
        name: 'Meena Kumari',
        age: 38,
        birthYear: 1988,
        sex: 'female',
        phone: '9811122233',
        preferredLanguage: 'te',
        readingHelp: 'yes',
        allergies: ['penicillin'],
        assignedDoctor: doctor1Id,
        complaint: 'Fever, body ache and sore throat since 2 days',
        consent: { givenAt: new Date().toISOString(), method: 'verbal', version: 'v1' },
        consents: {
          notifications: { granted: true, givenAt: new Date().toISOString(), method: 'verbal', version: 'v1' },
        },
      });
    expect(regRes.status).toBe(201);
    const visitId = regRes.body.visit._id;
    const medicineCode = regRes.body.medicineCode;

    // Move visit to TRIAGED
    const triRes = await request
      .post(`/api/v1/visits/${visitId}/transition`)
      .set('Cookie', adminAuth.cookie)
      .set('X-CSRF-Token', adminAuth.csrf)
      .send({ targetState: 'TRIAGED', version: regRes.body.visit.version });
    expect(triRes.status).toBe(200);

    // Doctor sets ON_BREAK -> call-next must return 409 DOCTOR_NOT_AVAILABLE
    const brkRes = await request
      .post('/api/v1/visits/doctor-availability')
      .set('Cookie', doctor1Auth.cookie)
      .set('X-CSRF-Token', doctor1Auth.csrf)
      .send({ status: 'ON_BREAK', breakMinutes: 15, reason: 'Emergency rounds' });
    expect(brkRes.status).toBe(200);
    expect(brkRes.body.availabilityStatus).toBe('ON_BREAK');

    const callBlocked = await request
      .post('/api/v1/visits/call-next')
      .set('Cookie', doctor1Auth.cookie)
      .set('X-CSRF-Token', doctor1Auth.csrf)
      .send({});
    expect(callBlocked.status).toBe(409);
    expect(callBlocked.body.error.code).toBe('DOCTOR_NOT_AVAILABLE');

    // Display queue reflects doctor ON_BREAK
    const dispRes = await request.get('/api/v1/visits/display-queue?token=DISPLAY-V21-TOK');
    expect(dispRes.status).toBe(200);
    expect(dispRes.body.doctorsAvailability.find((d: any) => d.doctorId === doctor1Id)?.availabilityStatus).toBe('ON_BREAK');

    // Doctor broadcasts message to triage queue
    const castRes = await request
      .post('/api/v1/visits/triage-broadcast')
      .set('Cookie', doctor1Auth.cookie)
      .set('X-CSRF-Token', doctor1Auth.csrf)
      .send({ message: 'Back in Cabin 1 in 10 minutes, please keep water bottle handy.' });
    expect(castRes.status).toBe(200);
    expect(castRes.body.notifiedPatients).toBeGreaterThanOrEqual(1);

    // Doctor stops consultation & batch reassigns waiting queue to Doctor 2
    const stopRes = await request
      .post('/api/v1/visits/doctor-availability')
      .set('Cookie', doctor1Auth.cookie)
      .set('X-CSRF-Token', doctor1Auth.csrf)
      .send({ status: 'STOPPED', reason: 'Shift complete' });
    expect(stopRes.status).toBe(200);

    const batchRes = await request
      .post('/api/v1/visits/reassign-batch')
      .set('Cookie', doctor1Auth.cookie)
      .set('X-CSRF-Token', doctor1Auth.csrf)
      .send({ toDoctorId: doctor2Id, reason: 'Cabin 1 closed early' });
    expect(batchRes.status).toBe(200);
    expect(batchRes.body.reassignedCount).toBe(1);

    // Reassign back or resume Dr 1 -> test call-next + AI Clinical Advisor + Dispense + Medicine Card SVG
    await Visit.updateOne({ _id: visitId }, { $set: { assignedDoctor: doctor1Id } });
    await request
      .post('/api/v1/visits/doctor-availability')
      .set('Cookie', doctor1Auth.cookie)
      .set('X-CSRF-Token', doctor1Auth.csrf)
      .send({ status: 'AVAILABLE' });

    const callOk = await request
      .post('/api/v1/visits/call-next')
      .set('Cookie', doctor1Auth.cookie)
      .set('X-CSRF-Token', doctor1Auth.csrf)
      .send({ visitId });
    expect(callOk.status).toBe(200);
    expect(callOk.body.visit.state).toBe('WITH_DOCTOR');

    // AI Clinical Suggestion excludes penicillin (Amoxicillin) because of patient allergy!
    const aiRes = await request
      .post('/api/v1/clinical/ai-suggest')
      .set('Cookie', doctor1Auth.cookie)
      .set('X-CSRF-Token', doctor1Auth.csrf)
      .send({ visitId, complaint: 'Bacterial throat infection with fever' });
    expect(aiRes.status).toBe(200);
    expect(aiRes.body.provider).toBe('rule');
    expect(aiRes.body.suggestedMedications.some((m: any) => m.drugCode === 'AMOX500')).toBe(false);
    expect(aiRes.body.suggestedMedications.some((m: any) => m.drugCode === 'PCM500')).toBe(true);

    // Deterministic 422 SAFETY_BLOCK still rejects manual unsafe penicillin prescription!
    const unsafeConsult = await request
      .post('/api/v1/clinical/consultations')
      .set('Cookie', doctor1Auth.cookie)
      .set('X-CSRF-Token', doctor1Auth.csrf)
      .send({
        visitId,
        complaint: 'Fever and sore throat',
        diagnosis: 'Acute pharyngitis',
        medications: [{ drugCode: 'AMOX500', name: 'Amoxicillin 500mg', doseMg: 500, frequency: '1-0-1', days: 5 }],
      });
    expect(unsafeConsult.status).toBe(422);
    expect(unsafeConsult.body.error.code).toBe('SAFETY_BLOCK');

    // Save safe consultation + approve -> PHARMACY
    const safeConsult = await request
      .post('/api/v1/clinical/consultations')
      .set('Cookie', doctor1Auth.cookie)
      .set('X-CSRF-Token', doctor1Auth.csrf)
      .send({
        visitId,
        complaint: 'Fever and allergic rhinitis',
        diagnosis: 'Viral URI',
        medications: [
          { drugCode: 'PCM500', name: 'Paracetamol 500mg', doseMg: 500, frequency: '1-1-1', days: 3, foodRelation: 'after_food' },
          { drugCode: 'CET10', name: 'Cetirizine 10mg', doseMg: 10, frequency: '0-0-1', days: 5, foodRelation: 'after_food' },
        ],
      });
    expect([200, 201]).toContain(safeConsult.status);
    const consultId = safeConsult.body.consultation?._id || safeConsult.body._id;

    const approveRes = await request
      .post(`/api/v1/clinical/consultations/${consultId}/approve`)
      .set('Cookie', doctor1Auth.cookie)
      .set('X-CSRF-Token', doctor1Auth.csrf)
      .send({});
    expect(approveRes.status).toBe(200);

    // Dispense at Pharmacy -> triggers WhatsApp Visual Medicine Card in NotificationOutbox
    const dispenseRes = await request
      .post('/api/v1/clinical/dispense')
      .set('Cookie', pharmacistAuth.cookie)
      .set('X-CSRF-Token', pharmacistAuth.csrf)
      .send({
        visitId,
        items: [
          { drugCode: 'PCM500', name: 'Paracetamol 500mg', qty: 9 },
          { drugCode: 'CET10', name: 'Cetirizine 10mg', qty: 5 },
        ],
        packConfirmed: true,
        packConfirmedSlots: ['morning', 'afternoon', 'night'],
        teachBack: { required: true, status: 'passed', attempts: 1, spokenTranscript: 'Morning afternoon night verified' },
      });
    expect(dispenseRes.status).toBe(201);

    const outboxAfterDispense = await NotificationOutbox.find({ hospitalId, visitId }).lean();
    expect(outboxAfterDispense.some((o) => o.eventType === 'MEDICINE_CARD')).toBe(true);

    // Unauthenticated card.svg WITHOUT PIN or preview token MUST reject 401
    const unauthSvg = await request.get(`/api/v1/medicine-hub/${medicineCode}/card.svg`);
    expect(unauthSvg.status).toBe(401);

    // Valid PIN (birthYear: 1988) renders pictorial SVG medicine schedule!
    const validSvg = await request.get(`/api/v1/medicine-hub/${medicineCode}/card.svg?pin=1988`);
    expect(validSvg.status).toBe(200);
    expect(validSvg.headers['content-type']).toContain('image/svg+xml');
    const svgText = Buffer.isBuffer(validSvg.body) ? validSvg.body.toString('utf8') : String(validSvg.text || '');
    expect(svgText).toContain('Paracetamol');

    // Mobile Bearer Login works seamlessly without cookies/CSRF (for APK HTML)
    const mobLogin = await request
      .post('/api/v1/auth/mobile-login')
      .send({ email: 'doc1@v21.test', password: 'Password123!' });
    expect(mobLogin.status).toBe(200);
    expect(typeof mobLogin.body.accessToken).toBe('string');

    const bearerAvail = await request
      .post('/api/v1/visits/doctor-availability')
      .set('Authorization', `Bearer ${mobLogin.body.accessToken}`)
      .send({ status: 'ON_BREAK', breakMinutes: 10 });
    expect(bearerAvail.status).toBe(200);

    // RUM telemetry ingestion + metrics endpoint
    const rumRes = await request.post('/api/v1/health/rum').send({
      route: '/book',
      lcpMs: 920,
      inpMs: 42,
      cls: 0.01,
      ttfbMs: 55,
      effectiveType: '3g',
    });
    expect(rumRes.status).toBe(202);
    const metricsRes = await request.get('/api/v1/health');
    expect(metricsRes.status).toBe(200);
    expect(metricsRes.body.rum.sampleCount).toBeGreaterThanOrEqual(1);

    // Unmatched /api/* paths must return structured JSON 404 (never bare Express HTML 404)
    const api404 = await request.get('/api/v1/nonexistent-endpoint-check');
    expect(api404.status).toBe(404);
    expect(api404.headers['content-type']).toContain('application/json');
    expect(api404.body.error.code).toBe('API_ROUTE_NOT_FOUND');

    // Silence unused variable warning
    expect(await Appointment.countDocuments({ hospitalId })).toBeGreaterThanOrEqual(0);
    expect(await Patient.countDocuments({ hospitalId })).toBeGreaterThanOrEqual(1);
  });
});

// ══════════════════════════════════════════════
// Admin, Insights, Pilot Report, Settings, and Audit Log Tests
// ══════════════════════════════════════════════
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import supertest from 'supertest';
import bcrypt from 'bcrypt';
import app from '../src/app.js';
import { Hospital } from '../src/models/Hospital.js';
import { User } from '../src/models/User.js';
import { Drug } from '../src/models/Drug.js';
import { Patient } from '../src/models/Patient.js';
import { Visit } from '../src/models/Visit.js';
import { Vitals } from '../src/models/Vitals.js';
import { VoiceEvent } from '../src/models/VoiceEvent.js';
import { AuditLog } from '../src/models/AuditLog.js';

const request = supertest(app);

describe('Admin, Insights & Audit API', () => {
  let hospitalId: string;
  let adminCookie = '';
  let adminCsrf = '';
  let doctorCookie = '';
  let adminId = '';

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
    const adminUri = base.replace(/(\?|$)/, '-admin$1');
    await mongoose.connect(adminUri);
  });

  afterAll(async () => {
    await Promise.all([
      Hospital.deleteMany({}),
      User.deleteMany({}),
      Drug.deleteMany({}),
      Patient.deleteMany({}),
      Visit.deleteMany({}),
      Vitals.deleteMany({}),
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
      Vitals.deleteMany({}),
      VoiceEvent.deleteMany({}),
      AuditLog.deleteMany({}),
    ]);

    const hospital = await Hospital.create({
      name: 'Admin Test Hospital',
      settings: { consultationFee: 250, languagesEnabled: ['en', 'hi'], currency: 'INR' },
    });
    hospitalId = hospital._id.toString();

    const passwordHash = await bcrypt.hash('Test@1234', 12);
    const [admin] = await User.insertMany([
      { name: 'Admin User', email: 'admin@admin.test', passwordHash, role: 'admin', hospitalId: hospital._id },
      { name: 'Doctor User', email: 'doctor@admin.test', passwordHash, role: 'doctor', hospitalId: hospital._id },
    ]);
    adminId = admin._id.toString();

    await Drug.create({
      code: 'PARA500', name: 'Paracetamol 500mg', stock: 8, reorderLevel: 10, unitPrice: 2, hospitalId: hospital._id,
    });

    ({ cookie: adminCookie, csrfToken: adminCsrf } = await loginRole('admin@admin.test'));
    ({ cookie: doctorCookie } = await loginRole('doctor@admin.test'));
  });

  it('denies non-admin roles on all admin endpoints (403)', async () => {
    const checks = await Promise.all([
      request.get('/api/v1/admin/insights').set('Cookie', doctorCookie),
      request.get('/api/v1/admin/users').set('Cookie', doctorCookie),
      request.get('/api/v1/admin/audit').set('Cookie', doctorCookie),
      request.get('/api/v1/admin/settings').set('Cookie', doctorCookie),
    ]);
    for (const r of checks) expect(r.status).toBe(403);
  });

  it('returns null ("Needs more data") when no visits exist, then computes real metrics and CSV when visits exist', async () => {
    const emptyRes = await request.get('/api/v1/admin/insights').set('Cookie', adminCookie);
    expect(emptyRes.status).toBe(200);
    expect(emptyRes.body.summary.totalVisits).toBe(0);
    expect(emptyRes.body.summary.patientsPerHour).toBeNull();
    expect(emptyRes.body.voiceVsTyped.correctionRatePct).toBeNull();
    expect(emptyRes.body.stockHealth.lowStockCount).toBe(1);

    // Seed 2 visits with real timestamp deltas & voice events
    const pat = await Patient.create({ token: 'T-001', name: 'Test Pat', age: 40, sex: 'male', hospitalId });
    const t0 = new Date('2026-11-29T08:00:00.000Z');
    const t1 = new Date('2026-11-29T08:02:00.000Z'); // +120s triage
    const t2 = new Date('2026-11-29T08:05:00.000Z'); // +180s doctor wait
    const v1 = await Visit.create({
      patientId: pat._id, hospitalId, state: 'WITH_DOCTOR', priority: 'CRITICAL',
      timestamps: { REGISTERED: t0, TRIAGED: t1, WITH_DOCTOR: t2 }, createdAt: t0,
    });
    await Visit.create({
      patientId: pat._id, hospitalId, state: 'REGISTERED', priority: 'ROUTINE',
      timestamps: { REGISTERED: new Date('2026-11-29T09:00:00.000Z') }, createdAt: new Date('2026-11-29T09:00:00.000Z'),
    });
    await Vitals.create({ visitId: v1._id, systolic: 185, diastolic: 100, recordedBy: adminId, source: 'voice' });
    await VoiceEvent.create({
      visitId: v1._id, desk: 'triage', transcript: 'bp 185/100', language: 'en',
      extractedJson: { systolic: 185, diastolic: 100 }, editedFields: ['diastolic'],
      userId: adminId, hospitalId,
    });

    const liveRes = await request.get('/api/v1/admin/insights').set('Cookie', adminCookie);
    expect(liveRes.status).toBe(200);
    expect(liveRes.body.summary.totalVisits).toBe(2);
    expect(liveRes.body.summary.patientsPerHour).toBe(2);
    expect(liveRes.body.deskTimes.find((d: any) => d.key === 'receptionToTriage').avgSec).toBe(120);
    expect(liveRes.body.deskTimes.find((d: any) => d.key === 'triageToDoctor').avgSec).toBe(180);
    expect(liveRes.body.voiceVsTyped.voicePct).toBe(100);
    expect(liveRes.body.voiceVsTyped.correctionRatePct).toBe(50);
    expect(liveRes.body.safetyFlags.criticalVitalsVisits).toBe(1);

    const csvRes = await request.get('/api/v1/admin/insights/csv').set('Cookie', adminCookie);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain('Total visits,2');
  });

  it('saves Pilot Baseline and computes savings against measured desk times', async () => {
    const saveRes = await request
      .put('/api/v1/admin/pilot-baseline')
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', adminCsrf)
      .send({ receptionToTriage: 300 });
    expect(saveRes.status).toBe(200);
    expect(saveRes.body.pilotBaselineSec.receptionToTriage).toBe(300);

    const repRes = await request.get('/api/v1/admin/pilot-report').set('Cookie', adminCookie);
    expect(repRes.status).toBe(200);
    const row = repRes.body.rows.find((r: any) => r.key === 'receptionToTriage');
    expect(row.baselineSec).toBe(300);
    expect(row.sampleSize).toBe(0);
    expect(row.savedSec).toBeNull();
  });

  it('manages users, settings, drugs, and exposes read-only audit logs with diffs', async () => {
    // Create user
    const uRes = await request
      .post('/api/v1/admin/users')
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', adminCsrf)
      .send({ name: 'New Nurse', email: 'nurse2@admin.test', password: 'Password@123', role: 'nurse' });
    expect(uRes.status).toBe(201);

    // Prevent self-deactivation
    const selfRes = await request
      .patch(`/api/v1/admin/users/${adminId}`)
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', adminCsrf)
      .send({ active: false });
    expect(selfRes.status).toBe(400);

    // Deactivate other user
    const deactRes = await request
      .patch(`/api/v1/admin/users/${uRes.body._id}`)
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', adminCsrf)
      .send({ active: false, role: 'receptionist' });
    expect(deactRes.status).toBe(200);
    expect(deactRes.body.active).toBe(false);
    expect(deactRes.body.role).toBe('receptionist');

    // Update settings
    const setRes = await request
      .put('/api/v1/admin/settings')
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', adminCsrf)
      .send({ consultationFee: 400, languagesEnabled: ['en', 'hi', 'te'] });
    expect(setRes.status).toBe(200);
    expect(setRes.body.settings.consultationFee).toBe(400);

    // Audit log query
    const audRes = await request.get('/api/v1/admin/audit?action=UPDATE').set('Cookie', adminCookie);
    expect(audRes.status).toBe(200);
    expect(audRes.body.data.length).toBeGreaterThanOrEqual(2);
    expect(audRes.body.data[0].before).toBeDefined();
    expect(audRes.body.data[0].after).toBeDefined();
  });
});


// ══════════════════════════════════════════════
// Phase 6 Product & Business Layer Tests
// Covers multi-branch filtering, CSV formulary import, onboarding completion,
// Impact telemetry (noShowStats & modelledMessagingCost), and RBAC isolation.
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
import { NotificationOutbox } from '../src/models/NotificationOutbox.js';
import { AuditLog } from '../src/models/AuditLog.js';

const request = supertest(app);

describe('Phase 6 Product, Onboarding, Multi-Branch & Impact Telemetry', () => {
  let hospitalId = '';
  let adminCookie = '';
  let adminCsrf = '';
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
    const uri = base.replace(/(\?|$)/, '-phase6$1');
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
      NotificationOutbox.deleteMany({}),
      AuditLog.deleteMany({}),
    ]);

    const hosp = await Hospital.create({
      name: 'VaidyaVani Multi-Branch Clinic',
      settings: {
        branches: [
          { code: 'MAIN', name: 'Main Campus', active: true },
          { code: 'EAST', name: 'East Annex', active: true },
        ],
      },
    });
    hospitalId = hosp._id.toString();

    const hash = await bcrypt.hash('Test@1234', 10);
    await User.insertMany([
      { name: 'Clinic Admin', email: 'admin6@test.com', passwordHash: hash, role: 'admin', branchCode: 'MAIN', hospitalId },
      { name: 'Reception Main', email: 'rec6@test.com', passwordHash: hash, role: 'receptionist', branchCode: 'MAIN', hospitalId },
      { name: 'Dr. East', email: 'doc6@test.com', passwordHash: hash, role: 'doctor', branchCode: 'EAST', roomNumber: 'Cabin E1', hospitalId },
    ]);

    const adminAuth = await loginAs('admin6@test.com');
    adminCookie = adminAuth.cookie;
    adminCsrf = adminAuth.csrfToken;

    const recAuth = await loginAs('rec6@test.com');
    receptionCookie = recAuth.cookie;
    receptionCsrf = recAuth.csrfToken;
  });

  it('1. Imports formulary CSV safely as demo_unverified, reports invalid rows, and records onboarding completion', async () => {
    const csvPayload = [
      'code,name,class,dosageForm,strengthLabel,unit,stockUnit,packSize,unitPrice,stock,reorderLevel,maxSingleDoseMg,maxDailyDoseMg,allergyClasses',
      'CSV_PARA,"Paracetamol Extra 500mg",Analgesic,tablet,500mg,tablet,tablet,1,3,150,20,1000,4000,',
      'CSV_SYR,Pediatric Ibuprofen Syrup,NSAID,syrup,100mg/5ml,ml,bottle,60,48,25,5,400,1200,nsaid',
      ',Missing Code Drug,Other,tablet,10mg,tablet,tablet,1,5,10,5,,,',
    ].join('\n');

    // Non-admin cannot import formulary or complete onboarding
    const forbidden = await request
      .post('/api/v1/admin/drugs/import-csv')
      .set('Cookie', receptionCookie)
      .set('X-CSRF-Token', receptionCsrf)
      .send({ csv: csvPayload });
    expect(forbidden.status).toBe(403);

    const importRes = await request
      .post('/api/v1/admin/drugs/import-csv')
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', adminCsrf)
      .send({ csv: csvPayload, formularySource: 'Phase 6 CSV Sheet' });

    expect(importRes.status).toBe(201);
    expect(importRes.body.importedCount).toBe(2);
    expect(importRes.body.createdCount).toBe(2);
    expect(importRes.body.skippedCount).toBe(1);
    expect(importRes.body.errors).toHaveLength(1);

    const importedDrugs = await Drug.find({ hospitalId, code: { $in: ['CSV_PARA', 'CSV_SYR'] } }).lean();
    expect(importedDrugs).toHaveLength(2);
    expect(importedDrugs.every((d) => d.clinicalStatus === 'demo_unverified')).toBe(true);

    // Complete onboarding wizard
    const doneRes = await request
      .post('/api/v1/admin/onboarding/complete')
      .set('Cookie', adminCookie)
      .set('X-CSRF-Token', adminCsrf)
      .send({});
    expect(doneRes.status).toBe(200);
    expect(doneRes.body.ok).toBe(true);
    expect(doneRes.body.onboardingCompletedAt).toBeTruthy();
    expect(doneRes.body.drugCount).toBe(2);
  });

  it('2. Supports multi-branch filtering across users, visits, queue, insights, and pilot report + computes honest Impact unit costs', async () => {
    const regMain = await request
      .post('/api/v1/patients')
      .set('Cookie', receptionCookie)
      .set('X-CSRF-Token', receptionCsrf)
      .send({
        name: 'Main Branch Patient',
        age: 40,
        sex: 'male',
        phone: '+919848011191',
        branchCode: 'MAIN',
        complaint: 'Fever',
        consents: {
          clinical: { givenAt: new Date().toISOString(), method: 'digital', version: '2.0' },
          notifications: { granted: true, givenAt: new Date().toISOString(), method: 'digital', version: '2.0' },
        },
      });
    expect(regMain.status).toBe(201);

    const regEast = await request
      .post('/api/v1/patients')
      .set('Cookie', receptionCookie)
      .set('X-CSRF-Token', receptionCsrf)
      .send({
        name: 'East Branch Patient',
        age: 34,
        sex: 'female',
        phone: '+919848011192',
        branchCode: 'EAST',
        complaint: 'Headache',
        consents: {
          clinical: { givenAt: new Date().toISOString(), method: 'digital', version: '2.0' },
          notifications: { granted: true, givenAt: new Date().toISOString(), method: 'digital', version: '2.0' },
        },
      });
    expect(regEast.status).toBe(201);

    // Users branch filter
    const usersEast = await request.get('/api/v1/admin/users?branchCode=EAST').set('Cookie', adminCookie);
    expect(usersEast.status).toBe(200);
    expect(usersEast.body).toHaveLength(1);
    expect(usersEast.body[0].email).toBe('doc6@test.com');

    // Queue branch filter
    const queueEast = await request.get('/api/v1/visits/queue/REGISTERED?branchCode=EAST').set('Cookie', adminCookie);
    expect(queueEast.status).toBe(200);
    expect(queueEast.body).toHaveLength(1);
    expect(queueEast.body[0].branchCode).toBe('EAST');

    // Insights branch filter & modelled messaging cost + honest no-show sample guard
    const insightsAll = await request.get('/api/v1/admin/insights?telemetry=live').set('Cookie', adminCookie);
    expect(insightsAll.status).toBe(200);
    expect(insightsAll.body.summary.totalVisits).toBe(2);
    expect(insightsAll.body.branches).toHaveLength(2);
    expect(insightsAll.body.noShowStats.recoveryRatePct).toBeNull();
    expect(insightsAll.body.modelledMessagingCost.isEstimate).toBe(true);
    expect(insightsAll.body.modelledMessagingCost.whatsappSent).toBeGreaterThanOrEqual(2);
    expect(insightsAll.body.modelledMessagingCost.costPerVisitInr).toBeGreaterThan(0);

    const insightsEast = await request.get('/api/v1/admin/insights?telemetry=live&branchCode=EAST').set('Cookie', adminCookie);
    expect(insightsEast.status).toBe(200);
    expect(insightsEast.body.summary.totalVisits).toBe(1);
    expect(insightsEast.body.branchCode).toBe('EAST');

    const pilotEast = await request.get('/api/v1/admin/pilot-report?telemetry=live&branchCode=EAST').set('Cookie', adminCookie);
    expect(pilotEast.status).toBe(200);
    expect(pilotEast.body.branchCode).toBe('EAST');
    expect(pilotEast.body.summary.totalVisits).toBe(1);
  });
});

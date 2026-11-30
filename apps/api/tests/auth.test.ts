import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import mongoose from 'mongoose';
import supertest from 'supertest';
import bcrypt from 'bcrypt';
import app from '../src/app.js';
import { Hospital } from '../src/models/Hospital.js';
import { User } from '../src/models/User.js';

const request = supertest(app);

let hospitalId: string;

beforeAll(async () => {
  const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/vaidyavani-test';
  await mongoose.connect(mongoUri);
});

afterAll(async () => {
  // Clean up test data
  await Hospital.deleteMany({});
  await User.deleteMany({});
  await mongoose.disconnect();
});

beforeEach(async () => {
  await Hospital.deleteMany({});
  await User.deleteMany({});

  const hospital = await Hospital.create({
    name: 'Test Hospital',
    settings: { consultationFee: 200, languagesEnabled: ['en'], currency: 'INR' },
  });
  hospitalId = hospital._id.toString();

  const passwordHash = await bcrypt.hash('Test@1234', 12);
  const roles = ['admin', 'receptionist', 'nurse', 'doctor', 'lab_technician', 'pharmacist', 'billing'] as const;
  for (const role of roles) {
    await User.create({
      name: `Test ${role}`,
      email: `${role}@test.hospital`,
      passwordHash,
      role,
      hospitalId: hospital._id,
    });
  }
});

describe('Auth API', () => {
  describe('POST /api/v1/auth/login', () => {
    it('should login with valid credentials and set cookies', async () => {
      const res = await request
        .post('/api/v1/auth/login')
        .send({ email: 'admin@test.hospital', password: 'Test@1234' });

      expect(res.status).toBe(200);
      expect(res.body.user).toBeDefined();
      expect(res.body.user.role).toBe('admin');
      expect(res.body.user.email).toBe('admin@test.hospital');

      // Check cookies are set
      const cookies = res.headers['set-cookie'];
      expect(cookies).toBeDefined();
      const cookieStr = Array.isArray(cookies) ? cookies.join('; ') : cookies;
      expect(cookieStr).toContain('access_token');
      expect(cookieStr).toContain('refresh_token');
      expect(cookieStr).toContain('HttpOnly');
    });

    it('should reject invalid password', async () => {
      const res = await request
        .post('/api/v1/auth/login')
        .send({ email: 'admin@test.hospital', password: 'WrongPassword' });

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    });

    it('should reject non-existent user', async () => {
      const res = await request
        .post('/api/v1/auth/login')
        .send({ email: 'nobody@test.hospital', password: 'Test@1234' });

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    });
  });

  describe('GET /api/v1/auth/me', () => {
    it('should return user when authenticated', async () => {
      // Login first to get cookies
      const loginRes = await request
        .post('/api/v1/auth/login')
        .send({ email: 'doctor@test.hospital', password: 'Test@1234' });

      const cookies = loginRes.headers['set-cookie'];

      const meRes = await request
        .get('/api/v1/auth/me')
        .set('Cookie', cookies);

      expect(meRes.status).toBe(200);
      expect(meRes.body.user.role).toBe('doctor');
      expect(meRes.body.user.email).toBe('doctor@test.hospital');
    });

    it('should return 401 without token', async () => {
      const res = await request.get('/api/v1/auth/me');
      expect(res.status).toBe(401);
    });
  });

  describe('POST /api/v1/auth/refresh', () => {
    it('should refresh tokens', async () => {
      const loginRes = await request
        .post('/api/v1/auth/login')
        .send({ email: 'nurse@test.hospital', password: 'Test@1234' });

      const cookies = loginRes.headers['set-cookie'];

      const refreshRes = await request
        .post('/api/v1/auth/refresh')
        .set('Cookie', cookies);

      expect(refreshRes.status).toBe(200);
      expect(refreshRes.body.user.role).toBe('nurse');

      // New cookies should be set
      const newCookies = refreshRes.headers['set-cookie'];
      expect(newCookies).toBeDefined();
    });

    it('should reject without refresh token', async () => {
      const res = await request.post('/api/v1/auth/refresh');
      expect(res.status).toBe(401);
    });
  });
});

describe('RBAC', () => {
  it('should allow each role to login', async () => {
    const roles = ['admin', 'receptionist', 'nurse', 'doctor', 'lab_technician', 'pharmacist', 'billing'];
    for (const role of roles) {
      const res = await request
        .post('/api/v1/auth/login')
        .send({ email: `${role}@test.hospital`, password: 'Test@1234' });
      expect(res.status).toBe(200);
      expect(res.body.user.role).toBe(role);
    }
  });
});

describe('Health Check', () => {
  it('should return ok status', async () => {
    const res = await request.get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });
});

describe('CSRF Protection', () => {
  it('should issue a CSRF token', async () => {
    const res = await request.get('/api/v1/auth/csrf');
    expect(res.status).toBe(200);
    expect(res.body.csrfToken).toBeDefined();
    expect(typeof res.body.csrfToken).toBe('string');
  });

  it('should reject logout without CSRF token', async () => {
    const loginRes = await request
      .post('/api/v1/auth/login')
      .send({ email: 'admin@test.hospital', password: 'Test@1234' });

    const cookies = loginRes.headers['set-cookie'];

    const logoutRes = await request
      .post('/api/v1/auth/logout')
      .set('Cookie', cookies);
    // No CSRF token header → should fail
    expect(logoutRes.status).toBe(403);
    expect(logoutRes.body.error.code).toBe('CSRF_INVALID');
  });

  it('should allow logout with valid CSRF token', async () => {
    const loginRes = await request
      .post('/api/v1/auth/login')
      .send({ email: 'admin@test.hospital', password: 'Test@1234' });

    const cookies = loginRes.headers['set-cookie'];

    // Get CSRF token
    const csrfRes = await request
      .get('/api/v1/auth/csrf')
      .set('Cookie', cookies);

    const csrfToken = csrfRes.body.csrfToken;
    const csrfCookie = csrfRes.headers['set-cookie'];

    // Merge all cookies
    const allCookies = [...(Array.isArray(cookies) ? cookies : [cookies]), ...(Array.isArray(csrfCookie) ? csrfCookie : [csrfCookie])];

    const logoutRes = await request
      .post('/api/v1/auth/logout')
      .set('Cookie', allCookies)
      .set('X-CSRF-Token', csrfToken);

    expect(logoutRes.status).toBe(200);
  });
});


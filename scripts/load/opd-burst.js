import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend, Rate } from 'k6/metrics';

/**
 * Reproducible k6 OPD Morning Burst Load Script (SPEC_V2 §7)
 * Models 20 concurrent hospital desks generating 300 visits/day morning rush load.
 * Usage:
 *   BASE_URL=http://localhost:4000 k6 run scripts/load/opd-burst.js
 */
export const options = {
  scenarios: {
    opd_morning_burst: {
      executor: 'ramping-vus',
      startVUs: 4,
      stages: [
        { duration: '15s', target: 20 },
        { duration: '45s', target: 20 },
        { duration: '15s', target: 0 },
      ],
      gracefulRampDown: '10s',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    'http_req_duration{endpoint:api}': ['p(95)<300'],
    'http_req_duration{endpoint:tracker}': ['p(95)<500'],
    checks: ['rate>0.99'],
  },
};

const apiLatency = new Trend('vaidyavani_api_duration_ms');
const trackerLatency = new Trend('vaidyavani_tracker_duration_ms');
const burstErrors = new Rate('vaidyavani_burst_errors');

const BASE_URL = __ENV.BASE_URL || 'http://localhost:4000';
const ADMIN_EMAIL = __ENV.DEMO_EMAIL || 'admin@demo.vaidyavani';
const ADMIN_PASSWORD = __ENV.DEMO_PASSWORD || 'Demo@1234';
const TRACKER_CODE = __ENV.TRACKER_CODE || '';

export function setup() {
  const loginRes = http.post(
    `${BASE_URL}/api/v1/auth/login`,
    JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
    { headers: { 'Content-Type': 'application/json' }, tags: { endpoint: 'api' } },
  );
  const csrfRes = http.get(`${BASE_URL}/api/v1/auth/csrf`, {
    cookies: loginRes.cookies,
    tags: { endpoint: 'api' },
  });
  let csrfToken = '';
  try {
    csrfToken = csrfRes.json('csrfToken') || '';
  } catch {
    csrfToken = '';
  }
  return { csrfToken };
}

export default function (data) {
  const jar = http.cookieJar();
  const login = http.post(
    `${BASE_URL}/api/v1/auth/login`,
    JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
    { headers: { 'Content-Type': 'application/json' }, tags: { endpoint: 'api' } },
  );
  check(login, { 'login 200': (r) => r.status === 200 });

  const csrfRes = http.get(`${BASE_URL}/api/v1/auth/csrf`, { tags: { endpoint: 'api' } });
  const csrfToken = (csrfRes.json && csrfRes.json('csrfToken')) || data.csrfToken;

  const healthRes = http.get(`${BASE_URL}/api/v1/health`, { tags: { endpoint: 'api' } });
  apiLatency.add(healthRes.timings.duration);
  const hOk = check(healthRes, { 'health 200': (r) => r.status === 200 });
  if (!hOk) burstErrors.add(1);

  const extractRes = http.post(
    `${BASE_URL}/api/v1/voice/extract`,
    JSON.stringify({
      desk: 'reception',
      language: 'en',
      transcript: `Load Patient ${__VU}_${__ITER}, age 40, male, phone 9876543210, fever`,
    }),
    {
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken || '',
      },
      tags: { endpoint: 'api' },
    },
  );
  apiLatency.add(extractRes.timings.duration);
  const eOk = check(extractRes, { 'voice extract 200': (r) => r.status === 200 });
  if (!eOk) burstErrors.add(1);

  const queueRes = http.get(`${BASE_URL}/api/v1/visits/queue/TRIAGED`, {
    tags: { endpoint: 'api' },
  });
  apiLatency.add(queueRes.timings.duration);
  const qOk = check(queueRes, { 'queue 200': (r) => r.status === 200 });
  if (!qOk) burstErrors.add(1);

  const metricsRes = http.get(`${BASE_URL}/api/v1/admin/metrics`, {
    tags: { endpoint: 'api' },
  });
  apiLatency.add(metricsRes.timings.duration);

  if (TRACKER_CODE) {
    const trackerRes = http.get(`${BASE_URL}/api/v1/tracker/${TRACKER_CODE}`, {
      tags: { endpoint: 'tracker' },
    });
    trackerLatency.add(trackerRes.timings.duration);
    check(trackerRes, { 'tracker status valid': (r) => r.status === 200 || r.status === 410 });
  }

  jar.clear(BASE_URL);
  sleep(0.2);
}

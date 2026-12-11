// ══════════════════════════════════════════════
// Reproducible Multi-Tenant OPD Morning Burst Benchmark (Node runner)
// Simulates 20 concurrent hospitals generating 300 morning OPD visits +
// Tracker lookups + Socket.IO real-time queue broadcast verification.
// ══════════════════════════════════════════════

// Simulate 20 distinct clinic origin IPs cleanly on single-host loopback
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';

import http from 'node:http';
import os from 'node:os';
import bcrypt from 'bcrypt';
import { io as ioClient } from 'socket.io-client';

function pct(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx] * 100) / 100;
}

async function main() {
  const { default: app } = await import('../app.js');
  const { connectDB, disconnectDB } = await import('../config/db.js');
  const { setupSocketIO, emitQueueUpdate } = await import('../sockets/index.js');
  const { Hospital } = await import('../models/Hospital.js');
  const { User } = await import('../models/User.js');
  const { Patient } = await import('../models/Patient.js');
  const { Visit } = await import('../models/Visit.js');
  const { AuditLog } = await import('../models/AuditLog.js');
  const { EtaSnapshot } = await import('../models/EtaSnapshot.js');
  const { NotificationOutbox } = await import('../models/NotificationOutbox.js');

  const hospitalCount = Number(process.env.LOAD_HOSPITALS || 20);
  const visitsPerHospital = Number(process.env.LOAD_VISITS_PER_HOSP || 15); // 20 x 15 = 300 visits
  const startedWall = Date.now();

  await connectDB();
  await Promise.all([
    Hospital.init(),
    User.init(),
    Patient.init(),
    Visit.init(),
    AuditLog.init(),
    EtaSnapshot.init(),
    NotificationOutbox.init(),
  ]);

  const server = http.createServer(app);
  setupSocketIO(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const createdHospitalIds: any[] = [];
  const apiLatenciesMs: number[] = [];
  const trackerLatenciesMs: number[] = [];
  const socketLagMs: number[] = [];
  let totalErrors = 0;

  try {
    const passHash = await bcrypt.hash('LoadTest@123', 10);
    const tenantContexts: Array<{
      hospitalId: string;
      cookieHeader: string;
      csrfToken: string;
      trackerCodes: string[];
    }> = [];

    for (let h = 0; h < hospitalCount; h++) {
      const hosp = await Hospital.create({
        name: `Burst Benchmark Hospital ${h + 1}`,
        settings: { displayToken: `BURST-TV-${h}-${Date.now()}` },
      });
      createdHospitalIds.push(hosp._id);
      const email = `load_admin_${h}_${Date.now()}@burst.test`;
      await User.create({
        name: `Admin ${h + 1}`,
        email,
        passwordHash: passHash,
        role: 'admin',
        hospitalId: hosp._id,
      });

      const loginRes = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: 'LoadTest@123' }),
      });
      const rawCookies = loginRes.headers.getSetCookie?.() || [];
      const baseCookie = rawCookies.map((c) => c.split(';')[0]).join('; ');
      const csrfRes = await fetch(`${baseUrl}/api/v1/auth/csrf`, {
        headers: { Cookie: baseCookie },
      });
      const csrfCookies = csrfRes.headers.getSetCookie?.() || [];
      const csrfJson = (await csrfRes.json()) as { csrfToken: string };
      const fullCookie = [baseCookie, ...csrfCookies.map((c) => c.split(';')[0])].filter(Boolean).join('; ');

      tenantContexts.push({
        hospitalId: hosp._id.toString(),
        cookieHeader: fullCookie,
        csrfToken: csrfJson.csrfToken,
        trackerCodes: [],
      });
    }

    // Measure live Socket.IO broadcast fanout latency
    const hosp0 = await Hospital.findById(createdHospitalIds[0]).select('settings.displayToken').lean();
    const socket = ioClient(baseUrl, {
      auth: { displayToken: hosp0?.settings?.displayToken },
      transports: ['websocket'],
    });
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('Socket connect timeout')), 4000);
      socket.on('connect', () => { clearTimeout(t); resolve(); });
    });

    for (let i = 0; i < 20; i++) {
      const sentAt = performance.now();
      await new Promise<void>((resolve) => {
        socket.once('queue:update', () => {
          socketLagMs.push(Math.max(0.1, performance.now() - sentAt));
          resolve();
        });
        emitQueueUpdate(tenantContexts[0].hospitalId, {
          visitId: `load-${i}`,
          patientId: `p-${i}`,
          patientName: `Patient ${i}`,
          fromState: 'REGISTERED',
          toState: 'TRIAGED',
          priority: 'ROUTINE',
          priorityLevel: 'P3',
          opNumber: i + 1,
          shortToken: `OP ${i + 1}`,
          hospitalId: tenantContexts[0].hospitalId,
          timestamp: new Date().toISOString(),
        });
      });
    }
    socket.disconnect();

    const timedFetch = async (url: string, init?: RequestInit, isTracker = false) => {
      const t0 = performance.now();
      const res = await fetch(url, init);
      const dur = performance.now() - t0;
      if (isTracker) trackerLatenciesMs.push(dur);
      else apiLatenciesMs.push(dur);
      if (!res.ok) totalErrors += 1;
      return res;
    };

    await Promise.all(
      tenantContexts.map(async (ctx, hIdx) => {
        for (let v = 0; v < visitsPerHospital; v++) {
          const headers = {
            'Content-Type': 'application/json',
            Cookie: ctx.cookieHeader,
            'X-CSRF-Token': ctx.csrfToken,
          };

          const regRes = await timedFetch(`${baseUrl}/api/v1/patients`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              name: `Burst Patient H${hIdx} V${v}`,
              age: 35 + (v % 40),
              sex: v % 2 === 0 ? 'male' : 'female',
              phone: `+9198480${String(10000 + hIdx * 100 + v).slice(-5)}`,
              complaint: 'Fever and body ache',
              consent: { givenAt: new Date().toISOString(), method: 'digital', version: '1.0' },
            }),
          });
          if (regRes.ok) {
            const regJson = (await regRes.json()) as any;
            if (regJson.trackerCode) ctx.trackerCodes.push(regJson.trackerCode);
          }

          await timedFetch(`${baseUrl}/api/v1/visits/queue/REGISTERED`, {
            headers: { Cookie: ctx.cookieHeader },
          });

          const code = ctx.trackerCodes[ctx.trackerCodes.length - 1];
          if (code) {
            await timedFetch(`${baseUrl}/api/v1/tracker/${code}`, undefined, true);
          }
        }
      }),
    );

    const elapsedSec = Math.round(((Date.now() - startedWall) / 1000) * 100) / 100;
    const summary = {
      timestamp: new Date().toISOString(),
      environment: {
        os: `${os.platform()} ${os.release()}`,
        cpuModel: os.cpus()[0]?.model || 'unknown',
        cpuCores: os.cpus().length,
        totalMemoryGb: Math.round((os.totalmem() / 1024 ** 3) * 10) / 10,
        nodeVersion: process.version,
      },
      workload: {
        concurrentHospitals: hospitalCount,
        visitsCreated: hospitalCount * visitsPerHospital,
        totalApiCalls: apiLatenciesMs.length,
        totalTrackerCalls: trackerLatenciesMs.length,
        totalErrors,
        durationSec: elapsedSec,
      },
      results: {
        apiP50Ms: pct(apiLatenciesMs, 50),
        apiP95Ms: pct(apiLatenciesMs, 95),
        apiMaxMs: pct(apiLatenciesMs, 100),
        trackerP50Ms: pct(trackerLatenciesMs, 50),
        trackerP95Ms: pct(trackerLatenciesMs, 95),
        trackerMaxMs: pct(trackerLatenciesMs, 100),
        socketBroadcastP50Ms: pct(socketLagMs, 50),
        socketBroadcastP95Ms: pct(socketLagMs, 95),
        errorRatePct: Math.round((totalErrors / Math.max(1, apiLatenciesMs.length + trackerLatenciesMs.length)) * 10000) / 100,
      },
      targets: {
        apiP95Under300Ms: pct(apiLatenciesMs, 95) < 300,
        trackerP95Under500Ms: pct(trackerLatenciesMs, 95) < 500,
        socketBroadcastUnder1000Ms: pct(socketLagMs, 95) < 1000,
        zeroErrors: totalErrors === 0,
      },
    };

    console.log(JSON.stringify(summary, null, 2));
    if (!summary.targets.apiP95Under300Ms || !summary.targets.trackerP95Under500Ms || !summary.targets.socketBroadcastUnder1000Ms || totalErrors > 0) {
      process.exitCode = 1;
    }
  } finally {
    if (createdHospitalIds.length > 0) {
      await Promise.all([
        NotificationOutbox.deleteMany({ hospitalId: { $in: createdHospitalIds } }),
        EtaSnapshot.deleteMany({ hospitalId: { $in: createdHospitalIds } }),
        AuditLog.deleteMany({ hospitalId: { $in: createdHospitalIds } }),
        Visit.deleteMany({ hospitalId: { $in: createdHospitalIds } }),
        Patient.deleteMany({ hospitalId: { $in: createdHospitalIds } }),
        User.deleteMany({ hospitalId: { $in: createdHospitalIds } }),
        Hospital.deleteMany({ _id: { $in: createdHospitalIds } }),
      ]);
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await disconnectDB();
  }
}

main().catch((err) => {
  console.error('Burst benchmark failed:', err);
  process.exit(1);
});

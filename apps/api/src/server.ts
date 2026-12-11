import http from 'node:http';
import app from './app.js';
import { connectDB } from './config/db.js';
import { env } from './config/env.js';
import { setupSocketIO } from './sockets/index.js';
import { Hospital } from './models/Hospital.js';
import { seedHospitalData } from './seed/demo-data.js';
import { startBackgroundWorkers } from './worker.js';
import { logger, registerUncaughtErrorHooks } from './config/logger.js';
import { syncTwilioWebhooksToBaseUrl } from './services/webhook-sync.js';

async function main() {
  registerUncaughtErrorHooks();
  await connectDB();

  // Optional out-of-the-box Docker demo auto-seed when database is empty
  if (process.env.AUTO_SEED_DEMO === 'true') {
    const count = await Hospital.countDocuments();
    if (count === 0) {
      const summary = await seedHospitalData();
      console.log(`🌱 Auto-seeded demo hospital "${summary.hospitalName}" (${summary.patientCount} patients)`);
    }
  }

  const server = http.createServer(app);
  setupSocketIO(server);

  if (env.NODE_ENV !== 'test' && process.env.WORKER_INLINE !== 'false') {
    startBackgroundWorkers();
  }

  server.listen(env.PORT, () => {
    logger.info({
      port: env.PORT,
      env: env.NODE_ENV,
      clinicEdgeMode: env.CLINIC_EDGE_MODE === 'true',
      redisConfigured: Boolean(env.REDIS_URL),
    }, 'VaidyaVani API started cleanly');

    if (env.NODE_ENV !== 'test' && (process.env.AUTO_SYNC_TWILIO_WEBHOOKS ?? env.AUTO_SYNC_TWILIO_WEBHOOKS) === 'true') {
      setImmediate(() => {
        syncTwilioWebhooksToBaseUrl()
          .then((syncRes) => {
            if (syncRes.ok && !syncRes.skipped) {
              logger.info({ voiceNumber: syncRes.voiceNumber, voiceUrl: syncRes.voiceUrl }, 'Auto-synced Twilio Voice webhooks');
            }
          })
          .catch((err) => {
            logger.warn({ err: err?.message }, 'Twilio webhook auto-sync skipped/failed');
          });
      });
    }
  });
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

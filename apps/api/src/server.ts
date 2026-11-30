import http from 'node:http';
import app from './app.js';
import { connectDB } from './config/db.js';
import { env } from './config/env.js';
import { setupSocketIO } from './sockets/index.js';
import { Hospital } from './models/Hospital.js';
import { seedHospitalData } from './seed/demo-data.js';
import { runFollowUpReminders } from './services/followup-scheduler.js';

async function main() {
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

  if (env.NODE_ENV !== 'test') {
    const timer = setInterval(() => {
      runFollowUpReminders().catch((err) => console.error('Follow-up scheduler error:', err));
    }, 15 * 60 * 1000);
    timer.unref();
  }

  server.listen(env.PORT, () => {
    console.log(`🏥 VaidyaVani API running on http://localhost:${env.PORT}`);
    console.log(`   Environment: ${env.NODE_ENV}`);
    console.log(`   Health: http://localhost:${env.PORT}/api/v1/health`);
    console.log(`   Socket.IO: enabled with cookie & displayToken auth`);
  });
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});

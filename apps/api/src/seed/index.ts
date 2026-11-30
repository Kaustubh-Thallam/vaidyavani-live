import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { seedHospitalData } from './demo-data.js';

// ── Safety: demo passwords only outside production ──
if (env.NODE_ENV === 'production') {
  console.error('❌ Seed script cannot run in production (NODE_ENV=production).');
  console.error('   Demo passwords would be insecure in a live environment.');
  process.exit(1);
}

async function seed() {
  console.log('🌱 Connecting to MongoDB...');
  await mongoose.connect(env.MONGODB_URI);

  console.log('🗑️  Resetting and seeding hospital, users, 40 drugs, and 25 synthetic visits...');
  const summary = await seedHospitalData();

  console.log('');
  console.log('✅ Seed completed successfully!');
  console.log(`  Hospital:  ${summary.hospitalName}`);
  console.log(`  Users:     ${summary.userCount} demo accounts (password: Demo@1234)`);
  console.log(`  Drugs:     ${summary.drugCount} medications (⚠️ demo data, verify before clinical use)`);
  console.log(`  Patients:  ${summary.patientCount} synthetic EN/HI/TE visits across all states`);
  console.log('');

  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error('❌ Seed failed:', err);
  process.exit(1);
});

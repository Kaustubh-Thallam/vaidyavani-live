import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { Visit } from './models/Visit.js';
import { Notification } from './models/Notification.js';
import { processOutboxBatch } from './services/notification-orchestrator.js';
import { runFollowUpReminders } from './services/followup-scheduler.js';
import { processDueDoseReminders } from './services/dose-reminder-scheduler.js';
import { recomputeHospitalQueueEtas } from './services/eta-tracker.js';
import { connectDB, disconnectDB } from './config/db.js';
import { env } from './config/env.js';
import { logger, registerUncaughtErrorHooks } from './config/logger.js';
import { recordWorkerHeartbeat } from './services/metrics.js';

const NO_SHOW_GRACE_MS = 45 * 60_000;
const IDLE_CONSULT_WATCHDOG_MS = 25 * 60_000;

let outboxTimer: ReturnType<typeof setInterval> | null = null;
let watchdogTimer: ReturnType<typeof setInterval> | null = null;
let followupTimer: ReturnType<typeof setInterval> | null = null;
let doseReminderTimer: ReturnType<typeof setInterval> | null = null;

/**
 * Checks stepped-out patients whose window + 45m grace expired past max deferrals -> marks NO_SHOW.
 * Also sends a gentle 25-min idle-consult watchdog notification to doctors who forgot to approve/end consults.
 */
export async function runQueueWatchdogs(): Promise<{ noShowCount: number; idleAlerts: number }> {
  const now = Date.now();
  let noShowCount = 0;
  let idleAlerts = 0;

  const steppedOutExpired = await Visit.find({
    state: { $in: ['REGISTERED', 'TRIAGED'] },
    'steppedOut.active': true,
    'steppedOut.untilAt': { $lt: new Date(now - NO_SHOW_GRACE_MS) },
    'steppedOut.deferralsUsed': { $gte: 2 },
  });

  const touchedHospitals = new Set<string>();
  for (const v of steppedOutExpired) {
    v.state = 'NO_SHOW';
    v.noShowAt = new Date(now);
    v.steppedOut = {
      active: false,
      untilAt: v.steppedOut?.untilAt,
      steppedOutAt: v.steppedOut?.steppedOutAt,
      deferralsUsed: v.steppedOut?.deferralsUsed || 2,
    };
    v.timestamps = { ...v.timestamps, NO_SHOW: new Date(now) };
    v.version += 1;
    await v.save();
    touchedHospitals.add(v.hospitalId.toString());
    noShowCount += 1;
  }

  for (const hId of touchedHospitals) {
    await recomputeHospitalQueueEtas({ hospitalId: hId, trigger: 'TRANSITION' });
  }

  // Idle consult >= 25 min watchdog
  const staleConsults = await Visit.find({
    state: 'WITH_DOCTOR',
    isDemoSeed: { $ne: true },
  })
    .select('_id hospitalId assignedDoctor shortToken dailyToken timestamps')
    .lean();

  for (const v of staleConsults) {
    const startTs = (v.timestamps as any)?.WITH_DOCTOR;
    if (!startTs) continue;
    const elapsedMs = now - new Date(startTs).getTime();
    if (elapsedMs < IDLE_CONSULT_WATCHDOG_MS) continue;

    const existing = await Notification.exists({
      hospitalId: v.hospitalId,
      entityId: v._id,
      type: 'warning',
      createdAt: { $gte: new Date(now - IDLE_CONSULT_WATCHDOG_MS) },
    });
    if (existing) continue;

    await Notification.create({
      hospitalId: v.hospitalId,
      targetUserId: v.assignedDoctor,
      targetRole: 'doctor',
      type: 'warning',
      message: `Consultation for ${v.shortToken || v.dailyToken} open >25 min — approve Rx or mark absent so queue ETAs stay accurate.`,
      entityType: 'Visit',
      entityId: v._id,
    });
    idleAlerts += 1;
  }

  return { noShowCount, idleAlerts };
}

export function startBackgroundWorkers(): void {
  if (env.NODE_ENV === 'test') return;
  if (outboxTimer) return;

  recordWorkerHeartbeat({ running: true, outboxProcessed: 0, tickDurationMs: 0 });

  outboxTimer = setInterval(async () => {
    const startMs = Date.now();
    try {
      const res = await processOutboxBatch();
      recordWorkerHeartbeat({ running: true, outboxProcessed: res.processed, tickDurationMs: Date.now() - startMs });
    } catch (err) {
      logger.error({ err }, 'Outbox worker error');
    }
  }, 5_000);
  outboxTimer.unref();

  watchdogTimer = setInterval(async () => {
    const startMs = Date.now();
    try {
      await runQueueWatchdogs();
      recordWorkerHeartbeat({ running: true, tickDurationMs: Date.now() - startMs });
    } catch (err) {
      logger.error({ err }, 'Queue watchdog error');
    }
  }, 60_000);
  watchdogTimer.unref();

  followupTimer = setInterval(() => {
    runFollowUpReminders().catch((err) => logger.error({ err }, 'Follow-up scheduler error'));
  }, 15 * 60_000);
  followupTimer.unref();

  doseReminderTimer = setInterval(() => {
    processDueDoseReminders().catch((err) => logger.error({ err }, 'Dose reminder scheduler error'));
  }, 5 * 60_000);
  doseReminderTimer.unref();
}

export function stopBackgroundWorkers(): void {
  if (outboxTimer) clearInterval(outboxTimer);
  if (watchdogTimer) clearInterval(watchdogTimer);
  if (followupTimer) clearInterval(followupTimer);
  if (doseReminderTimer) clearInterval(doseReminderTimer);
  outboxTimer = null;
  watchdogTimer = null;
  followupTimer = null;
  doseReminderTimer = null;
}

const isCli =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isCli) {
  registerUncaughtErrorHooks();
  connectDB()
    .then(() => {
      startBackgroundWorkers();
      logger.info('VaidyaVani standalone worker started (outbox + watchdogs + dose reminders + follow-ups)');
    })
    .catch((err) => {
      logger.error({ err }, 'Worker failed to start');
      process.exit(1);
    });

  const shutdown = async () => {
    logger.info('Shutting down standalone worker cleanly');
    stopBackgroundWorkers();
    await disconnectDB();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

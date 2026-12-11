import { Router } from 'express';
import type { Request, Response } from 'express';
import mongoose from 'mongoose';
import { getAdapterModes } from '../services/adapters.js';
import { getSocketStatus } from '../sockets/index.js';
import { getWorkerHeartbeat, getRumSummary, recordRumSample } from '../services/metrics.js';
import { getCacheStatus } from '../services/cache.js';
import { RumTelemetrySchema } from '@vaidyavani/shared';
import { getEncryptionStatus } from '../services/pii-crypto.js';
import { isClinicEdgeLanMode } from '../services/notification-orchestrator.js';
import { isMongoReplicaSetTopology } from '../utils/db-transaction.js';
import { NotificationOutbox } from '../models/NotificationOutbox.js';

const router = Router();

router.get('/', async (_req: Request, res: Response) => {
  const dbReady = mongoose.connection.readyState === 1;
  const socketStatus = getSocketStatus();
  const worker = getWorkerHeartbeat();
  const encryption = getEncryptionStatus();
  let outboxLagMs = 0;

  if (dbReady) {
    try {
      const oldest = await NotificationOutbox.findOne({ status: 'pending', dryRun: { $ne: true } })
        .sort({ createdAt: 1 })
        .select('createdAt')
        .lean();
      if (oldest?.createdAt) {
        outboxLagMs = Math.max(0, Date.now() - new Date(oldest.createdAt).getTime());
      }
    } catch {
      /* non-fatal health probe */
    }
  }

  res.status(dbReady ? 200 : 503).json({
    status: dbReady ? 'ok' : 'degraded',
    database: dbReady ? 'connected' : 'disconnected',
    transactionMode: isMongoReplicaSetTopology() ? 'replica_transaction' : 'optimistic_fallback',
    redis: socketStatus.redisStatus,
    socketAdapter: socketStatus.adapterMode,
    cache: getCacheStatus(),
    rum: getRumSummary(),
    worker: {
      ...worker,
      outboxLagMs,
    },
    clinicEdgeMode: isClinicEdgeLanMode(),
    encryption,
    adapters: getAdapterModes(),
    timestamp: new Date().toISOString(),
    uptime: Math.round(process.uptime()),
  });
});

router.post('/rum', (req: Request, res: Response) => {
  const parsed = RumTelemetrySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid telemetry payload.' } });
    return;
  }
  recordRumSample(parsed.data);
  res.status(202).json({ ok: true });
});

export default router;

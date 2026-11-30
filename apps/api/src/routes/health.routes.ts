import { Router } from 'express';
import type { Request, Response } from 'express';
import mongoose from 'mongoose';
import { getAdapterModes } from '../services/adapters.js';

const router = Router();

router.get('/', (_req: Request, res: Response) => {
  const dbReady = mongoose.connection.readyState === 1;
  res.status(dbReady ? 200 : 503).json({
    status: dbReady ? 'ok' : 'degraded',
    database: dbReady ? 'connected' : 'disconnected',
    adapters: getAdapterModes(),
    timestamp: new Date().toISOString(),
    uptime: Math.round(process.uptime()),
  });
});

export default router;

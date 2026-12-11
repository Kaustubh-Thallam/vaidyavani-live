import { Router } from 'express';
import * as ctrl from '../controllers/tracker.controller.js';

const router = Router();

// Public zero-PII Turn Tracker (rate-limited in app.ts via D16 public limiter; short 8-char Base32 code)
router.get('/:code', ctrl.getTracker);
router.post('/:code/step-out', ctrl.stepOutTracker);
router.post('/:code/rejoin', ctrl.rejoinTracker);

export default router;

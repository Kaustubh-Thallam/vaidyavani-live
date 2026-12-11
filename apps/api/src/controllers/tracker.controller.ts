import type { Request, Response, NextFunction } from 'express';
import { StepOutSchema } from '@vaidyavani/shared';
import {
  getPublicTrackerData,
  rejoinByTrackerCode,
  stepOutByTrackerCode,
} from '../services/eta-tracker.js';

export async function getTracker(req: Request, res: Response, next: NextFunction) {
  try {
    const code = String(req.params.code || req.query.code || '');
    const data = await getPublicTrackerData(code);
    res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function stepOutTracker(req: Request, res: Response, next: NextFunction) {
  try {
    const code = String(req.params.code || '');
    const { minutes } = StepOutSchema.parse(req.body || {});
    const data = await stepOutByTrackerCode(code, minutes);
    res.json(data);
  } catch (err) {
    next(err);
  }
}

export async function rejoinTracker(req: Request, res: Response, next: NextFunction) {
  try {
    const code = String(req.params.code || '');
    const data = await rejoinByTrackerCode(code);
    res.json(data);
  } catch (err) {
    next(err);
  }
}

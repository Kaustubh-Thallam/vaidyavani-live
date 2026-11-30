import type { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { Visit } from '../models/Visit.js';
import { createError } from './error-handler.js';

/**
 * Adds hospitalId filter to req for every query.
 * Must be used after authenticate middleware.
 * Every query must filter by req.hospitalScope to enforce hospital data isolation.
 */
export function hospitalScope(req: Request, _res: Response, next: NextFunction): void {
  if (req.user) {
    // Attach hospitalId so controllers can easily filter
    (req as any).hospitalScope = req.user.hospitalId;
  }
  next();
}

/**
 * Verifies a Visit exists within the caller's hospitalId.
 * Prevents cross-tenant reads/writes via guessed child-route visitIds.
 */
export async function assertVisitInHospital(visitId: string, hospitalId: string): Promise<void> {
  if (!visitId || !mongoose.Types.ObjectId.isValid(visitId)) {
    throw createError(404, 'NOT_FOUND', 'Visit not found.');
  }
  const exists = await Visit.exists({ _id: visitId, hospitalId });
  if (!exists) {
    throw createError(404, 'NOT_FOUND', 'Visit not found.');
  }
}


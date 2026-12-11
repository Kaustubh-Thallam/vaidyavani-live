import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { logger } from '../config/logger.js';

export interface AppError extends Error {
  statusCode?: number;
  code?: string;
  details?: unknown;
}

/**
 * Global error handler. Formats all errors into the standard
 * { error: { code, message, details } } shape.
 */
export function errorHandler(err: AppError, req: Request, res: Response, _next: NextFunction): void {
  // Zod validation errors
  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed.',
        details: err.flatten().fieldErrors,
      },
    });
    return;
  }

  // Mongoose duplicate key
  if ((err as any).code === 11000) {
    res.status(409).json({
      error: {
        code: 'DUPLICATE',
        message: 'A record with these values already exists.',
        details: (err as any).keyValue,
      },
    });
    return;
  }

  // Optimistic lock version conflict
  if (err.code === 'VERSION_CONFLICT') {
    res.status(409).json({
      error: {
        code: 'VERSION_CONFLICT',
        message: err.message || 'This record has been modified by another user. Please refresh and try again.',
      },
    });
    return;
  }

  const statusCode = err.statusCode || 500;
  const code = err.code || 'INTERNAL_ERROR';
  const message = statusCode === 500
    ? 'An unexpected error occurred. Please try again.'
    : err.message;

  if (statusCode === 500) {
    logger.error({
      requestId: (req as any).requestId,
      err: { message: err.message, stack: err.stack, code: err.code },
      path: req.originalUrl?.split('?')[0],
    }, 'Unhandled API error');
  }

  res.status(statusCode).json({
    error: { code, message, details: err.details, requestId: (req as any).requestId },
  });
}

/**
 * Create an error with statusCode and code for the error handler.
 */
export function createError(statusCode: number, code: string, message: string, details?: unknown): AppError {
  const err = new Error(message) as AppError;
  err.statusCode = statusCode;
  err.code = code;
  err.details = details;
  return err;
}


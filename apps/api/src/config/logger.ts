// ══════════════════════════════════════════════
// Structured JSON Logger (Pino) with PII Redaction & Uncaught Error Hooks
// ══════════════════════════════════════════════

import pino from 'pino';
import { env } from '../config/env.js';

export const logger = pino({
  level: env.LOG_LEVEL || (env.NODE_ENV === 'test' ? 'silent' : 'info'),
  base: {
    service: 'vaidyavani-api',
    env: env.NODE_ENV,
    clinicEdgeMode: env.CLINIC_EDGE_MODE === 'true',
  },
  redact: {
    paths: [
      'req.headers.cookie',
      'req.headers.authorization',
      'headers.cookie',
      'headers.authorization',
      '*.password',
      '*.passwordHash',
      '*.phone',
      '*.abhaId',
      '*.recipientPhone',
      'patientName',
      'caregiverPhone',
    ],
    censor: '[REDACTED]',
  },
});

let uncaughtHooksRegistered = false;
let unhandledErrorCount = 0;

export function getUnhandledErrorCount(): number {
  return unhandledErrorCount;
}

export function registerUncaughtErrorHooks(): void {
  if (uncaughtHooksRegistered || env.NODE_ENV === 'test') return;
  uncaughtHooksRegistered = true;

  process.on('unhandledRejection', (reason) => {
    unhandledErrorCount += 1;
    logger.error({ err: reason instanceof Error ? { message: reason.message, stack: reason.stack } : reason }, 'Unhandled Promise Rejection');
  });

  process.on('uncaughtException', (err) => {
    unhandledErrorCount += 1;
    logger.fatal({ err: { message: err.message, stack: err.stack } }, 'Uncaught Exception');
  });
}

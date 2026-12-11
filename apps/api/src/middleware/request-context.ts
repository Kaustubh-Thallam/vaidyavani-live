// ══════════════════════════════════════════════
// Request ID Correlation, W3C Traceparent & Lightweight OTLP Span Context
// Assigns X-Request-Id, measures route latency, emits Server-Timing, and optionally exports OTLP spans.
// ══════════════════════════════════════════════

import type { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { logger } from '../config/logger.js';
import { recordHttpSample } from '../services/metrics.js';
import { env } from '../config/env.js';

export interface RequestTraceContext {
  requestId: string;
  traceId: string;
  spanId: string;
  spans: Array<{ name: string; durationMs: number }>;
}

const traceStorage = new AsyncLocalStorage<RequestTraceContext>();

export function getActiveTraceContext(): RequestTraceContext | undefined {
  return traceStorage.getStore();
}

export async function traceSpan<T>(name: string, fn: () => Promise<T>): Promise<T> {
  const ctx = traceStorage.getStore();
  if (!ctx) return fn();
  const t0 = process.hrtime.bigint();
  try {
    return await fn();
  } finally {
    const ms = Math.round((Number(process.hrtime.bigint() - t0) / 1e6) * 100) / 100;
    ctx.spans.push({ name, durationMs: ms });
  }
}

function parseOrCreateTraceId(headerVal?: string): { traceId: string; parentSpanId?: string } {
  if (headerVal) {
    const parts = headerVal.trim().split('-');
    if (parts.length >= 3 && /^[0-9a-f]{32}$/i.test(parts[1])) {
      return { traceId: parts[1].toLowerCase(), parentSpanId: parts[2] };
    }
  }
  return { traceId: crypto.randomBytes(16).toString('hex') };
}

function flushOtlpSpan(params: {
  traceId: string;
  spanId: string;
  name: string;
  startNs: bigint;
  endNs: bigint;
  statusCode: number;
  requestId: string;
}): void {
  const endpoint = env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim();
  if (!endpoint || env.NODE_ENV === 'test') return;

  const url = endpoint.endsWith('/v1/traces') ? endpoint : `${endpoint.replace(/\/$/, '')}/v1/traces`;
  const payload = {
    resourceSpans: [
      {
        resource: { attributes: [{ key: 'service.name', value: { stringValue: 'vaidyavani-api' } }] },
        scopeSpans: [
          {
            scope: { name: 'vaidyavani.http' },
            spans: [
              {
                traceId: params.traceId,
                spanId: params.spanId,
                name: params.name,
                kind: 2,
                startTimeUnixNano: String(Date.now() * 1_000_000 - Number(params.endNs - params.startNs)),
                endTimeUnixNano: String(Date.now() * 1_000_000),
                attributes: [
                  { key: 'http.status_code', value: { intValue: params.statusCode } },
                  { key: 'request.id', value: { stringValue: params.requestId } },
                ],
              },
            ],
          },
        ],
      },
    ],
  };

  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), 1500);
  fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: controller.signal,
  })
    .catch(() => {})
    .finally(() => clearTimeout(t));
}

export function requestContextMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incomingId = typeof req.headers['x-request-id'] === 'string'
    ? req.headers['x-request-id'].trim().slice(0, 64)
    : '';
  const requestId = incomingId || crypto.randomUUID();
  const { traceId } = parseOrCreateTraceId(req.headers.traceparent as string | undefined);
  const spanId = crypto.randomBytes(8).toString('hex');
  const startNs = process.hrtime.bigint();

  const ctx: RequestTraceContext = { requestId, traceId, spanId, spans: [] };

  res.setHeader('X-Request-Id', requestId);
  res.setHeader('traceparent', `00-${traceId}-${spanId}-01`);
  (req as any).requestId = requestId;
  (req as any).traceId = traceId;
  (req as any).log = logger.child({ requestId, traceId });

  const originalWriteHead = res.writeHead.bind(res);
  (res as any).writeHead = (...args: any[]) => {
    const durationMs = Math.round((Number(process.hrtime.bigint() - startNs) / 1e6) * 100) / 100;
    if (!res.headersSent) {
      const spanTimings = ctx.spans.map((s) => `${s.name.replace(/[^a-zA-Z0-9_-]/g, '_')};dur=${s.durationMs}`);
      res.setHeader('Server-Timing', [`app;dur=${durationMs}`, ...spanTimings].join(', '));
    }
    return (originalWriteHead as (...a: any[]) => any)(...args);
  };

  res.on('finish', () => {
    const endNs = process.hrtime.bigint();
    const durationMs = Number(endNs - startNs) / 1e6;
    const cleanPath = req.originalUrl.split('?')[0];
    recordHttpSample({
      statusCode: res.statusCode,
      durationMs,
      path: cleanPath,
    });

    if (durationMs >= 300 || res.statusCode >= 500 || env.OTEL_EXPORTER_OTLP_ENDPOINT) {
      flushOtlpSpan({
        traceId,
        spanId,
        name: `${req.method} ${cleanPath}`,
        startNs,
        endNs,
        statusCode: res.statusCode,
        requestId,
      });
    }

    if (env.NODE_ENV !== 'test') {
      const logPayload = {
        requestId,
        traceId,
        method: req.method,
        path: cleanPath,
        statusCode: res.statusCode,
        durationMs: Math.round(durationMs * 100) / 100,
        slow: durationMs >= 300,
        hospitalId: (req as any).user?.hospitalId,
      };
      if (res.statusCode >= 500) {
        logger.error(logPayload, 'HTTP request failed');
      } else if (durationMs >= 300) {
        logger.warn(logPayload, 'Slow HTTP request detected');
      } else {
        logger.info(logPayload, 'HTTP request completed');
      }
    }
  });

  traceStorage.run(ctx, () => next());
}

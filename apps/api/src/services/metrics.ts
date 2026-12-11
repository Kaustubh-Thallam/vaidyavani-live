// ══════════════════════════════════════════════
// Runtime Observability, Sliding Latency Metrics & Prometheus Exposition
// ══════════════════════════════════════════════

import { Types } from 'mongoose';
import { Visit } from '../models/Visit.js';
import { NotificationOutbox } from '../models/NotificationOutbox.js';
import { EtaSnapshot } from '../models/EtaSnapshot.js';
import { getSocketStatus } from '../sockets/index.js';
import { getCacheStatus } from './cache.js';
import { getEncryptionStatus } from './pii-crypto.js';
import { isClinicEdgeLanMode } from './notification-orchestrator.js';
import { evaluatePriorityGamingAlerts } from './security-monitor.js';
import { isMongoReplicaSetTopology } from '../utils/db-transaction.js';
import { getUnhandledErrorCount } from '../config/logger.js';
import { env } from '../config/env.js';

interface LatencySample {
  statusCode: number;
  durationMs: number;
  path: string;
}

const MAX_SAMPLES = 1000;
const samples: LatencySample[] = [];
let totalRequests = 0;
let total5xx = 0;

interface RumSample {
  route: string;
  lcpMs?: number;
  inpMs?: number;
  cls?: number;
  ttfbMs?: number;
  effectiveType?: string;
  recordedAt: string;
}

const MAX_RUM_SAMPLES = 500;
const rumSamples: RumSample[] = [];

export function recordRumSample(sample: Omit<RumSample, 'recordedAt'>): void {
  rumSamples.push({ ...sample, recordedAt: new Date().toISOString() });
  if (rumSamples.length > MAX_RUM_SAMPLES) {
    rumSamples.shift();
  }
}

export function getRumSummary() {
  const lcp = rumSamples.map((r) => r.lcpMs).filter((n): n is number => typeof n === 'number').sort((a, b) => a - b);
  const inp = rumSamples.map((r) => r.inpMs).filter((n): n is number => typeof n === 'number').sort((a, b) => a - b);
  const cls = rumSamples.map((r) => r.cls).filter((n): n is number => typeof n === 'number').sort((a, b) => a - b);
  const ttfb = rumSamples.map((r) => r.ttfbMs).filter((n): n is number => typeof n === 'number').sort((a, b) => a - b);
  return {
    sampleCount: rumSamples.length,
    lcpP75Ms: lcp.length ? percentile(lcp, 75) : null,
    inpP75Ms: inp.length ? percentile(inp, 75) : null,
    clsP75: cls.length ? percentile(cls, 75) : null,
    ttfbP75Ms: ttfb.length ? percentile(ttfb, 75) : null,
  };
}

let workerHeartbeatState = {
  inline: process.env.WORKER_INLINE !== 'false',
  running: false,
  lastHeartbeatAt: null as string | null,
  cyclesCompleted: 0,
  lastOutboxProcessed: 0,
  lastTickMs: 0,
};

export function recordHttpSample(sample: LatencySample): void {
  totalRequests += 1;
  if (sample.statusCode >= 500) total5xx += 1;
  samples.push(sample);
  if (samples.length > MAX_SAMPLES) {
    samples.shift();
  }
}

export function recordWorkerHeartbeat(details: {
  running?: boolean;
  outboxProcessed?: number;
  tickDurationMs?: number;
}): void {
  workerHeartbeatState = {
    inline: process.env.WORKER_INLINE !== 'false',
    running: details.running ?? true,
    lastHeartbeatAt: new Date().toISOString(),
    cyclesCompleted: workerHeartbeatState.cyclesCompleted + 1,
    lastOutboxProcessed: details.outboxProcessed ?? workerHeartbeatState.lastOutboxProcessed,
    lastTickMs: details.tickDurationMs ?? workerHeartbeatState.lastTickMs,
  };
}

export function getWorkerHeartbeat() {
  return workerHeartbeatState;
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx] * 100) / 100;
}

export function getHttpLatencySnapshot() {
  const durations = samples.map((s) => s.durationMs).sort((a, b) => a - b);
  return {
    totalRequests,
    errorCount5xx: total5xx,
    unhandledErrorCount: getUnhandledErrorCount(),
    sampleWindowSize: durations.length,
    latencyP50Ms: percentile(durations, 50),
    latencyP95Ms: percentile(durations, 95),
    latencyMaxMs: durations.length > 0 ? Math.round(durations[durations.length - 1] * 100) / 100 : 0,
  };
}

const ACTIVE_QUEUE_STATES = [
  'REGISTERED',
  'TRIAGED',
  'WITH_DOCTOR',
  'LAB_PENDING',
  'DOCTOR_REVIEW',
  'PHARMACY',
  'BILLING',
];

export async function collectSystemMetrics(hospitalId: string) {
  const hObjId = new Types.ObjectId(hospitalId);

  const [
    queueDepth,
    pendingOutboxCount,
    failedOutboxCount,
    deadLetterCount,
    oldestPendingOutbox,
    etaTotalSettled,
    etaWithinP80,
    securityReport,
  ] = await Promise.all([
    Visit.countDocuments({ hospitalId: hObjId, state: { $in: ACTIVE_QUEUE_STATES } }),
    NotificationOutbox.countDocuments({ hospitalId: hObjId, status: 'pending', dryRun: { $ne: true } }),
    NotificationOutbox.countDocuments({ hospitalId: hObjId, status: 'failed' }),
    NotificationOutbox.countDocuments({
      hospitalId: hObjId,
      status: 'failed',
      $expr: { $gte: ['$attempts', '$maxAttempts'] },
    }),
    NotificationOutbox.findOne({ hospitalId: hObjId, status: 'pending', dryRun: { $ne: true } })
      .sort({ createdAt: 1 })
      .select('createdAt')
      .lean(),
    EtaSnapshot.countDocuments({ hospitalId: hObjId, actualCalledAt: { $exists: true } }),
    EtaSnapshot.countDocuments({ hospitalId: hObjId, withinP80: true }),
    evaluatePriorityGamingAlerts(hospitalId),
  ]);

  const outboxLagMs = oldestPendingOutbox?.createdAt
    ? Math.max(0, Date.now() - new Date(oldestPendingOutbox.createdAt).getTime())
    : 0;

  return {
    collectedAt: new Date().toISOString(),
    uptimeSec: Math.round(process.uptime()),
    nodeEnv: env.NODE_ENV,
    clinicEdgeMode: isClinicEdgeLanMode(),
    database: {
      transactionMode: isMongoReplicaSetTopology() ? 'replica_transaction' : 'optimistic_fallback',
    },
    http: getHttpLatencySnapshot(),
    queue: {
      activeDepth: queueDepth,
      etaSettledCount: etaTotalSettled,
      etaAccuracyPct: etaTotalSettled >= 1 ? Math.round((etaWithinP80 / etaTotalSettled) * 100) : null,
      etaSampleThresholdMet: etaTotalSettled >= 30,
    },
    outbox: {
      pending: pendingOutboxCount,
      failed: failedOutboxCount,
      deadLetter: deadLetterCount,
      lagMs: outboxLagMs,
    },
    socket: getSocketStatus(),
    cache: getCacheStatus(),
    rum: getRumSummary(),
    worker: getWorkerHeartbeat(),
    encryption: getEncryptionStatus(),
    security: securityReport,
  };
}

export function formatPrometheusMetrics(snapshot: Awaited<ReturnType<typeof collectSystemMetrics>>): string {
  const lines = [
    '# HELP vaidyavani_http_requests_total Total HTTP requests observed',
    '# TYPE vaidyavani_http_requests_total counter',
    `vaidyavani_http_requests_total ${snapshot.http.totalRequests}`,
    '# HELP vaidyavani_http_errors_5xx_total Total HTTP 5xx errors',
    '# TYPE vaidyavani_http_errors_5xx_total counter',
    `vaidyavani_http_errors_5xx_total ${snapshot.http.errorCount5xx}`,
    '# HELP vaidyavani_http_latency_p95_ms Rolling p95 HTTP latency in milliseconds',
    '# TYPE vaidyavani_http_latency_p95_ms gauge',
    `vaidyavani_http_latency_p95_ms ${snapshot.http.latencyP95Ms}`,
    '# HELP vaidyavani_queue_depth Active visits currently in clinic pipeline',
    '# TYPE vaidyavani_queue_depth gauge',
    `vaidyavani_queue_depth ${snapshot.queue.activeDepth}`,
    '# HELP vaidyavani_outbox_pending Pending notifications waiting in outbox',
    '# TYPE vaidyavani_outbox_pending gauge',
    `vaidyavani_outbox_pending ${snapshot.outbox.pending}`,
    '# HELP vaidyavani_outbox_dead_letter Failed outbox items past retry limit',
    '# TYPE vaidyavani_outbox_dead_letter gauge',
    `vaidyavani_outbox_dead_letter ${snapshot.outbox.deadLetter}`,
    '# HELP vaidyavani_outbox_lag_ms Age of oldest pending outbox notification in ms',
    '# TYPE vaidyavani_outbox_lag_ms gauge',
    `vaidyavani_outbox_lag_ms ${snapshot.outbox.lagMs}`,
    '# HELP vaidyavani_socket_clients Connected Socket.IO clients',
    '# TYPE vaidyavani_socket_clients gauge',
    `vaidyavani_socket_clients ${snapshot.socket.connectedClients}`,
    '# HELP vaidyavani_security_alerts_total Active priority-gaming or override security alerts',
    '# TYPE vaidyavani_security_alerts_total gauge',
    `vaidyavani_security_alerts_total ${snapshot.security.alerts.length}`,
  ];
  return `${lines.join('\n')}\n`;
}

import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { createClient } from 'redis';
import { parseCookie } from 'cookie';
import { verifyAccessToken } from '../middleware/auth-utils.js';
import { Hospital } from '../models/Hospital.js';
import { Visit } from '../models/Visit.js';
import { env } from '../config/env.js';
import { isValidTrackerCode, normalizeCrockfordCode } from '../services/short-code.js';
import type { DisplayQueueEvent, QueueUpdatePayload } from '@vaidyavani/shared';

let io: Server | null = null;
let socketAdapterMode: 'redis' | 'in-memory' = 'in-memory';
let redisConnectionState: 'disabled' | 'connecting' | 'connected' | 'error' = env.REDIS_URL ? 'connecting' : 'disabled';

export function isClinicLanOrigin(origin?: string): boolean {
  if (!origin) return true;
  if (origin === env.CLIENT_ORIGIN) return true;
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      /^192\.168\.\d{1,3}\.\d{1,3}$/.test(host) ||
      /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(host)
    );
  } catch {
    return false;
  }
}

export function getSocketStatus() {
  return {
    adapterMode: socketAdapterMode,
    redisStatus: redisConnectionState,
    connectedClients: io ? io.engine.clientsCount : 0,
  };
}

export function formatNameInitials(name?: string): string {
  if (!name) return 'P.';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'P.';
  return parts.map((p) => `${p[0].toUpperCase()}.`).join(' ');
}

export function buildSanitizedDisplayEvent(payload: QueueUpdatePayload): DisplayQueueEvent {
  return {
    visitId: payload.visitId,
    opNumber: payload.opNumber,
    shortToken: payload.shortToken,
    initial: formatNameInitials(payload.patientName),
    fromState: payload.fromState,
    toState: payload.toState,
    priority: payload.priority,
    priorityLevel: payload.priorityLevel,
    roomNumber: payload.roomNumber,
    hospitalId: payload.hospitalId,
    timestamp: payload.timestamp,
  };
}

export function setupSocketIO(httpServer: HttpServer): Server {
  io = new Server(httpServer, {
    cors: {
      origin: (origin, cb) => {
        if (env.NODE_ENV !== 'production' || env.CLINIC_EDGE_MODE === 'true') {
          return cb(null, isClinicLanOrigin(origin));
        }
        const allowed = new Set(
          [
            ...env.CLIENT_ORIGIN.split(',').map((s) => s.trim().replace(/\/+$/, '')),
            (process.env.RENDER_EXTERNAL_URL || '').trim().replace(/\/+$/, ''),
            (process.env.PUBLIC_BASE_URL || env.PUBLIC_BASE_URL || '').trim().replace(/\/+$/, ''),
          ].filter((s) => s && s.toLowerCase() !== 'auto'),
        );
        return cb(null, !origin || allowed.has(origin.replace(/\/+$/, '')));
      },
      credentials: true,
    },
  });

  if (env.REDIS_URL && env.NODE_ENV !== 'test') {
    redisConnectionState = 'connecting';
    const pubClient = createClient({ url: env.REDIS_URL });
    const subClient = pubClient.duplicate();
    pubClient.on('error', () => { redisConnectionState = 'error'; });
    subClient.on('error', () => { redisConnectionState = 'error'; });
    Promise.all([pubClient.connect(), subClient.connect()])
      .then(() => {
        if (!io) return;
        io.adapter(createAdapter(pubClient, subClient));
        socketAdapterMode = 'redis';
        redisConnectionState = 'connected';
      })
      .catch(() => {
        socketAdapterMode = 'in-memory';
        redisConnectionState = 'error';
      });
  } else {
    socketAdapterMode = 'in-memory';
    redisConnectionState = env.REDIS_URL ? 'error' : 'disabled';
  }

  // Cookie-based authentication OR clinic displayToken in handshake
  io.use(async (socket, next) => {
    try {
      const raw = socket.handshake.headers.cookie || '';
      const cookies = parseCookie(raw);
      const token = cookies.access_token;
      if (token) {
        const payload = verifyAccessToken(token);
        (socket as any).user = payload;
        return next();
      }

      const displayToken = typeof socket.handshake.auth?.displayToken === 'string'
        ? socket.handshake.auth.displayToken.trim()
        : '';
      if (displayToken) {
        const hospital = await Hospital.findOne({ 'settings.displayToken': displayToken }).select('_id').lean();
        if (hospital) {
          (socket as any).user = { hospitalId: hospital._id.toString(), displayOnly: true };
          return next();
        }
      }

      const trackerCode = typeof socket.handshake.auth?.trackerCode === 'string'
        ? normalizeCrockfordCode(socket.handshake.auth.trackerCode)
        : '';
      if (trackerCode && isValidTrackerCode(trackerCode)) {
        const visit = await Visit.findOne({ trackerCode }).select('_id hospitalId').lean();
        if (visit) {
          (socket as any).user = {
            hospitalId: visit.hospitalId.toString(),
            trackerOnly: true,
            trackerVisitId: visit._id.toString(),
          };
          return next();
        }
      }

      return next(new Error('Authentication required'));
    } catch {
      next(new Error('Invalid or expired token'));
    }
  });

  io.on('connection', (socket) => {
    const user = (socket as any).user;
    if (!user) return socket.disconnect();
    // Isolate public tracker & display clients from staff rooms carrying patientName PII
    if (user.trackerOnly && user.trackerVisitId) {
      socket.join(`tracker:${user.trackerVisitId}`);
      return;
    }
    if (user.displayOnly) {
      socket.join(`display:${user.hospitalId}`);
      return;
    }
    const room = `hospital:${user.hospitalId}`;
    socket.join(room);
    if (user.role) {
      socket.join(`${room}:${user.role}`);
    }
  });

  return io;
}

export function getIO(): Server {
  if (!io) throw new Error('Socket.IO not initialized');
  return io;
}

export function emitQueueUpdate(hospitalId: string, payload: QueueUpdatePayload): void {
  if (!io) return;
  io.to(`hospital:${hospitalId}`).emit('queue:update', payload);
  io.to(`display:${hospitalId}`).emit('queue:update', buildSanitizedDisplayEvent(payload));
}

export function emitNotification(hospitalId: string, role: string, data: unknown): void {
  if (!io) return;
  io.to(`hospital:${hospitalId}:${role}`).emit('notification', data);
}

export function emitTrackerUpdate(visitId: string, data: unknown): void {
  if (!io) return;
  io.to(`tracker:${visitId}`).emit('tracker:update', data);
}

export function emitQueueDelay(hospitalId: string, data: unknown): void {
  if (!io) return;
  io.to(`hospital:${hospitalId}`).emit('queue:delay', data);
  io.to(`display:${hospitalId}`).emit('queue:delay', data);
}

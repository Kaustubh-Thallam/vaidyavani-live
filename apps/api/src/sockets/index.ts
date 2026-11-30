import type { Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { parseCookie } from 'cookie';
import { verifyAccessToken } from '../middleware/auth-utils.js';
import { Hospital } from '../models/Hospital.js';
import { env } from '../config/env.js';
import type { QueueUpdatePayload } from '@vaidyavani/shared';

let io: Server | null = null;

export function setupSocketIO(httpServer: HttpServer): Server {
  io = new Server(httpServer, {
    cors: {
      origin: env.NODE_ENV === 'production' ? false : env.CLIENT_ORIGIN,
      credentials: true,
    },
  });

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

      return next(new Error('Authentication required'));
    } catch {
      next(new Error('Invalid or expired token'));
    }
  });

  io.on('connection', (socket) => {
    const user = (socket as any).user;
    if (!user) return socket.disconnect();
    const room = `hospital:${user.hospitalId}`;
    socket.join(room);
    if (!user.displayOnly && user.role) {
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
}

export function emitNotification(hospitalId: string, role: string, data: unknown): void {
  if (!io) return;
  io.to(`hospital:${hospitalId}:${role}`).emit('notification', data);
}

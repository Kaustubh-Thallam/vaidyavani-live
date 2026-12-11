import { useEffect, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '../lib/auth-store';
import { toast } from '../components/Toast';
import type { QueueUpdatePayload, NotificationPayload } from '@vaidyavani/shared';

export function useSocketQueue() {
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const [recentVisitId, setRecentVisitId] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;

    const socket: Socket = io(import.meta.env.VITE_SOCKET_URL || '/', {
      withCredentials: true,
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 5,
    });

    socket.on('queue:update', (payload: QueueUpdatePayload) => {
      setRecentVisitId(payload.visitId);
      setTimeout(() => setRecentVisitId((cur) => (cur === payload.visitId ? null : cur)), 2500);
      queryClient.invalidateQueries({ queryKey: ['queue'] });
      queryClient.invalidateQueries({ queryKey: ['pipeline'] });
    });

    socket.on('notification', (payload: NotificationPayload) => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      if (payload.type === 'critical' || payload.type === 'stock_alert') {
        toast.warning(payload.message);
      }
    });

    return () => {
      socket.disconnect();
    };
  }, [user?.id, queryClient]);

  return { recentVisitId };
}


import { useState, useEffect, useCallback, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { flushOfflineQueue, listOfflineActions } from '../lib/offline-queue';
import { toast } from '../components/Toast';

export function useOfflineSync() {
  const queryClient = useQueryClient();
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [pendingCount, setPendingCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const backoffRef = useRef(1000);

  const refreshCount = useCallback(async () => {
    const items = await listOfflineActions();
    setPendingCount(items.length);
  }, []);

  const syncNow = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    const items = await listOfflineActions();
    if (items.length === 0) {
      setPendingCount(0);
      return;
    }

    setIsSyncing(true);
    try {
      const { synced, failed } = await flushOfflineQueue();
      await refreshCount();
      if (synced > 0) {
        backoffRef.current = 1000;
        toast.success(`Synced ${synced} offline item(s).`);
        queryClient.invalidateQueries({ queryKey: ['queue'] });
        queryClient.invalidateQueries({ queryKey: ['pipeline'] });
      }
      if (failed > 0) {
        // Exponential backoff retry up to 30s
        const delay = backoffRef.current;
        backoffRef.current = Math.min(30_000, delay * 2);
        setTimeout(() => { syncNow(); }, delay);
      }
    } finally {
      setIsSyncing(false);
    }
  }, [queryClient, refreshCount]);

  useEffect(() => {
    refreshCount();

    const onOnline = () => {
      setIsOnline(true);
      toast.info('Back online — checking queued actions…');
      syncNow();
    };
    const onOffline = () => {
      setIsOnline(false);
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('vv-offline-updated', refreshCount);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('vv-offline-updated', refreshCount);
    };
  }, [refreshCount, syncNow]);

  return { isOnline, pendingCount, isSyncing, syncNow, refreshCount };
}


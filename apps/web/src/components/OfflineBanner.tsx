import { WifiOff, RefreshCw } from 'lucide-react';
import { useOfflineSync } from '../hooks/useOfflineSync';
import { Button } from './Button';

export function OfflineBanner() {
  const { isOnline, pendingCount, isSyncing, syncNow } = useOfflineSync();

  if (isOnline && pendingCount === 0) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`px-6 py-2.5 text-sm flex flex-wrap items-center justify-between gap-3 border-b ${
        !isOnline
          ? 'bg-warning-light dark:bg-amber/15 border-amber/40 text-ink dark:text-dark-ink'
          : 'bg-info-light dark:bg-info/15 border-info/30 text-ink dark:text-dark-ink'
      }`}
    >
      <div className="flex items-center gap-2">
        <WifiOff size={16} className="shrink-0" />
        {!isOnline ? (
          <span>
            <strong>Offline mode</strong> — drafts are preserved locally and safe intake actions will sync when reconnected
            {pendingCount > 0 ? ` (${pendingCount} queued).` : '.'}
          </span>
        ) : (
          <span>
            <strong>{pendingCount} offline action(s)</strong> waiting to sync.
          </span>
        )}
      </div>

      {isOnline && pendingCount > 0 && (
        <Button size="sm" variant="secondary" loading={isSyncing} onClick={syncNow} icon={<RefreshCw size={14} />}>
          Sync now
        </Button>
      )}
    </div>
  );
}


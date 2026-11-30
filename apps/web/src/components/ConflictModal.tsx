import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Modal } from './Modal';
import { Button } from './Button';

export function isVersionConflictError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const anyErr = err as { status?: number; code?: string; message?: string };
  return (
    anyErr.status === 409 ||
    anyErr.code === 'VERSION_CONFLICT' ||
    (typeof anyErr.message === 'string' && anyErr.message.toLowerCase().includes('conflict'))
  );
}

interface ConflictModalProps {
  open: boolean;
  onClose: () => void;
  onReloadLatest: () => void | Promise<void>;
  loading?: boolean;
  title?: string;
  message?: string;
  entityLabel?: string;
}

export function ConflictModal({
  open,
  onClose,
  onReloadLatest,
  loading = false,
  title = 'Version conflict (409)',
  message = 'This record was updated by another clinician or desk while you were viewing it. Reload the latest version before continuing so no changes are overwritten.',
  entityLabel,
}: ConflictModalProps) {
  return (
    <Modal open={open} onClose={onClose} title={title} size="sm">
      <div className="space-y-4">
        <div className="flex items-start gap-3 p-3 rounded-xl bg-warning-light dark:bg-amber/15 border border-warning/30 text-warning-dark dark:text-amber-300 text-sm">
          <AlertTriangle size={18} className="shrink-0 mt-0.5" />
          <div className="space-y-1">
            {entityLabel && (
              <p className="font-semibold">Record: {entityLabel}</p>
            )}
            <p>{message}</p>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onClose} disabled={loading}>
            Dismiss
          </Button>
          <Button
            type="button"
            variant="primary"
            loading={loading}
            icon={<RefreshCw size={15} />}
            onClick={() => void onReloadLatest()}
          >
            Reload Latest
          </Button>
        </div>
      </div>
    </Modal>
  );
}

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { clsx } from 'clsx';
import { X, CheckCircle, AlertTriangle, AlertCircle, Info } from 'lucide-react';

export interface ToastData {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  message: string;
  undoAction?: () => void;
  duration?: number; // ms, default 5000, 10000 for undo
}

const icons = {
  success: CheckCircle,
  error: AlertCircle,
  warning: AlertTriangle,
  info: Info,
};

const colorClasses = {
  success: 'bg-success-light border-success/30 text-success-dark dark:bg-dark-card dark:border-success/50 dark:text-emerald-300',
  error: 'bg-danger-light border-danger/30 text-danger-dark dark:bg-dark-card dark:border-danger/50 dark:text-red-300',
  warning: 'bg-warning-light border-warning/30 text-warning-dark dark:bg-dark-card dark:border-warning/50 dark:text-amber-300',
  info: 'bg-info-light border-info/30 text-info-dark dark:bg-dark-card dark:border-info/50 dark:text-sky-300',
};

const barColors = {
  success: 'bg-success',
  error: 'bg-danger',
  warning: 'bg-warning',
  info: 'bg-info',
};

// ── Toast Manager (singleton) ──
type Listener = (toasts: ToastData[]) => void;
let toasts: ToastData[] = [];
let listeners: Listener[] = [];

function notify() {
  listeners.forEach((l) => l([...toasts]));
}

export const toast = {
  show(data: Omit<ToastData, 'id'>) {
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const duration = data.duration ?? (data.undoAction ? 10000 : 5000);
    toasts = [...toasts, { ...data, id, duration }];
    notify();
    setTimeout(() => toast.dismiss(id), duration);
    return id;
  },
  success(message: string) { return toast.show({ type: 'success', message }); },
  error(message: string) { return toast.show({ type: 'error', message }); },
  warning(message: string) { return toast.show({ type: 'warning', message }); },
  info(message: string) { return toast.show({ type: 'info', message }); },
  undo(message: string, undoAction: () => void) {
    return toast.show({ type: 'info', message, undoAction, duration: 10000 });
  },
  dismiss(id: string) {
    toasts = toasts.filter((t) => t.id !== id);
    notify();
  },
  subscribe(listener: Listener) {
    listeners.push(listener);
    return () => { listeners = listeners.filter((l) => l !== listener); };
  },
};

function ToastItem({ data, onDismiss }: { data: ToastData; onDismiss: () => void }) {
  const Icon = icons[data.type];
  const durationSec = (data.duration || 5000) / 1000;

  return (
    <motion.div
      layout
      initial={{ opacity: 0, x: 24, scale: 0.96 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 24, scale: 0.96 }}
      transition={{ duration: 0.18, ease: 'easeOut' }}
      role="alert"
      aria-live="polite"
      className={clsx(
        'relative overflow-hidden flex items-start gap-3 px-4 py-3 rounded-xl border shadow-card-hover',
        colorClasses[data.type],
      )}
    >
      <Icon size={18} className="shrink-0 mt-0.5" />
      <p className="flex-1 text-sm font-medium">{data.message}</p>
      {data.undoAction && (
        <button
          type="button"
          onClick={() => { data.undoAction!(); onDismiss(); }}
          className="text-sm font-semibold underline underline-offset-2 hover:no-underline shrink-0"
        >
          Undo
        </button>
      )}
      <button
        type="button"
        onClick={onDismiss}
        className="shrink-0 p-1 rounded-md hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
        aria-label="Dismiss"
      >
        <X size={15} />
      </button>

      <motion.span
        initial={{ scaleX: 1 }}
        animate={{ scaleX: 0 }}
        transition={{ duration: durationSec, ease: 'linear' }}
        style={{ transformOrigin: 'left' }}
        className={clsx('absolute bottom-0 left-0 right-0 h-0.5 opacity-60', barColors[data.type])}
        aria-hidden="true"
      />
    </motion.div>
  );
}

export function ToastContainer() {
  const [items, setItems] = useState<ToastData[]>([]);

  useEffect(() => toast.subscribe(setItems), []);

  return (
    <div
      role="region"
      className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-[100] flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2rem)] pointer-events-none print:hidden"
      aria-label="Notifications"
    >
      <AnimatePresence initial={false}>
        {items.map((item) => (
          <div key={item.id} className="pointer-events-auto">
            <ToastItem data={item} onDismiss={() => toast.dismiss(item.id)} />
          </div>
        ))}
      </AnimatePresence>
    </div>
  );
}

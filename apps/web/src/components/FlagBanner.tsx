import { motion } from 'framer-motion';
import { clsx } from 'clsx';
import { AlertTriangle, Info, AlertCircle, CheckCircle, X } from 'lucide-react';
import type { ReactNode } from 'react';

type BannerVariant = 'info' | 'warning' | 'danger' | 'success';

interface FlagBannerProps {
  variant?: BannerVariant;
  title?: string;
  children: ReactNode;
  className?: string;
  dismissible?: boolean;
  onDismiss?: () => void;
}

const icons = { info: Info, warning: AlertTriangle, danger: AlertCircle, success: CheckCircle };

const bannerClasses: Record<BannerVariant, string> = {
  info: 'bg-info-light border-info/30 text-info-dark dark:bg-info/15 dark:border-info/30 dark:text-sky-300',
  warning: 'bg-warning-light border-warning/30 text-warning-dark dark:bg-warning/15 dark:border-warning/30 dark:text-amber-300',
  danger: 'bg-danger-light border-danger/30 text-danger-dark dark:bg-danger/15 dark:border-danger/30 dark:text-red-300',
  success: 'bg-success-light border-success/30 text-success-dark dark:bg-success/15 dark:border-success/30 dark:text-emerald-300',
};

export function FlagBanner({ variant = 'info', title, children, className, dismissible, onDismiss }: FlagBannerProps) {
  const Icon = icons[variant];

  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16 }}
      role={variant === 'danger' ? 'alert' : 'status'}
      className={clsx(
        'flex gap-3 px-4 py-3 rounded-xl border',
        bannerClasses[variant],
        className,
      )}
    >
      <Icon size={18} className="shrink-0 mt-0.5" />
      <div className="flex-1 text-sm">
        {title && <p className="font-semibold mb-0.5">{title}</p>}
        {children}
      </div>
      {dismissible && onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="shrink-0 p-1 rounded-md hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
          aria-label="Dismiss"
        >
          <X size={14} />
        </button>
      )}
    </motion.div>
  );
}

/** Persistent clinical safety disclaimer */
export function ClinicalDisclaimer() {
  return (
    <FlagBanner variant="warning">
      Decision support only. A clinician must approve.
    </FlagBanner>
  );
}

import { clsx } from 'clsx';
import type { ReactNode } from 'react';

type BadgeVariant = 'default' | 'success' | 'warning' | 'danger' | 'info' | 'primary' | 'critical' | 'urgent' | 'routine';

interface BadgeProps {
  variant?: BadgeVariant;
  children: ReactNode;
  dot?: boolean;
  className?: string;
}

const variantClasses: Record<BadgeVariant, string> = {
  default: 'bg-ink/10 text-ink dark:bg-dark-ink/15 dark:text-dark-ink',
  success: 'bg-success-light text-success-dark dark:bg-success/20 dark:text-emerald-300',
  warning: 'bg-warning-light text-warning-dark dark:bg-warning/20 dark:text-amber-300',
  danger: 'bg-danger-light text-danger-dark dark:bg-danger/20 dark:text-red-300',
  info: 'bg-info-light text-info-dark dark:bg-info/20 dark:text-sky-300',
  primary: 'bg-primary/10 text-primary dark:bg-dark-primary/20 dark:text-teal-200',
  critical: 'bg-[#B91C1C] text-white',
  urgent: 'bg-amber text-ink',
  routine: 'bg-primary/10 text-primary dark:bg-dark-primary/20 dark:text-teal-200',
};

export function Badge({ variant = 'default', children, dot, className }: BadgeProps) {
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium',
        variantClasses[variant],
        className,
      )}
    >
      {dot && (
        <span
          className={clsx(
            'w-1.5 h-1.5 rounded-full',
            variant === 'critical' ? 'bg-white animate-pulse' : 'bg-current',
          )}
        />
      )}
      {children}
    </span>
  );
}


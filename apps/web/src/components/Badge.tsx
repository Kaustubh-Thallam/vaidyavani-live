import { clsx } from 'clsx';
import type { ReactNode } from 'react';
import { normalizePriorityLevel, PRIORITY_META, type PriorityLevel } from '@vaidyavani/shared';

type BadgeVariant =
  | 'default'
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'primary'
  | 'critical'
  | 'urgent'
  | 'routine'
  | 'p1'
  | 'p2'
  | 'p3'
  | 'p4'
  | 'p5';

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
  p1: 'bg-[#B91C1C] text-white',
  p2: 'bg-[#C2410C] text-white',
  p3: 'bg-amber text-ink',
  p4: 'bg-primary/10 text-primary dark:bg-dark-primary/20 dark:text-teal-200',
  p5: 'bg-ink/10 text-ink/80 dark:bg-dark-ink/15 dark:text-dark-ink/80',
};

export function getPriorityBadgeInfo(priority?: string, priorityLevel?: string): {
  level: PriorityLevel;
  label: string;
  shortLabel: string;
  variant: BadgeVariant;
} {
  const level = normalizePriorityLevel(priorityLevel || priority);
  const meta = PRIORITY_META[level];
  const variant = level.toLowerCase() as BadgeVariant;
  return {
    level,
    label: `${level} · ${meta.label}`,
    shortLabel: level,
    variant,
  };
}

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
            variant === 'critical' || variant === 'p1' ? 'bg-white animate-pulse' : 'bg-current',
          )}
        />
      )}
      {children}
    </span>
  );
}


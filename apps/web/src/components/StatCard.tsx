import { clsx } from 'clsx';
import type { ReactNode } from 'react';

interface StatCardProps {
  label: string;
  value: string | number;
  change?: string;
  trend?: 'up' | 'down' | 'neutral';
  icon?: ReactNode;
  className?: string;
}

export function StatCard({ label, value, change, trend, icon, className }: StatCardProps) {
  return (
    <div
      className={clsx(
        'bg-white dark:bg-dark-card rounded-card shadow-card border border-border dark:border-dark-border p-5',
        className,
      )}
    >
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm text-ink/75 dark:text-dark-ink/75 mb-1">{label}</p>
          <p className="font-display text-xl font-bold text-ink dark:text-dark-ink tabular-nums">
            {value}
          </p>
        </div>
        {icon && (
          <div className="p-2.5 rounded-xl bg-primary/10 dark:bg-dark-primary/15 text-primary dark:text-dark-primary">
            {icon}
          </div>
        )}
      </div>
      {change && (
        <p
          className={clsx(
            'text-xs mt-2 font-medium',
            trend === 'up' && 'text-success-dark dark:text-emerald-300',
            trend === 'down' && 'text-danger-dark dark:text-red-300',
            trend === 'neutral' && 'text-ink/75 dark:text-dark-ink/75',
          )}
        >
          {change}
        </p>
      )}
    </div>
  );
}


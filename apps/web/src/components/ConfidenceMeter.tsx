import { clsx } from 'clsx';

interface ConfidenceMeterProps {
  value: number; // 0 to 1
  label?: string;
  className?: string;
}

export function ConfidenceMeter({ value, label, className }: ConfidenceMeterProps) {
  const pct = Math.round(value * 100);
  const level = value >= 0.8 ? 'high' : value >= 0.5 ? 'medium' : 'low';

  const colors = {
    high: 'bg-success',
    medium: 'bg-amber',
    low: 'bg-danger',
  };

  const textColors = {
    high: 'text-success-dark dark:text-emerald-300',
    medium: 'text-warning-dark dark:text-amber-300',
    low: 'text-danger-dark dark:text-red-300',
  };

  return (
    <div className={clsx('flex items-center gap-2', className)}>
      {label && <span className="text-xs text-ink/75 dark:text-dark-ink/75 min-w-[16px]">{label}</span>}
      <div className="flex-1 h-1.5 rounded-full bg-ink/10 dark:bg-dark-ink/10 overflow-hidden min-w-[40px]">
        <div
          className={clsx('h-full rounded-full transition-all duration-500 ease-out', colors[level])}
          style={{ width: `${pct}%` }}
          role="meter"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`Confidence: ${pct}%`}
        />
      </div>
      <span className={clsx('text-xs font-medium tabular-nums min-w-[32px] text-right', textColors[level])}>
        {pct}%
      </span>
    </div>
  );
}


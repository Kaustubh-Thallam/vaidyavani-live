import { clsx } from 'clsx';

interface SkeletonProps {
  className?: string;
  variant?: 'text' | 'circular' | 'rectangular';
  width?: string | number;
  height?: string | number;
}

export function Skeleton({ className, variant = 'text', width, height }: SkeletonProps) {
  return (
    <div
      className={clsx(
        'animate-shimmer bg-[length:200%_100%]',
        'bg-gradient-to-r from-ink/[0.06] via-primary/[0.08] to-ink/[0.06]',
        'dark:from-dark-ink/[0.07] dark:via-dark-primary/[0.14] dark:to-dark-ink/[0.07]',
        variant === 'circular' && 'rounded-full',
        variant === 'text' && 'rounded-lg h-4',
        variant === 'rectangular' && 'rounded-card',
        className,
      )}
      style={{ width, height }}
      aria-hidden="true"
    />
  );
}

/** Card-shaped loading skeleton */
export function CardSkeleton() {
  return (
    <div className="card p-6 space-y-4">
      <Skeleton className="h-5 w-1/3" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-2/3" />
      <div className="flex gap-3 pt-2">
        <Skeleton className="h-9 w-24" variant="rectangular" />
        <Skeleton className="h-9 w-20" variant="rectangular" />
      </div>
    </div>
  );
}

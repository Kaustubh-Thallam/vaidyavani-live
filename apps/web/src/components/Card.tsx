import { clsx } from 'clsx';
import type { ReactNode, HTMLAttributes } from 'react';

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  hover?: boolean;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const paddingClasses = {
  none: '',
  sm: 'p-4',
  md: 'p-6',
  lg: 'p-8',
};

export function Card({ children, hover, padding = 'md', className, ...props }: CardProps) {
  return (
    <div
      className={clsx(
        'bg-white dark:bg-dark-card rounded-card shadow-card border border-border dark:border-dark-border',
        hover && 'hover:shadow-card-hover transition-shadow duration-200 cursor-pointer',
        paddingClasses[padding],
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={clsx('flex items-center justify-between mb-4', className)}>
      {children}
    </div>
  );
}

export function CardTitle({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <h3 className={clsx('font-display text-lg font-semibold text-ink dark:text-dark-ink', className)}>
      {children}
    </h3>
  );
}


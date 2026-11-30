import { clsx } from 'clsx';
import type { ReactNode } from 'react';

interface ChipProps {
  children: ReactNode;
  active?: boolean;
  onClick?: () => void;
  className?: string;
}

export function Chip({ children, active, onClick, className }: ChipProps) {
  const isButton = !!onClick;
  const Tag = isButton ? 'button' : 'span';

  return (
    <Tag
      onClick={onClick}
      className={clsx(
        'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium transition-colors',
        isButton && 'cursor-pointer',
        active
          ? 'bg-primary text-white dark:bg-dark-primary dark:text-dark-bg'
          : 'bg-ink/5 text-ink/70 hover:bg-ink/10 dark:bg-dark-ink/10 dark:text-dark-ink/70 dark:hover:bg-dark-ink/15',
        className,
      )}
    >
      {children}
    </Tag>
  );
}


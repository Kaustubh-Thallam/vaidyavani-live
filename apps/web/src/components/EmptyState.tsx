import type { ReactNode } from 'react';
import { InboxIcon } from 'lucide-react';
import { Button } from './Button';

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
  };
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-14 px-6 text-center">
      <div className="relative mb-4 p-5 rounded-full bg-primary/5 dark:bg-dark-primary/10 text-primary/60 dark:text-dark-primary/70 ring-8 ring-primary/[0.03] dark:ring-dark-primary/[0.04]">
        {icon || <InboxIcon size={40} strokeWidth={1.6} />}
      </div>
      <h3 className="font-display text-lg font-semibold text-ink dark:text-dark-ink mb-1">
        {title}
      </h3>
      {description && (
        <p className="text-sm text-ink/75 dark:text-dark-ink/75 max-w-sm">{description}</p>
      )}
      {action && (
        <Button variant="secondary" size="sm" className="mt-4" onClick={action.onClick}>
          {action.label}
        </Button>
      )}
    </div>
  );
}

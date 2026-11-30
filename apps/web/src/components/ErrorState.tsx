import { AlertTriangle } from 'lucide-react';
import { Button } from './Button';

interface ErrorStateProps {
  title?: string;
  message?: string;
  retry?: () => void;
}

export function ErrorState({
  title = 'Something went wrong',
  message = 'An unexpected error occurred. Please try again.',
  retry,
}: ErrorStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
      <div className="text-danger/40 mb-4">
        <AlertTriangle size={48} strokeWidth={1.5} />
      </div>
      <h3 className="font-display text-lg font-semibold text-ink/70 dark:text-dark-ink/70 mb-1">
        {title}
      </h3>
      <p className="text-sm text-ink/50 dark:text-dark-ink/50 max-w-sm">{message}</p>
      {retry && (
        <Button variant="secondary" size="sm" className="mt-4" onClick={retry}>
          Try again
        </Button>
      )}
    </div>
  );
}


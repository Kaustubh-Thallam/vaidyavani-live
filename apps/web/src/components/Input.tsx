import { forwardRef, type InputHTMLAttributes } from 'react';
import { clsx } from 'clsx';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
  icon?: React.ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, hint, icon, className, id, ...props }, ref) => {
    const inputId = id || label?.toLowerCase().replace(/\s+/g, '-');

    return (
      <div className="space-y-1.5">
        {label && (
          <label htmlFor={inputId} className="block text-sm font-medium text-ink dark:text-dark-ink">
            {label}
          </label>
        )}
        <div className="relative">
          {icon && (
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-ink/75 dark:text-dark-ink/75">
              {icon}
            </span>
          )}
          <input
            ref={ref}
            id={inputId}
            className={clsx(
              'w-full min-h-[44px] px-4 py-3 rounded-xl border bg-cream dark:bg-dark-bg text-ink dark:text-dark-ink',
              'placeholder:text-ink/65 dark:placeholder:text-dark-ink/65',
              'transition-colors duration-150',
              'focus:ring-2 focus:ring-primary/20 focus:border-primary',
              'dark:focus:ring-dark-primary/20 dark:focus:border-dark-primary',
              error
                ? 'border-danger focus:ring-danger/20 focus:border-danger'
                : 'border-border dark:border-dark-border',
              icon && 'pl-10',
              className,
            )}
            aria-invalid={!!error}
            aria-describedby={error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined}
            {...props}
          />
        </div>
        {error && (
          <p id={`${inputId}-error`} className="text-sm text-danger-dark dark:text-red-300" role="alert">
            {error}
          </p>
        )}
        {hint && !error && (
          <p id={`${inputId}-hint`} className="text-sm text-ink/75 dark:text-dark-ink/75">
            {hint}
          </p>
        )}
      </div>
    );
  },
);
Input.displayName = 'Input';


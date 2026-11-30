import { useId } from 'react';
import { motion } from 'framer-motion';
import { clsx } from 'clsx';
import type { Language } from '@vaidyavani/shared';
import { LANGUAGE_LABELS } from '@vaidyavani/shared';

interface LanguageSwitcherProps {
  value: Language;
  onChange: (lang: Language) => void;
  className?: string;
}

const languages: Language[] = ['en', 'hi', 'te'];

export function LanguageSwitcher({ value, onChange, className }: LanguageSwitcherProps) {
  const id = useId();
  const pillId = `lang-pill-${id}`;

  return (
    <div
      className={clsx('inline-flex gap-1 p-1 rounded-xl bg-ink/5 dark:bg-dark-ink/10', className)}
      role="radiogroup"
      aria-label="Language"
    >
      {languages.map((lang) => {
        const active = value === lang;
        return (
          <button
            key={lang}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(lang)}
            className={clsx(
              'relative px-3 py-1.5 rounded-lg text-xs font-medium transition-colors duration-150 min-h-[36px]',
              active
                ? 'text-primary dark:text-dark-primary'
                : 'text-ink/75 dark:text-dark-ink/75 hover:text-ink dark:hover:text-dark-ink',
            )}
          >
            {active && (
              <motion.span
                layoutId={pillId}
                transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                className="absolute inset-0 rounded-lg bg-white dark:bg-dark-card shadow-sm"
                aria-hidden="true"
              />
            )}
            <span className="relative z-10">{LANGUAGE_LABELS[lang]}</span>
          </button>
        );
      })}
    </div>
  );
}

import { useId, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { clsx } from 'clsx';

interface TabsProps {
  tabs: { key: string; label: string; icon?: ReactNode }[];
  active: string;
  onChange: (key: string) => void;
  className?: string;
  layoutGroupId?: string;
}

export function Tabs({ tabs, active, onChange, className, layoutGroupId }: TabsProps) {
  const autoId = useId();
  const pillId = `tabs-pill-${layoutGroupId || autoId}`;

  return (
    <div
      className={clsx(
        'inline-flex flex-wrap gap-1 p-1 rounded-xl bg-ink/5 dark:bg-dark-ink/10',
        className,
      )}
      role="tablist"
    >
      {tabs.map((tab) => {
        const isActive = active === tab.key;
        return (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.key)}
            className={clsx(
              'relative flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium min-h-[40px] transition-colors duration-150',
              isActive
                ? 'text-primary dark:text-dark-primary'
                : 'text-ink/70 dark:text-dark-ink/70 hover:text-ink dark:hover:text-dark-ink',
            )}
          >
            {isActive && (
              <motion.span
                layoutId={pillId}
                transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                className="absolute inset-0 rounded-lg bg-white dark:bg-dark-card shadow-sm"
                aria-hidden="true"
              />
            )}
            <span className="relative z-10 flex items-center gap-2">
              {tab.icon}
              {tab.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

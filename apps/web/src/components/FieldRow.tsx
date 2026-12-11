import { useState, useEffect, useId, type ChangeEvent } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { clsx } from 'clsx';
import { ConfidenceMeter } from './ConfidenceMeter';
import { Sparkles, Pencil } from 'lucide-react';

interface FieldRowProps {
  label: string;
  field: string;
  value: string;
  onChange: (value: string) => void;
  confidence?: number;
  isAiFilled?: boolean;
  onEdited?: (field: string) => void;
  type?: 'text' | 'number' | 'select';
  options?: { value: string; label: string }[];
  placeholder?: string;
  required?: boolean;
  min?: number;
  max?: number;
  step?: string;
  hint?: string;
  className?: string;
}

export function FieldRow({
  label, field, value, onChange, confidence, isAiFilled, onEdited,
  type = 'text', options, placeholder, required, min, max, step, hint, className,
}: FieldRowProps) {
  const reactId = useId();
  const inputId = `field-${field}-${reactId}`;
  const [showHighlight, setShowHighlight] = useState(false);
  const [userEdited, setUserEdited] = useState(false);

  // Trigger highlight sweep whenever AI populates the field
  useEffect(() => {
    if (isAiFilled && value) {
      setShowHighlight(true);
      setUserEdited(false);
      const timer = setTimeout(() => setShowHighlight(false), 1500);
      return () => clearTimeout(timer);
    }
  }, [isAiFilled, value]);

  const isLowConfidence = confidence !== undefined && confidence < 0.5;
  const isMediumConfidence = confidence !== undefined && confidence >= 0.5 && confidence < 0.8;

  function handleChange(e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) {
    onChange(e.target.value);
    if (!userEdited) {
      setUserEdited(true);
      onEdited?.(field);
    }
  }

  return (
    <div className={clsx('space-y-1.5', className)}>
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <label htmlFor={inputId} className="text-sm font-medium flex flex-wrap items-center gap-1.5 min-w-0">
          {label}
          {required && <span className="text-danger-dark dark:text-red-300">*</span>}
          <AnimatePresence>
            {isAiFilled && !userEdited && (
              <motion.span
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                transition={{ duration: 0.18 }}
                className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded-full bg-primary/10 text-primary dark:bg-dark-primary/15 dark:text-dark-primary font-medium"
              >
                <Sparkles size={10} /> Voice AI
              </motion.span>
            )}
          </AnimatePresence>
          {userEdited && isAiFilled && (
            <span className="inline-flex items-center gap-0.5 text-[10px] text-ink/75 dark:text-dark-ink/75 font-normal">
              <Pencil size={10} /> edited
            </span>
          )}
        </label>
        {confidence !== undefined && (
          <ConfidenceMeter value={confidence} className="w-20 shrink-0" />
        )}
      </div>

      <div className="relative">
        <div className="relative overflow-hidden rounded-xl">
          {type === 'select' && options ? (
            <select
              id={inputId}
              value={value}
              onChange={handleChange}
              className={clsx(
                'w-full px-4 py-3 rounded-xl border text-sm min-h-[44px] transition-all duration-300',
                'bg-cream dark:bg-dark-bg',
                showHighlight && 'border-primary bg-primary/10 dark:bg-dark-primary/15 ring-2 ring-primary/20 dark:ring-dark-primary/25',
                isLowConfidence && !userEdited && 'border-danger/60 bg-danger/5',
                isMediumConfidence && !userEdited && 'border-amber/60 bg-amber/5',
                !showHighlight && (!isLowConfidence || userEdited) && (!isMediumConfidence || userEdited) && 'border-border dark:border-dark-border',
              )}
            >
              {placeholder && <option value="">{placeholder}</option>}
              {options.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          ) : (
            <input
              id={inputId}
              type={type}
              autoComplete="off"
              value={value}
              onChange={handleChange}
              placeholder={placeholder}
              required={required}
              min={min}
              max={max}
              step={step ?? (type === 'number' ? 'any' : undefined)}
              className={clsx(
                'w-full px-4 py-3 rounded-xl border text-sm min-h-[44px] transition-all duration-300',
                'bg-cream dark:bg-dark-bg placeholder:text-ink/65 dark:placeholder:text-dark-ink/65',
                showHighlight && 'border-primary bg-primary/10 dark:bg-dark-primary/15 ring-2 ring-primary/20 dark:ring-dark-primary/25',
                isLowConfidence && !userEdited && 'border-danger/60 bg-danger/5',
                isMediumConfidence && !userEdited && 'border-amber/60 bg-amber/5',
                !showHighlight && (!isLowConfidence || userEdited) && (!isMediumConfidence || userEdited) && 'border-border dark:border-dark-border',
              )}
            />
          )}

          {showHighlight && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[length:200%_100%] bg-gradient-to-r from-transparent via-primary/25 dark:via-dark-primary/30 to-transparent animate-ai-sweep"
            />
          )}
        </div>

        {isLowConfidence && !userEdited && (
          <p className="text-xs text-danger-dark dark:text-red-300 mt-1">Low confidence — please review before confirming.</p>
        )}
        {hint && !(isLowConfidence && !userEdited) && (
          <p className="text-xs text-ink/75 dark:text-dark-ink/75 mt-1">{hint}</p>
        )}
      </div>
    </div>
  );
}

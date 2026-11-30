import { clsx } from 'clsx';
import type { SpeechState } from '../lib/speech-provider';
import { Mic, MicOff, Loader2 } from 'lucide-react';

interface MicButtonProps {
  state: SpeechState;
  isAvailable: boolean;
  onToggle: () => void;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

export function MicButton({ state, isAvailable, onToggle, className, size = 'md' }: MicButtonProps) {
  const isListening = state === 'listening';
  const isProcessing = state === 'processing';

  const sizeClasses = {
    sm: 'w-10 h-10',
    md: 'w-14 h-14',
    lg: 'w-18 h-18',
  };

  const iconSize = { sm: 18, md: 24, lg: 32 };

  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={!isAvailable || isProcessing}
      aria-label={isListening ? 'Stop listening' : 'Start listening (or hold Space)'}
      aria-pressed={isListening}
      className={clsx(
        'relative rounded-full flex items-center justify-center transition-all duration-200',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2',
        sizeClasses[size],
        isListening
          ? 'bg-danger text-white shadow-lg shadow-danger/30'
          : isProcessing
            ? 'bg-ink/10 text-ink/40 cursor-wait'
            : !isAvailable
              ? 'bg-ink/5 text-ink/20 cursor-not-allowed'
              : 'bg-primary text-white hover:bg-primary/90 shadow-lg shadow-primary/20 hover:shadow-primary/30',
        className,
      )}
    >
      {/* Pulsing ring when listening */}
      {isListening && (
        <>
          <span className="absolute inset-0 rounded-full animate-ping bg-danger/30" />
          <span className="absolute inset-[-4px] rounded-full border-2 border-danger/40 animate-pulse" />
        </>
      )}

      {isProcessing ? (
        <Loader2 size={iconSize[size]} className="animate-spin" />
      ) : isListening ? (
        <MicOff size={iconSize[size]} />
      ) : (
        <Mic size={iconSize[size]} />
      )}
    </button>
  );
}


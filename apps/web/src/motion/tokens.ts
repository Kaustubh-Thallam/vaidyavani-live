import { useEffect, useState } from 'react';
import { create } from 'zustand';

export const MOTION_TOKENS = {
  silkHeroDurationSec: 0.52,
  silkRouteDurationSec: 0.28,
  pourDurationSec: 0.45,
  shatterDurationSec: 0.72,
  flipDurationSec: 0.42,
  easeSilk: [0.22, 1, 0.36, 1] as const,
  easeFlip: [0.32, 0.72, 0, 1] as const,
  easeShatter: [0.16, 1, 0.3, 1] as const,
};

const CALM_MODE_STORAGE_KEY = 'vv-calm-mode';

function readInitialCalmMode(): boolean {
  try {
    return typeof window !== 'undefined' && localStorage.getItem(CALM_MODE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

interface CalmModeState {
  calmMode: boolean;
  setCalmMode: (next: boolean) => void;
  toggleCalmMode: () => void;
}

export const useCalmMode = create<CalmModeState>((set, get) => ({
  calmMode: readInitialCalmMode(),
  setCalmMode: (next) => {
    try {
      localStorage.setItem(CALM_MODE_STORAGE_KEY, String(next));
    } catch {
      /* ignore storage errors */
    }
    set({ calmMode: next });
  },
  toggleCalmMode: () => {
    get().setCalmMode(!get().calmMode);
  },
}));

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReduced(e.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handler);
      return () => mq.removeEventListener('change', handler);
    }
    return undefined;
  }, []);

  return reduced;
}

interface VoiceActivityState {
  capturing: boolean;
  setCapturing: (active: boolean) => void;
}

export const useVoiceCaptureActive = create<VoiceActivityState>((set) => ({
  capturing: false,
  setCapturing: (capturing) => set({ capturing }),
}));

export function useShouldReduceMotion(
  voiceCapturing = false,
  options?: { suppressDuringVoice?: boolean },
): boolean {
  const osReduced = usePrefersReducedMotion();
  const calmMode = useCalmMode((s) => s.calmMode);
  const globalCapturing = useVoiceCaptureActive((s) => s.capturing);
  const suppressedByVoice = voiceCapturing || (options?.suppressDuringVoice ? globalCapturing : false);
  return osReduced || calmMode || suppressedByVoice;
}

export function useIsCompactViewport(maxPx = 479): boolean {
  const [compact, setCompact] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia(`(max-width: ${maxPx}px)`).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia(`(max-width: ${maxPx}px)`);
    setCompact(mq.matches);
    const handler = (e: MediaQueryListEvent) => setCompact(e.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handler);
      return () => mq.removeEventListener('change', handler);
    }
    return undefined;
  }, [maxPx]);

  return compact;
}

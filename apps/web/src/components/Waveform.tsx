import { useRef, useEffect } from 'react';
import { clsx } from 'clsx';
import type { SpeechState } from '../lib/speech-provider';

interface WaveformProps {
  state: SpeechState;
  shouldCaptureAudioStream?: boolean;
  activitySeed?: string;
  isWisprActive?: boolean;
  className?: string;
}

export function Waveform({
  state,
  shouldCaptureAudioStream = false,
  activitySeed = '',
  isWisprActive = false,
  className,
}: WaveformProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animRef = useRef<number>(0);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const pulseBoostRef = useRef<number>(0);

  // Boost wave energy briefly whenever interim transcript or Wispr burst updates
  useEffect(() => {
    if (activitySeed) {
      pulseBoostRef.current = 1;
    }
  }, [activitySeed]);

  // Keep canvas crisp on HiDPI displays
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const syncSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const targetW = Math.max(200, Math.round((rect.width || 240) * dpr));
      const targetH = Math.max(40, Math.round((rect.height || 48) * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
    };
    syncSize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncSize) : null;
    ro?.observe(canvas);
    return () => ro?.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;

    const cleanupAudio = () => {
      cancelAnimationFrame(animRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
      analyserRef.current = null;
    };

    const getPalette = () => {
      const dark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
      return {
        primaryRgb: dark ? '95, 212, 192' : '11, 79, 68',
        peakColor: dark ? 'rgba(255, 107, 74, 0.9)' : 'rgba(255, 107, 74, 0.85)',
      };
    };

    const drawSyntheticFrame = (mode: 'idle' | 'listening' | 'processing' | 'wispr') => {
      if (cancelled) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const { primaryRgb, peakColor } = getPalette();
      const barCount = 28;
      const gap = Math.max(3, w * 0.01);
      const barWidth = (w - (barCount - 1) * gap) / barCount;
      const centerY = h / 2;
      const t = performance.now() / 1000;

      if (pulseBoostRef.current > 0.02) {
        pulseBoostRef.current *= 0.92;
      } else {
        pulseBoostRef.current = 0;
      }

      for (let i = 0; i < barCount; i++) {
        let value = 0.08;
        let alpha = 0.2;

        if (mode === 'processing') {
          const wave = Math.sin(t * 7 - i * 0.45) * 0.5 + 0.5;
          value = 0.22 + wave * 0.65;
          alpha = 0.4 + wave * 0.55;
        } else if (mode === 'listening' || mode === 'wispr') {
          const envelope = Math.sin((i / barCount) * Math.PI);
          const osc =
            0.5 * Math.sin(t * 6.5 + i * 0.7) +
            0.3 * Math.cos(t * 10.2 - i * 0.45) +
            0.2 * Math.sin(t * 3.1 + i * 1.1);
          const norm = (osc + 1) / 2;
          const energy = Math.min(1, 0.22 + norm * 0.5 + pulseBoostRef.current * 0.35);
          value = Math.max(0.14, energy * (0.45 + 0.55 * envelope));
          alpha = 0.45 + value * 0.55;
        } else {
          // Subtle calm breathing baseline when idle
          const breath = Math.sin(t * 1.6 + i * 0.25) * 0.5 + 0.5;
          value = 0.1 + breath * 0.08;
          alpha = 0.18 + breath * 0.12;
        }

        const barH = Math.max(4, value * (h * 0.78));
        const x = i * (barWidth + gap);
        const y = centerY - barH / 2;
        const radius = Math.min(barWidth / 2, 4);

        ctx.fillStyle = value > 0.8 ? peakColor : `rgba(${primaryRgb}, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barH, radius);
        ctx.fill();
      }

      animRef.current = requestAnimationFrame(() => drawSyntheticFrame(mode));
    };

    const drawHardwareFrame = () => {
      if (cancelled) return;
      const canvas = canvasRef.current;
      const analyser = analyserRef.current;
      if (!canvas || !analyser) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const data = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteFrequencyData(data);

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      const { primaryRgb, peakColor } = getPalette();
      const barCount = 28;
      const gap = Math.max(3, w * 0.01);
      const barWidth = (w - (barCount - 1) * gap) / barCount;
      const centerY = h / 2;

      for (let i = 0; i < barCount; i++) {
        const dataIdx = Math.floor((i / barCount) * data.length);
        const value = data[dataIdx] / 255;
        const barH = Math.max(4, value * (h * 0.82));

        ctx.fillStyle = value > 0.78 ? peakColor : `rgba(${primaryRgb}, ${(0.38 + value * 0.62).toFixed(2)})`;
        const radius = Math.min(barWidth / 2, 4);
        const x = i * (barWidth + gap);
        const y = centerY - barH / 2;

        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barH, radius);
        ctx.fill();
      }

      animRef.current = requestAnimationFrame(drawHardwareFrame);
    };

    const teardown = () => {
      cancelled = true;
      cleanupAudio();
    };

    cleanupAudio();

    if (state === 'processing') {
      drawSyntheticFrame('processing');
      return teardown;
    }

    if (state === 'listening') {
      // ONLY capture hardware mic when in Server Audio mode so we never contend with Chrome SpeechRecognition
      if (shouldCaptureAudioStream && typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        navigator.mediaDevices.getUserMedia({ audio: true })
          .then((stream) => {
            if (cancelled) {
              stream.getTracks().forEach((t) => t.stop());
              return;
            }
            streamRef.current = stream;
            const ctx = new AudioContext();
            audioCtxRef.current = ctx;
            const source = ctx.createMediaStreamSource(stream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 64;
            source.connect(analyser);
            analyserRef.current = analyser;
            drawHardwareFrame();
          })
          .catch(() => {
            if (!cancelled) drawSyntheticFrame('listening');
          });
      } else {
        drawSyntheticFrame('listening');
      }
      return teardown;
    }

    if (isWisprActive) {
      drawSyntheticFrame('wispr');
      return teardown;
    }

    drawSyntheticFrame('idle');
    return teardown;
  }, [state, shouldCaptureAudioStream, isWisprActive]);

  return (
    <canvas
      ref={canvasRef}
      className={clsx('w-full h-11 rounded-lg block', className)}
      aria-label={
        state === 'listening'
          ? 'Audio waveform visualizer — listening'
          : state === 'processing'
            ? 'Audio waveform visualizer — processing'
            : isWisprActive
              ? 'Wispr Flow dictation active'
              : 'Audio waveform — idle'
      }
    />
  );
}

// ══════════════════════════════════════════════
// Speech Providers — Client Adapters
// 1. BrowserSpeechProvider (Web Speech API — Chrome/Edge, zero key)
// 2. ServerSpeechProvider (MediaRecorder -> /api/v1/voice/transcribe)
// ══════════════════════════════════════════════

import type { Language } from '@vaidyavani/shared';
import { transcribeAudio } from './api-actions';

// Minimal Web Speech API typings (Chrome/Edge)
interface SpeechRecognitionResult {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: { readonly transcript: string; readonly confidence: number };
}
interface SpeechRecognitionResultList {
  readonly length: number;
  [index: number]: SpeechRecognitionResult;
}
interface SpeechRecognitionEvent extends Event {
  readonly resultIndex: number;
  readonly results: SpeechRecognitionResultList;
}
interface SpeechRecognitionErrorEvent extends Event {
  readonly error: string;
}
interface SpeechRecognitionInstance extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: ((this: SpeechRecognitionInstance, ev: Event) => void) | null;
  onresult: ((this: SpeechRecognitionInstance, ev: SpeechRecognitionEvent) => void) | null;
  onerror: ((this: SpeechRecognitionInstance, ev: SpeechRecognitionErrorEvent) => void) | null;
  onend: ((this: SpeechRecognitionInstance, ev: Event) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
declare global {
  interface Window {
    SpeechRecognition?: { new (): SpeechRecognitionInstance };
    webkitSpeechRecognition?: { new (): SpeechRecognitionInstance };
  }
}

export type SpeechState = 'idle' | 'listening' | 'processing' | 'needs_review' | 'error';

export interface SpeechResult {
  transcript: string;
  confidence: number;
  isFinal: boolean;
}

export interface SpeechConfig {
  language: Language;
  onResult: (result: SpeechResult) => void;
  onError: (error: string, code?: string) => void;
  onStateChange: (state: SpeechState) => void;
}

export interface ClientSpeechProvider {
  readonly name: 'browser' | 'server';
  readonly isAvailable: boolean;
  start(config: SpeechConfig): void;
  stop(): void | Promise<void>;
  destroy(): void;
}

const LANG_CODES: Record<Language, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  te: 'te-IN',
};

export class BrowserSpeechProvider implements ClientSpeechProvider {
  readonly name = 'browser' as const;
  private recognition: SpeechRecognitionInstance | null = null;
  private manualStop = false;
  private hasSpeechResult = false;
  private endResolver: (() => void) | null = null;

  get isAvailable(): boolean {
    return typeof window !== 'undefined' &&
      ('SpeechRecognition' in window || 'webkitSpeechRecognition' in window);
  }

  start(config: SpeechConfig): void {
    if (!this.isAvailable) {
      config.onError('Speech recognition is not supported in this browser.', 'NOT_SUPPORTED');
      return;
    }

    const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Ctor) {
      config.onError('Speech recognition is not supported in this browser.', 'NOT_SUPPORTED');
      return;
    }

    this.manualStop = false;
    this.hasSpeechResult = false;
    this.endResolver = null;
    const rec = new Ctor();
    this.recognition = rec;
    rec.lang = LANG_CODES[config.language] || 'en-IN';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      config.onStateChange('listening');
    };

    rec.onresult = (event: SpeechRecognitionEvent) => {
      this.hasSpeechResult = true;
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        config.onResult({
          transcript: result[0].transcript,
          confidence: result[0].confidence,
          isFinal: result.isFinal,
        });
      }
    };

    rec.onerror = (event: SpeechRecognitionErrorEvent) => {
      if (event.error === 'aborted') return;
      if (event.error === 'no-speech' && this.hasSpeechResult) return;
      if (event.error === 'no-speech') {
        config.onError('No speech detected in browser mic. Check Chrome mic input or dictate in the Wispr Flow / Transcript box below.', 'NO_SPEECH');
      } else if (event.error === 'not-allowed') {
        config.onError('Microphone access denied. Please allow microphone access in your browser settings.', 'NOT_ALLOWED');
      } else {
        config.onError(`Speech error: ${event.error}`, event.error.toUpperCase());
      }
      config.onStateChange('error');
    };

    rec.onend = () => {
      this.endResolver?.();
      this.endResolver = null;
      if (!this.manualStop) {
        config.onStateChange('idle');
      }
    };

    try {
      rec.start();
    } catch {
      config.onError('Failed to start speech recognition.', 'START_FAILED');
      config.onStateChange('error');
    }
  }

  async stop(): Promise<void> {
    this.manualStop = true;
    if (!this.recognition) return;

    await new Promise<void>((resolve) => {
      const done = () => {
        clearTimeout(timer);
        this.endResolver = null;
        resolve();
      };
      const timer = setTimeout(done, 450);
      this.endResolver = done;
      try {
        this.recognition!.stop();
      } catch {
        done();
      }
    });
  }

  destroy(): void {
    this.stop();
    this.recognition = null;
  }
}

export class ServerSpeechProvider implements ClientSpeechProvider {
  readonly name = 'server' as const;
  private recorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private chunks: Blob[] = [];
  private config: SpeechConfig | null = null;

  get isAvailable(): boolean {
    return typeof window !== 'undefined' &&
      typeof MediaRecorder !== 'undefined' &&
      !!navigator.mediaDevices?.getUserMedia;
  }

  start(config: SpeechConfig): void {
    if (!this.isAvailable) {
      config.onError('Audio recording is not supported in this browser.', 'NOT_SUPPORTED');
      return;
    }

    this.config = config;
    this.chunks = [];

    navigator.mediaDevices.getUserMedia({ audio: true })
      .then((stream) => {
        this.stream = stream;
        const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
        const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
        this.recorder = recorder;

        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) this.chunks.push(e.data);
        };

        recorder.start(250);
        config.onStateChange('listening');
      })
      .catch(() => {
        config.onError('Microphone permission denied or unavailable. Please type directly.', 'NOT_ALLOWED');
        config.onStateChange('error');
      });
  }

  async stop(): Promise<void> {
    const recorder = this.recorder;
    const config = this.config;
    if (!recorder || !config) return;

    await new Promise<void>((resolve) => {
      recorder.onstop = async () => {
        this.releaseStream();
        try {
          config.onStateChange('processing');
          const mimeType = recorder.mimeType || 'audio/webm';
          const blob = new Blob(this.chunks, { type: mimeType });
          const base64 = await blobToBase64(blob);
          const res = await transcribeAudio({
            audioBase64: base64,
            mimeType,
            language: config.language,
          }) as { transcript: string };

          if (res.transcript) {
            config.onResult({ transcript: res.transcript, confidence: 0.85, isFinal: true });
          } else {
            config.onError('No speech detected in recorded audio.', 'NO_SPEECH');
          }
        } catch (err: any) {
          config.onError(
            err?.message || 'Server speech transcription unavailable. Please type directly.',
            err?.code || 'SERVER_STT_ERROR',
          );
          config.onStateChange('error');
        }
        resolve();
      };

      if (recorder.state !== 'inactive') {
        recorder.stop();
      } else {
        resolve();
      }
    });
  }

  private releaseStream() {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
  }

  destroy(): void {
    if (this.recorder && this.recorder.state !== 'inactive') {
      try { this.recorder.stop(); } catch { /* recorder already stopped */ }
    }
    this.releaseStream();
    this.recorder = null;
    this.config = null;
    this.chunks = [];
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

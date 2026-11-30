// ══════════════════════════════════════════════
// SpeechProvider interface
// ══════════════════════════════════════════════
// SpeechProviders run on the client (BrowserSpeechProvider) or
// server (ServerSpeechProvider). This file defines the shared types.

import type { Language } from '@vaidyavani/shared';

export interface SpeechResult {
  transcript: string;
  confidence: number;
  language: Language;
  isFinal: boolean;
}

export interface SpeechProviderConfig {
  language: Language;
  onResult: (result: SpeechResult) => void;
  onError: (error: Error) => void;
  onStateChange: (state: SpeechState) => void;
}

export type SpeechState = 'idle' | 'listening' | 'processing' | 'error';

export interface SpeechProvider {
  readonly name: string;
  readonly isAvailable: boolean;
  start(config: SpeechProviderConfig): void;
  stop(): void;
  destroy(): void;
}


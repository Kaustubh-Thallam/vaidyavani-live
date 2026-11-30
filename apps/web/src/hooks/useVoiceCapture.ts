import { useState, useCallback, useRef, useEffect } from 'react';
import type { Language, Desk, VoiceInputSource } from '@vaidyavani/shared';
import {
  BrowserSpeechProvider,
  ServerSpeechProvider,
  type ClientSpeechProvider,
  type SpeechState,
  type SpeechResult,
} from '../lib/speech-provider';
import { extractTranscript, logVoiceEvent, ensureCsrf } from '../lib/api-actions';

export interface VoiceCaptureState {
  state: SpeechState;
  transcript: string;
  interimTranscript: string;
  extractedData: Record<string, unknown>;
  confidence: Record<string, number>;
  editedFields: string[];
  error: string | null;
  provider: string | null;
  speechMode: 'browser' | 'server';
  inputSource: VoiceInputSource;
  latencyMs: number | null;
  fieldsExtractedCount: number;
  estimatedTapsSaved: number;
  isExtracting: boolean;
  voiceEventId: string | null;
}

interface UseVoiceCaptureOptions {
  desk: Desk;
  language: Language;
  visitId?: string;
  onExtracted?: (
    data: Record<string, unknown>,
    confidence: Record<string, number>,
    transcript: string,
    voiceEventId: string | null,
  ) => void;
  patientName?: string;
}

function estimateFieldsTaps(data: Record<string, unknown>): { fieldsCount: number; tapsSaved: number } {
  let fieldsCount = 0;
  let tapsSaved = 0;
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined || v === null) continue;
    if (Array.isArray(v) && v.length === 0) continue;
    fieldsCount += 1;
    if (k === 'medications' && Array.isArray(v)) {
      tapsSaved += v.length * 4;
    } else if (Array.isArray(v)) {
      tapsSaved += Math.max(1, v.length) * 2;
    } else {
      tapsSaved += 2;
    }
  }
  return { fieldsCount, tapsSaved };
}

export function useVoiceCapture(options: UseVoiceCaptureOptions) {
  const { desk, language, visitId, onExtracted, patientName } = options;

  const browserProvider = useRef<BrowserSpeechProvider | null>(null);
  const serverProvider = useRef<ServerSpeechProvider | null>(null);
  const activeProviderRef = useRef<ClientSpeechProvider | null>(null);
  const transcriptRef = useRef('');
  const interimRef = useRef('');
  const onExtractedRef = useRef(onExtracted);
  onExtractedRef.current = onExtracted;

  const [state, setState] = useState<VoiceCaptureState>({
    state: 'idle',
    transcript: '',
    interimTranscript: '',
    extractedData: {},
    confidence: {},
    editedFields: [],
    error: null,
    provider: null,
    speechMode: 'browser',
    inputSource: 'wispr_flow',
    latencyMs: null,
    fieldsExtractedCount: 0,
    estimatedTapsSaved: 0,
    isExtracting: false,
    voiceEventId: null,
  });

  useEffect(() => {
    const bp = new BrowserSpeechProvider();
    const sp = new ServerSpeechProvider();
    browserProvider.current = bp;
    serverProvider.current = sp;

    const selected: ClientSpeechProvider = bp.isAvailable ? bp : sp;
    activeProviderRef.current = selected;
    setState((s) => ({ ...s, speechMode: selected.name }));

    return () => {
      bp.destroy();
      sp.destroy();
    };
  }, []);

  const switchSpeechMode = useCallback((mode: 'browser' | 'server') => {
    const chosen = mode === 'server' ? serverProvider.current : browserProvider.current;
    if (chosen && chosen.isAvailable) {
      activeProviderRef.current = chosen;
    }
    setState((s) => ({
      ...s,
      speechMode: mode,
      error: null,
    }));
  }, []);

  const runExtraction = useCallback(async (fullTranscript: string, source: VoiceInputSource) => {
    if (!fullTranscript.trim()) {
      setState((s) => ({ ...s, state: 'idle', isExtracting: false, error: 'No speech detected.' }));
      return;
    }

    setState((s) => ({ ...s, state: 'processing', isExtracting: true, inputSource: source }));

    try {
      await ensureCsrf();
      const result = await extractTranscript({
        transcript: fullTranscript,
        desk,
        language,
        patientName,
      }) as {
        data?: Record<string, unknown>;
        confidence?: Record<string, number>;
        provider?: string;
        latencyMs?: number;
        fieldsExtractedCount?: number;
        estimatedTapsSaved?: number;
      };

      const extractedData = result.data || {};
      const confidence = result.confidence || {};
      const hasLowConfidence = Object.values(confidence).some((c) => typeof c === 'number' && c < 0.5);
      const localStats = estimateFieldsTaps(extractedData);
      const fieldsExtractedCount = result.fieldsExtractedCount ?? localStats.fieldsCount;
      const estimatedTapsSaved = result.estimatedTapsSaved ?? localStats.tapsSaved;
      const effectiveProvider = source === 'wispr_flow' ? 'wispr-flow' : (result.provider || null);

      let eventId: string | null = null;
      try {
        const logged = await logVoiceEvent({
          ...(visitId ? { visitId } : {}),
          desk,
          transcript: fullTranscript,
          language,
          extractedJson: extractedData,
          confidenceByField: confidence,
          editedFields: [],
          latencyMs: result.latencyMs,
          provider: effectiveProvider,
          inputSource: source,
          fieldsFilledCount: fieldsExtractedCount,
          estimatedTapsSaved,
        }) as { _id?: string };
        eventId = logged?._id || null;
      } catch {
        // Telemetry failure should never block clinical entry
      }

      setState((s) => ({
        ...s,
        state: hasLowConfidence ? 'needs_review' : 'idle',
        isExtracting: false,
        extractedData,
        confidence,
        editedFields: [],
        provider: effectiveProvider,
        inputSource: source,
        latencyMs: result.latencyMs ?? null,
        fieldsExtractedCount,
        estimatedTapsSaved,
        voiceEventId: eventId,
      }));

      onExtractedRef.current?.(extractedData, confidence, fullTranscript, eventId);
    } catch (err: any) {
      setState((s) => ({
        ...s,
        state: 'error',
        isExtracting: false,
        error: err.message || 'Extraction failed. You can type directly in the form.',
      }));
    }
  }, [desk, language, visitId, patientName]);

  const startWithProvider = useCallback((provider: ClientSpeechProvider, allowFallback: boolean) => {
    activeProviderRef.current = provider;
    transcriptRef.current = '';
    interimRef.current = '';
    const src: VoiceInputSource = provider.name === 'server' ? 'server_stt' : 'browser_stt';
    setState((s) => ({
      ...s,
      state: 'listening',
      speechMode: provider.name,
      inputSource: src,
      transcript: '',
      interimTranscript: '',
      error: null,
    }));

    provider.start({
      language,
      onResult: (result: SpeechResult) => {
        if (result.isFinal) {
          transcriptRef.current += (transcriptRef.current ? ' ' : '') + result.transcript;
          interimRef.current = '';
          setState((s) => ({
            ...s,
            transcript: transcriptRef.current,
            interimTranscript: '',
          }));
        } else {
          interimRef.current = result.transcript;
          setState((s) => ({ ...s, interimTranscript: result.transcript }));
        }
      },
      onError: (error: string, code?: string) => {
        if (
          allowFallback &&
          provider.name === 'browser' &&
          code !== 'NOT_ALLOWED' &&
          code !== 'NO_SPEECH' &&
          serverProvider.current?.isAvailable
        ) {
          startWithProvider(serverProvider.current, false);
          return;
        }
        setState((s) => ({ ...s, error, state: 'error' }));
      },
      onStateChange: (newState: SpeechState) => {
        setState((s) => ({ ...s, state: newState }));
      },
    });
  }, [language]);

  const startListening = useCallback(() => {
    const primary = activeProviderRef.current || browserProvider.current || serverProvider.current;
    if (!primary) return;
    startWithProvider(primary, primary.name === 'browser');
  }, [startWithProvider]);

  const stopListening = useCallback(async () => {
    const active = activeProviderRef.current;
    if (!active) return;

    await active.stop();
    const effective = (transcriptRef.current || interimRef.current).trim();
    transcriptRef.current = effective;
    interimRef.current = '';
    if (effective) {
      setState((s) => ({ ...s, transcript: effective, interimTranscript: '' }));
    }
    const src: VoiceInputSource = active.name === 'server' ? 'server_stt' : 'browser_stt';
    await runExtraction(effective, src);
  }, [runExtraction]);

  const extractFromText = useCallback(async (text: string, source: VoiceInputSource = 'wispr_flow') => {
    const cleaned = text.trim();
    transcriptRef.current = cleaned;
    interimRef.current = '';
    setState((s) => ({ ...s, transcript: cleaned, interimTranscript: '', error: null, inputSource: source }));
    await runExtraction(cleaned, source);
  }, [runExtraction]);

  const markEdited = useCallback((field: string) => {
    setState((s) => ({
      ...s,
      editedFields: s.editedFields.includes(field) ? s.editedFields : [...s.editedFields, field],
    }));
  }, []);

  const clearNeedsReview = useCallback(() => {
    setState((s) => (s.state === 'needs_review' ? { ...s, state: 'idle' } : s));
  }, []);

  const reset = useCallback(() => {
    activeProviderRef.current?.stop();
    transcriptRef.current = '';
    setState((s) => ({
      ...s,
      state: 'idle',
      transcript: '',
      interimTranscript: '',
      extractedData: {},
      confidence: {},
      editedFields: [],
      error: null,
      provider: null,
      latencyMs: null,
      fieldsExtractedCount: 0,
      estimatedTapsSaved: 0,
      isExtracting: false,
      voiceEventId: null,
    }));
  }, []);

  const isAvailable = (browserProvider.current?.isAvailable || serverProvider.current?.isAvailable) ?? false;
  const isBrowserSttAvailable = browserProvider.current?.isAvailable ?? false;
  const isServerSttAvailable = serverProvider.current?.isAvailable ?? false;

  return {
    ...state,
    isAvailable,
    isBrowserSttAvailable,
    isServerSttAvailable,
    switchSpeechMode,
    startListening,
    stopListening,
    extractFromText,
    markEdited,
    clearNeedsReview,
    reset,
  };
}

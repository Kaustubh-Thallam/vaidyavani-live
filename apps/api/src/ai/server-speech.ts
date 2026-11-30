// ══════════════════════════════════════════════
// ServerSpeechProvider — forwards recorded audio
// to Whisper-compatible / OpenAI / Gemini audio STT endpoint
// configured via .env.
// ══════════════════════════════════════════════

import type { Language } from '@vaidyavani/shared';
import { env } from '../config/env.js';
import { createError } from '../middleware/error-handler.js';

const LANGUAGE_NAMES: Record<Language, string> = {
  en: 'English',
  hi: 'Hindi',
  te: 'Telugu',
};

export interface ServerTranscriptionResult {
  transcript: string;
  language: Language;
  provider: string;
  latencyMs: number;
}

/**
 * Transcribe base64 audio using configured Whisper-compatible, OpenAI, or Gemini audio model.
 * Throws 503 STT_UNAVAILABLE when no server STT key/endpoint is configured.
 */
export async function transcribeServerAudio(params: {
  audioBase64: string;
  mimeType: string;
  language: Language;
}): Promise<ServerTranscriptionResult> {
  const { audioBase64, mimeType, language } = params;
  const apiKey = env.LLM_API_KEY;
  const customUrl = env.AI_API_URL;
  const provider = env.LLM_PROVIDER || 'openai';

  if (!apiKey && !customUrl) {
    throw createError(
      503,
      'STT_UNAVAILABLE',
      'Server speech-to-text is not configured. Set LLM_API_KEY or AI_API_URL, or use Chrome/Edge Web Speech API.',
    );
  }

  const start = Date.now();
  const cleanBase64 = audioBase64.replace(/^data:[^;]+;base64,/, '');
  const buffer = Buffer.from(cleanBase64, 'base64');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);

  try {
    const isGemini = provider === 'gemini' || (customUrl && customUrl.includes('generativelanguage.googleapis.com'));

    if (isGemini) {
      const url = customUrl && customUrl.includes('generateContent')
        ? customUrl
        : 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent';
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (apiKey) headers['x-goog-api-key'] = apiKey;

      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `Transcribe this hospital OPD clinical audio accurately in ${LANGUAGE_NAMES[language]} (or transliterated Hindi/Telugu/English). Return ONLY the transcript text, nothing else.`,
                },
                {
                  inlineData: {
                    mimeType: mimeType || 'audio/webm',
                    data: cleanBase64,
                  },
                },
              ],
            },
          ],
          generationConfig: { temperature: 0 },
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        const err = await res.text().catch(() => '');
        throw createError(502, 'STT_FAILED', `Server transcription failed (${res.status}): ${err.slice(0, 150)}`);
      }

      const json = await res.json();
      const transcript = (json.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
      return {
        transcript,
        language,
        provider: 'server-gemini',
        latencyMs: Date.now() - start,
      };
    }

    // Whisper / OpenAI-compatible multipart/form-data endpoint
    const url = customUrl && (customUrl.includes('transcriptions') || !apiKey)
      ? customUrl
      : 'https://api.openai.com/v1/audio/transcriptions';

    const ext = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : mimeType.includes('wav') ? 'wav' : 'webm';
    const form = new FormData();
    form.append('file', new Blob([buffer], { type: mimeType || 'audio/webm' }), `speech.${ext}`);
    form.append('model', env.LLM_MODEL || 'whisper-1');
    form.append('language', language);

    const headers: Record<string, string> = {};
    if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;

    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: form,
      signal: controller.signal,
    });

    if (!res.ok) {
      const err = await res.text().catch(() => '');
      throw createError(502, 'STT_FAILED', `Whisper transcription failed (${res.status}): ${err.slice(0, 150)}`);
    }

    const json = await res.json();
    const transcript = (json.text || json.transcript || '').trim();
    return {
      transcript,
      language,
      provider: 'server-whisper',
      latencyMs: Date.now() - start,
    };
  } finally {
    clearTimeout(timeout);
  }
}


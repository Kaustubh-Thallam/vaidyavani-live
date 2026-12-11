// ══════════════════════════════════════════════
// LlmExtractionProvider — calls an external LLM
// (Gemini / OpenAI-compatible) for extraction.
// Validates with Zod; retries once; falls back to RuleExtractionProvider.
// ══════════════════════════════════════════════

import type { Language, Desk } from '@vaidyavani/shared';
import type { ExtractionResult, ExtractionProvider } from './extraction-provider.js';
import { DESK_EXTRACTION_FIELDS, validateExtractedOutput } from './extraction-provider.js';
import { RuleExtractionProvider } from './rule-extraction.js';
import { redactPII } from './pii-redactor.js';
import { ollamaChatJson } from './ollama-client.js';
import { env } from '../config/env.js';

const LANGUAGE_NAMES: Record<Language, string> = { en: 'English', hi: 'Hindi', te: 'Telugu' };

function buildSystemPrompt(desk: Desk, language: Language): string {
  const fields = DESK_EXTRACTION_FIELDS[desk];
  const fieldDesc = fields.map((f) => `  "${f.field}": ${f.type} // ${f.label}`).join('\n');

  return `You are a medical transcription assistant for a hospital ${desk} desk.
The transcript may be in ${LANGUAGE_NAMES[language]} or a mix of Hindi/Telugu/English.

Extract ONLY what was explicitly said. Never invent values. Return null for anything not stated.

Return a JSON object with exactly these fields:
{
${fieldDesc}
  "confidence": { // 0.0 to 1.0 per field, how confident you are
    ${fields.map((f) => `"${f.field}": number`).join(',\n    ')}
  }
}

Important rules:
- Normalise frequencies: OD (once daily), BD (twice daily), TDS (thrice daily), QID (four times), SOS (as needed)
- "teen din se bukhar" = fever for 3 days (Hindi)
- "tala noppi" = headache (Telugu)
- Return ONLY valid JSON. No explanations.`;
}

function stripJsonFences(text: string): string {
  const trimmed = text.trim();
  const fence = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fence ? fence[1].trim() : trimmed;
}

export class LlmExtractionProvider implements ExtractionProvider {
  readonly name = 'llm';
  private fallback = new RuleExtractionProvider();

  async extract(transcript: string, desk: Desk, language: Language, patientName?: string): Promise<ExtractionResult> {
    const start = Date.now();
    const { redacted } = redactPII(transcript, patientName);
    const systemPrompt = buildSystemPrompt(desk, language);

    if (env.LLM_PROVIDER === 'ollama') {
      try {
        const { text } = await ollamaChatJson({
          systemPrompt,
          userPrompt: `Transcript:\n"${redacted}"`,
          timeoutMs: 4500,
        });
        const parsed = JSON.parse(stripJsonFences(text));
        const validated = validateExtractedOutput(desk, parsed);
        return {
          data: validated.data,
          confidence: validated.confidence,
          provider: 'ollama',
          latencyMs: Date.now() - start,
        };
      } catch {
        const fallbackResult = await this.fallback.extract(transcript, desk, language);
        return { ...fallbackResult, provider: 'rule-fallback', latencyMs: Date.now() - start };
      }
    }

    const apiKey = env.LLM_API_KEY;
    const apiUrl = env.AI_API_URL || (env.LLM_PROVIDER === 'openai'
      ? 'https://api.openai.com/v1/chat/completions'
      : 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent');

    if (!apiKey) {
      // No API key — use rule fallback
      return this.fallback.extract(transcript, desk, language);
    }

    try {
      const result = await this.callLLM(apiKey, apiUrl, desk, systemPrompt, redacted);
      return {
        data: result.data,
        confidence: result.confidence,
        provider: 'llm',
        latencyMs: Date.now() - start,
      };
    } catch (firstErr) {
      // Retry once on invalid JSON, Zod validation failure, or transient network error
      try {
        const result = await this.callLLM(apiKey, apiUrl, desk, systemPrompt, redacted);
        return {
          data: result.data,
          confidence: result.confidence,
          provider: 'llm-retry',
          latencyMs: Date.now() - start,
        };
      } catch {
        console.error('LLM extraction failed after retry, falling back to rules:', firstErr);
        const fallbackResult = await this.fallback.extract(transcript, desk, language);
        return { ...fallbackResult, provider: 'rule-fallback', latencyMs: Date.now() - start };
      }
    }
  }

  private async callLLM(
    apiKey: string,
    apiUrl: string,
    desk: Desk,
    systemPrompt: string,
    transcript: string,
  ): Promise<{ data: Record<string, unknown>; confidence: Record<string, number> }> {
    const isGemini = apiUrl.includes('generativelanguage.googleapis.com') || env.LLM_PROVIDER === 'gemini';

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);

    try {
      let body: unknown;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };

      if (isGemini) {
        headers['x-goog-api-key'] = apiKey;
        body = {
          contents: [{ parts: [{ text: `${systemPrompt}\n\nTranscript:\n"${transcript}"` }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
        };
      } else {
        headers['Authorization'] = `Bearer ${apiKey}`;
        body = {
          model: env.LLM_MODEL || 'gpt-4o-mini',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: transcript },
          ],
          temperature: 0.1,
          response_format: { type: 'json_object' },
        };
      }

      const res = await fetch(apiUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`LLM API error ${res.status}: ${errText.substring(0, 200)}`);
      }

      const json = await res.json();

      let text: string;
      if (isGemini) {
        text = json.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
      } else {
        text = json.choices?.[0]?.message?.content || '{}';
      }

      const parsed = JSON.parse(stripJsonFences(text));
      // Strict Zod validation per desk; throws ZodError if invalid -> triggers retry/fallback
      return validateExtractedOutput(desk, parsed);
    } finally {
      clearTimeout(timeout);
    }
  }
}

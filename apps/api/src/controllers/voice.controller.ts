import type { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { DESKS, LANGUAGES, VoiceEventSchema } from '@vaidyavani/shared';
import { RuleExtractionProvider } from '../ai/rule-extraction.js';
import { LlmExtractionProvider } from '../ai/llm-extraction.js';
import { transcribeServerAudio } from '../ai/server-speech.js';
import { VoiceEvent } from '../models/VoiceEvent.js';
import { env } from '../config/env.js';
import { listOllamaModels } from '../ai/ollama-client.js';

const ruleProvider = new RuleExtractionProvider();
const llmProvider = new LlmExtractionProvider();

const ExtractRequestSchema = z.object({
  transcript: z.string().min(1),
  desk: z.enum(DESKS),
  language: z.enum(LANGUAGES).default('en'),
  patientName: z.string().optional(),
});

const TranscribeRequestSchema = z.object({
  audioBase64: z.string().min(1),
  mimeType: z.string().default('audio/webm'),
  language: z.enum(LANGUAGES).default('en'),
});

const UpdateVoiceEventSchema = z.object({
  editedFields: z.array(z.string()).default([]),
  finalJson: z.record(z.string(), z.unknown()).optional(),
});

export async function extractFromTranscript(req: Request, res: Response, next: NextFunction) {
  try {
    const { transcript, desk, language, patientName } = ExtractRequestSchema.parse(req.body);

    const provider = env.EXTRACTION_PROVIDER === 'llm' ? llmProvider : ruleProvider;

    let result;
    if (provider instanceof LlmExtractionProvider) {
      result = await provider.extract(transcript, desk, language, patientName);
    } else {
      result = await provider.extract(transcript, desk, language);
    }

    res.json({
      data: result.data,
      confidence: result.confidence,
      provider: result.provider,
      latencyMs: result.latencyMs,
      fieldsExtractedCount: Object.keys(result.data).filter((k) => {
        const v = result.data[k];
        return v !== undefined && v !== null && (!Array.isArray(v) || v.length > 0);
      }).length,
      estimatedTapsSaved: computeEstimatedTapsSaved(result.data),
    });
  } catch (err) { next(err); }
}

function computeEstimatedTapsSaved(data: Record<string, unknown>): number {
  let taps = 0;
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined || v === null) continue;
    if (k === 'medications' && Array.isArray(v)) {
      taps += v.length * 4;
    } else if (Array.isArray(v)) {
      taps += Math.max(1, v.length) * 2;
    } else {
      taps += 2;
    }
  }
  return taps;
}

export async function transcribeAudio(req: Request, res: Response, next: NextFunction) {
  try {
    const { audioBase64, mimeType, language } = TranscribeRequestSchema.parse(req.body);
    const result = await transcribeServerAudio({ audioBase64, mimeType, language });
    res.json(result);
  } catch (err) { next(err); }
}

export async function logVoiceEvent(req: Request, res: Response, next: NextFunction) {
  try {
    const data = VoiceEventSchema.omit({ userId: true, hospitalId: true }).parse(req.body);
    const derivedFieldsCount = data.fieldsFilledCount ?? (
      data.extractedJson
        ? Object.keys(data.extractedJson).filter((k) => data.extractedJson![k] !== undefined && data.extractedJson![k] !== null).length
        : 0
    );
    const derivedTaps = data.estimatedTapsSaved ?? (data.extractedJson ? computeEstimatedTapsSaved(data.extractedJson) : derivedFieldsCount * 2);

    const event = await VoiceEvent.create({
      ...data,
      isDemoSeed: false,
      fieldsFilledCount: derivedFieldsCount,
      estimatedTapsSaved: derivedTaps,
      userId: req.user!.userId,
      hospitalId: req.user!.hospitalId,
    });
    res.status(201).json(event);
  } catch (err) { next(err); }
}

export async function updateVoiceEvent(req: Request, res: Response, next: NextFunction) {
  try {
    const { editedFields, finalJson } = UpdateVoiceEventSchema.parse(req.body);
    const event = await VoiceEvent.findOneAndUpdate(
      { _id: req.params.id, hospitalId: req.user!.hospitalId, userId: req.user!.userId },
      { $set: { editedFields, ...(finalJson ? { finalJson } : {}) } },
      { new: true },
    );
    if (!event) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Voice event not found.' } });
      return;
    }
    res.json(event);
  } catch (err) { next(err); }
}

export async function getOllamaModels(req: Request, res: Response, next: NextFunction) {
  try {
    const force = req.query.refresh === '1' || req.query.refresh === 'true';
    const result = await listOllamaModels(force);
    res.json({
      ...result,
      configuredProvider: env.LLM_PROVIDER,
      configuredModel: env.OLLAMA_MODEL || null,
    });
  } catch (err) {
    next(err);
  }
}

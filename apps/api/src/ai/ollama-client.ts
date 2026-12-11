// ══════════════════════════════════════════════
// Resilient Local Ollama HTTP Client
// Cached fast health probe (800ms), AbortController timeouts, JSON & SSE token streaming.
// Never hangs or blocks clinical flows when Ollama is offline or cold.
// ══════════════════════════════════════════════

import { env } from '../config/env.js';

export interface OllamaModelInfo {
  name: string;
  sizeBytes?: number;
  parameterSize?: string;
}

interface ProbeCache {
  checkedAt: number;
  available: boolean;
  models: OllamaModelInfo[];
}

let probeCache: ProbeCache = { checkedAt: 0, available: false, models: [] };
const PROBE_TTL_MS = 30_000;

export function resetOllamaProbeCache(): void {
  probeCache = { checkedAt: 0, available: false, models: [] };
}

export async function listOllamaModels(forceRefresh = false): Promise<{
  available: boolean;
  baseUrl: string;
  models: OllamaModelInfo[];
}> {
  const baseUrl = env.OLLAMA_BASE_URL.replace(/\/$/, '');
  const now = Date.now();
  if (!forceRefresh && now - probeCache.checkedAt < PROBE_TTL_MS) {
    return { available: probeCache.available, baseUrl, models: probeCache.models };
  }

  if (env.NODE_ENV === 'test' && !process.env.FORCE_OLLAMA_TEST) {
    probeCache = { checkedAt: now, available: false, models: [] };
    return { available: false, baseUrl, models: [] };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 800);
  try {
    const res = await fetch(`${baseUrl}/api/tags`, { signal: controller.signal });
    if (!res.ok) {
      probeCache = { checkedAt: now, available: false, models: [] };
      return { available: false, baseUrl, models: [] };
    }
    const json = (await res.json().catch(() => ({}))) as { models?: any[] };
    const models: OllamaModelInfo[] = Array.isArray(json.models)
      ? json.models.map((m) => ({
          name: String(m.name || m.model || ''),
          sizeBytes: typeof m.size === 'number' ? m.size : undefined,
          parameterSize: m.details?.parameter_size ? String(m.details.parameter_size) : undefined,
        })).filter((m) => Boolean(m.name))
      : [];
    probeCache = { checkedAt: now, available: models.length > 0, models };
    return { available: probeCache.available, baseUrl, models };
  } catch {
    probeCache = { checkedAt: now, available: false, models: [] };
    return { available: false, baseUrl, models: [] };
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveOllamaModel(preferredModel?: string): Promise<string | null> {
  const status = await listOllamaModels();
  if (!status.available || status.models.length === 0) return null;
  if (preferredModel && status.models.some((m) => m.name === preferredModel)) {
    return preferredModel;
  }
  if (env.OLLAMA_MODEL && status.models.some((m) => m.name === env.OLLAMA_MODEL)) {
    return env.OLLAMA_MODEL;
  }
  return status.models[0].name;
}

export async function ollamaChatJson(params: {
  systemPrompt: string;
  userPrompt: string;
  model?: string;
  timeoutMs?: number;
  jsonSchema?: Record<string, unknown>;
}): Promise<{ text: string; model: string }> {
  const model = await resolveOllamaModel(params.model);
  if (!model) {
    throw new Error('Ollama is unavailable or has no models installed.');
  }

  const baseUrl = env.OLLAMA_BASE_URL.replace(/\/$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 4500);

  try {
    const res = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: params.systemPrompt },
          { role: 'user', content: params.userPrompt },
        ],
        stream: false,
        format: params.jsonSchema || 'json',
        options: { temperature: 0.1 },
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Ollama returned HTTP ${res.status}`);
    }
    const json = (await res.json()) as { message?: { content?: string } };
    return { text: json.message?.content || '{}', model };
  } finally {
    clearTimeout(timer);
  }
}

export async function ollamaChatStream(params: {
  systemPrompt: string;
  userPrompt: string;
  model?: string;
  timeoutMs?: number;
  onToken: (token: string) => void;
}): Promise<{ fullText: string; model: string }> {
  const model = await resolveOllamaModel(params.model);
  if (!model) {
    throw new Error('Ollama is unavailable or has no models installed.');
  }

  const baseUrl = env.OLLAMA_BASE_URL.replace(/\/$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 8000);

  try {
    const res = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: params.systemPrompt },
          { role: 'user', content: params.userPrompt },
        ],
        stream: true,
        format: 'json',
        options: { temperature: 0.1 },
      }),
      signal: controller.signal,
    });
    if (!res.ok || !res.body) {
      throw new Error(`Ollama stream returned HTTP ${res.status}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';

    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      const value = chunk.value;
      if (!value) continue;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed) as { message?: { content?: string } };
          const token = parsed.message?.content || '';
          if (token) {
            fullText += token;
            params.onToken(token);
          }
        } catch {
          // ignore partial NDJSON line
        }
      }
    }

    return { fullText, model };
  } finally {
    clearTimeout(timer);
  }
}

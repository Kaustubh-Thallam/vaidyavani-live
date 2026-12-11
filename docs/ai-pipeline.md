# VaidyaVani — Voice & AI Pipeline

## Architecture

Every hospital desk shares a unified push-to-talk `VoiceConsole` (`apps/web/src/components/VoiceConsole.tsx`) paired with pluggable speech and extraction adapters.

```
Microphone -> SpeechProvider (Browser Web Speech API | Server Whisper/Gemini STT)
           -> Live Transcript + Waveform + State (idle | listening | processing | needs_review | error)
           -> Voice Command Check (confirm, cancel, undo, next patient, go to <desk>, remove/change/add med)
           -> POST /api/v1/voice/extract
              -> RuleExtractionProvider (default, zero-key, offline EN/HI/TE regex + medical dictionary)
              OR LlmExtractionProvider (PII Redactor -> Gemini/OpenAI JSON -> Zod validate -> 1 retry -> rule fallback)
           -> FieldRow highlight sweep + ConfidenceMeter + LowConfidenceGate (< 0.5) + editedFields telemetry
```

## Speech Providers

1. **`BrowserSpeechProvider`** (`apps/web/src/lib/speech-provider.ts`): Uses the browser Web Speech API (`en-IN`, `hi-IN`, `te-IN`). Works out of the box in Chrome/Edge with zero API keys.
2. **`ServerSpeechProvider`**: Records audio via `MediaRecorder` and posts base64 audio to `POST /api/v1/voice/transcribe`, which forwards to a Whisper/OpenAI `/v1/audio/transcriptions` or Gemini audio endpoint when configured via `.env`. Selected automatically if browser speech is unsupported or fails (other than microphone permission denial).

## Extraction Providers

1. **`RuleExtractionProvider`** (`apps/api/src/ai/rule-extraction.ts`): Deterministic parser supporting English, transliterated Hindi (e.g. `bukhar`, `umar`, `sir dard`, `subah shaam`, `sab de do`, `naqad`), and transliterated Telugu (e.g. `peru`, `vayasu`, `jwaram`, `tala noppi`, `anni ivvu`) across all 6 desks.
2. **`LlmExtractionProvider`** (`apps/api/src/ai/llm-extraction.ts`): Activated when `EXTRACTION_PROVIDER=llm` and `LLM_API_KEY` is provided.
   - Redacts PII first via `redactPII(transcript, patientName)`.
   - Validates output strictly against per-desk Zod schemas (`DESK_EXTRACTION_SCHEMAS`).
   - Retries once on malformed JSON or Zod validation failure, then falls back cleanly to `RuleExtractionProvider` (`provider: "rule-fallback"`).

## Privacy & PII Redaction

Before leaving the API server to any external LLM (`apps/api/src/ai/pii-redactor.ts`):

- Phone numbers (`+91...` and standalone 10-digit numbers) are replaced with `[PHONE]`.
- ABHA IDs (`XX-XXXX-XXXX-XXXX` and 14-digit IDs) are replaced with `[ABHA]`.
- Known patient name (when present) is replaced with `[PATIENT]`.
- Clinical doses and vitals (`500 mg`, `120/80`, `98.6 degrees`, `5 days`, `10 tabs`) are intentionally preserved.

## Local Ollama Clinical Advisor & Voice Agent (V2.1)

- **Auto-Discovered Local Models**: `apps/api/src/ai/ollama-client.ts` probes `OLLAMA_BASE_URL` (default `http://127.0.0.1:11434`) with an 800ms cached check and lists downloaded models via `GET /api/v1/voice/ollama-models`.
- **Doctor AI Clinical Advisor (`/clinical/ai-suggest` & `/clinical/ai-suggest/stream`)**: Streams differential diagnosis hints, lab orders, in-stock/allergy-filtered medication suggestions, and care advice via SSE when Ollama responds within timeout, falling back instantaneously to `buildDeterministicClinicalSuggestion()` (`apps/api/src/ai/clinical-advisor.ts`) whenever Ollama is offline or slow. Licensed physician review + deterministic `422 SAFETY_BLOCK` remain mandatory.
- **Voice Calling Agent (`/booking/public/voice-turn`)**: Extracts Name, Mobile, Age, Symptoms & Verbal Consent in EN / HI / TE, recommends an available specialist (`recommendSpecialist` + `pickBestAvailableDoctor`), and auto-books a QR + Code128B Pass with WhatsApp notification.


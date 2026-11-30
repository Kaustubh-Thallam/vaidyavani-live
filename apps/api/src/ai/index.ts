// ══════════════════════════════════════════════
// AI module barrel
// ══════════════════════════════════════════════
export type { SpeechProvider, SpeechResult, SpeechState, SpeechProviderConfig } from './speech-provider.js';
export type { ExtractionProvider, ExtractionResult } from './extraction-provider.js';
export { DESK_EXTRACTION_FIELDS, DESK_EXTRACTION_SCHEMAS, validateExtractedOutput } from './extraction-provider.js';
export { redactPII } from './pii-redactor.js';
export { RuleExtractionProvider } from './rule-extraction.js';
export { LlmExtractionProvider } from './llm-extraction.js';
export { transcribeServerAudio } from './server-speech.js';

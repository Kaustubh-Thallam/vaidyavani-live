// ══════════════════════════════════════════════
// ExtractionProvider interface + per-desk schemas + Zod validation
// ══════════════════════════════════════════════

import { z } from 'zod';
import type { Language, Desk } from '@vaidyavani/shared';

export interface ExtractionResult {
  data: Record<string, unknown>;
  confidence: Record<string, number>;
  provider: string;
  latencyMs: number;
}

export interface ExtractionProvider {
  readonly name: string;
  extract(transcript: string, desk: Desk, language: Language): Promise<ExtractionResult>;
}

// ── Per-desk extraction schemas (field names + types expected) ──

export const DESK_EXTRACTION_FIELDS: Record<Desk, { field: string; type: string; label: string }[]> = {
  reception: [
    { field: 'name', type: 'string', label: 'Patient name' },
    { field: 'age', type: 'number', label: 'Age' },
    { field: 'sex', type: 'string', label: 'Sex (male/female/other)' },
    { field: 'complaint', type: 'string', label: 'Chief complaint' },
    { field: 'allergies', type: 'string[]', label: 'Allergies' },
    { field: 'preferredLanguage', type: 'string', label: 'Language (en/hi/te)' },
    { field: 'phone', type: 'string', label: 'Phone number' },
  ],
  triage: [
    { field: 'systolic', type: 'number', label: 'Systolic BP (mmHg)' },
    { field: 'diastolic', type: 'number', label: 'Diastolic BP (mmHg)' },
    { field: 'pulse', type: 'number', label: 'Pulse (bpm)' },
    { field: 'weightKg', type: 'number', label: 'Weight (kg)' },
    { field: 'temperatureF', type: 'number', label: 'Temperature (°F)' },
    { field: 'spo2', type: 'number', label: 'SpO2 (%)' },
  ],
  doctor: [
    { field: 'complaint', type: 'string', label: 'Complaint' },
    { field: 'diagnosis', type: 'string', label: 'Diagnosis' },
    { field: 'medications', type: 'object[]', label: 'Medications [{drugCode, name, doseMg, frequency, days}]' },
    { field: 'labOrders', type: 'string[]', label: 'Lab orders' },
    { field: 'followUpDays', type: 'number', label: 'Follow-up days' },
  ],
  lab: [
    { field: 'test', type: 'string', label: 'Test name' },
    { field: 'value', type: 'number', label: 'Result value' },
    { field: 'unit', type: 'string', label: 'Unit' },
  ],
  pharmacy: [
    { field: 'dispensed', type: 'boolean', label: 'Dispense all' },
    { field: 'items', type: 'string[]', label: 'Specific items to dispense' },
  ],
  billing: [
    { field: 'confirmed', type: 'boolean', label: 'Patient confirms bill' },
    { field: 'paymentMethod', type: 'string', label: 'Payment method (cash/upi/card)' },
  ],
};

// ── Per-desk Zod schemas for LLM output validation ──

const confidenceField = z.record(z.string(), z.number().min(0).max(1)).optional();

const nullableNum = (min?: number, max?: number) => {
  let base = z.number();
  if (min !== undefined) base = base.min(min);
  if (max !== undefined) base = base.max(max);
  return base.nullable().optional();
};

const ExtractedMedSchema = z.object({
  drugCode: z.string().nullable().optional(),
  name: z.string().min(1),
  doseMg: z.number().positive().nullable().optional(),
  frequency: z.enum(['OD', 'BD', 'TDS', 'QID', 'SOS']).nullable().optional(),
  days: z.number().int().positive().nullable().optional(),
  instructions: z.string().nullable().optional(),
});

export const DESK_EXTRACTION_SCHEMAS: Record<Desk, z.ZodType<Record<string, unknown>>> = {
  reception: z.object({
    name: z.string().max(200).nullable().optional(),
    age: nullableNum(0, 150),
    sex: z.enum(['male', 'female', 'other']).nullable().optional(),
    complaint: z.string().max(1000).nullable().optional(),
    allergies: z.array(z.string()).nullable().optional(),
    preferredLanguage: z.enum(['en', 'hi', 'te']).nullable().optional(),
    phone: z.string().max(20).nullable().optional(),
    confidence: confidenceField,
  }),
  triage: z.object({
    systolic: nullableNum(40, 300),
    diastolic: nullableNum(20, 200),
    pulse: nullableNum(20, 250),
    weightKg: nullableNum(0.5, 500),
    temperatureF: nullableNum(85, 115),
    spo2: nullableNum(50, 100),
    confidence: confidenceField,
  }),
  doctor: z.object({
    complaint: z.string().max(2000).nullable().optional(),
    diagnosis: z.string().max(2000).nullable().optional(),
    medications: z.array(ExtractedMedSchema).nullable().optional(),
    labOrders: z.array(z.string()).nullable().optional(),
    followUpDays: nullableNum(0, 365),
    confidence: confidenceField,
  }),
  lab: z.object({
    test: z.string().max(100).nullable().optional(),
    value: nullableNum(),
    unit: z.string().max(50).nullable().optional(),
    confidence: confidenceField,
  }),
  pharmacy: z.object({
    dispensed: z.boolean().nullable().optional(),
    items: z.array(z.string()).nullable().optional(),
    confidence: confidenceField,
  }),
  billing: z.object({
    confirmed: z.boolean().nullable().optional(),
    paymentMethod: z.enum(['cash', 'upi', 'card']).nullable().optional(),
    confidence: confidenceField,
  }),
};

/**
 * Validate raw LLM JSON output against the desk's Zod schema.
 * Strips null/undefined fields so partial extractions never clear existing UI inputs.
 */
export function validateExtractedOutput(
  desk: Desk,
  raw: unknown,
): { data: Record<string, unknown>; confidence: Record<string, number> } {
  const schema = DESK_EXTRACTION_SCHEMAS[desk];
  const parsed = schema.parse(raw);

  const rawConf = (parsed.confidence as Record<string, number> | undefined) ?? {};
  const data: Record<string, unknown> = {};
  const confidence: Record<string, number> = {};

  for (const [key, val] of Object.entries(parsed)) {
    if (key === 'confidence' || val === null || val === undefined) continue;
    if (Array.isArray(val) && val.length === 0) continue;
    data[key] = val;
    if (typeof rawConf[key] === 'number') {
      confidence[key] = rawConf[key];
    }
  }

  return { data, confidence };
}

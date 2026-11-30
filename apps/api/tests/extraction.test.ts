// ══════════════════════════════════════════════
// Extraction + PII Redactor Tests
// RuleExtractionProvider: 15+ EN, 15+ HI, 10+ TE
// PII Redactor: phone vs doses/vitals safety
// ══════════════════════════════════════════════
import { describe, it, expect, vi, afterEach } from 'vitest';
import { RuleExtractionProvider } from '../src/ai/rule-extraction.js';
import { LlmExtractionProvider } from '../src/ai/llm-extraction.js';
import { validateExtractedOutput } from '../src/ai/extraction-provider.js';
import { redactPII } from '../src/ai/pii-redactor.js';
import { env } from '../src/config/env.js';

const provider = new RuleExtractionProvider();

// ══════════════════════════════════════════════
// 1. ENGLISH EXTRACTION (15+ cases)
// ══════════════════════════════════════════════
describe('RuleExtractionProvider — English', () => {
  // ── Reception ──
  it('EN-R1: extracts full registration from English', async () => {
    const r = await provider.extract(
      'patient name is Ramesh age 45 male fever for 3 days allergic to penicillin',
      'reception', 'en',
    );
    expect(r.data.name).toBe('Ramesh');
    expect(r.data.age).toBe(45);
    expect(r.data.sex).toBe('male');
    expect(r.data.complaint).toContain('Fever');
    expect(r.data.allergies).toContain('penicillin');
    expect(r.provider).toBe('rule');
  });

  it('EN-R2: extracts complaint and allergies (sulfa)', async () => {
    const r = await provider.extract(
      'name is Priya 30 years female headache cough allergic to sulfa',
      'reception', 'en',
    );
    expect(r.data.name).toBe('Priya');
    expect(r.data.age).toBe(30);
    expect(r.data.sex).toBe('female');
    expect(r.data.complaint).toContain('Headache');
    expect(r.data.allergies).toContain('sulfa');
  });

  it('EN-R3: extracts phone number', async () => {
    const r = await provider.extract(
      'name is Suresh age 55 male phone 9876543210',
      'reception', 'en',
    );
    expect(r.data.name).toBe('Suresh');
    expect(r.data.phone).toBe('9876543210');
  });

  it('EN-R4: handles Wispr Flow formatted dictation without "name is" prefix', async () => {
    const r = await provider.extract(
      'Rahul Sharma, age 42, male, phone 98765-43210, allergic to penicillin, fever for 3 days.',
      'reception', 'en',
    );
    expect(r.data.name).toBe('Rahul Sharma');
    expect(r.data.age).toBe(42);
    expect(r.data.sex).toBe('male');
    expect(r.data.phone).toBe('9876543210');
    expect(r.data.allergies).toContain('penicillin');
    expect(r.data.complaint).toContain('Fever');
  });

  it('EN-R5: handles punctuated colon fields and custom complaint fallback', async () => {
    const r = await provider.extract(
      'Name: Kavitha Reddy. Age: 29. Female. Complaint: ear pain and throat irritation.',
      'reception', 'en',
    );
    expect(r.data.name).toBe('Kavitha Reddy');
    expect(r.data.age).toBe(29);
    expect(r.data.sex).toBe('female');
    expect(r.data.complaint).toBe('ear pain and throat irritation');
  });

  // ── Triage ──
  it('EN-T1: extracts BP from "120/80"', async () => {
    const r = await provider.extract(
      'blood pressure 130/85 pulse 78 weight 68 kg temperature 99.2 spo2 97',
      'triage', 'en',
    );
    expect(r.data.systolic).toBe(130);
    expect(r.data.diastolic).toBe(85);
    expect(r.data.pulse).toBe(78);
    expect(r.data.weightKg).toBe(68);
    expect(r.data.temperatureF).toBe(99.2);
    expect(r.data.spo2).toBe(97);
  });

  it('EN-T2: extracts BP from "120 over 80" format', async () => {
    const r = await provider.extract('BP 140 over 90', 'triage', 'en');
    expect(r.data.systolic).toBe(140);
    expect(r.data.diastolic).toBe(90);
  });

  it('EN-T3: extracts heart rate and oxygen', async () => {
    const r = await provider.extract('heart rate 92 oxygen saturation 95', 'triage', 'en');
    expect(r.data.pulse).toBe(92);
    expect(r.data.spo2).toBe(95);
  });

  // ── Doctor ──
  it('EN-D1: extracts complaint + diagnosis + lab orders', async () => {
    const r = await provider.extract(
      'patient has fever and headache diagnosis is viral fever order CBC and Blood Sugar follow up in 5 days',
      'doctor', 'en',
    );
    expect(r.data.complaint).toContain('Fever');
    expect(r.data.diagnosis).toBe('viral fever');
    expect(r.data.labOrders).toContain('CBC');
    expect(r.data.labOrders).toContain('Blood Sugar');
    expect(r.data.followUpDays).toBe(5);
  });

  it('EN-D2: extracts follow-up in weeks', async () => {
    const r = await provider.extract('come back in 2 weeks', 'doctor', 'en');
    expect(r.data.followUpDays).toBe(14);
  });

  it('EN-D3: extracts lab orders by keyword', async () => {
    const r = await provider.extract('order TSH, Creatinine and Hemoglobin', 'doctor', 'en');
    expect(r.data.labOrders).toContain('TSH');
    expect(r.data.labOrders).toContain('Creatinine');
    expect(r.data.labOrders).toContain('Hemoglobin');
  });

  // ── Lab ──
  it('EN-L1: extracts CBC with value', async () => {
    const r = await provider.extract('CBC result is 7.5', 'lab', 'en');
    expect(r.data.test).toBe('CBC');
    expect(r.data.value).toBe(7.5);
  });

  it('EN-L2: extracts Blood Sugar value', async () => {
    const r = await provider.extract('Blood Sugar 125', 'lab', 'en');
    expect(r.data.test).toBe('Blood Sugar');
    expect(r.data.value).toBe(125);
  });

  // ── Pharmacy ──
  it('EN-P1: extracts dispense all command', async () => {
    const r = await provider.extract('dispense all medications', 'pharmacy', 'en');
    expect(r.data.dispensed).toBe(true);
  });

  // ── Billing ──
  it('EN-B1: extracts cash payment method', async () => {
    const r = await provider.extract('payment by cash', 'billing', 'en');
    expect(r.data.paymentMethod).toBe('cash');
  });

  it('EN-B2: extracts UPI payment via Google Pay', async () => {
    const r = await provider.extract('pay with google pay', 'billing', 'en');
    expect(r.data.paymentMethod).toBe('upi');
  });

  it('EN-B3: extracts card payment', async () => {
    const r = await provider.extract('credit card payment', 'billing', 'en');
    expect(r.data.paymentMethod).toBe('card');
  });
});

// ══════════════════════════════════════════════
// 2. HINDI-ENGLISH EXTRACTION (15+ cases)
// ══════════════════════════════════════════════
describe('RuleExtractionProvider — Hindi-English', () => {
  it('HI-R1: "naam Suresh hai umar 50 saal bukhar teen din se"', async () => {
    const r = await provider.extract(
      'naam Suresh hai umar 50 saal bukhar teen din se',
      'reception', 'hi',
    );
    expect(r.data.name).toContain('Suresh');
    expect(r.data.age).toBe(50);
    expect(r.data.complaint).toContain('Fever');
  });

  it('HI-R2: extracts sex ladki and complaint sir dard', async () => {
    const r = await provider.extract(
      'naam Meena hai age 25 years ladki sir dard aur khansi',
      'reception', 'hi',
    );
    expect(r.data.name).toContain('Meena');
    expect(r.data.sex).toBe('female');
    expect(r.data.complaint).toContain('Headache');
  });

  it('HI-R3: extracts male sex "ladka" and cold "zukaam"', async () => {
    const r = await provider.extract(
      'name is Rahul 20 years ladka zukaam',
      'reception', 'hi',
    );
    expect(r.data.sex).toBe('male');
    expect(r.data.complaint).toContain('Cold');
  });

  it('HI-R4: stomach pain "pet dard" and vomiting "ulti"', async () => {
    const r = await provider.extract(
      'patient naam Ravi hai umar 40 saal male pet dard aur ulti',
      'reception', 'hi',
    );
    expect(r.data.complaint).toContain('Stomach pain');
    expect(r.data.complaint).toContain('Vomiting');
  });

  it('HI-T1: extracts BP Hindi style "120 by 80"', async () => {
    const r = await provider.extract('BP 130 by 85 pulse 76', 'triage', 'hi');
    expect(r.data.systolic).toBe(130);
    expect(r.data.diastolic).toBe(85);
    expect(r.data.pulse).toBe(76);
  });

  it('HI-T2: extracts weight "wajan 65 kg" and temp "bukhar 101"', async () => {
    const r = await provider.extract('wajan 65 kg temperature 101', 'triage', 'hi');
    expect(r.data.weightKg).toBe(65);
    expect(r.data.temperatureF).toBe(101);
  });

  it('HI-T3: extracts SpO2 from Hindi context', async () => {
    const r = await provider.extract('oxygen 94 percent pulse 88', 'triage', 'hi');
    expect(r.data.spo2).toBe(94);
    expect(r.data.pulse).toBe(88);
  });

  it('HI-D1: extracts complaint bukhar and follow-up "wapas aana 7 din"', async () => {
    const r = await provider.extract(
      'patient ko bukhar hai diagnosis is malaria wapas aana 7 din',
      'doctor', 'hi',
    );
    expect(r.data.complaint).toContain('Fever');
    expect(r.data.diagnosis).toBe('malaria');
    expect(r.data.followUpDays).toBe(7);
  });

  it('HI-D2: extracts follow-up "phir aana 2 hafte"', async () => {
    const r = await provider.extract('phir aana 2 hafte mein', 'doctor', 'hi');
    expect(r.data.followUpDays).toBe(14);
  });

  it('HI-P1: "sab de do" triggers dispense all', async () => {
    const r = await provider.extract('sab de do', 'pharmacy', 'hi');
    expect(r.data.dispensed).toBe(true);
  });

  it('HI-B1: "naqad" extracts cash payment', async () => {
    const r = await provider.extract('naqad payment', 'billing', 'hi');
    expect(r.data.paymentMethod).toBe('cash');
  });

  it('HI-B2: "phone pe" extracts UPI payment', async () => {
    const r = await provider.extract('phone pe se payment karo', 'billing', 'hi');
    expect(r.data.paymentMethod).toBe('upi');
  });

  it('HI-R5: extracts allergy "allergic to aspirin" in Hindi context', async () => {
    const r = await provider.extract(
      'naam Anita hai age 35 saal female aspirin se allergy hai bukhar',
      'reception', 'hi',
    );
    expect(r.data.allergies).toContain('aspirin');
    expect(r.data.complaint).toContain('Fever');
  });

  it('HI-B3: "theek hai" triggers confirmed', async () => {
    const r = await provider.extract('theek hai confirm karo', 'billing', 'hi');
    expect(r.data.confirmed).toBe(true);
  });

  it('HI-D3: extracts CBC lab order in Hindi context', async () => {
    const r = await provider.extract('CBC aur Blood Sugar ka test karo', 'doctor', 'hi');
    expect(r.data.labOrders).toContain('CBC');
    expect(r.data.labOrders).toContain('Blood Sugar');
  });
});

// ══════════════════════════════════════════════
// 3. TELUGU-ENGLISH EXTRACTION (10+ cases)
// ══════════════════════════════════════════════
describe('RuleExtractionProvider — Telugu-English', () => {
  it('TE-R1: "peru Lakshmi vayasu 30 jwaram moodu rojulu"', async () => {
    const r = await provider.extract(
      'peru Lakshmi vayasu 30 female jwaram moodu rojulu',
      'reception', 'te',
    );
    expect(r.data.name).toContain('Lakshmi');
    expect(r.data.age).toBe(30);
    expect(r.data.complaint).toContain('Fever');
  });

  it('TE-R2: extracts headache "tala noppi" and cold "jalubu"', async () => {
    const r = await provider.extract(
      'name Raju age 45 male tala noppi jalubu',
      'reception', 'te',
    );
    expect(r.data.complaint).toContain('Headache');
    expect(r.data.complaint).toContain('Cold');
  });

  it('TE-R3: extracts cough "daggu" and weakness "balaveenam"', async () => {
    const r = await provider.extract(
      'peru Sita vayasu 55 female daggu balaveenam',
      'reception', 'te',
    );
    expect(r.data.complaint).toContain('Cough');
    expect(r.data.complaint).toContain('Weakness');
  });

  it('TE-R4: extracts stomach pain "kaddupulo noppi"', async () => {
    const r = await provider.extract(
      'peru Venkat age 40 male kaddupulo noppi',
      'reception', 'te',
    );
    expect(r.data.complaint).toContain('Stomach pain');
  });

  it('TE-T1: extracts vitals in Telugu context', async () => {
    const r = await provider.extract('BP 120/80 pulse 72 weight 70 kg', 'triage', 'te');
    expect(r.data.systolic).toBe(120);
    expect(r.data.diastolic).toBe(80);
    expect(r.data.pulse).toBe(72);
    expect(r.data.weightKg).toBe(70);
  });

  it('TE-D1: extracts dizziness "tala tirugutundi"', async () => {
    const r = await provider.extract(
      'patient ki tala tirugutundi diagnosis is vertigo',
      'doctor', 'te',
    );
    expect(r.data.complaint).toContain('Dizziness');
    expect(r.data.diagnosis).toBe('vertigo');
  });

  it('TE-D2: extracts follow-up in Telugu context', async () => {
    const r = await provider.extract('come back in 7 days follow up', 'doctor', 'te');
    expect(r.data.followUpDays).toBe(7);
  });

  it('TE-P1: "anni ivvu" triggers dispense all', async () => {
    const r = await provider.extract('anni ivvu', 'pharmacy', 'te');
    expect(r.data.dispensed).toBe(true);
  });

  it('TE-L1: extracts Hemoglobin lab test with value', async () => {
    const r = await provider.extract('Hemoglobin value 11.5', 'lab', 'te');
    expect(r.data.test).toBe('Hemoglobin');
    expect(r.data.value).toBe(11.5);
  });

  it('TE-B1: extracts UPI gpay payment', async () => {
    const r = await provider.extract('gpay tho payment cheyyi', 'billing', 'te');
    expect(r.data.paymentMethod).toBe('upi');
  });
});

// ══════════════════════════════════════════════
// 4. GENERAL EXTRACTION EDGE CASES
// ══════════════════════════════════════════════
describe('RuleExtractionProvider — edge cases', () => {
  it('returns empty data for unintelligible input', async () => {
    const r = await provider.extract('xyz abc 123', 'reception', 'en');
    expect(r.data.name).toBeUndefined();
    expect(r.provider).toBe('rule');
    expect(r.latencyMs).toBeDefined();
  });

  it('handles mixed EN+HI naturally', async () => {
    const r = await provider.extract(
      'patient naam Amit hai 35 years male bukhar for 5 days allergic to penicillin',
      'reception', 'en',
    );
    expect(r.data.name).toContain('Amit');
    expect(r.data.age).toBe(35);
    expect(r.data.complaint).toContain('Fever');
    expect(r.data.allergies).toContain('penicillin');
  });

  it('handles unknown desk gracefully', async () => {
    const r = await provider.extract('hello world', 'unknown_desk' as any, 'en');
    expect(r.data).toEqual({});
  });
});

// ══════════════════════════════════════════════
// 5. PII REDACTOR TESTS
// ══════════════════════════════════════════════
describe('redactPII', () => {
  it('redacts +91 phone numbers', () => {
    const { redacted, redactions } = redactPII('call +91 98765 43210 for appointment');
    expect(redacted).toContain('[PHONE]');
    expect(redacted).not.toContain('98765');
    expect(redactions).toHaveLength(1);
  });

  it('redacts 10-digit phone numbers', () => {
    const { redacted } = redactPII('phone 9876543210 registered');
    expect(redacted).toContain('[PHONE]');
    expect(redacted).not.toContain('9876543210');
  });

  it('does NOT redact doses like "500 mg"', () => {
    const { redacted, redactions } = redactPII('prescribe paracetamol 500 mg twice a day');
    expect(redacted).toContain('500 mg');
    expect(redactions).toHaveLength(0);
  });

  it('does NOT redact vitals like "120/80"', () => {
    const { redacted } = redactPII('BP is 120/80 mmHg pulse 72 bpm');
    expect(redacted).toContain('120/80');
    expect(redacted).toContain('72 bpm');
  });

  it('does NOT redact temperature "98.6 degrees"', () => {
    const { redacted } = redactPII('temperature 98.6 degrees weight 70 kg');
    expect(redacted).toContain('98.6 degrees');
    expect(redacted).toContain('70 kg');
  });

  it('redacts ABHA numbers (XX-XXXX-XXXX-XXXX format)', () => {
    const { redacted, redactions } = redactPII('ABHA 12-3456-7890-1234');
    expect(redacted).toContain('[ABHA]');
    expect(redacted).not.toContain('3456');
    expect(redactions.some((r) => r.startsWith('abha:'))).toBe(true);
  });

  it('redacts 14-digit ABHA numbers', () => {
    const { redacted } = redactPII('ABHA number 12345678901234');
    expect(redacted).toContain('[ABHA]');
  });

  it('redacts patient name when provided', () => {
    const { redacted, redactions } = redactPII(
      'Ramesh Kumar is complaining of fever since 3 days',
      'Ramesh Kumar',
    );
    expect(redacted).toContain('[PATIENT]');
    expect(redacted).not.toContain('Ramesh Kumar');
    expect(redactions.some((r) => r.startsWith('name:'))).toBe(true);
  });

  it('is case-insensitive for name redaction', () => {
    const { redacted } = redactPII(
      'ramesh kumar has headache',
      'Ramesh Kumar',
    );
    expect(redacted).toContain('[PATIENT]');
  });

  it('does not redact anything when no PII is present', () => {
    const { redacted, redactions } = redactPII('patient has fever and cough since 3 days');
    expect(redacted).toBe('patient has fever and cough since 3 days');
    expect(redactions).toHaveLength(0);
  });

  it('handles multiple PII types in same transcript', () => {
    const { redacted, redactions } = redactPII(
      'Ramesh Kumar phone +91 98765 43210 ABHA 12-3456-7890-1234 has fever 500 mg paracetamol',
      'Ramesh Kumar',
    );
    expect(redacted).toContain('[PATIENT]');
    expect(redacted).toContain('[PHONE]');
    expect(redacted).toContain('[ABHA]');
    expect(redacted).toContain('500 mg');
    expect(redactions.length).toBeGreaterThanOrEqual(3);
  });

  it('does NOT redact numbers followed by "tabs" or "days"', () => {
    const { redacted, redactions } = redactPII('take 500 mg twice daily for 5 days 10 tabs');
    expect(redacted).toContain('5 days');
    expect(redacted).toContain('10 tabs');
    expect(redactions).toHaveLength(0);
  });
});

// ══════════════════════════════════════════════
// 6. DOCTOR MEDICATIONS + ZOD + LLM RETRY/FALLBACK
// ══════════════════════════════════════════════
describe('Doctor medication extraction', () => {
  it('extracts EN medications with dose, frequency, days', async () => {
    const r = await provider.extract(
      'give paracetamol 500 mg twice a day for 5 days and cetirizine 10 mg once a day for 3 days',
      'doctor', 'en',
    );
    const meds = r.data.medications as any[];
    expect(meds).toHaveLength(2);
    expect(meds[0]).toMatchObject({ drugCode: 'PARA500', doseMg: 500, frequency: 'BD', days: 5 });
    expect(meds[1]).toMatchObject({ drugCode: 'CETIR10', doseMg: 10, frequency: 'OD', days: 3 });
  });

  it('extracts HI/TE medications and normalises frequencies', async () => {
    const r = await provider.extract(
      'amoxicillin 500 mg subah shaam 5 din',
      'doctor', 'hi',
    );
    const meds = r.data.medications as any[];
    expect(meds[0]).toMatchObject({ drugCode: 'AMOX500', doseMg: 500, frequency: 'BD', days: 5 });
  });
});

describe('validateExtractedOutput (Zod)', () => {
  it('strips null/empty values and extracts valid confidence', () => {
    const res = validateExtractedOutput('triage', {
      systolic: 120,
      diastolic: null,
      pulse: 72,
      weightKg: null,
      confidence: { systolic: 0.9, pulse: 0.85 },
    });
    expect(res.data).toEqual({ systolic: 120, pulse: 72 });
    expect(res.confidence).toEqual({ systolic: 0.9, pulse: 0.85 });
  });

  it('rejects out-of-range or wrong-type fields', () => {
    expect(() =>
      validateExtractedOutput('triage', { systolic: 'not-a-number', pulse: 999 }),
    ).toThrow();
  });
});

describe('LlmExtractionProvider (PII + Zod + Retry + Fallback)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    env.LLM_API_KEY = undefined;
  });

  it('falls back to rule provider when no API key is configured', async () => {
    env.LLM_API_KEY = undefined;
    const llm = new LlmExtractionProvider();
    const res = await llm.extract('BP 120/80 pulse 72', 'triage', 'en');
    expect(res.provider).toBe('rule');
    expect(res.data.systolic).toBe(120);
  });

  it('redacts PII before sending to LLM and retries once on invalid JSON before succeeding', async () => {
    env.LLM_API_KEY = 'test-key';
    env.LLM_PROVIDER = 'openai';

    let sentPayload = '';
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          choices: [{ message: { content: JSON.stringify({ followUpDays: 'invalid-string', confidence: {} }) } }],
        }),
      } as Response)
      .mockImplementationOnce(async (_url, init) => {
        sentPayload = String(init?.body || '');
        return {
          ok: true,
          json: async () => ({
            choices: [{ message: { content: JSON.stringify({ complaint: 'Fever', diagnosis: 'Viral', confidence: { complaint: 0.9, diagnosis: 0.8 } }) } }],
          }),
        } as Response;
      });

    const llm = new LlmExtractionProvider();
    const res = await llm.extract('Ramesh phone 9876543210 has fever diagnosis is viral', 'doctor', 'en', 'Ramesh');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sentPayload).toContain('[PATIENT]');
    expect(sentPayload).toContain('[PHONE]');
    expect(sentPayload).not.toContain('9876543210');
    expect(res.provider).toBe('llm-retry');
    expect(res.data.diagnosis).toBe('Viral');
  });

  it('falls back to rule-fallback after retry also fails', async () => {
    env.LLM_API_KEY = 'test-key';
    env.LLM_PROVIDER = 'openai';

    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: false,
      status: 500,
      text: async () => 'upstream failure',
    } as Response);

    const llm = new LlmExtractionProvider();
    const res = await llm.extract('BP 130/85 pulse 80', 'triage', 'en');
    expect(res.provider).toBe('rule-fallback');
    expect(res.data.systolic).toBe(130);
    expect(res.data.pulse).toBe(80);
  });
});



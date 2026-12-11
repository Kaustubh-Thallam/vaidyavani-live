// ══════════════════════════════════════════════
// Doctor AI Clinical Advisor (Decision Support Only)
// Combines instant zero-key deterministic OPD guidelines with optional
// local Ollama streaming/JSON enhancement.
// All medication outputs are grounded to hospital inventory, filtered against
// known allergies, and STILL validated by deterministic 422 SAFETY_BLOCK on save.
// ══════════════════════════════════════════════

import {
  AiClinicalSuggestResponseSchema,
  type AiClinicalSuggestResponse,
} from '@vaidyavani/shared';
import { ollamaChatJson, ollamaChatStream, resolveOllamaModel } from './ollama-client.js';
import { env } from '../config/env.js';

export interface ClinicalAdvisorContext {
  complaint: string;
  ageYears?: number;
  ageMonths?: number;
  sex?: string;
  allergies: string[];
  vitals?: {
    systolic?: number;
    diastolic?: number;
    pulse?: number;
    temperatureF?: number;
    spo2?: number;
    weightKg?: number;
  } | null;
  labResults?: Array<{ test: string; value: number; unit: string; flag: string }>;
  availableDrugs: Array<{
    code: string;
    name: string;
    class?: string;
    dosageForm?: string;
    unit?: string;
    allergyClasses: string[];
    stock: number;
    clinicalStatus?: string;
    maxSingleDoseMg?: number;
    minAgeYears?: number;
  }>;
}

const ADVISOR_DISCLAIMER =
  'Decision support only — AI suggestions are never auto-prescribed. Licensed clinician must verify and pass safety checks.';

function isDrugSafeForAllergies(
  drug: ClinicalAdvisorContext['availableDrugs'][number],
  allergies: string[],
): boolean {
  const norm = allergies.map((a) => a.toLowerCase().trim()).filter(Boolean);
  if (norm.length === 0) return true;
  if (norm.some((a) => drug.name.toLowerCase().includes(a))) return false;
  if (drug.class && norm.includes(drug.class.toLowerCase())) return false;
  if (drug.allergyClasses.some((c) => norm.includes(c.toLowerCase()))) return false;
  return true;
}

function findAvailableDrug(
  ctx: ClinicalAdvisorContext,
  preferredCodes: string[],
  effectiveAge: number | undefined,
  fallbackNameRegex?: RegExp,
) {
  for (const code of preferredCodes) {
    const drug = ctx.availableDrugs.find(
      (d) =>
        d.code === code &&
        d.stock > 0 &&
        d.clinicalStatus !== 'deprecated' &&
        (d.minAgeYears === undefined || effectiveAge === undefined || effectiveAge >= d.minAgeYears) &&
        isDrugSafeForAllergies(d, ctx.allergies),
    );
    if (drug) return drug;
  }
  if (fallbackNameRegex) {
    return ctx.availableDrugs.find(
      (d) =>
        fallbackNameRegex.test(d.name) &&
        d.stock > 0 &&
        d.clinicalStatus !== 'deprecated' &&
        (d.minAgeYears === undefined || effectiveAge === undefined || effectiveAge >= d.minAgeYears) &&
        isDrugSafeForAllergies(d, ctx.allergies),
    );
  }
  return undefined;
}

export function buildDeterministicClinicalSuggestion(ctx: ClinicalAdvisorContext): AiClinicalSuggestResponse {
  const txt = `${ctx.complaint || ''}`.toLowerCase();
  const effectiveAge =
    ctx.ageYears !== undefined
      ? ctx.ageYears + (ctx.ageMonths ? ctx.ageMonths / 12 : 0)
      : ctx.ageMonths !== undefined
        ? ctx.ageMonths / 12
        : undefined;
  const isChild = effectiveAge !== undefined && effectiveAge < 12;

  const differentialHints: AiClinicalSuggestResponse['differentialHints'] = [];
  const suggestedLabOrders = new Set<string>();
  const suggestedMedications: AiClinicalSuggestResponse['suggestedMedications'] = [];
  const clinicalAdvice: string[] = [];

  const feverish =
    /fever|bukhar|jwaram|बुखार|జ్వరం|pyrexia/.test(txt) ||
    (ctx.vitals?.temperatureF !== undefined && ctx.vitals.temperatureF >= 100);
  const respiratory =
    /cough|cold|sore throat|breath|khansi|zukaam|daggu|jalubu|खांसी|जुकाम|దగ్గు|జలుబు/.test(txt) ||
    (ctx.vitals?.spo2 !== undefined && ctx.vitals.spo2 < 95);
  const gastric =
    /stomach|acidity|gas|vomit|diarrh|pet dard|ulti|dast|kaddupulo|vantulu|पेट|కడుపు/.test(txt);
  const bpHigh =
    /hypertension|bp|dizziness|chest|chakkar|rotta|ఛాతీ/.test(txt) ||
    (ctx.vitals?.systolic !== undefined && ctx.vitals.systolic >= 140);
  const bodyPain =
    /pain|headache|sir dard|tala noppi|kamar|joint|सिर|తలనొప్పి/.test(txt);

  if (feverish) {
    differentialHints.push({
      diagnosis: 'Acute Viral Pyrexia / Upper Respiratory Infection',
      confidence: 0.82,
      rationale: 'Fever pattern consistent with acute viral febrile illness; monitor hydration and warning signs.',
    });
    suggestedLabOrders.add('CBC');
    const para = findAvailableDrug(
      ctx,
      isChild ? ['PARA_SYR', 'PARA500'] : ['PARA500', 'PARA_SYR'],
      effectiveAge,
      /paracetamol|acetaminophen/i,
    );
    if (para) {
      suggestedMedications.push({
        drugCode: para.code,
        name: para.name,
        doseMg: para.dosageForm === 'syrup' ? 125 : 500,
        frequency: 'BD',
        days: 3,
        dosageForm: (para.dosageForm as any) || 'tablet',
        quantityPerDose: para.dosageForm === 'syrup' ? 5 : 1,
        unit: (para.unit as any) || 'tablet',
        foodRelation: 'after_food',
        instructions: 'Take after light food if temperature exceeds 100°F',
      });
    }
    clinicalAdvice.push('Maintain oral hydration (ORS / warm fluids) and return if fever persists beyond 48–72 hours.');
  }

  if (respiratory) {
    differentialHints.push({
      diagnosis: ctx.vitals?.spo2 && ctx.vitals.spo2 < 94 ? 'Acute Bronchospasm / Lower Respiratory Tract Evaluation' : 'Allergic Rhinitis / Acute Pharyngitis',
      confidence: 0.78,
      rationale: 'Respiratory symptoms or lowered SpO2 indicate airway evaluation.',
    });
    const cetir = findAvailableDrug(ctx, ['CETIR10'], effectiveAge, /cetirizine/i);
    if (cetir && !isChild) {
      suggestedMedications.push({
        drugCode: cetir.code,
        name: cetir.name,
        doseMg: 10,
        frequency: 'HS',
        days: 5,
        dosageForm: 'tablet',
        quantityPerDose: 1,
        unit: 'tablet',
        foodRelation: 'after_food',
        instructions: 'Bedtime dose for nasal/allergic symptoms',
      });
    }
    if (ctx.vitals?.spo2 && ctx.vitals.spo2 < 94) {
      const inh = findAvailableDrug(ctx, ['SALB_INH'], effectiveAge);
      if (inh) {
        suggestedMedications.push({
          drugCode: inh.code,
          name: inh.name,
          doseMg: 100,
          frequency: 'SOS',
          days: 7,
          dosageForm: 'inhaler',
          quantityPerDose: 2,
          unit: 'puff',
          foodRelation: 'anytime',
          instructions: '2 puffs SOS for wheeze; counsel inhaler technique at counter',
        });
      }
      clinicalAdvice.push('Check SpO2 trend closely and prioritize urgent chest auscultation.');
    }
  }

  if (gastric) {
    differentialHints.push({
      diagnosis: 'Acute Gastritis / Gastroenteritis',
      confidence: 0.79,
      rationale: 'Epigastric discomfort, nausea, or loose stools.',
    });
    const ppi = findAvailableDrug(ctx, ['PANTO40', 'OMEP20'], effectiveAge);
    if (ppi && !isChild) {
      suggestedMedications.push({
        drugCode: ppi.code,
        name: ppi.name,
        doseMg: ppi.code === 'PANTO40' ? 40 : 20,
        frequency: 'OD',
        days: 5,
        dosageForm: (ppi.dosageForm as any) || 'tablet',
        quantityPerDose: 1,
        unit: (ppi.unit as any) || 'tablet',
        foodRelation: 'before_food',
        instructions: 'Take 30 minutes before breakfast',
      });
    }
    clinicalAdvice.push('Avoid spicy/oily meals; hydrate with small frequent sips of ORS.');
  }

  if (bpHigh) {
    differentialHints.push({
      diagnosis: ctx.vitals?.systolic && ctx.vitals.systolic >= 160 ? 'Uncontrolled Hypertension / Cardiac Rule-Out' : 'Elevated Blood Pressure Evaluation',
      confidence: 0.76,
      rationale: 'Elevated BP or chest/dizziness symptoms require repeat BP check and cardiovascular screening.',
    });
    suggestedLabOrders.add('Blood Sugar');
    suggestedLabOrders.add('Creatinine');
    clinicalAdvice.push('Advise low-salt diet, rest BP re-check after 10 minutes, and immediate return for chest pain.');
  }

  if (bodyPain && !feverish) {
    differentialHints.push({
      diagnosis: 'Musculoskeletal Strain / Tension Headache',
      confidence: 0.72,
      rationale: 'Localized pain without systemic hyperpyrexia.',
    });
    const analgesic = findAvailableDrug(ctx, ['PARA500', 'IBU400'], effectiveAge);
    if (analgesic) {
      suggestedMedications.push({
        drugCode: analgesic.code,
        name: analgesic.name,
        doseMg: analgesic.code === 'IBU400' ? 400 : 500,
        frequency: 'BD',
        days: 3,
        dosageForm: 'tablet',
        quantityPerDose: 1,
        unit: 'tablet',
        foodRelation: 'after_food',
        instructions: 'After food for pain relief',
      });
    }
  }

  if (differentialHints.length === 0) {
    differentialHints.push({
      diagnosis: 'Non-Specific OPD Presentation — Clinical Examination Needed',
      confidence: 0.65,
      rationale: 'Gather targeted history and physical examination before finalizing regimen.',
    });
    clinicalAdvice.push('Confirm drug allergies before approving prescription.');
  }

  const vitalsCheck = findAvailableDrug(ctx, ['BCOMP'], effectiveAge);
  if (suggestedMedications.length === 0 && vitalsCheck) {
    suggestedMedications.push({
      drugCode: vitalsCheck.code,
      name: vitalsCheck.name,
      doseMg: 100,
      frequency: 'OD',
      days: 5,
      dosageForm: 'tablet',
      quantityPerDose: 1,
      unit: 'tablet',
      foodRelation: 'after_food',
      instructions: 'Supportive supplement after lunch',
    });
  }

  if (ctx.allergies.length > 0) {
    clinicalAdvice.push(`Allergy precaution active: avoided ${ctx.allergies.join(', ')} in draft suggestions.`);
  }

  return {
    differentialHints: differentialHints.slice(0, 3),
    suggestedLabOrders: Array.from(suggestedLabOrders),
    suggestedMedications: suggestedMedications.slice(0, 3),
    clinicalAdvice,
    provider: 'rule',
    model: 'vaidyavani-clinical-rules-v1',
    disclaimer: ADVISOR_DISCLAIMER,
  };
}

function buildAdvisorPrompt(ctx: ClinicalAdvisorContext): { system: string; user: string } {
  const formularyLines = ctx.availableDrugs
    .filter((d) => d.stock > 0 && d.clinicalStatus !== 'deprecated' && isDrugSafeForAllergies(d, ctx.allergies))
    .slice(0, 20)
    .map((d) => `${d.code}: ${d.name} (${d.dosageForm || 'tablet'}, unit=${d.unit || 'tablet'})`)
    .join('\n');

  const system = `You are a cautious outpatient clinical decision-support assistant for Indian clinics.
Never invent drug codes outside the hospital formulary list provided. Never prescribe drugs conflicting with listed allergies.
Return ONLY valid JSON matching:
{
  "differentialHints": [{ "diagnosis": string, "confidence": number, "rationale": string }],
  "suggestedLabOrders": string[],
  "suggestedMedications": [{ "drugCode": string, "name": string, "doseMg": number, "frequency": "OD"|"BD"|"TDS"|"QID"|"HS"|"SOS", "days": number, "instructions": string, "foodRelation": "before_food"|"after_food"|"with_food"|"empty_stomach"|"anytime" }],
  "clinicalAdvice": string[]
}`;

  const user = `Patient Age: ${ctx.ageYears ?? '?'}y ${ctx.ageMonths ?? 0}m, Sex: ${ctx.sex || 'unknown'}
Allergies (STRICTLY AVOID): ${ctx.allergies.length ? ctx.allergies.join(', ') : 'None'}
Vitals: ${ctx.vitals ? JSON.stringify(ctx.vitals) : 'Not recorded'}
Labs: ${ctx.labResults?.length ? JSON.stringify(ctx.labResults) : 'None'}
Chief Complaint: ${ctx.complaint}

Available Safe Formulary:
${formularyLines}`;

  return { system, user };
}

function sanitizeAndGroundSuggestion(
  rawJsonText: string,
  ctx: ClinicalAdvisorContext,
  provider: 'ollama' | 'gemini' | 'openai',
  model: string,
): AiClinicalSuggestResponse {
  const trimmed = rawJsonText.trim().replace(/^```(?:json)?\s*|\s*```$/gi, '');
  const rawObj = JSON.parse(trimmed);
  const drugByCode = new Map(ctx.availableDrugs.map((d) => [d.code.toUpperCase(), d]));

  if (Array.isArray(rawObj.suggestedMedications)) {
    rawObj.suggestedMedications = rawObj.suggestedMedications
      .map((m: any) => {
        const d = drugByCode.get(String(m?.drugCode || '').toUpperCase());
        if (!d || d.stock <= 0 || d.clinicalStatus === 'deprecated' || !isDrugSafeForAllergies(d, ctx.allergies)) {
          return null;
        }
        return {
          drugCode: d.code,
          name: d.name,
          doseMg: Number(m.doseMg) > 0 ? Number(m.doseMg) : 500,
          frequency: String(m.frequency || 'BD').toUpperCase(),
          days: Math.max(1, Math.min(30, Number(m.days) || 3)),
          instructions: m.instructions ? String(m.instructions).slice(0, 200) : undefined,
          dosageForm: (d.dosageForm as any) || 'tablet',
          quantityPerDose: d.dosageForm === 'syrup' ? 5 : 1,
          unit: (d.unit as any) || 'tablet',
          foodRelation: m.foodRelation || 'after_food',
        };
      })
      .filter(Boolean)
      .slice(0, 4);
  }

  return AiClinicalSuggestResponseSchema.parse({
    ...rawObj,
    provider,
    model,
    disclaimer: ADVISOR_DISCLAIMER,
  });
}

export async function suggestClinicalPlan(
  ctx: ClinicalAdvisorContext,
  opts?: { model?: string; preferOllama?: boolean },
): Promise<AiClinicalSuggestResponse> {
  const deterministic = buildDeterministicClinicalSuggestion(ctx);
  const shouldTryOllama = Boolean(opts?.preferOllama || opts?.model || env.LLM_PROVIDER === 'ollama');

  if (shouldTryOllama) {
    try {
      const { system, user } = buildAdvisorPrompt(ctx);
      const { text, model } = await ollamaChatJson({
        systemPrompt: system,
        userPrompt: user,
        model: opts?.model,
        timeoutMs: 4500,
      });
      return sanitizeAndGroundSuggestion(text, ctx, 'ollama', model);
    } catch {
      return deterministic;
    }
  }

  return deterministic;
}

export async function streamClinicalPlan(
  ctx: ClinicalAdvisorContext,
  opts: { model?: string; preferOllama?: boolean },
  emit: (event: 'token' | 'done', payload: unknown) => void,
): Promise<AiClinicalSuggestResponse> {
  const deterministic = buildDeterministicClinicalSuggestion(ctx);
  const useOllama = opts.preferOllama || opts.model || env.LLM_PROVIDER === 'ollama';

  if (useOllama) {
    const resolvedModel = await resolveOllamaModel(opts.model);
    if (resolvedModel) {
      try {
        const { system, user } = buildAdvisorPrompt(ctx);
        const { fullText, model } = await ollamaChatStream({
          systemPrompt: system,
          userPrompt: user,
          model: resolvedModel,
          timeoutMs: 6500,
          onToken: (tok) => emit('token', { text: tok, provider: 'ollama', model: resolvedModel }),
        });
        const grounded = sanitizeAndGroundSuggestion(fullText, ctx, 'ollama', model);
        emit('done', grounded);
        return grounded;
      } catch {
        // Guaranteed instant deterministic fallback
      }
    }
  }

  // Stream structured clinical insight lines cleanly when offline/deterministic
  const summaryLines = [
    ...deterministic.differentialHints.map((h) => `Dx hint: ${h.diagnosis} (${Math.round(h.confidence * 100)}%)`),
    ...(deterministic.suggestedLabOrders.length ? [`Labs: ${deterministic.suggestedLabOrders.join(', ')}`] : []),
    ...deterministic.suggestedMedications.map((m) => `Rx draft: ${m.name} ${m.frequency} × ${m.days}d`),
    ...deterministic.clinicalAdvice.map((a) => `Advice: ${a}`),
  ];
  for (const line of summaryLines) {
    emit('token', { text: `${line}\n`, provider: 'rule', model: deterministic.model });
  }
  emit('done', deterministic);
  return deterministic;
}

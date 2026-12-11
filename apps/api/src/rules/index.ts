import { computePackQuantity, normalizePriorityLevel, parseFrequencySlots, type DosageForm, type DosageUnit, type PriorityLevel, type SafetyFlag } from '@vaidyavani/shared';

/**
 * Deterministic Safety Rules Engine
 *
 * All safety decisions are made by pure TypeScript functions.
 * AI/voice extraction NEVER makes safety decisions.
 * Returns structured SafetyFlag[] with BLOCK or WARN severity.
 */

// ── Types for rule inputs ──
export interface DrugInfo {
  code: string;
  name: string;
  class?: string;
  dosageForm?: DosageForm;
  unit?: DosageUnit;
  packSize?: number;
  highAlert?: boolean;
  maxSingleDoseMg?: number;
  maxDailyDoseMg?: number;
  maxSingleMgPerKg?: number;
  maxDailyMgPerKg?: number;
  minAgeYears?: number;
  allergyClasses: string[];
  interactions: string[]; // drugCodes
  stock: number;
  reorderLevel: number;
  clinicalStatus?: 'demo_unverified' | 'verified' | 'deprecated';
}

export interface PatientSafetyContext {
  ageYears?: number;
  ageMonths?: number;
  weightKg?: number;
}

export interface MedicationOrder {
  drugCode: string;
  name: string;
  doseMg: number;
  frequency: string; // OD, BD, TDS, QID
  days: number;
  dosageForm?: DosageForm;
  quantityPerDose?: number;
  unit?: DosageUnit;
}

export interface VitalsData {
  systolic?: number;
  diastolic?: number;
  pulse?: number;
  weightKg?: number;
  temperatureF?: number;
  spo2?: number;
}

export interface LabResultData {
  test: string;
  value: number;
  unit: string;
  refLow?: number;
  refHigh?: number;
}

// ── Frequency → doses per day ──
const FREQUENCY_MAP: Record<string, number> = {
  OD: 1, od: 1, 'once daily': 1, QD: 1,
  BD: 2, bd: 2, BID: 2, 'twice daily': 2,
  TDS: 3, tds: 3, TID: 3, 'three times daily': 3,
  QID: 4, qid: 4, 'four times daily': 4,
  Q6H: 4, q6h: 4,
  Q8H: 3, q8h: 3,
  Q4H: 6, q4h: 6,
  STAT: 1, stat: 1,
  SOS: 1, sos: 1, PRN: 1, prn: 1,
};

function getDosesPerDay(frequency: string): number {
  return FREQUENCY_MAP[frequency] ?? 1;
}

// ══════════════════════════════════════════════
// 1. Allergy Check
// ══════════════════════════════════════════════
export function checkAllergy(
  patientAllergies: string[],
  drug: DrugInfo,
): SafetyFlag[] {
  const flags: SafetyFlag[] = [];
  const normalizedAllergies = patientAllergies.map((a) => a.toLowerCase().trim());

  // Direct name match
  if (normalizedAllergies.includes(drug.name.toLowerCase())) {
    flags.push({
      severity: 'BLOCK',
      rule: 'allergy_direct',
      message: `Patient is allergic to ${drug.name}.`,
      details: { drug: drug.code, allergen: drug.name },
    });
  }

  // Class match (e.g., amoxicillin → penicillin class)
  for (const allergyClass of drug.allergyClasses) {
    if (normalizedAllergies.includes(allergyClass.toLowerCase())) {
      flags.push({
        severity: 'BLOCK',
        rule: 'allergy_class',
        message: `Patient is allergic to ${allergyClass} class. ${drug.name} belongs to this class.`,
        details: { drug: drug.code, allergyClass },
      });
    }
  }

  // Drug class match
  if (drug.class && normalizedAllergies.includes(drug.class.toLowerCase())) {
    flags.push({
      severity: 'BLOCK',
      rule: 'allergy_drug_class',
      message: `Patient is allergic to ${drug.class}. ${drug.name} is a ${drug.class}.`,
      details: { drug: drug.code, drugClass: drug.class },
    });
  }

  return flags;
}

// ══════════════════════════════════════════════
// 2. Dose Check
// ══════════════════════════════════════════════
export function checkDose(
  medication: MedicationOrder,
  drug: DrugInfo,
): SafetyFlag[] {
  const flags: SafetyFlag[] = [];

  // Single dose check → BLOCK
  if (drug.maxSingleDoseMg && medication.doseMg > drug.maxSingleDoseMg) {
    flags.push({
      severity: 'BLOCK',
      rule: 'dose_single_max',
      message: `${drug.name}: ${medication.doseMg}mg exceeds maximum single dose of ${drug.maxSingleDoseMg}mg.`,
      details: { drug: drug.code, ordered: medication.doseMg, max: drug.maxSingleDoseMg },
    });
  }

  // Daily dose check → WARN
  if (drug.maxDailyDoseMg) {
    const dosesPerDay = getDosesPerDay(medication.frequency);
    const dailyTotal = medication.doseMg * dosesPerDay;
    if (dailyTotal > drug.maxDailyDoseMg) {
      flags.push({
        severity: 'WARN',
        rule: 'dose_daily_max',
        message: `${drug.name}: daily total ${dailyTotal}mg (${medication.doseMg}mg × ${dosesPerDay}) exceeds maximum daily dose of ${drug.maxDailyDoseMg}mg.`,
        details: { drug: drug.code, dailyTotal, max: drug.maxDailyDoseMg, dosesPerDay },
      });
    }
  }

  return flags;
}

// ══════════════════════════════════════════════
// 3. Drug Interactions
// ══════════════════════════════════════════════
export function checkInteractions(
  medications: MedicationOrder[],
  drugMap: Map<string, DrugInfo>,
): SafetyFlag[] {
  const flags: SafetyFlag[] = [];
  const checkedPairs = new Set<string>();

  for (const med of medications) {
    const drug = drugMap.get(med.drugCode);
    if (!drug) continue;

    for (const interactingCode of drug.interactions) {
      const pairKey = [med.drugCode, interactingCode].sort().join(':');
      if (checkedPairs.has(pairKey)) continue;

      if (medications.some((m) => m.drugCode === interactingCode)) {
        const otherDrug = drugMap.get(interactingCode);
        flags.push({
          severity: 'WARN',
          rule: 'drug_interaction',
          message: `Potential interaction between ${drug.name} and ${otherDrug?.name || interactingCode}.`,
          details: { drugs: [med.drugCode, interactingCode] },
        });
        checkedPairs.add(pairKey);
      }
    }
  }

  return flags;
}

// ══════════════════════════════════════════════
// 4. Vitals Priority
// ══════════════════════════════════════════════
export type Priority = 'ROUTINE' | 'URGENT' | 'CRITICAL';

export function computePriority(vitals: VitalsData): Priority {
  // CRITICAL thresholds
  if (vitals.systolic !== undefined && (vitals.systolic >= 180 || vitals.systolic < 90)) return 'CRITICAL';
  if (vitals.pulse !== undefined && (vitals.pulse > 120 || vitals.pulse < 40)) return 'CRITICAL';
  if (vitals.temperatureF !== undefined && vitals.temperatureF >= 103) return 'CRITICAL';
  if (vitals.spo2 !== undefined && vitals.spo2 < 90) return 'CRITICAL';

  // URGENT thresholds
  if (vitals.systolic !== undefined && vitals.systolic >= 140) return 'URGENT';
  if (vitals.diastolic !== undefined && vitals.diastolic >= 90) return 'URGENT';
  if (vitals.temperatureF !== undefined && vitals.temperatureF >= 100.4) return 'URGENT';
  if (vitals.pulse !== undefined && vitals.pulse > 100) return 'URGENT';
  if (vitals.spo2 !== undefined && vitals.spo2 < 94) return 'URGENT';

  return 'ROUTINE';
}

export function computePriorityLevel(vitals: VitalsData): PriorityLevel {
  return normalizePriorityLevel(computePriority(vitals));
}

// ══════════════════════════════════════════════
// 5. Lab Flags
// ══════════════════════════════════════════════
export function computeLabFlag(result: LabResultData): 'normal' | 'low' | 'high' | 'critical' {
  if (result.refLow === undefined && result.refHigh === undefined) return 'normal';

  if (result.refLow !== undefined && result.value < result.refLow) {
    // Critical if more than 50% below low
    if (result.value < result.refLow * 0.5) return 'critical';
    return 'low';
  }

  if (result.refHigh !== undefined && result.value > result.refHigh) {
    // Critical if more than 50% above high
    if (result.value > result.refHigh * 1.5) return 'critical';
    return 'high';
  }

  return 'normal';
}

// ══════════════════════════════════════════════
// 6. Number Plausibility (voice confusion guard)
// ══════════════════════════════════════════════
export function checkPlausibility(vitals: VitalsData): SafetyFlag[] {
  const flags: SafetyFlag[] = [];

  if (vitals.weightKg !== undefined && (vitals.weightKg > 300 || vitals.weightKg < 1)) {
    flags.push({
      severity: 'WARN',
      rule: 'implausible_weight',
      message: `Weight ${vitals.weightKg} kg seems implausible. Please verify.`,
      details: { field: 'weightKg', value: vitals.weightKg },
    });
  }

  if (vitals.temperatureF !== undefined && (vitals.temperatureF > 110 || vitals.temperatureF < 90)) {
    flags.push({
      severity: 'WARN',
      rule: 'implausible_temperature',
      message: `Temperature ${vitals.temperatureF}°F seems implausible. Please verify.`,
      details: { field: 'temperatureF', value: vitals.temperatureF },
    });
  }

  if (vitals.systolic !== undefined && vitals.systolic > 250) {
    flags.push({
      severity: 'WARN',
      rule: 'implausible_systolic',
      message: `Systolic ${vitals.systolic} mmHg seems implausible. Please verify.`,
      details: { field: 'systolic', value: vitals.systolic },
    });
  }

  if (vitals.spo2 !== undefined && vitals.spo2 > 100) {
    flags.push({
      severity: 'WARN',
      rule: 'implausible_spo2',
      message: `SpO2 ${vitals.spo2}% is impossible (max 100%). Please verify.`,
      details: { field: 'spo2', value: vitals.spo2 },
    });
  }

  return flags;
}

// ══════════════════════════════════════════════
// 7. Stock Check (Pack-Size & Fractional Dose Aware)
// ══════════════════════════════════════════════
export function checkStock(
  medication: MedicationOrder,
  drug: DrugInfo,
): SafetyFlag[] {
  const flags: SafetyFlag[] = [];
  const parsed = parseFrequencySlots(medication.frequency);
  const { packsRequired } = computePackQuantity({
    quantityPerDose: medication.quantityPerDose ?? 1,
    dosesPerDay: parsed.dosesPerDay,
    days: medication.days,
    packSize: drug.packSize ?? 1,
    alternateDay: parsed.alternateDay,
  });

  if (drug.stock < packsRequired) {
    flags.push({
      severity: 'BLOCK',
      rule: 'stock_insufficient',
      message: `${drug.name}: requires ${packsRequired} units but only ${drug.stock} in stock.`,
      details: { drug: drug.code, required: packsRequired, available: drug.stock },
    });
  } else if (drug.stock - packsRequired < drug.reorderLevel) {
    flags.push({
      severity: 'WARN',
      rule: 'stock_reorder',
      message: `${drug.name}: stock will drop to ${drug.stock - packsRequired} after dispensing (reorder level: ${drug.reorderLevel}).`,
      details: { drug: drug.code, remaining: drug.stock - packsRequired, reorderLevel: drug.reorderLevel },
    });
  }

  return flags;
}

// ══════════════════════════════════════════════
// 7b. Cross-Visit 7-Day Active Duplicate Therapy Guard
// ══════════════════════════════════════════════
export function checkDuplicateTherapy(
  medications: MedicationOrder[],
  recentDispensedDrugs: Array<{ drugCode: string; name: string; drugClass?: string; dispensedAt: Date | string }>,
  drugMap: Map<string, DrugInfo>,
): SafetyFlag[] {
  const flags: SafetyFlag[] = [];
  if (recentDispensedDrugs.length === 0) return flags;

  const seenRules = new Set<string>();
  for (const med of medications) {
    const drug = drugMap.get(med.drugCode);
    const sameDrug = recentDispensedDrugs.find((r) => r.drugCode === med.drugCode);
    if (sameDrug && !seenRules.has(`dup:${med.drugCode}`)) {
      seenRules.add(`dup:${med.drugCode}`);
      flags.push({
        severity: 'WARN',
        rule: 'duplicate_therapy_7d',
        message: `Possible duplicate therapy: ${med.name} was already dispensed within the last 7 days.`,
        details: { drug: med.drugCode, recentDispensedAt: sameDrug.dispensedAt },
      });
      continue;
    }

    if (drug?.class && !['vitamin', 'supplement'].includes(drug.class.toLowerCase())) {
      const sameClass = recentDispensedDrugs.find(
        (r) => r.drugCode !== med.drugCode && r.drugClass && r.drugClass.toLowerCase() === drug.class!.toLowerCase(),
      );
      if (sameClass && !seenRules.has(`dupcls:${med.drugCode}`)) {
        seenRules.add(`dupcls:${med.drugCode}`);
        flags.push({
          severity: 'WARN',
          rule: 'duplicate_therapy_7d',
          message: `Overlapping therapeutic class (${drug.class}): ${med.name} prescribed within 7 days of ${sameClass.name}.`,
          details: { drug: med.drugCode, overlapDrug: sameClass.drugCode, drugClass: drug.class },
        });
      }
    }
  }

  return flags;
}

// ══════════════════════════════════════════════
// 8. Duplicate Patient Check
// ══════════════════════════════════════════════
export interface PatientCheckInput {
  name: string;
  phone?: string;
  age: number;
}

export function checkDuplicate(
  newPatient: PatientCheckInput,
  existingPatients: PatientCheckInput[],
): SafetyFlag[] {
  const flags: SafetyFlag[] = [];

  for (const existing of existingPatients) {
    const nameMatch = existing.name.toLowerCase().trim() === newPatient.name.toLowerCase().trim();
    const phoneMatch = newPatient.phone && existing.phone && existing.phone === newPatient.phone;
    const ageMatch = existing.age === newPatient.age;

    if (nameMatch && (phoneMatch || ageMatch)) {
      flags.push({
        severity: 'WARN',
        rule: 'duplicate_patient',
        message: `Possible duplicate: "${existing.name}" with ${phoneMatch ? 'same phone' : 'same age'} already exists.`,
        details: { existingName: existing.name, matchedOn: phoneMatch ? 'phone' : 'age' },
      });
    }
  }

  return flags;
}

// ══════════════════════════════════════════════
// 9. Clinical Formulary Governance Status
// ══════════════════════════════════════════════
export function checkFormularyStatus(drug: DrugInfo): SafetyFlag[] {
  if (drug.clinicalStatus === 'deprecated') {
    return [{
      severity: 'BLOCK',
      rule: 'deprecated_drug',
      message: `${drug.name} is deprecated in the hospital formulary and requires override justification or substitution.`,
      details: { drug: drug.code, clinicalStatus: drug.clinicalStatus },
    }];
  }
  if (drug.clinicalStatus === 'demo_unverified') {
    return [{
      severity: 'WARN',
      rule: 'unverified_demo_formulary',
      message: `${drug.name} uses unverified demo formulary rules — verify dosing clinically before approval.`,
      details: { drug: drug.code, clinicalStatus: drug.clinicalStatus },
    }];
  }
  return [];
}

// ══════════════════════════════════════════════
// 2b. Pediatric Age & Weight (mg/kg) Dose Check
// ══════════════════════════════════════════════
export function checkPediatricDose(
  patientContext: PatientSafetyContext | undefined,
  medication: MedicationOrder,
  drug: DrugInfo,
): SafetyFlag[] {
  if (!patientContext) return [];
  const flags: SafetyFlag[] = [];
  const { ageYears, ageMonths, weightKg } = patientContext;
  const effectiveAgeYears =
    ageYears !== undefined
      ? ageYears + (typeof ageMonths === 'number' && ageMonths > 0 ? ageMonths / 12 : 0)
      : typeof ageMonths === 'number'
        ? ageMonths / 12
        : undefined;
  const ageLabel =
    ageYears === 0 && typeof ageMonths === 'number' && ageMonths > 0
      ? `${ageMonths}m`
      : ageYears !== undefined && typeof ageMonths === 'number' && ageMonths > 0 && ageYears < 5
        ? `${ageYears}y ${ageMonths}m`
        : `${ageYears ?? '?'}y`;

  if (drug.minAgeYears !== undefined && effectiveAgeYears !== undefined && effectiveAgeYears < drug.minAgeYears) {
    flags.push({
      severity: 'BLOCK',
      rule: 'pediatric_min_age',
      message: `${drug.name} is contraindicated under ${drug.minAgeYears} years (patient age: ${ageLabel}).`,
      details: { drug: drug.code, ageYears, ageMonths, effectiveAgeYears, minAgeYears: drug.minAgeYears },
    });
  }

  const isPediatric = (effectiveAgeYears !== undefined && effectiveAgeYears < 12) || (weightKg !== undefined && weightKg < 35);
  if (!isPediatric) return flags;

  const hasMgPerKgRule = drug.maxSingleMgPerKg !== undefined || drug.maxDailyMgPerKg !== undefined;
  if (!hasMgPerKgRule) return flags;

  if (weightKg === undefined || weightKg <= 0) {
    flags.push({
      severity: 'WARN',
      rule: 'pediatric_weight_missing',
      message: `Pediatric patient (${ageLabel}) prescribed ${drug.name} without recorded weight (kg) for mg/kg dose check.`,
      details: { drug: drug.code, ageYears, ageMonths },
    });
    return flags;
  }

  if (drug.maxSingleMgPerKg !== undefined) {
    const maxSingle = Math.round(drug.maxSingleMgPerKg * weightKg * 10) / 10;
    if (medication.doseMg > maxSingle) {
      flags.push({
        severity: 'BLOCK',
        rule: 'pediatric_mg_per_kg_single',
        message: `${drug.name}: ${medication.doseMg}mg exceeds pediatric single dose limit of ${maxSingle}mg (${drug.maxSingleMgPerKg}mg/kg × ${weightKg}kg).`,
        details: { drug: drug.code, ordered: medication.doseMg, maxSingle, weightKg, maxSingleMgPerKg: drug.maxSingleMgPerKg },
      });
    }
  }

  if (drug.maxDailyMgPerKg !== undefined) {
    const dosesPerDay = getDosesPerDay(medication.frequency);
    const dailyTotal = medication.doseMg * dosesPerDay;
    const maxDaily = Math.round(drug.maxDailyMgPerKg * weightKg * 10) / 10;
    if (dailyTotal > maxDaily) {
      flags.push({
        severity: 'WARN',
        rule: 'pediatric_mg_per_kg_daily',
        message: `${drug.name}: daily dose ${dailyTotal}mg exceeds pediatric limit of ${maxDaily}mg (${drug.maxDailyMgPerKg}mg/kg/day × ${weightKg}kg).`,
        details: { drug: drug.code, dailyTotal, maxDaily, weightKg, maxDailyMgPerKg: drug.maxDailyMgPerKg },
      });
    }
  }

  return flags;
}

// ══════════════════════════════════════════════
// Master: Run all prescription safety checks
// ══════════════════════════════════════════════
export function runPrescriptionSafetyChecks(
  patientAllergies: string[],
  medications: MedicationOrder[],
  drugMap: Map<string, DrugInfo>,
  patientContext?: PatientSafetyContext,
): SafetyFlag[] {
  const flags: SafetyFlag[] = [];

  for (const med of medications) {
    const drug = drugMap.get(med.drugCode);
    if (!drug) continue;

    flags.push(...checkFormularyStatus(drug));
    flags.push(...checkAllergy(patientAllergies, drug));
    flags.push(...checkDose(med, drug));
    flags.push(...checkPediatricDose(patientContext, med, drug));
    flags.push(...checkStock(med, drug));
  }

  flags.push(...checkInteractions(medications, drugMap));

  return flags;
}

export function hasBlockingFlags(flags: SafetyFlag[]): boolean {
  return flags.some((f) => f.severity === 'BLOCK');
}


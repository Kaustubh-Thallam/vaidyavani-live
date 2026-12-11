import type { KitLevel, ReadingHelpLevel } from './constants/index.js';

export const DEFAULT_HIGH_ALERT_CLASSES = [
  'insulin',
  'anticoagulant',
  'antiepileptic',
  'digoxin',
  'opioid',
  'sulfonylurea',
  'benzodiazepine',
] as const;

export interface MedicationRiskDrugRef {
  code?: string;
  name?: string;
  class?: string;
  highAlert?: boolean;
}

export interface ComputeMedicationRiskInput {
  ageYears?: number | null;
  ageMonths?: number | null;
  readingHelp?: ReadingHelpLevel | null;
  livesAlone?: boolean;
  hasCaregiver?: boolean;
  visionOrHearing?: boolean;
  mobilityOrSensory?: boolean;
  medicationsCount: number;
  drugs?: MedicationRiskDrugRef[];
  highAlertClasses?: string[];
}

export interface MedicationRiskResult {
  score: number;
  kitLevel: KitLevel;
  reasons: string[];
  requiresTeachBack: boolean;
  includesSlotBags: boolean;
  includesVoiceReminders: boolean;
  includesCaregiverLoop: boolean;
}

export function computeMedicationRisk(input: ComputeMedicationRiskInput): MedicationRiskResult {
  let score = 0;
  const reasons: string[] = [];

  const ageY = typeof input.ageYears === 'number' && Number.isFinite(input.ageYears) ? input.ageYears : undefined;
  const ageM = typeof input.ageMonths === 'number' && Number.isFinite(input.ageMonths) ? input.ageMonths : undefined;

  if (ageY !== undefined && ageY >= 65) {
    score += 2;
    reasons.push('Senior patient (>=65y)');
  }
  if ((ageY !== undefined && ageY < 5) || (ageY === 0 && ageM !== undefined && ageM > 0)) {
    score += 2;
    reasons.push('Infant / child under 5y');
  }

  if (input.medicationsCount >= 4) {
    score += 2;
    reasons.push('Polypharmacy (>=4 medicines)');
  }

  const highAlertSet = new Set((input.highAlertClasses || DEFAULT_HIGH_ALERT_CLASSES).map((c) => c.toLowerCase()));
  const matchedHighAlert = (input.drugs || []).some((d) => {
    if (d.highAlert) return true;
    const cls = (d.class || '').toLowerCase();
    const nm = (d.name || '').toLowerCase();
    return Array.from(highAlertSet).some((h) => cls.includes(h) || nm.includes(h));
  });
  if (matchedHighAlert) {
    score += 3;
    reasons.push('High-alert medicine');
  }

  if (input.readingHelp === 'yes') {
    score += 3;
    reasons.push('Needs reading & schedule help');
  } else if (input.readingHelp === 'some') {
    score += 1;
    reasons.push('Moderate reading support');
  }

  if (input.livesAlone || input.hasCaregiver === false) {
    score += 2;
    reasons.push('Lives alone / no caregiver recorded');
  }

  if (input.visionOrHearing || input.mobilityOrSensory) {
    score += 2;
    reasons.push('Vision, hearing or mobility assistance');
  }

  const kitLevel: KitLevel = score >= 6 ? 'C' : score >= 3 ? 'B' : 'A';
  return {
    score,
    kitLevel,
    reasons,
    requiresTeachBack: kitLevel === 'C',
    includesSlotBags: kitLevel === 'B' || kitLevel === 'C',
    includesVoiceReminders: kitLevel === 'B' || kitLevel === 'C',
    includesCaregiverLoop: kitLevel === 'C',
  };
}

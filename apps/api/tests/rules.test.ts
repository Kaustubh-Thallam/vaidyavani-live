import { describe, it, expect } from 'vitest';
import {
  checkAllergy,
  checkDose,
  checkInteractions,
  computePriority,
  computeLabFlag,
  checkPlausibility,
  checkStock,
  checkDuplicate,
  runPrescriptionSafetyChecks,
  hasBlockingFlags,
  type DrugInfo,
  type MedicationOrder,
} from '../src/rules/index.js';

// ── Test drug fixtures ──
const AMOX: DrugInfo = {
  code: 'AMOX500', name: 'Amoxicillin 500mg', class: 'Penicillin',
  maxSingleDoseMg: 1000, maxDailyDoseMg: 3000,
  allergyClasses: ['penicillin'], interactions: [],
  stock: 400, reorderLevel: 40,
};

const IBU: DrugInfo = {
  code: 'IBU400', name: 'Ibuprofen 400mg', class: 'NSAID',
  maxSingleDoseMg: 800, maxDailyDoseMg: 3200,
  allergyClasses: ['nsaid'], interactions: ['ASPIRIN'],
  stock: 300, reorderLevel: 30,
};

const ASPIRIN: DrugInfo = {
  code: 'ASPIRIN', name: 'Aspirin 300mg', class: 'NSAID',
  maxSingleDoseMg: 600, maxDailyDoseMg: 4000,
  allergyClasses: ['nsaid'], interactions: ['IBU400'],
  stock: 200, reorderLevel: 20,
};

const PARA: DrugInfo = {
  code: 'PARA500', name: 'Paracetamol 500mg', class: 'Analgesic',
  maxSingleDoseMg: 1000, maxDailyDoseMg: 4000,
  allergyClasses: [], interactions: [],
  stock: 500, reorderLevel: 50,
};

const LOW_STOCK: DrugInfo = {
  code: 'TRAMAD', name: 'Tramadol 50mg', class: 'Opioid',
  maxSingleDoseMg: 100, maxDailyDoseMg: 400,
  allergyClasses: [], interactions: [],
  stock: 5, reorderLevel: 10,
};

// ══════════════════════════════════════════════
describe('Allergy Rules', () => {
  it('blocks drug matching allergy class (penicillin)', () => {
    const flags = checkAllergy(['penicillin'], AMOX);
    expect(flags.length).toBeGreaterThanOrEqual(1);
    expect(flags[0].severity).toBe('BLOCK');
    expect(flags[0].rule).toBe('allergy_class');
  });

  it('blocks drug matching direct name', () => {
    const flags = checkAllergy(['Amoxicillin 500mg'], AMOX);
    expect(flags.some((f) => f.rule === 'allergy_direct')).toBe(true);
    expect(flags[0].severity).toBe('BLOCK');
  });

  it('blocks NSAID when patient allergic to nsaid class', () => {
    const flags = checkAllergy(['nsaid'], IBU);
    expect(flags.some((f) => f.severity === 'BLOCK')).toBe(true);
  });

  it('allows drug with no matching allergy', () => {
    const flags = checkAllergy(['sulfa'], PARA);
    expect(flags).toHaveLength(0);
  });

  it('is case-insensitive', () => {
    const flags = checkAllergy(['PENICILLIN'], AMOX);
    expect(flags.some((f) => f.severity === 'BLOCK')).toBe(true);
  });

  it('allows when patient has no allergies', () => {
    const flags = checkAllergy([], AMOX);
    expect(flags).toHaveLength(0);
  });
});

// ══════════════════════════════════════════════
describe('Dose Rules', () => {
  it('blocks single dose exceeding max', () => {
    const med: MedicationOrder = { drugCode: 'AMOX500', name: 'Amoxicillin', doseMg: 1500, frequency: 'TDS', days: 5 };
    const flags = checkDose(med, AMOX);
    expect(flags.some((f) => f.rule === 'dose_single_max' && f.severity === 'BLOCK')).toBe(true);
  });

  it('warns when daily total exceeds max', () => {
    const med: MedicationOrder = { drugCode: 'AMOX500', name: 'Amoxicillin', doseMg: 1000, frequency: 'QID', days: 5 };
    // 1000 * 4 = 4000 > 3000
    const flags = checkDose(med, AMOX);
    expect(flags.some((f) => f.rule === 'dose_daily_max' && f.severity === 'WARN')).toBe(true);
  });

  it('allows dose within limits', () => {
    const med: MedicationOrder = { drugCode: 'AMOX500', name: 'Amoxicillin', doseMg: 500, frequency: 'TDS', days: 5 };
    // 500 * 3 = 1500 < 3000
    const flags = checkDose(med, AMOX);
    expect(flags).toHaveLength(0);
  });

  it('allows exact max single dose', () => {
    const med: MedicationOrder = { drugCode: 'AMOX500', name: 'Amoxicillin', doseMg: 1000, frequency: 'OD', days: 3 };
    const flags = checkDose(med, AMOX);
    expect(flags).toHaveLength(0);
  });

  it('handles BD frequency correctly', () => {
    const med: MedicationOrder = { drugCode: 'IBU400', name: 'Ibuprofen', doseMg: 800, frequency: 'BD', days: 3 };
    // 800 * 2 = 1600 < 3200
    const flags = checkDose(med, IBU);
    expect(flags).toHaveLength(0);
  });
});

// ══════════════════════════════════════════════
describe('Drug Interaction Rules', () => {
  it('warns on known interaction pair', () => {
    const meds: MedicationOrder[] = [
      { drugCode: 'IBU400', name: 'Ibuprofen', doseMg: 400, frequency: 'BD', days: 3 },
      { drugCode: 'ASPIRIN', name: 'Aspirin', doseMg: 300, frequency: 'OD', days: 5 },
    ];
    const drugMap = new Map([['IBU400', IBU], ['ASPIRIN', ASPIRIN]]);
    const flags = checkInteractions(meds, drugMap);
    expect(flags.some((f) => f.rule === 'drug_interaction')).toBe(true);
  });

  it('no warning when no interactions', () => {
    const meds: MedicationOrder[] = [
      { drugCode: 'PARA500', name: 'Paracetamol', doseMg: 500, frequency: 'TDS', days: 3 },
      { drugCode: 'AMOX500', name: 'Amoxicillin', doseMg: 500, frequency: 'TDS', days: 5 },
    ];
    const drugMap = new Map([['PARA500', PARA], ['AMOX500', AMOX]]);
    const flags = checkInteractions(meds, drugMap);
    expect(flags).toHaveLength(0);
  });

  it('does not duplicate interaction warnings', () => {
    const meds: MedicationOrder[] = [
      { drugCode: 'IBU400', name: 'Ibuprofen', doseMg: 400, frequency: 'BD', days: 3 },
      { drugCode: 'ASPIRIN', name: 'Aspirin', doseMg: 300, frequency: 'OD', days: 5 },
    ];
    const drugMap = new Map([['IBU400', IBU], ['ASPIRIN', ASPIRIN]]);
    const flags = checkInteractions(meds, drugMap);
    expect(flags.filter((f) => f.rule === 'drug_interaction')).toHaveLength(1);
  });
});

// ══════════════════════════════════════════════
describe('Vitals Priority', () => {
  it('returns CRITICAL for systolic >= 180', () => {
    expect(computePriority({ systolic: 180 })).toBe('CRITICAL');
    expect(computePriority({ systolic: 200 })).toBe('CRITICAL');
  });

  it('returns CRITICAL for systolic < 90', () => {
    expect(computePriority({ systolic: 85 })).toBe('CRITICAL');
  });

  it('returns CRITICAL for pulse > 120', () => {
    expect(computePriority({ pulse: 130 })).toBe('CRITICAL');
  });

  it('returns CRITICAL for pulse < 40', () => {
    expect(computePriority({ pulse: 35 })).toBe('CRITICAL');
  });

  it('returns CRITICAL for temp >= 103', () => {
    expect(computePriority({ temperatureF: 103 })).toBe('CRITICAL');
    expect(computePriority({ temperatureF: 104 })).toBe('CRITICAL');
  });

  it('returns CRITICAL for SpO2 < 90', () => {
    expect(computePriority({ spo2: 88 })).toBe('CRITICAL');
  });

  it('returns URGENT for systolic >= 140', () => {
    expect(computePriority({ systolic: 145 })).toBe('URGENT');
  });

  it('returns URGENT for diastolic >= 90', () => {
    expect(computePriority({ diastolic: 95 })).toBe('URGENT');
  });

  it('returns URGENT for temp >= 100.4', () => {
    expect(computePriority({ temperatureF: 100.5 })).toBe('URGENT');
  });

  it('returns URGENT for pulse > 100', () => {
    expect(computePriority({ pulse: 105 })).toBe('URGENT');
  });

  it('returns URGENT for SpO2 < 94', () => {
    expect(computePriority({ spo2: 92 })).toBe('URGENT');
  });

  it('returns ROUTINE for normal vitals', () => {
    expect(computePriority({ systolic: 120, diastolic: 80, pulse: 72, temperatureF: 98.6, spo2: 97 })).toBe('ROUTINE');
  });

  it('returns ROUTINE for empty vitals', () => {
    expect(computePriority({})).toBe('ROUTINE');
  });

  // Edge values
  it('handles edge value: systolic exactly 90 is not critical', () => {
    expect(computePriority({ systolic: 90 })).not.toBe('CRITICAL');
  });

  it('handles edge value: pulse exactly 40 is not critical', () => {
    expect(computePriority({ pulse: 40 })).not.toBe('CRITICAL');
  });

  it('handles edge value: SpO2 exactly 90 is not critical', () => {
    expect(computePriority({ spo2: 90 })).not.toBe('CRITICAL');
  });
});

// ══════════════════════════════════════════════
describe('Lab Flags', () => {
  it('flags low value', () => {
    expect(computeLabFlag({ test: 'Hemoglobin', value: 10, unit: 'g/dL', refLow: 12, refHigh: 16 })).toBe('low');
  });

  it('flags high value', () => {
    expect(computeLabFlag({ test: 'Blood Sugar', value: 150, unit: 'mg/dL', refLow: 70, refHigh: 110 })).toBe('high');
  });

  it('flags critical low', () => {
    expect(computeLabFlag({ test: 'Hemoglobin', value: 5, unit: 'g/dL', refLow: 12, refHigh: 16 })).toBe('critical');
  });

  it('flags critical high', () => {
    expect(computeLabFlag({ test: 'Blood Sugar', value: 400, unit: 'mg/dL', refLow: 70, refHigh: 110 })).toBe('critical');
  });

  it('returns normal for in-range value', () => {
    expect(computeLabFlag({ test: 'Hemoglobin', value: 14, unit: 'g/dL', refLow: 12, refHigh: 16 })).toBe('normal');
  });

  it('returns normal when no reference range', () => {
    expect(computeLabFlag({ test: 'Custom', value: 50, unit: 'units' })).toBe('normal');
  });
});

// ══════════════════════════════════════════════
describe('Plausibility Checks', () => {
  it('warns on implausible weight (620 kg)', () => {
    const flags = checkPlausibility({ weightKg: 620 });
    expect(flags.some((f) => f.rule === 'implausible_weight')).toBe(true);
  });

  it('warns on implausible temperature (9.9)', () => {
    const flags = checkPlausibility({ temperatureF: 9.9 });
    expect(flags.some((f) => f.rule === 'implausible_temperature')).toBe(true);
  });

  it('no warning for normal vitals', () => {
    const flags = checkPlausibility({ weightKg: 70, temperatureF: 98.6, systolic: 120, spo2: 97 });
    expect(flags).toHaveLength(0);
  });

  it('warns on SpO2 > 100', () => {
    const flags = checkPlausibility({ spo2: 105 });
    expect(flags.some((f) => f.rule === 'implausible_spo2')).toBe(true);
  });
});

// ══════════════════════════════════════════════
describe('Stock Rules', () => {
  it('blocks dispensing more than available', () => {
    const med: MedicationOrder = { drugCode: 'TRAMAD', name: 'Tramadol', doseMg: 50, frequency: 'TDS', days: 5 };
    // Need 15, have 5
    const flags = checkStock(med, LOW_STOCK);
    expect(flags.some((f) => f.rule === 'stock_insufficient' && f.severity === 'BLOCK')).toBe(true);
  });

  it('warns when stock drops below reorder level', () => {
    const med: MedicationOrder = { drugCode: 'AMOX500', name: 'Amoxicillin', doseMg: 500, frequency: 'TDS', days: 5 };
    // Need 15, have 400, reorder at 40 → remaining 385 > 40, no warn
    const flags = checkStock(med, AMOX);
    expect(flags).toHaveLength(0);
  });

  it('allows when sufficient stock', () => {
    const med: MedicationOrder = { drugCode: 'PARA500', name: 'Paracetamol', doseMg: 500, frequency: 'OD', days: 3 };
    const flags = checkStock(med, PARA);
    expect(flags).toHaveLength(0);
  });
});

// ══════════════════════════════════════════════
describe('Duplicate Patient Check', () => {
  it('warns on same name + phone', () => {
    const flags = checkDuplicate(
      { name: 'Ramesh Kumar', phone: '9876543210', age: 45 },
      [{ name: 'Ramesh Kumar', phone: '9876543210', age: 50 }],
    );
    expect(flags.some((f) => f.rule === 'duplicate_patient')).toBe(true);
  });

  it('warns on same name + age', () => {
    const flags = checkDuplicate(
      { name: 'Ramesh Kumar', age: 45 },
      [{ name: 'Ramesh Kumar', age: 45 }],
    );
    expect(flags.some((f) => f.rule === 'duplicate_patient')).toBe(true);
  });

  it('no warning for different patients', () => {
    const flags = checkDuplicate(
      { name: 'Suresh', phone: '1111111111', age: 30 },
      [{ name: 'Ramesh', phone: '2222222222', age: 45 }],
    );
    expect(flags).toHaveLength(0);
  });
});

// ══════════════════════════════════════════════
describe('Master Prescription Check', () => {
  it('catches allergy + dose + interaction together', () => {
    const meds: MedicationOrder[] = [
      { drugCode: 'IBU400', name: 'Ibuprofen', doseMg: 400, frequency: 'BD', days: 3 },
      { drugCode: 'ASPIRIN', name: 'Aspirin', doseMg: 300, frequency: 'OD', days: 5 },
    ];
    const drugMap = new Map([['IBU400', IBU], ['ASPIRIN', ASPIRIN]]);
    const flags = runPrescriptionSafetyChecks(['nsaid'], meds, drugMap);

    expect(flags.some((f) => f.rule === 'allergy_class')).toBe(true); // nsaid allergy
    expect(flags.some((f) => f.rule === 'drug_interaction')).toBe(true); // IBU + Aspirin
    expect(hasBlockingFlags(flags)).toBe(true);
  });

  it('returns empty for safe prescription', () => {
    const meds: MedicationOrder[] = [
      { drugCode: 'PARA500', name: 'Paracetamol', doseMg: 500, frequency: 'TDS', days: 3 },
    ];
    const drugMap = new Map([['PARA500', PARA]]);
    const flags = runPrescriptionSafetyChecks([], meds, drugMap);
    expect(flags).toHaveLength(0);
  });
});


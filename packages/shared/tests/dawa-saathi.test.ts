import { describe, it, expect } from 'vitest';
import {
  buildDoseSchedule,
  computeMedicationRisk,
  computePackQuantity,
  formatQuantityLabel,
  parseFrequencySlots,
} from '../src/index.js';

describe('Dawa Saathi Shared Engines', () => {
  it('parses frequencies (OD/BD/TDS/QID/HS/SOS/1-0-1/alternate-day) & computes fractional/syrup pack quantities', () => {
    expect(parseFrequencySlots('1-0-1').slots).toEqual(['morning', 'night']);
    expect(parseFrequencySlots('HS').slots).toEqual(['night']);
    expect(parseFrequencySlots('SOS').slots).toEqual(['sos']);
    expect(parseFrequencySlots('alternate-day', 'Every alternate day morning')).toEqual({
      slots: ['morning'],
      dosesPerDay: 1,
      alternateDay: true,
    });

    // Fractional 0.5 tablet BD for 5 days = 5 tablets total
    expect(computePackQuantity({ quantityPerDose: 0.5, dosesPerDay: 2, days: 5, packSize: 1 })).toEqual({
      totalUnits: 5,
      packsRequired: 5,
    });

    // Syrup 5ml TDS for 5 days = 75ml -> requires 2 bottles of 60ml
    expect(computePackQuantity({ quantityPerDose: 5, dosesPerDay: 3, days: 5, packSize: 60 })).toEqual({
      totalUnits: 75,
      packsRequired: 2,
    });

    expect(formatQuantityLabel(0.5, 'tablet', 'en')).toBe('0.5 tablets');
    expect(formatQuantityLabel(5, 'ml', 'hi')).toBe('5 मि.ली.');
  });

  it('handles dispense time near midnight, meal guidance templates, SOS separation, out-of-scope flags & honest fit', () => {
    // 23:30 IST (18:00 UTC) -> first dose rolls to tomorrow morning cleanly
    const lateNight = new Date('2026-12-08T18:00:00.000Z');
    const schedule = buildDoseSchedule(
      [
        {
          drugCode: 'PARA500',
          name: 'Paracetamol 500mg',
          doseMg: 500,
          frequency: 'OD',
          days: 5,
          dosageForm: 'tablet',
          quantityPerDose: 1,
          instructions: 'Take after food',
        },
        {
          drugCode: 'ONDANS4',
          name: 'Ondansetron 4mg',
          doseMg: 4,
          frequency: 'SOS',
          days: 3,
          minimumGapHours: 8,
        },
        {
          drugCode: 'SALB_INH',
          name: 'Salbutamol Inhaler',
          doseMg: 100,
          frequency: 'BD',
          days: 10,
          dosageForm: 'inhaler',
          unit: 'puff',
          quantityPerDose: 2,
        },
      ],
      { timezone: 'Asia/Kolkata', language: 'en' },
      lateNight,
    );

    expect(schedule.firstDoseTiming.en).toBe('First dose tomorrow morning');
    expect(schedule.slots.morning.length).toBeGreaterThanOrEqual(1);
    expect(schedule.slots.sos).toHaveLength(1);
    expect(schedule.slots.sos[0].dailyMaxText).toContain('Max 3 doses in 24h');
    expect(schedule.outOfScopeItems).toHaveLength(1);
    expect(schedule.outOfScopeItems[0].reason).toContain('Needs pharmacist counselling in person');
    expect(schedule.slots.morning[0].mealGuidanceNote.en).toContain('biscuit');
    expect(schedule.honestFit.recommendedFormat).toBe('slot_bags');

    // Chronic 30-day course switches honest fit away from default slot bags
    const chronic = buildDoseSchedule(
      [{ drugCode: 'AMLO5', name: 'Amlodipine 5mg', doseMg: 5, frequency: 'OD', days: 30 }],
      { timezone: 'Asia/Kolkata' },
      new Date('2026-12-08T04:00:00.000Z'), // 09:30 IST -> morning
    );
    expect(chronic.firstDoseTiming.en).toBe('First dose this morning');
    expect(chronic.honestFit.useSlotBagsByDefault).toBe(false);
    expect(chronic.honestFit.recommendedFormat).toBe('strip_stickers_and_weekly_organizer');
  });

  it('stratifies patients accurately into Kit A, Kit B, and Kit C via computeMedicationRisk', () => {
    const kitA = computeMedicationRisk({
      ageYears: 32,
      readingHelp: 'no',
      medicationsCount: 2,
      hasCaregiver: true,
      drugs: [{ code: 'PARA500', name: 'Paracetamol 500mg', class: 'Analgesic' }],
    });
    expect(kitA.kitLevel).toBe('A');
    expect(kitA.requiresTeachBack).toBe(false);

    const kitB = computeMedicationRisk({
      ageYears: 68, // +2
      readingHelp: 'some', // +1
      medicationsCount: 2,
      hasCaregiver: true,
    });
    expect(kitB.kitLevel).toBe('B');
    expect(kitB.includesSlotBags).toBe(true);
    expect(kitB.requiresTeachBack).toBe(false);

    const kitC = computeMedicationRisk({
      ageYears: 74, // +2
      readingHelp: 'yes', // +3
      livesAlone: true, // +2
      medicationsCount: 5, // +2
      drugs: [{ code: 'GLIM1', name: 'Glimepiride 1mg', class: 'Sulfonylurea', highAlert: true }], // +3
    });
    expect(kitC.score).toBe(12);
    expect(kitC.kitLevel).toBe('C');
    expect(kitC.requiresTeachBack).toBe(true);
    expect(kitC.includesCaregiverLoop).toBe(true);
  });
});

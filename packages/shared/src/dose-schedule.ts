import {
  DEFAULT_HOSPITAL_TIMEZONE,
  type BagSlot,
  type DosageForm,
  type DosageUnit,
  type FoodRelation,
  type Language,
  type PillColour,
  type PillShape,
} from './constants/index.js';

export interface SchedulableMedicationInput {
  drugCode: string;
  name: string;
  doseMg: number;
  frequency: string;
  days: number;
  instructions?: string;
  dosageForm?: DosageForm;
  strengthLabel?: string;
  quantityPerDose?: number;
  unit?: DosageUnit;
  packSize?: number;
  foodRelation?: FoodRelation;
  minimumGapHours?: number;
  appearance?: { shape: PillShape; colour: PillColour };
  clinicalStatus?: 'demo_unverified' | 'verified' | 'deprecated';
}

export interface PatientSchedulePrefs {
  language?: Language;
  timezone?: string;
  hospitalSlotMapping?: Partial<Record<'OD' | 'BD' | 'TDS' | 'QID' | 'HS', BagSlot[]>>;
}

export interface ScheduledSlotDose {
  drugCode: string;
  name: string;
  slot: BagSlot;
  dosageForm: DosageForm;
  strengthLabel: string;
  quantityPerDose: number;
  unit: DosageUnit;
  quantityDisplay: string;
  days: number;
  daysLeft: number;
  foodRelation: FoodRelation;
  mealGuidanceNote: Record<Language, string>;
  minimumGapHours?: number;
  dailyMaxText?: string;
  alternateDay?: boolean;
  needsPharmacistCounselling: boolean;
  counsellingReason?: string;
  appearance?: { shape: PillShape; colour: PillColour };
  clinicalStatus?: 'demo_unverified' | 'verified' | 'deprecated';
  startAtIso: string;
  endAtIso: string;
  firstDoseText: Record<Language, string>;
}

export interface DoseScheduleResult {
  slots: Record<BagSlot, ScheduledSlotDose[]>;
  items: Array<{
    drugCode: string;
    name: string;
    dosageForm: DosageForm;
    unit: DosageUnit;
    quantityPerDose: number;
    dosesPerDay: number;
    days: number;
    totalUnitsNeeded: number;
    packsRequired: number;
    foodRelation: FoodRelation;
    needsPharmacistCounselling: boolean;
    counsellingReason?: string;
    activeSlots: BagSlot[];
  }>;
  outOfScopeItems: Array<{ drugCode: string; name: string; reason: string }>;
  firstDoseTiming: Record<Language, string>;
  missedDoseAdvice: Record<Language, string>;
  redFlagWarnings: Record<Language, string[]>;
  honestFit: {
    useSlotBagsByDefault: boolean;
    recommendedFormat: 'slot_bags' | 'strip_stickers_and_weekly_organizer';
    reason: string;
  };
}

// Clinician-reviewed static multilingual templates (zero free LLM output at runtime)
export const MEAL_GUIDANCE_TEMPLATES: Record<FoodRelation, Record<Language, string>> = {
  before_food: {
    en: 'Take 20–30 minutes before eating a meal.',
    hi: 'खाना खाने से 20–30 मिनट पहले लें।',
    te: 'భోజనానికి 20–30 నిమిషాల ముందు వేసుకోండి.',
  },
  empty_stomach: {
    en: 'Take on an empty stomach with plain water 30 minutes before breakfast.',
    hi: 'सुबह खाली पेट सादे पानी के साथ नाश्ते से 30 मिनट पहले लें।',
    te: 'ఖాళీ కడుపుతో అల్పాహారానికి 30 నిమిషాల ముందు నీటితో వేసుకోండి.',
  },
  after_food: {
    en: 'Take after a meal. If you have not eaten a full meal, eat a small snack or 2 biscuits first — do not skip doses silently.',
    hi: 'भोजन के बाद लें। यदि पूरा खाना नहीं खाया है, तो पहले हल्का नाश्ता या 2 बिस्कुट खाएं — बिना पूछे खुराक न छोड़ें।',
    te: 'భోజనం తర్వాత వేసుకోండి. పూర్తి భోజనం చేయకపోతే ముందుగా కొంచెం అల్పాహారం లేదా 2 బిస్కెట్లు తిని వేసుకోండి — మందు మానకండి.',
  },
  with_food: {
    en: 'Take with a meal or light snack/biscuit to protect your stomach.',
    hi: 'पेट की सुरक्षा के लिए भोजन या हल्के नाश्ते/बिस्कुट के साथ लें।',
    te: 'కడుపు రక్షణ కోసం భోజనం లేదా తేలికపాటి అల్పాహారంతో పాటు వేసుకోండి.',
  },
  anytime: {
    en: 'Can be taken with or without food at the scheduled time.',
    hi: 'निर्धारित समय पर खाने के साथ या बिना ले सकते हैं।',
    te: 'సమయానికి భోజనంతో లేదా లేకుండా వేసుకోవచ్చు.',
  },
};

export const MISSED_DOSE_TEMPLATES: Record<Language, string> = {
  en: 'If you miss a dose, take it when you remember unless your next dose is due soon. Never take a double dose to catch up.',
  hi: 'यदि कोई खुराक छूट जाए, तो याद आने पर तुरंत लें जब तक अगली खुराक का समय न हो। कभी भी दोहरी खुराक एक साथ न लें।',
  te: 'ఒక మోతాదు మరచిపోతే గుర్తుకు వచ్చిన వెంటనే వేసుకోండి, కానీ తదుపరి సమయం దగ్గరైతే వదిలేయండి. ఎప్పుడూ డబుల్ డోస్ వేసుకోకండి.',
};

export const RED_FLAG_WARNING_TEMPLATES: Record<Language, string[]> = {
  en: [
    'Go to the hospital emergency desk immediately if you develop trouble breathing, swelling of lips/face, severe skin rash, or fainting.',
    'Return if fever stays high after 48–72 hours or symptoms get worse despite medicine.',
  ],
  hi: [
    'यदि सांस लेने में तकलीफ, होंठ या चेहरे पर सूजन, तेज खुजली/चकत्ते, या चक्कर आएं तो तुरंत अस्पताल आएं।',
    'यदि 48–72 घंटों में बुखार न उतरे या लक्षण बढ़ें, तो डॉक्टर को दिखाएं।',
  ],
  te: [
    'శ్వాస తీసుకోవడంలో ఇబ్బంది, పెదవులు/ముఖం వాపు, చర్మంపై దద్దుర్లు, లేదా కళ్ళు తిరగడం వస్తే వెంటనే ఆసుపత్రికి రండి.',
    '48–72 గంటల్లో జ్వరం తగ్గకపోయినా లేదా లక్షణాలు ఎక్కువైనా తిరిగి పరీక్ష చేయించుకోండి.',
  ],
};

export function inferFoodRelation(explicit?: FoodRelation, instructions?: string): FoodRelation {
  if (explicit) return explicit;
  const txt = (instructions || '').toLowerCase();
  if (/empty\s*stomach/.test(txt)) return 'empty_stomach';
  if (/before\s*(food|meal|breakfast|lunch|dinner)|\bac\b/.test(txt)) return 'before_food';
  if (/with\s*(food|meal|milk|snack)/.test(txt)) return 'with_food';
  if (/after\s*(food|meal|breakfast|lunch|dinner)|\bpc\b/.test(txt)) return 'after_food';
  return 'after_food';
}

export function parseFrequencySlots(
  frequency: string,
  instructions?: string,
  customMap?: PatientSchedulePrefs['hospitalSlotMapping'],
): { slots: BagSlot[]; dosesPerDay: number; alternateDay: boolean } {
  const f = (frequency || '').trim().toUpperCase();
  const inst = (instructions || '').toLowerCase();
  const alternateDay = f === 'Q48H' || f === 'ALT' || /alternate\s*day/.test(inst);

  if (f === 'SOS' || f === 'PRN' || f === 'STAT') {
    return { slots: ['sos'], dosesPerDay: 1, alternateDay: false };
  }
  if (f === '1-0-1' || f === 'BD' || f === 'BID' || f === 'Q12H') {
    const slots = customMap?.BD || ['morning', 'night'];
    return { slots, dosesPerDay: 2, alternateDay };
  }
  if (f === '1-1-1' || f === 'TDS' || f === 'TID' || f === 'Q8H') {
    const slots = customMap?.TDS || ['morning', 'afternoon', 'night'];
    return { slots, dosesPerDay: 3, alternateDay };
  }
  if (f === '1-1-1-1' || f === 'QID' || f === 'Q6H') {
    const slots = customMap?.QID || ['morning', 'afternoon', 'night'];
    return { slots, dosesPerDay: 4, alternateDay };
  }
  if (f === 'HS' || f === '0-0-1' || /bedtime|night\s*only/.test(inst)) {
    const slots = customMap?.HS || ['night'];
    return { slots, dosesPerDay: 1, alternateDay };
  }
  if (f === '0-1-0') {
    return { slots: ['afternoon'], dosesPerDay: 1, alternateDay };
  }
  if (f === '1-0-0' || f === 'OD' || f === 'QD') {
    const slots = customMap?.OD || ['morning'];
    return { slots, dosesPerDay: 1, alternateDay };
  }

  // Handle numeric M-A-N pattern like "1-1-0"
  const manMatch = f.match(/^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/);
  if (manMatch) {
    const slots: BagSlot[] = [];
    if (Number(manMatch[1]) > 0) slots.push('morning');
    if (Number(manMatch[2]) > 0) slots.push('afternoon');
    if (Number(manMatch[3]) > 0) slots.push('night');
    const count = slots.length || 1;
    return { slots: slots.length ? slots : ['morning'], dosesPerDay: count, alternateDay };
  }

  return { slots: ['morning'], dosesPerDay: 1, alternateDay };
}

export function computePackQuantity(params: {
  quantityPerDose: number;
  dosesPerDay: number;
  days: number;
  packSize?: number;
  alternateDay?: boolean;
}): { totalUnits: number; packsRequired: number } {
  const effectiveDays = params.alternateDay ? Math.ceil(params.days / 2) : params.days;
  const totalUnits = Math.max(
    1,
    Math.round(params.quantityPerDose * params.dosesPerDay * Math.max(1, effectiveDays) * 10) / 10,
  );
  const packSize = params.packSize && params.packSize > 0 ? params.packSize : 1;
  const packsRequired = Math.max(1, Math.ceil(totalUnits / packSize));
  return { totalUnits, packsRequired };
}

export function formatQuantityLabel(qty: number, unit: DosageUnit, lang: Language = 'en'): string {
  const qStr = Number.isInteger(qty) ? String(qty) : qty.toFixed(1).replace(/\.0$/, '');
  const labels: Record<DosageUnit, Record<Language, string>> = {
    tablet: { en: qty === 1 ? 'tablet' : 'tablets', hi: 'गोली', te: 'మాత్ర' },
    capsule: { en: qty === 1 ? 'capsule' : 'capsules', hi: 'कैप्सूल', te: 'క్యాప్సూల్' },
    ml: { en: 'ml', hi: 'मि.ली.', te: 'మి.లీ.' },
    drop: { en: qty === 1 ? 'drop' : 'drops', hi: 'बूंद', te: 'చుక్క' },
    puff: { en: qty === 1 ? 'puff' : 'puffs', hi: 'पफ', te: 'పఫ్' },
    unit: { en: qty === 1 ? 'unit' : 'units', hi: 'यूनिट', te: 'యూనిట్' },
    application: { en: 'application', hi: 'लगाने की मात्रा', te: 'రాయడం' },
  };
  return `${qStr} ${labels[unit]?.[lang] || unit}`;
}

function getHourInTimezone(date: Date, timeZone: string): number {
  try {
    const h = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone || DEFAULT_HOSPITAL_TIMEZONE,
      hour: '2-digit',
      hour12: false,
    }).format(date);
    const num = Number(h);
    return Number.isFinite(num) ? num % 24 : date.getHours();
  } catch {
    return date.getHours();
  }
}

function computeFirstDoseFromDispense(
  activeSlots: BagSlot[],
  dispenseDate: Date,
  timeZone: string,
): { startAt: Date; text: Record<Language, string> } {
  if (activeSlots.includes('sos') && activeSlots.length === 1) {
    return {
      startAt: dispenseDate,
      text: {
        en: 'Only if needed',
        hi: 'केवल जरूरत पड़ने पर',
        te: 'అవసరమైనప్పుడు మాత్రమే',
      },
    };
  }

  const hr = getHourInTimezone(dispenseDate, timeZone);
  if (hr < 11 && activeSlots.includes('morning')) {
    return {
      startAt: dispenseDate,
      text: { en: 'First dose this morning', hi: 'पहली खुराक आज सुबह', te: 'మొదటి మోతాదు ఈ రోజు ఉదయం' },
    };
  }
  if (hr < 16 && activeSlots.includes('afternoon')) {
    return {
      startAt: dispenseDate,
      text: { en: 'First dose this afternoon', hi: 'पहली खुराक आज दोपहर', te: 'మొదటి మోతాదు ఈ మధ్యాహ్నం' },
    };
  }
  if (hr <= 22 && activeSlots.includes('night')) {
    return {
      startAt: dispenseDate,
      text: { en: 'First dose tonight', hi: 'पहली खुराक आज रात', te: 'మొదటి మోతాదు ఈ రాత్రి' },
    };
  }

  const nextMorning = new Date(dispenseDate.getTime() + (24 - hr + 8) * 3600_000);
  return {
    startAt: nextMorning,
    text: { en: 'First dose tomorrow morning', hi: 'पहली खुराक कल सुबह', te: 'మొదటి మోతాదు రేపు ఉదయం' },
  };
}

function defaultUnitForForm(form: DosageForm): DosageUnit {
  switch (form) {
    case 'capsule': return 'capsule';
    case 'syrup': return 'ml';
    case 'drops': return 'drop';
    case 'inhaler': return 'puff';
    case 'cream': return 'application';
    case 'injection': return 'unit';
    default: return 'tablet';
  }
}

export function buildDoseSchedule(
  medications: SchedulableMedicationInput[],
  patientPrefs: PatientSchedulePrefs = {},
  dispenseTime: Date | string = new Date(),
): DoseScheduleResult {
  const tz = patientPrefs.timezone || DEFAULT_HOSPITAL_TIMEZONE;
  const dispenseDate = dispenseTime instanceof Date ? dispenseTime : new Date(dispenseTime);
  const validDispense = Number.isFinite(dispenseDate.getTime()) ? dispenseDate : new Date();
  const lang = patientPrefs.language || 'en';

  const slots: Record<BagSlot, ScheduledSlotDose[]> = {
    morning: [],
    afternoon: [],
    night: [],
    sos: [],
  };
  const items: DoseScheduleResult['items'] = [];
  const outOfScopeItems: DoseScheduleResult['outOfScopeItems'] = [];
  const allActiveSlots = new Set<BagSlot>();
  let maxDays = 0;

  for (const med of medications) {
    const form: DosageForm = med.dosageForm || 'tablet';
    const unit: DosageUnit = med.unit || defaultUnitForForm(form);
    const quantityPerDose =
      med.quantityPerDose && med.quantityPerDose > 0
        ? med.quantityPerDose
        : form === 'syrup'
          ? 5
          : form === 'drops'
            ? 2
            : 1;
    const days = Math.max(1, med.days || 1);
    maxDays = Math.max(maxDays, days);

    const parsedFreq = parseFrequencySlots(med.frequency, med.instructions, patientPrefs.hospitalSlotMapping);
    const foodRelation = inferFoodRelation(med.foodRelation, med.instructions);
    const { totalUnits, packsRequired } = computePackQuantity({
      quantityPerDose,
      dosesPerDay: parsedFreq.dosesPerDay,
      days,
      packSize: med.packSize,
      alternateDay: parsedFreq.alternateDay,
    });

    const isOutOfScopeForm = form === 'injection' || form === 'inhaler' || form === 'cream';
    const hasTaperOrInsulin = /taper|step\s*down|insulin|slide\s*scale/i.test(med.instructions || '')
      || /insulin/i.test(med.name || '');
    const needsPharmacistCounselling = isOutOfScopeForm || hasTaperOrInsulin;
    const counsellingReason = needsPharmacistCounselling
      ? `Needs pharmacist counselling in person (${hasTaperOrInsulin ? 'insulin / tapering schedule' : form})`
      : undefined;

    if (needsPharmacistCounselling && counsellingReason) {
      outOfScopeItems.push({ drugCode: med.drugCode, name: med.name, reason: counsellingReason });
    }

    const firstDose = computeFirstDoseFromDispense(parsedFreq.slots, validDispense, tz);
    const endAt = new Date(validDispense.getTime() + days * 86_400_000);
    const gapHrs = med.minimumGapHours ?? (parsedFreq.slots.includes('sos') ? 8 : undefined);
    const dailyMaxCount = gapHrs ? Math.max(1, Math.floor(24 / gapHrs)) : undefined;
    const dailyMaxText = parsedFreq.slots.includes('sos') && dailyMaxCount
      ? `Max ${dailyMaxCount} doses in 24h (min ${gapHrs}h gap)`
      : undefined;

    for (const s of parsedFreq.slots) {
      allActiveSlots.add(s);
      slots[s].push({
        drugCode: med.drugCode,
        name: med.name,
        slot: s,
        dosageForm: form,
        strengthLabel: med.strengthLabel || `${med.doseMg} mg`,
        quantityPerDose,
        unit,
        quantityDisplay: formatQuantityLabel(quantityPerDose, unit, lang),
        days,
        daysLeft: Math.max(0, Math.ceil((endAt.getTime() - Date.now()) / 86_400_000)),
        foodRelation,
        mealGuidanceNote: MEAL_GUIDANCE_TEMPLATES[foodRelation],
        minimumGapHours: gapHrs,
        dailyMaxText,
        alternateDay: parsedFreq.alternateDay,
        needsPharmacistCounselling,
        counsellingReason,
        appearance: med.appearance,
        clinicalStatus: med.clinicalStatus,
        startAtIso: firstDose.startAt.toISOString(),
        endAtIso: endAt.toISOString(),
        firstDoseText: firstDose.text,
      });
    }

    items.push({
      drugCode: med.drugCode,
      name: med.name,
      dosageForm: form,
      unit,
      quantityPerDose,
      dosesPerDay: parsedFreq.dosesPerDay,
      days,
      totalUnitsNeeded: totalUnits,
      packsRequired,
      foodRelation,
      needsPharmacistCounselling,
      counsellingReason,
      activeSlots: parsedFreq.slots,
    });
  }

  const overallFirstDose = computeFirstDoseFromDispense(
    allActiveSlots.size > 0 ? Array.from(allActiveSlots) : ['morning'],
    validDispense,
    tz,
  );

  const exceedsBagFit = maxDays > 14 || medications.length > 5;
  const honestFit: DoseScheduleResult['honestFit'] = exceedsBagFit
    ? {
        useSlotBagsByDefault: false,
        recommendedFormat: 'strip_stickers_and_weekly_organizer',
        reason: `Course exceeds 14 days (${maxDays}d) or 5 medicines (${medications.length}). Use strip stickers + weekly organiser with Kit C follow-up.`,
      }
    : {
        useSlotBagsByDefault: true,
        recommendedFormat: 'slot_bags',
        reason: 'Fits compactly inside Morning / Afternoon / Night / SOS slot bags (<=14 days, <=5 items).',
      };

  return {
    slots,
    items,
    outOfScopeItems,
    firstDoseTiming: overallFirstDose.text,
    missedDoseAdvice: MISSED_DOSE_TEMPLATES,
    redFlagWarnings: RED_FLAG_WARNING_TEMPLATES,
    honestFit,
  };
}

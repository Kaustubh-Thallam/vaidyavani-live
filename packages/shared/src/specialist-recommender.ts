import type { DoctorAvailabilityStatus } from './constants/index.js';

export interface SpecialistRecommendationInput {
  complaint?: string | null;
  ageYears?: number | null;
  ageMonths?: number | null;
  sex?: 'male' | 'female' | 'other' | string | null;
  availableDepartments?: string[];
}

export interface SpecialistRecommendationResult {
  department: string;
  confidence: number;
  reason: string;
  matchedKeywords: string[];
  source: 'rule';
}

export interface DoctorRosterCandidate {
  _id: string;
  name: string;
  department?: string;
  roomNumber?: string;
  branchCode?: string;
  availabilityStatus?: DoctorAvailabilityStatus | string;
  breakUntil?: string | null;
  runningLateMinutes?: number;
  waitingCount?: number;
  p50Minutes?: number;
  p80Minutes?: number;
}

interface DepartmentRule {
  department: string;
  aliases: string[];
  keywords: RegExp[];
  reason: string;
}

// Multilingual symptom rules (EN / Hindi Roman+Devanagari / Telugu Roman+Unicode)
const DEPARTMENT_RULES: DepartmentRule[] = [
  {
    department: 'Cardiology',
    aliases: ['cardiology', 'cardiac', 'heart'],
    keywords: [
      /\b(chest pain|palpitations?|angina|shortness of breath|breathless(?:ness)?|high bp|hypertension|cardiac|ecg)\b/i,
      /\b(seene mein dard|chati dard|saans phoolna|dil)\b/i,
      /(सीने में दर्द|सांस फूलना|दिल|बीपी)/i,
      /\b(rotta noppi|gunde|aayasam|bp)\b/i,
      /(ఛాతీ నొప్పి|గుండె|ఆయాసం)/i,
    ],
    reason: 'Chest, cardiac, or breathing symptoms benefit from Cardiology evaluation.',
  },
  {
    department: 'ENT',
    aliases: ['ent', 'ear nose throat', 'otolaryngology'],
    keywords: [
      /\b(ear\s*pain|earache|sore throat|throat pain|tonsils?|sinus|hearing|nasal|blocked nose|voice hoarse|vertigo)\b/i,
      /\b(kaan dard|gala dard|gale mein dard|zukaam|sardi)\b/i,
      /(कान दर्द|गले में दर्द|गला दर्द|जुकाम|साइनस)/i,
      /\b(chevi noppi|gonthu noppi|jalubu)\b/i,
      /(చెవి నొప్పి|గొంతు నొప్పి|జలుబు)/i,
    ],
    reason: 'Ear, nose, throat, or sinus symptoms map to ENT.',
  },
  {
    department: 'Orthopedics',
    aliases: ['orthopedics', 'ortho', 'bone', 'joint'],
    keywords: [
      /\b(fracture|sprain|joint pain|knee pain|back pain|spine|shoulder pain|arthritis|bone|swollen ankle)\b/i,
      /\b(kamar dard|jodon mein dard|haddi|ghutne)\b/i,
      /(कमर दर्द|जोड़ों में दर्द|हड्डी|घुटने)/i,
      /\b(nadumu noppi|keella noppi|emuka)\b/i,
      /(నడుము నొప్పి|కీళ్ల నొప్పి|ఎముక)/i,
    ],
    reason: 'Bone, joint, spine, or musculoskeletal pain maps to Orthopedics.',
  },
  {
    department: 'Dermatology',
    aliases: ['dermatology', 'skin', 'derm'],
    keywords: [
      /\b(rash|itching|eczema|psoriasis|fungal|acne|skin|hives|allergic rash|boil)\b/i,
      /\b(khujli|daad|chamdi|daane)\b/i,
      /(खुजली|दाद|त्वचा|दाने)/i,
      /\b(durada|charmam|daddurlu)\b/i,
      /(దురద|చర్మం|దద్దుర్లు)/i,
    ],
    reason: 'Skin rash, itching, or dermatological lesions map to Dermatology.',
  },
  {
    department: 'Gynecology',
    aliases: ['gynecology', 'obstetrics', 'obgyn', 'gynae'],
    keywords: [
      /\b(pregnan\w*|prenatal|antenatal|menstrual|period pain|pelvic|pcos|vaginal)\b/i,
      /\b(garbh|mahavari|pet nichle)\b/i,
      /(गर्भावस्था|माहवारी|पीरियड)/i,
      /(గర్భం|నెలసరి)/i,
    ],
    reason: 'Obstetric or gynecological symptoms map to Gynecology.',
  },
  {
    department: 'Pediatrics',
    aliases: ['pediatrics', 'paediatrics', 'child', 'pediatric'],
    keywords: [
      /\b(infant|toddler|newborn|child|pediatric|vaccination|immunization)\b/i,
      /\b(bachcha|baccha|shishu)\b/i,
      /(बच्चा|शिशु|टीका)/i,
      /\b(pilla|babu|papa)\b/i,
      /(పిల్లలు|శిశువు)/i,
    ],
    reason: 'Pediatric age or child-specific symptoms map to Pediatrics.',
  },
];

function matchAvailableDepartment(target: string, aliases: string[], availableDepartments?: string[]): string {
  if (!availableDepartments || availableDepartments.length === 0) return target;
  const lowered = availableDepartments.map((d) => ({ raw: d, low: d.toLowerCase() }));
  const exact = lowered.find((d) => d.low === target.toLowerCase() || d.low.includes(target.toLowerCase()));
  if (exact) return exact.raw;
  for (const alias of aliases) {
    const found = lowered.find((d) => d.low.includes(alias));
    if (found) return found.raw;
  }
  const gen = lowered.find((d) => d.low.includes('general') || d.low.includes('internal'));
  return gen ? gen.raw : availableDepartments[0];
}

/**
 * Deterministic symptom + age specialist recommender.
 * Always produces an auditable, zero-key recommendation without LLM latency or hallucination.
 */
export function recommendSpecialist(input: SpecialistRecommendationInput): SpecialistRecommendationResult {
  const complaint = String(input.complaint || '').trim();
  const ageYears = typeof input.ageYears === 'number' && Number.isFinite(input.ageYears) ? input.ageYears : undefined;
  const ageMonths = typeof input.ageMonths === 'number' && Number.isFinite(input.ageMonths) ? input.ageMonths : undefined;
  const effectiveAge = ageYears !== undefined ? ageYears + (ageMonths ? ageMonths / 12 : 0) : undefined;
  const available = (input.availableDepartments || []).filter(Boolean);

  // 1. Pediatric age routing (< 14 years) unless an acute specialty override (like ENT/Derm) matches
  if (effectiveAge !== undefined && effectiveAge < 14) {
    for (const rule of DEPARTMENT_RULES) {
      if (rule.department === 'Gynecology' || rule.department === 'Cardiology') continue;
      const matched = rule.keywords.filter((rx) => rx.test(complaint)).map((rx) => complaint.match(rx)?.[0] || '').filter(Boolean);
      if (matched.length > 0 && rule.department !== 'Pediatrics') {
        const dept = matchAvailableDepartment(rule.department, rule.aliases, available);
        return {
          department: dept,
          confidence: 0.86,
          reason: `${rule.reason} (Child age ${ageYears ?? 0}y noted)`,
          matchedKeywords: matched,
          source: 'rule',
        };
      }
    }
    const pedDept = matchAvailableDepartment('Pediatrics', ['pediatrics', 'paediatrics', 'general'], available);
    return {
      department: pedDept,
      confidence: 0.92,
      reason: `Patient age (${effectiveAge < 1 ? `${ageMonths || 0}m` : `${ageYears}y`}) routes first to Pediatrics.`,
      matchedKeywords: ['age<14'],
      source: 'rule',
    };
  }

  // 2. Symptom keyword rules
  for (const rule of DEPARTMENT_RULES) {
    if (rule.department === 'Gynecology' && input.sex === 'male') continue;
    const matched = rule.keywords
      .map((rx) => complaint.match(rx)?.[0])
      .filter((m): m is string => Boolean(m));
    if (matched.length > 0) {
      const dept = matchAvailableDepartment(rule.department, rule.aliases, available);
      return {
        department: dept,
        confidence: matched.length >= 2 ? 0.92 : 0.84,
        reason: rule.reason,
        matchedKeywords: matched,
        source: 'rule',
      };
    }
  }

  // 3. Default General / Internal Medicine
  const fallbackDept = matchAvailableDepartment('General Medicine', ['general', 'internal', 'opd'], available);
  return {
    department: fallbackDept,
    confidence: complaint ? 0.72 : 0.65,
    reason: complaint
      ? 'General outpatient symptoms route cleanly to General Medicine for primary assessment.'
      : 'Default primary OPD consultation department.',
    matchedKeywords: [],
    source: 'rule',
  };
}

/**
 * Automated doctor load-balancer: picks the lowest-wait AVAILABLE doctor matching the
 * recommended department first, falling back to any active AVAILABLE doctor.
 */
export function pickBestAvailableDoctor<T extends DoctorRosterCandidate>(
  doctors: T[],
  recommendedDepartment?: string,
): T | null {
  const available = doctors.filter((d) => (d.availabilityStatus || 'AVAILABLE') === 'AVAILABLE');
  if (available.length === 0) return null;

  const deptLower = (recommendedDepartment || '').toLowerCase();
  const sortLoad = (a: T, b: T) => {
    const wa = (a.p50Minutes ?? (a.waitingCount ?? 0) * 7) + (a.runningLateMinutes ?? 0);
    const wb = (b.p50Minutes ?? (b.waitingCount ?? 0) * 7) + (b.runningLateMinutes ?? 0);
    if (wa !== wb) return wa - wb;
    return (a.waitingCount ?? 0) - (b.waitingCount ?? 0);
  };

  if (deptLower) {
    const deptMatches = available.filter(
      (d) =>
        d.department &&
        (d.department.toLowerCase() === deptLower ||
          d.department.toLowerCase().includes(deptLower) ||
          deptLower.includes(d.department.toLowerCase())),
    );
    if (deptMatches.length > 0) {
      return [...deptMatches].sort(sortLoad)[0];
    }
  }

  return [...available].sort(sortLoad)[0];
}

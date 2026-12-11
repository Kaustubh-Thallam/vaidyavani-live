// ══════════════════════════════════════════════
// RuleExtractionProvider — deterministic regex +
// medical dictionary extraction. Works offline
// and with no API key. Supports EN / HI (Devanagari+Roman) / TE (Telugu+Roman).
// ══════════════════════════════════════════════

import type { Language, Desk } from '@vaidyavani/shared';
import type { ExtractionResult, ExtractionProvider } from './extraction-provider.js';

function normalizeIndicDigits(text: string): string {
  return text
    .replace(/[\u0966-\u096F]/g, (d) => String(d.charCodeAt(0) - 0x0966))
    .replace(/[\u0C66-\u0C6F]/g, (d) => String(d.charCodeAt(0) - 0x0C66));
}

// ── Medical dictionary for EN/HI/TE ──
const COMPLAINT_MAP: Record<string, string> = {
  // English
  'fever': 'Fever', 'headache': 'Headache', 'cough': 'Cough', 'cold': 'Cold',
  'body pain': 'Body pain', 'stomach pain': 'Stomach pain', 'vomiting': 'Vomiting',
  'diarrhea': 'Diarrhea', 'diarrhoea': 'Diarrhea', 'chest pain': 'Chest pain',
  'breathlessness': 'Breathlessness', 'breathing difficulty': 'Breathlessness',
  'back pain': 'Back pain', 'joint pain': 'Joint pain', 'weakness': 'Weakness',
  'dizziness': 'Dizziness', 'nausea': 'Nausea', 'sore throat': 'Sore throat',
  'skin rash': 'Skin rash', 'rash': 'Skin rash', 'itching': 'Itching',
  'acidity': 'Acidity', 'gas': 'Gas/Bloating', 'constipation': 'Constipation',
  'loose motions': 'Diarrhea', 'loose motion': 'Diarrhea',
  // Hindi (transliterated)
  'bukhar': 'Fever', 'bukhaar': 'Fever', 'sir dard': 'Headache', 'sar dard': 'Headache',
  'khansi': 'Cough', 'khaansi': 'Cough', 'sardi': 'Cold', 'zukaam': 'Cold',
  'pet dard': 'Stomach pain', 'pet mein dard': 'Stomach pain',
  'ulti': 'Vomiting', 'ultee': 'Vomiting', 'dast': 'Diarrhea',
  'seene mein dard': 'Chest pain', 'chati dard': 'Chest pain',
  'kamar dard': 'Back pain', 'jodon mein dard': 'Joint pain',
  'kamzori': 'Weakness', 'chakkar': 'Dizziness', 'ji machlana': 'Nausea',
  'gala dard': 'Sore throat', 'khujli': 'Itching',
  // Hindi (Devanagari Unicode)
  'बुखार': 'Fever', 'तेज बुखार': 'Fever', 'सिर दर्द': 'Headache', 'सर दर्द': 'Headache',
  'सिरदर्द': 'Headache', 'खांसी': 'Cough', 'खाँसी': 'Cough', 'जुकाम': 'Cold', 'सर्दी': 'Cold',
  'पेट दर्द': 'Stomach pain', 'पेट में दर्द': 'Stomach pain', 'बदन दर्द': 'Body pain',
  'उल्टी': 'Vomiting', 'दस्त': 'Diarrhea', 'सीने में दर्द': 'Chest pain',
  'सांस फूलना': 'Breathlessness', 'कमर दर्द': 'Back pain', 'जोड़ों में दर्द': 'Joint pain',
  'कमजोरी': 'Weakness', 'चक्कर': 'Dizziness', 'गले में दर्द': 'Sore throat',
  'गला दर्द': 'Sore throat', 'खुजली': 'Itching', 'एसिडिटी': 'Acidity', 'कब्ज': 'Constipation',
  // Telugu (transliterated)
  'jwaram': 'Fever', 'jvaram': 'Fever', 'tala noppi': 'Headache', 'talapondi': 'Headache',
  'daggu': 'Cough', 'jalubu': 'Cold', 'kallu noppi': 'Stomach pain',
  'kaddupulo noppi': 'Stomach pain', 'vantulu': 'Vomiting', 'virechanaalu': 'Diarrhea',
  'rotta noppi': 'Chest pain', 'nadumu noppi': 'Back pain',
  'balaveenam': 'Weakness', 'tala tirugutundi': 'Dizziness',
  // Telugu (Unicode)
  'జ్వరం': 'Fever', 'తలనొప్పి': 'Headache', 'తల నొప్పి': 'Headache',
  'దగ్గు': 'Cough', 'జలుబు': 'Cold', 'కడుపునొప్పి': 'Stomach pain',
  'కడుపు నొప్పి': 'Stomach pain', 'ఒళ్లు నొప్పులు': 'Body pain',
  'వాంతులు': 'Vomiting', 'విరేచనాలు': 'Diarrhea', 'ఛాతీ నొప్పి': 'Chest pain',
  'ఆయాసం': 'Breathlessness', 'నడుము నొప్పి': 'Back pain', 'కీళ్ల నొప్పి': 'Joint pain',
  'నీరసం': 'Weakness', 'తలతిరగడం': 'Dizziness', 'గొంతు నొప్పి': 'Sore throat',
  'దురద': 'Itching', 'గ్యాస్': 'Gas/Bloating',
};

const FREQUENCY_MAP: Record<string, 'OD' | 'BD' | 'TDS' | 'QID' | 'SOS'> = {
  'once a day': 'OD', 'once daily': 'OD', 'one time': 'OD', 'morning': 'OD', 'od': 'OD',
  'twice a day': 'BD', 'twice daily': 'BD', 'two times': 'BD', 'bd': 'BD',
  'three times a day': 'TDS', 'thrice daily': 'TDS', 'three times': 'TDS', 'tds': 'TDS',
  'four times a day': 'QID', 'four times': 'QID', 'qid': 'QID',
  'as needed': 'SOS', 'when required': 'SOS', 'sos': 'SOS',
  'din mein ek baar': 'OD', 'din mein do baar': 'BD', 'din mein teen baar': 'TDS',
  'subah shaam': 'BD', 'subah dopahar shaam': 'TDS',
  'roju okasari': 'OD', 'roju rendu sarlu': 'BD', 'roju moodu sarlu': 'TDS',
  // Hindi Devanagari
  'दिन में एक बार': 'OD', 'सुबह': 'OD', 'दिन में दो बार': 'BD', 'सुबह शाम': 'BD',
  'दिन में तीन बार': 'TDS', 'सुबह दोपहर शाम': 'TDS', 'दिन में चार बार': 'QID', 'जरूरत पड़ने पर': 'SOS',
  // Telugu Unicode
  'రోజుకు ఒకసారి': 'OD', 'ఉదయం': 'OD', 'రోజుకు రెండుసార్లు': 'BD', 'ఉదయం రాత్రి': 'BD',
  'రోజుకు మూడుసార్లు': 'TDS', 'రోజుకు నాలుగుసార్లు': 'QID', 'అవసరమైనప్పుడు': 'SOS',
};

const SEX_MAP: Record<string, string> = {
  'female': 'female', 'woman': 'female', 'girl': 'female', 'ladki': 'female', 'stri': 'female', 'mahila': 'female',
  'महिला': 'female', 'लड़की': 'female', 'औरत': 'female', 'स्त्री': 'female',
  'మహిళ': 'female', 'స్త్రీ': 'female', 'ఆడ': 'female', 'అమ్మాయి': 'female',
  'male': 'male', 'man': 'male', 'boy': 'male', 'ladka': 'male', 'purush': 'male',
  'पुरुष': 'male', 'लड़का': 'male', 'आदमी': 'male',
  'పురుషుడు': 'male', 'మగ': 'male', 'అబ్బాయి': 'male',
  'other': 'other', 'अन्य': 'other', 'ఇతర': 'other',
};

const LANGUAGE_MAP: Record<string, string> = {
  'english': 'en', 'hindi': 'hi', 'telugu': 'te',
  'angrezi': 'en', 'angrejee': 'en',
  'अंग्रेजी': 'en', 'हिंदी': 'hi', 'हिन्दी': 'hi', 'तेलुगु': 'te', 'तेलुगू': 'te',
  'ఇంగ్లీష్': 'en', 'హిందీ': 'hi', 'తెలుగు': 'te',
};

const PAYMENT_MAP: Record<string, string> = {
  'cash': 'cash', 'naqad': 'cash', 'paisa': 'cash', 'नकद': 'cash', 'कैश': 'cash', 'నగదు': 'cash',
  'upi': 'upi', 'google pay': 'upi', 'gpay': 'upi', 'phone pe': 'upi', 'phonepe': 'upi',
  'यूपीआई': 'upi', 'गूगल पे': 'upi', 'फोनपे': 'upi', 'యూపీఐ': 'upi',
  'credit card': 'card', 'debit card': 'card', 'card': 'card', 'कार्ड': 'card', 'కార్డు': 'card',
};

// Known seeded OPD medication names -> default drugCode & dose
const KNOWN_DRUGS: { keyword: string; code: string; name: string; defaultDoseMg: number }[] = [
  { keyword: 'hydrochlorothiazide', code: 'HYDRO25', name: 'Hydrochlorothiazide 25mg', defaultDoseMg: 25 },
  { keyword: 'chlorpheniramine', code: 'CHLOR4', name: 'Chlorpheniramine 4mg', defaultDoseMg: 4 },
  { keyword: 'ciprofloxacin', code: 'CIPRO500', name: 'Ciprofloxacin 500mg', defaultDoseMg: 500 },
  { keyword: 'dexamethasone', code: 'DEXA4', name: 'Dexamethasone 4mg', defaultDoseMg: 4 },
  { keyword: 'metronidazole', code: 'METRO400', name: 'Metronidazole 400mg', defaultDoseMg: 400 },
  { keyword: 'azithromycin', code: 'AZITH250', name: 'Azithromycin 250mg', defaultDoseMg: 250 },
  { keyword: 'pantoprazole', code: 'PANTO40', name: 'Pantoprazole 40mg', defaultDoseMg: 40 },
  { keyword: 'prednisolone', code: 'PRED5', name: 'Prednisolone 5mg', defaultDoseMg: 5 },
  { keyword: 'paracetamol', code: 'PARA500', name: 'Paracetamol 500mg', defaultDoseMg: 500 },
  { keyword: 'पैरासिटामोल', code: 'PARA500', name: 'Paracetamol 500mg', defaultDoseMg: 500 },
  { keyword: 'पारासिटामोल', code: 'PARA500', name: 'Paracetamol 500mg', defaultDoseMg: 500 },
  { keyword: 'పారాసిటమాల్', code: 'PARA500', name: 'Paracetamol 500mg', defaultDoseMg: 500 },
  { keyword: 'amoxicillin', code: 'AMOX500', name: 'Amoxicillin 500mg', defaultDoseMg: 500 },
  { keyword: 'अमोक्सिसिलिन', code: 'AMOX500', name: 'Amoxicillin 500mg', defaultDoseMg: 500 },
  { keyword: 'అమోక్సిసిలిన్', code: 'AMOX500', name: 'Amoxicillin 500mg', defaultDoseMg: 500 },
  { keyword: 'doxycycline', code: 'DOXY100', name: 'Doxycycline 100mg', defaultDoseMg: 100 },
  { keyword: 'domperidone', code: 'DOMPE10', name: 'Domperidone 10mg', defaultDoseMg: 10 },
  { keyword: 'ondansetron', code: 'ONDANS4', name: 'Ondansetron 4mg', defaultDoseMg: 4 },
  { keyword: 'montelukast', code: 'MONTE10', name: 'Montelukast 10mg', defaultDoseMg: 10 },
  { keyword: 'cephalexin', code: 'CEPH500', name: 'Cephalexin 500mg', defaultDoseMg: 500 },
  { keyword: 'cetirizine', code: 'CETIR10', name: 'Cetirizine 10mg', defaultDoseMg: 10 },
  { keyword: 'सिट्रीजिन', code: 'CETIR10', name: 'Cetirizine 10mg', defaultDoseMg: 10 },
  { keyword: 'సెట్రిజిన్', code: 'CETIR10', name: 'Cetirizine 10mg', defaultDoseMg: 10 },
  { keyword: 'glimepiride', code: 'GLIM1', name: 'Glimepiride 1mg', defaultDoseMg: 1 },
  { keyword: 'diclofenac', code: 'DICLO50', name: 'Diclofenac 50mg', defaultDoseMg: 50 },
  { keyword: 'ibuprofen', code: 'IBU400', name: 'Ibuprofen 400mg', defaultDoseMg: 400 },
  { keyword: 'omeprazole', code: 'OMEP20', name: 'Omeprazole 20mg', defaultDoseMg: 20 },
  { keyword: 'ranitidine', code: 'RANT150', name: 'Ranitidine 150mg', defaultDoseMg: 150 },
  { keyword: 'amlodipine', code: 'AMLO5', name: 'Amlodipine 5mg', defaultDoseMg: 5 },
  { keyword: 'metformin', code: 'METF500', name: 'Metformin 500mg', defaultDoseMg: 500 },
  { keyword: 'enalapril', code: 'ENAL5', name: 'Enalapril 5mg', defaultDoseMg: 5 },
  { keyword: 'salbutamol', code: 'SALB2', name: 'Salbutamol 2mg', defaultDoseMg: 2 },
  { keyword: 'losartan', code: 'LOSAR50', name: 'Losartan 50mg', defaultDoseMg: 50 },
  { keyword: 'atenolol', code: 'ATEN50', name: 'Atenolol 50mg', defaultDoseMg: 50 },
  { keyword: 'ambroxol', code: 'AMB30', name: 'Ambroxol 30mg', defaultDoseMg: 30 },
  { keyword: 'aspirin', code: 'ASPIRIN', name: 'Aspirin 300mg', defaultDoseMg: 300 },
];

// Words that mark the boundary after a patient's name in spoken transcripts
const NAME_STOP_WORDS = new Set([
  'age', 'umar', 'vayasu', 'hai', 'is', 'was', 'are', 'sex', 'gender',
  'male', 'female', 'other', 'man', 'woman', 'boy', 'girl', 'ladka', 'ladki',
  'purush', 'mahila', 'stri', 'phone', 'mobile', 'number', 'allergic', 'allergy',
  'complaint', 'complaints', 'for', 'since', 'with', 'has', 'have', 'ko', 'ki', 'ke', 'se',
  'years', 'year', 'yrs', 'yr', 'saal', 'sal', 'varshalu', 'from', 'and', 'aur',
  'fever', 'bukhar', 'bukhaar', 'jwaram', 'jvaram', 'headache', 'cough', 'cold', 'pain',
  'register', 'submit', 'confirm',
  // Devanagari stops
  'नाम', 'उम्र', 'साल', 'वर्ष', 'पुरुष', 'महिला', 'लड़का', 'लड़की', 'फोन', 'मोबाइल', 'नंबर',
  'बुखार', 'सिर', 'खांसी', 'जुकाम', 'एलर्जी', 'को', 'की', 'के', 'से', 'है', 'हैं', 'और',
  // Telugu stops
  'పేరు', 'వయస్సు', 'సంవత్సరాలు', 'మగ', 'ఆడ', 'మహిళ', 'పురుషుడు', 'ఫోన్', 'నెంబర్',
  'జ్వరం', 'దగ్గు', 'జలుబు', 'అలర్జీ', 'మరియు',
]);

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isAsciiText(s: string): boolean {
  return Array.from(s).every((ch) => ch.charCodeAt(0) <= 127);
}

function hasWordMatch(text: string, phrase: string): boolean {
  if (isAsciiText(phrase)) {
    const re = new RegExp(`\\b${escapeRegExp(phrase)}\\b`, 'i');
    return re.test(text);
  }
  const re = new RegExp(`(?:^|[\\s,;:.!?()\\[\\]"'/।|])${escapeRegExp(phrase)}(?=$|[\\s,;:.!?()\\[\\]"'/।|])`, 'i');
  return re.test(text);
}

function stripTrailingCommandTail(text: string): string {
  return text
    .replace(/(?:[,.—–-]\s*|\s+(?:and|aur)\s+)(?:register|submit|confirm|save\s+vitals|approve(?:\s+prescription)?|complete\s+lab|dispense\s+all|settle\s+bill)\s*[.!?]*$/i, '')
    .trim();
}

// ── Number extraction helpers ──
function extractNumbers(text: string): number[] {
  const matches = text.match(/(?:^|(?<=[\s:=]))\d+\.?\d*(?=$|[\s,;.!?।])/g) || text.match(/\b\d+\.?\d*\b/g);
  return matches ? matches.map(Number) : [];
}

function extractBP(text: string): { systolic?: number; diastolic?: number } {
  const bp = text.match(/(\d{2,3})\s*(?:\/|by|over|upon|बटा|బై)\s*(\d{2,3})/i);
  if (bp) return { systolic: Number(bp[1]), diastolic: Number(bp[2]) };
  return {};
}

function extractAge(text: string): number | undefined {
  const age = text.match(/(?:age|umar|vayasu|उम्र|आयु|వయస్సు)\s*(?:is\s*|[:=-]\s*)?(\d{1,3})/i)
    || text.match(/(\d{1,3})[\s-]*(?:years?(?:\s*old)?|sal|saal|yrs?|varshalu|साल|वर्ष|సంవత్సరాలు)/i);
  return age ? Number(age[1]) : undefined;
}

function extractFollowUp(text: string): number | undefined {
  const f = text.match(/(?:follow\s*up|come\s*back|come\s*after|wapas\s*aana|phir\s*aana|दोबारा\s*आएं|फॉलोअप|మళ్లీ\s*రండి)\s*(?:in\s*|after\s*|के\s*बाद\s*)?(\d{1,3})\s*(?:days?|din|weeks?|hafte|दिन|हफ्ते|सप्ताह|రోజులు|వారాలు)/i);
  if (f) {
    const val = Number(f[1]);
    if (/weeks?|hafte|हफ्ते|सप्ताह|వారాలు/i.test(f[0])) return val * 7;
    return val;
  }
  return undefined;
}

function findInMap<T extends string>(text: string, map: Record<string, T>): T | undefined {
  const sortedKeys = Object.keys(map).sort((a, b) => b.length - a.length);
  for (const key of sortedKeys) {
    if (hasWordMatch(text, key)) return map[key];
  }
  return undefined;
}

function findAllInMap(text: string, map: Record<string, string>): string[] {
  const sortedKeys = Object.keys(map).sort((a, b) => b.length - a.length);
  const found: string[] = [];
  for (const key of sortedKeys) {
    const value = map[key];
    if (hasWordMatch(text, key) && !found.includes(value)) found.push(value);
  }
  return found;
}

function extractAllergies(text: string): string[] {
  const allergies: string[] = [];
  const lower = text.toLowerCase();
  const allergyMatch = lower.match(
    /(?:allerg(?:ic|y)\s*(?:to|from)?|se\s*allergy|से\s*एलर्जी|అలర్జీ)\s*([a-z\s]{2,40}?)(?=\s*(?:[,.;!।]|\b(?:age|umar|vayasu|sex|male|female|phone|complaint|fever|bukhar|jwaram|for|since|register|confirm)\b|$))/gi,
  );
  if (allergyMatch) {
    for (const m of allergyMatch) {
      const substance = m.replace(/allerg(?:ic|y)\s*(?:to|from)?|se\s*allergy|से\s*एलर्जी|అలర్జీ/gi, '').trim();
      if (substance) allergies.push(substance);
    }
  }
  const commonAllergens = ['penicillin', 'sulfa', 'aspirin', 'nsaid', 'ibuprofen', 'codeine', 'morphine'];
  for (const a of commonAllergens) {
    if (hasWordMatch(lower, a) && !allergies.some((x) => x.toLowerCase() === a)) {
      allergies.push(a);
    }
  }
  if (text.includes('पेनिसिलिन') && !allergies.includes('penicillin')) allergies.push('penicillin');
  if (text.includes('సల్ఫా') && !allergies.includes('sulfa')) allergies.push('sulfa');
  if (text.includes('పెనిసిలిన్') && !allergies.includes('penicillin')) allergies.push('penicillin');
  return allergies;
}

function extractName(text: string): string | undefined {
  const trigger = text.match(/(?:patient\s+)?(?:name\s*(?:is|[:=-])?\s*|naam\s*(?:hai|[:=-])?\s*|peru\s*[:=-]?\s*|नाम\s*(?:है|[:=-])?\s*|పేరు\s*[:=-]?\s*)(.+)/i)
    || text.match(/^patient\s+(?!has\b|is\b|with\b|ko\b)([A-Za-z][A-Za-z\s]{1,50})/i);

  let candidateSource: string | undefined = trigger?.[1];

  // Also allow natural Wispr Flow sentences starting with the name before demographic markers
  if (!candidateSource && /(?:age|umar|vayasu|years?|yrs?|male|female|phone|mobile|उम्र|साल|पुरुष|महिला|వయస్సు|సంవత్సరాలు|మగ|ఆడ)/i.test(text)) {
    candidateSource = text;
  }
  if (!candidateSource) return undefined;

  const rest = candidateSource.trim();
  const tokens = rest.split(/[\s,;:.!?।|]+/);
  const nameParts: string[] = [];

  for (const tok of tokens) {
    const low = tok.toLowerCase();
    if (!tok || /\d/.test(tok) || !/^[\p{L}\p{M}]+$/u.test(tok)) break;
    if (NAME_STOP_WORDS.has(low) || NAME_STOP_WORDS.has(tok) || COMPLAINT_MAP[low] || COMPLAINT_MAP[tok] || SEX_MAP[low] || SEX_MAP[tok] || LANGUAGE_MAP[low] || LANGUAGE_MAP[tok]) break;
    nameParts.push(tok);
    if (nameParts.length >= 4) break;
  }

  // When inferred without an explicit "name/naam/peru" keyword, require demographic marker immediately after
  if (!trigger && nameParts.length > 0) {
    const lastPart = nameParts[nameParts.length - 1];
    const afterName = rest.slice(rest.indexOf(lastPart) + lastPart.length).trim();
    if (!/^[,.;:-]?\s*(?:\d|age\b|umar\b|vayasu\b|male\b|female\b|phone\b|mobile\b|उम्र|साल|पुरुष|महिला|వయస్సు|సంవత్సరాలు|మగ|ఆడ)/i.test(afterName)) {
      return undefined;
    }
  }

  return nameParts.length > 0 ? nameParts.join(' ') : undefined;
}

function extractPhone(text: string): string | undefined {
  const phone = text.match(/(?:\+91[\s-]?)?(?:\d{5}[\s-]?\d{5}|\d{3}[\s-]\d{3}[\s-]\d{4})/);
  return phone ? phone[0].replace(/[\s-]/g, '') : undefined;
}

function extractMedications(text: string): { drugCode: string; name: string; doseMg: number; frequency: 'OD' | 'BD' | 'TDS' | 'QID' | 'SOS'; days: number }[] {
  const meds: { drugCode: string; name: string; doseMg: number; frequency: 'OD' | 'BD' | 'TDS' | 'QID' | 'SOS'; days: number }[] = [];
  const seenCodes = new Set<string>();

  for (const drug of KNOWN_DRUGS) {
    if (seenCodes.has(drug.code)) continue;
    const regex = isAsciiText(drug.keyword)
      ? new RegExp(`\\b${escapeRegExp(drug.keyword)}\\b`, 'i')
      : new RegExp(`(?:^|[\\s,;:.!?।|])${escapeRegExp(drug.keyword)}(?=$|[\\s,;:.!?।|])`, 'i');
    const idxMatch = text.match(regex);
    if (!idxMatch || idxMatch.index === undefined) continue;
    // Take local window right after drug mention
    const after = text.slice(idxMatch.index + idxMatch[0].length, idxMatch.index + idxMatch[0].length + 70);

    const doseMatch = after.match(/(\d+(?:\.\d+)?)\s*(?:mg|मिग्रा|ఎంజీ)\b/i)
      || after.match(/(\d+(?:\.\d+)?)\s*(?:mg|मिग्रा|ఎంజీ)/i);
    const doseMg = doseMatch ? Number(doseMatch[1]) : drug.defaultDoseMg;

    const freq = findInMap(after, FREQUENCY_MAP) || 'BD';

    const daysMatch = after.match(/(?:for\s*)?(\d{1,3})\s*(?:days?|din|dinon|rojulu|दिन|రోజులు)(?=$|[\s,;.!?।])/i);
    const days = daysMatch ? Number(daysMatch[1]) : 5;

    seenCodes.add(drug.code);
    meds.push({
      drugCode: drug.code,
      name: drug.name,
      doseMg,
      frequency: freq,
      days,
    });
  }

  return meds;
}

// ══════════════════════════════════════════════
// Main extraction per desk
// ══════════════════════════════════════════════

function extractReception(rawText: string): { data: Record<string, unknown>; confidence: Record<string, number> } {
  const text = stripTrailingCommandTail(rawText);
  const data: Record<string, unknown> = {};
  const confidence: Record<string, number> = {};

  const name = extractName(text);
  if (name) { data.name = name; confidence.name = 0.7; }

  const age = extractAge(text);
  if (age !== undefined) { data.age = age; confidence.age = 0.8; }

  const sex = findInMap(text, SEX_MAP);
  if (sex) { data.sex = sex; confidence.sex = 0.9; }

  const complaints = findAllInMap(text, COMPLAINT_MAP);
  if (complaints.length > 0) {
    data.complaint = complaints.join(', ');
    confidence.complaint = 0.7;
  } else {
    const customComplaint = text.match(/(?:chief\s+)?(?:complaint|problem|symptoms?|शिकायत|समस्या|సమస్య)\s*(?:is|are|[:=-])?\s*([^.;।]+)/i);
    if (customComplaint?.[1]?.trim()) {
      data.complaint = customComplaint[1].trim();
      confidence.complaint = 0.65;
    }
  }

  const allergies = extractAllergies(text);
  if (allergies.length > 0) { data.allergies = allergies; confidence.allergies = 0.7; }

  const lang = findInMap(text, LANGUAGE_MAP);
  if (lang) { data.preferredLanguage = lang; confidence.preferredLanguage = 0.9; }

  const phone = extractPhone(text);
  if (phone) { data.phone = phone; confidence.phone = 0.6; }

  return { data, confidence };
}

function extractTriage(rawText: string): { data: Record<string, unknown>; confidence: Record<string, number> } {
  const text = stripTrailingCommandTail(rawText);
  const data: Record<string, unknown> = {};
  const confidence: Record<string, number> = {};

  const bp = extractBP(text);
  if (bp.systolic) { data.systolic = bp.systolic; confidence.systolic = 0.9; }
  if (bp.diastolic) { data.diastolic = bp.diastolic; confidence.diastolic = 0.9; }

  const lower = text.toLowerCase();

  const pulse = lower.match(/(?:pulse|heart\s*rate|hr|पल्स|धड़कन|నాడి|పల్స్)\s*(?:is\s*|[:=-]\s*)?(\d{2,3})/i);
  if (pulse) { data.pulse = Number(pulse[1]); confidence.pulse = 0.9; }

  const weight = lower.match(/(?:weight|wajan|baram|वजन|బరువు)\s*(?:is\s*|[:=-]\s*)?(\d{1,3}(?:\.\d)?)\s*(?:kg|kgs|kilos?|किलो|కేజీ)?/i)
    || lower.match(/(\d{1,3}(?:\.\d)?)\s*(?:kg|kgs|kilos?|किलो|కేజీ)/i);
  if (weight) { data.weightKg = Number(weight[1]); confidence.weightKg = 0.8; }

  const temp = lower.match(/(?:temp(?:erature)?|tapman|bukhar|तापमान|జ్వరం|ఉష్ణోగ్రత)\s*(?:is\s*|[:=-]\s*)?(\d{2,3}(?:\.\d)?)\s*(?:°?\s*f(?:ahrenheit)?)?/i)
    || lower.match(/(\d{2,3}\.\d)\s*(?:°?\s*f(?:ahrenheit)?|degrees?|डिग्री|డిగ్రీలు)/i);
  if (temp) { data.temperatureF = Number(temp[1]); confidence.temperatureF = 0.8; }

  const spo2 = lower.match(/(?:spo2|sp\s*o\s*2|oxygen|saturation|o2\s*sat|ऑक्सीजन|ఆక్సిజన్)\s*(?:is\s*|[:=-]\s*)?(\d{2,3})\s*%?/i);
  if (spo2) { data.spo2 = Number(spo2[1]); confidence.spo2 = 0.9; }

  return { data, confidence };
}

function extractDoctor(rawText: string): { data: Record<string, unknown>; confidence: Record<string, number> } {
  const text = stripTrailingCommandTail(rawText);
  const data: Record<string, unknown> = {};
  const confidence: Record<string, number> = {};

  const complaints = findAllInMap(text, COMPLAINT_MAP);
  if (complaints.length > 0) {
    data.complaint = complaints.join(', ');
    confidence.complaint = 0.7;
  } else {
    const customComplaint = text.match(/(?:chief\s+)?(?:complaint|problem|symptoms?|शिकायत|समस्या|సమస్య)\s*(?:is|are|[:=-])?\s*([^.;।]+)/i);
    if (customComplaint?.[1]?.trim()) {
      data.complaint = customComplaint[1].trim();
      confidence.complaint = 0.65;
    }
  }

  // Diagnosis: stop at punctuation or spoken clause markers
  const diag = text.match(
    /(?:diagnosis\s*(?:is\s*|[:=-]\s*)?|diagnosed\s*with\s*|निदान\s*(?:है|[:=-])?\s*|నిర్ధారణ\s*[:=-]?\s*)(.+?)(?=\s*(?:[,.;!।]|\b(?:order|prescribe|give|start|advise|follow\s*up|followup|come\s*back|come\s*after|wapas\s*aana|phir\s*aana|medications?|medicine|tablet|capsule|syrup|lab\s*orders?|test\s*karo|approve|confirm)\b|$))/i,
  );
  if (diag && diag[1].trim()) { data.diagnosis = diag[1].trim(); confidence.diagnosis = 0.6; }

  // Medications
  const medications = extractMedications(text);
  if (medications.length > 0) { data.medications = medications; confidence.medications = 0.75; }

  // Follow-up
  const followUp = extractFollowUp(text);
  if (followUp) { data.followUpDays = followUp; confidence.followUpDays = 0.8; }

  // Lab orders
  const labTests = ['CBC', 'Blood Sugar', 'Hemoglobin', 'Creatinine', 'Urine', 'TSH', 'Cholesterol', 'Triglycerides', 'ESR', 'Platelets', 'LFT', 'KFT', 'HbA1c'];
  const foundLabs: string[] = [];
  const lower = text.toLowerCase();
  for (const lab of labTests) {
    if (hasWordMatch(lower, lab)) foundLabs.push(lab);
  }
  if ((hasWordMatch(lower, 'blood test') || text.includes('खून की जांच') || text.includes('రక్త పరీక్ష')) && !foundLabs.includes('CBC')) {
    foundLabs.push('CBC');
  }
  if ((text.includes('शुगर') || text.includes('షుగర్')) && !foundLabs.includes('Blood Sugar')) {
    foundLabs.push('Blood Sugar');
  }
  if (foundLabs.length > 0) { data.labOrders = foundLabs; confidence.labOrders = 0.7; }

  return { data, confidence };
}

function extractLab(rawText: string): { data: Record<string, unknown>; confidence: Record<string, number> } {
  const text = stripTrailingCommandTail(rawText);
  const data: Record<string, unknown> = {};
  const confidence: Record<string, number> = {};

  const labTests = ['CBC', 'Blood Sugar', 'Hemoglobin', 'Creatinine', 'Urine', 'TSH', 'Cholesterol', 'Triglycerides', 'ESR', 'Platelets'];
  const lower = text.toLowerCase();
  for (const t of labTests) {
    if (hasWordMatch(lower, t)) { data.test = t; confidence.test = 0.8; break; }
  }
  if (!data.test && (text.includes('सीबीसी') || text.includes('సీబీసీ'))) {
    data.test = 'CBC'; confidence.test = 0.8;
  } else if (!data.test && (text.includes('शुगर') || text.includes('షుగర్'))) {
    data.test = 'Blood Sugar'; confidence.test = 0.8;
  } else if (!data.test && (text.includes('हीमोग्लोबिन') || text.includes('హిమోగ్లోబిన్'))) {
    data.test = 'Hemoglobin'; confidence.test = 0.8;
  }

  const nums = extractNumbers(text);
  if (nums.length > 0) { data.value = nums[0]; confidence.value = 0.7; }

  return { data, confidence };
}

function extractPharmacy(text: string): { data: Record<string, unknown>; confidence: Record<string, number> } {
  const data: Record<string, unknown> = {};
  const confidence: Record<string, number> = {};

  const lower = text.toLowerCase();
  if (
    lower.includes('dispense all') ||
    lower.includes('sab de do') ||
    lower.includes('anni ivvu') ||
    text.includes('सभी दवा दे दो') ||
    text.includes('सारी दवा दे दो') ||
    text.includes('అన్ని మందులు ఇవ్వు')
  ) {
    data.dispensed = true; confidence.dispensed = 0.9;
  }

  return { data, confidence };
}

function extractBilling(text: string): { data: Record<string, unknown>; confidence: Record<string, number> } {
  const data: Record<string, unknown> = {};
  const confidence: Record<string, number> = {};

  const lower = text.toLowerCase();
  if (
    hasWordMatch(lower, 'confirm') ||
    hasWordMatch(lower, 'ok') ||
    lower.includes('theek hai') ||
    hasWordMatch(lower, 'sare') ||
    lower.includes('settle bill') ||
    text.includes('पुष्टि') ||
    text.includes('निर्मित') ||
    text.includes('నిర్ధారించు')
  ) {
    data.confirmed = true; confidence.confirmed = 0.8;
  }

  const payment = findInMap(text, PAYMENT_MAP);
  if (payment) { data.paymentMethod = payment; confidence.paymentMethod = 0.9; }

  return { data, confidence };
}

// ══════════════════════════════════════════════
// RuleExtractionProvider class
// ══════════════════════════════════════════════

export class RuleExtractionProvider implements ExtractionProvider {
  readonly name = 'rule';

  async extract(transcript: string, desk: Desk, _language: Language): Promise<ExtractionResult> {
    const start = Date.now();
    const normalizedTranscript = normalizeIndicDigits(transcript);

    let result: { data: Record<string, unknown>; confidence: Record<string, number> };
    switch (desk) {
      case 'reception': result = extractReception(normalizedTranscript); break;
      case 'triage': result = extractTriage(normalizedTranscript); break;
      case 'doctor': result = extractDoctor(normalizedTranscript); break;
      case 'lab': result = extractLab(normalizedTranscript); break;
      case 'pharmacy': result = extractPharmacy(normalizedTranscript); break;
      case 'billing': result = extractBilling(normalizedTranscript); break;
      default: result = { data: {}, confidence: {} };
    }

    return {
      data: result.data,
      confidence: result.confidence,
      provider: 'rule',
      latencyMs: Date.now() - start,
    };
  }
}

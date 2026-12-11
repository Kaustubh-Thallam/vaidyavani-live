// ══════════════════════════════════════════════
// End-to-End WhatsApp Journey Service & Pictorial Medicine Card SVG Renderer
// Fires timestamped WhatsApp stage updates across every visit transition and renders
// simple, low-literacy friendly Morning / Afternoon / Night / SOS Medicine Cards.
// ══════════════════════════════════════════════

import crypto from 'node:crypto';
import {
  BAG_SLOTS,
  DEFAULT_HOSPITAL_TIMEZONE,
  buildDoseSchedule,
  formatShortOpToken,
  type BagSlot,
  type Language,
  type NotificationEventType,
  type PillColour,
  type PillShape,
  type VisitState,
} from '@vaidyavani/shared';
import { Visit } from '../models/Visit.js';
import { Patient } from '../models/Patient.js';
import { Hospital } from '../models/Hospital.js';
import { User } from '../models/User.js';
import { Consultation } from '../models/Consultation.js';
import { Dispense } from '../models/Dispense.js';
import { Drug } from '../models/Drug.js';
import { Bill } from '../models/Bill.js';
import { NotificationOutbox } from '../models/NotificationOutbox.js';
import { enqueueTurnNotification } from './notification-orchestrator.js';
import { buildMedicineHubShortUrl, buildPublicUrl, buildTrackerShortUrl, normalizeCrockfordCode } from './short-code.js';
import { formatNameInitials } from '../sockets/index.js';
import { env } from '../config/env.js';
import { resolveHospitalFeatures } from '../utils/hospital-features.js';

function fmtIstTimestamp(date: Date, timeZone = DEFAULT_HOSPITAL_TIMEZONE): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      day: '2-digit',
      month: 'short',
    }).format(date);
  } catch {
    return date.toISOString().slice(11, 16);
  }
}

export function signMedicineCardPreviewToken(medicineCode: string, hospitalId: string): string {
  const code = normalizeCrockfordCode(medicineCode);
  const exp = Math.floor(Date.now() / 1000) + 7 * 24 * 3600;
  const payload = `${code}:${hospitalId}:${exp}`;
  const sig = crypto.createHmac('sha256', env.JWT_ACCESS_SECRET).update(payload).digest('hex').slice(0, 24);
  return `${exp}.${sig}`;
}

export function verifyMedicineCardPreviewToken(medicineCode: string, hospitalId: string, token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const exp = Number(parts[0]);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const code = normalizeCrockfordCode(medicineCode);
  const payload = `${code}:${hospitalId}:${exp}`;
  const expectedSig = crypto.createHmac('sha256', env.JWT_ACCESS_SECRET).update(payload).digest('hex').slice(0, 24);
  const a = Buffer.from(parts[1], 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const STAGE_COPY: Record<
  VisitState,
  Record<Language, string>
> = {
  REGISTERED: {
    en: 'Checked in at Reception',
    hi: 'रिसेप्शन पर पंजीकरण पूरा हुआ',
    te: 'రిసెప్షన్‌లో నమోదు పూర్తయింది',
  },
  TRIAGED: {
    en: 'Vitals checked · Waiting for Doctor',
    hi: 'जांच (वाइटल्स) पूरी · डॉक्टर की प्रतीक्षा',
    te: 'పరీక్షలు పూర్తయ్యాయి · డాక్టర్ కోసం వేచి ఉన్నారు',
  },
  WITH_DOCTOR: {
    en: 'Now inside Doctor Cabin',
    hi: 'अब डॉक्टर के कक्ष में जांच जारी है',
    te: 'ఇప్పుడు డాక్టర్ గదిలో ఉన్నారు',
  },
  LAB_PENDING: {
    en: 'Sent to Lab Counter for tests',
    hi: 'लैब जांच के लिए भेजा गया',
    te: 'ల్యాబ్ పరీక్షల కోసం పంపబడింది',
  },
  DOCTOR_REVIEW: {
    en: 'Lab reports ready · Doctor review',
    hi: 'लैब रिपोर्ट तैयार · डॉक्टर समीक्षा',
    te: 'ల్యాబ్ రిపోర్ట్ సిద్ధం · డాక్టర్ సమీక్ష',
  },
  PHARMACY: {
    en: 'Prescription ready · Proceed to Pharmacy',
    hi: 'प्रिस्क्रिप्शन तैयार · फार्मेसी काउंटर जाएं',
    te: 'మందుల చీటీ సిద్ధం · ఫార్మసీకి వెళ్ళండి',
  },
  BILLING: {
    en: 'Medicines packed · Proceed to Billing',
    hi: 'दवाएं पैक · बिलिंग काउंटर जाएं',
    te: 'మందులు సిద్ధం · బిల్లింగ్ కౌంటర్‌కు వెళ్ళండి',
  },
  COMPLETED: {
    en: 'OPD Visit completed · Get well soon!',
    hi: 'ओपीडी यात्रा पूरी हुई · शीघ्र स्वस्थ हों!',
    te: 'ఓపీడీ సందర్శన పూర్తయింది · త్వరగా కోలుకోండి!',
  },
  NO_SHOW: {
    en: 'Marked absent at turn · Reply 1 or tap I am here to rejoin',
    hi: 'बारी पर अनुपस्थित · वापस जुड़ने के लिए 1 भेजें',
    te: 'మీ వంతుకు లేరు · తిరిగి చేరడానికి 1 అని పంపండి',
  },
  ABANDONED: {
    en: 'Visit closed',
    hi: 'विज़िट बंद हुई',
    te: 'సందర్శన ముగిసింది',
  },
};

export async function notifyVisitStageWhatsapp(params: {
  hospitalId: string;
  visitId: string;
  fromState?: VisitState;
  toState: VisitState;
  timestamp?: Date;
  version?: number;
  extraNote?: string;
  simulateOnly?: boolean;
}): Promise<void> {
  try {
    const [visit, hospital] = await Promise.all([
      Visit.findOne({ _id: params.visitId, hospitalId: params.hospitalId })
        .select('patientId assignedDoctor dailyToken opNumber shortToken trackerCode medicineCode etaCache version isDemoSeed')
        .lean(),
      Hospital.findById(params.hospitalId).select('name settings.timezone settings.whatsappJourney settings.features').lean(),
    ]);
    if (!visit || !hospital) return;
    if (!resolveHospitalFeatures(hospital.settings).turnTracker) return;
    if (hospital.settings?.whatsappJourney?.everyStage === false) return;

    const [patient, doctor] = await Promise.all([
      Patient.findById(visit.patientId)
        .select('name token phone caregiver preferredLanguage consents')
        .lean(),
      visit.assignedDoctor
        ? User.findById(visit.assignedDoctor).select('name roomNumber department').lean()
        : Promise.resolve(null),
    ]);

    if (!patient) return;
    const recipientPhone = patient.phone || patient.caregiver?.phone;
    const consentGranted = Boolean(patient.consents?.notifications?.granted);
    const lang = (patient.preferredLanguage || 'en') as Language;
    const tz = hospital.settings?.timezone || DEFAULT_HOSPITAL_TIMEZONE;
    const tsLabel = fmtIstTimestamp(params.timestamp || new Date(), tz);
    const shortToken = visit.shortToken || formatShortOpToken(visit.opNumber, visit.dailyToken || patient.token);
    const trackerUrl = visit.trackerCode ? buildTrackerShortUrl(visit.trackerCode) : '';
    const hubUrl = visit.medicineCode ? buildMedicineHubShortUrl(visit.medicineCode) : '';
    const stageText = STAGE_COPY[params.toState]?.[lang] || STAGE_COPY[params.toState]?.en || params.toState;
    const cabinText = doctor?.roomNumber ? ` · ${doctor.roomNumber}` : '';
    const etaText =
      visit.etaCache?.p50Minutes != null && ['REGISTERED', 'TRIAGED'].includes(params.toState)
        ? ` · Est ${visit.etaCache.p50Minutes}–${visit.etaCache.p80Minutes}m`
        : '';

    let billLine = '';
    if (params.toState === 'COMPLETED') {
      const bill = await Bill.findOne({ visitId: params.visitId }).select('total paymentMethod status').lean();
      if (bill) {
        billLine = ` · Paid ₹${bill.total} (${(bill.paymentMethod || 'cash').toUpperCase()})`;
      }
    }

    const linkTail =
      params.toState === 'PHARMACY' || params.toState === 'BILLING' || params.toState === 'COMPLETED'
        ? hubUrl || trackerUrl
        : trackerUrl;

    const message = `${hospital.name} | ${shortToken} (${tsLabel}): ${stageText}${cabinText}${etaText}${billLine}${params.extraNote ? ` · ${params.extraNote}` : ''}${linkTail ? ` · ${linkTail}` : ''}`;

    const eventType = params.toState as NotificationEventType;
    const ver = params.version ?? visit.version ?? 0;

    await enqueueTurnNotification({
      hospitalId: params.hospitalId,
      visitId: params.visitId,
      patientId: patient._id.toString(),
      idempotencyKey: `${params.visitId}:WA_STAGE:${params.toState}:${ver}`,
      eventType,
      preferredChannel: 'whatsapp',
      recipientPhone,
      recipientLabel: `${formatNameInitials(patient.name)} (Patient)`,
      consentGranted,
      language: lang,
      message,
      templateId: `WA_STAGE_${params.toState}`,
      metadata: {
        stage: params.toState,
        timestampIso: (params.timestamp || new Date()).toISOString(),
        timestampIst: tsLabel,
        shortToken,
        roomNumber: doctor?.roomNumber,
        doctorName: doctor?.name,
        trackerUrl: trackerUrl || undefined,
        medicineHubUrl: hubUrl || undefined,
        simulateOnly: params.simulateOnly ?? Boolean((visit as any).isDemoSeed),
      },
    });
  } catch {
    // WhatsApp telemetry never fails clinical state transitions
  }
}

export async function enqueueMedicineCardWhatsapp(params: {
  hospitalId: string;
  visitId: string;
  medicineCode?: string;
  simulateOnly?: boolean;
}): Promise<void> {
  try {
    const [visit, hospital, consultation] = await Promise.all([
      Visit.findOne({ _id: params.visitId, hospitalId: params.hospitalId })
        .select('patientId dailyToken opNumber shortToken medicineCode isDemoSeed')
        .lean(),
      Hospital.findById(params.hospitalId).select('name settings.timezone settings.whatsappJourney settings.features').lean(),
      Consultation.findOne({ visitId: params.visitId }).select('medications').lean(),
    ]);
    const medCode = params.medicineCode || visit?.medicineCode;
    if (!visit || !hospital || !medCode || !consultation?.medications?.length) return;
    if (!resolveHospitalFeatures(hospital.settings).kitWorkflow) return;
    if (hospital.settings?.whatsappJourney?.sendMedicineCards === false) return;

    const patient = await Patient.findById(visit.patientId)
      .select('name token phone caregiver preferredLanguage consents')
      .lean();
    if (!patient) return;

    const lang = (patient.preferredLanguage || 'en') as Language;
    const tz = hospital.settings?.timezone || DEFAULT_HOSPITAL_TIMEZONE;
    const tsLabel = fmtIstTimestamp(new Date(), tz);
    const shortToken = visit.shortToken || formatShortOpToken(visit.opNumber, visit.dailyToken || patient.token);
    const hubUrl = buildMedicineHubShortUrl(medCode);
    const cardToken = signMedicineCardPreviewToken(medCode, params.hospitalId);
    const cardSvgUrl = buildPublicUrl(`/api/v1/medicine-hub/${medCode}/card.svg?token=${encodeURIComponent(cardToken)}&lang=${lang}`);
    const cardPngUrl = buildPublicUrl(`/api/v1/medicine-hub/${medCode}/card.png?token=${encodeURIComponent(cardToken)}&lang=${lang}`);

    const slotHeadline =
      lang === 'hi'
        ? `आपकी रंगीन दवा पट्टी कार्ड (Medicine Card) तैयार है (${tsLabel})। चित्र और आवाज़ में देखने के लिए खोलें: ${hubUrl}`
        : lang === 'te'
          ? `మీ రంగుల మందుల కార్డ్ సిద్ధంగా ఉంది (${tsLabel}). చిత్రాలు మరియు వాయిస్ గైడ్ కోసం తెరవండి: ${hubUrl}`
          : `Your Pictorial Medicine Card is ready (${tsLabel}). Tap for colour slots, pill pictures & voice guide: ${hubUrl}`;

    await enqueueTurnNotification({
      hospitalId: params.hospitalId,
      visitId: params.visitId,
      patientId: patient._id.toString(),
      idempotencyKey: `${params.visitId}:WA_MEDICINE_CARD:${medCode}`,
      eventType: 'MEDICINE_CARD',
      preferredChannel: 'whatsapp',
      recipientPhone: patient.phone || patient.caregiver?.phone,
      recipientLabel: `${formatNameInitials(patient.name)} (Patient)`,
      consentGranted: Boolean(patient.consents?.notifications?.granted),
      language: lang,
      message: `${hospital.name} · ${shortToken}: ${slotHeadline}`,
      templateId: 'WA_DAWA_SAATHI_CARD',
      mediaCardUrl: cardPngUrl,
      metadata: {
        medicineCode: medCode,
        medicineHubUrl: hubUrl,
        cardSvgUrl,
        cardPngUrl,
        timestampIst: tsLabel,
        simulateOnly: params.simulateOnly ?? Boolean((visit as any).isDemoSeed),
      },
    });
  } catch {
    // Non-fatal
  }
}

const PILL_COLOUR_HEX: Record<PillColour, { fill: string; stroke: string; label: string }> = {
  white: { fill: '#FFFFFF', stroke: '#334155', label: 'White' },
  cream: { fill: '#FEF3C7', stroke: '#78350F', label: 'Cream' },
  yellow: { fill: '#FACC15', stroke: '#854D0E', label: 'Yellow' },
  orange: { fill: '#FB923C', stroke: '#9A3412', label: 'Orange' },
  pink: { fill: '#F472B6', stroke: '#9D174D', label: 'Pink' },
  blue: { fill: '#38BDF8', stroke: '#075985', label: 'Blue' },
  green: { fill: '#34D399', stroke: '#065F46', label: 'Green' },
  brown: { fill: '#B45309', stroke: '#451A03', label: 'Brown' },
  'two-tone': { fill: '#EF4444', stroke: '#1E293B', label: 'Two-tone' },
};

const SLOT_STYLE: Record<BagSlot, { bg: string; border: string; title: Record<Language, string>; icon: string }> = {
  morning: { bg: '#FEF9C3', border: '#CA8A04', title: { en: 'MORNING (8–10 AM)', hi: 'सुबह (8–10 बजे)', te: 'ఉదయం (8–10 గం.)' }, icon: '☀' },
  afternoon: { bg: '#FFEDD5', border: '#EA580C', title: { en: 'AFTERNOON (1–2:30 PM)', hi: 'दोपहर (1–2:30 बजे)', te: 'మధ్యాహ్నం (1–2:30)' }, icon: '☼' },
  night: { bg: '#E0E7FF', border: '#4338CA', title: { en: 'NIGHT (8–9:30 PM)', hi: 'रात (8–9:30 बजे)', te: 'రాత్రి (8–9:30 గం.)' }, icon: '☾' },
  sos: { bg: '#F1F5F9', border: '#475569', title: { en: 'ONLY IF NEEDED', hi: 'जरूरत पड़ने पर', te: 'అవసరమైతేనే' }, icon: '✚' },
};

function escXml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderMiniPillSvg(shape: PillShape = 'round', colour: PillColour = 'white', x: number, y: number): string {
  const c = PILL_COLOUR_HEX[colour] || PILL_COLOUR_HEX.white;
  if (shape === 'capsule') {
    return `<g transform="translate(${x},${y})"><rect x="2" y="8" width="14" height="12" rx="6" fill="${c.fill}" stroke="${c.stroke}" stroke-width="2"/><rect x="16" y="8" width="14" height="12" rx="6" fill="#F8FAFC" stroke="${c.stroke}" stroke-width="2"/></g>`;
  }
  if (shape === 'oval' || shape === 'oblong') {
    return `<g transform="translate(${x},${y})"><ellipse cx="16" cy="14" rx="13" ry="8" fill="${c.fill}" stroke="${c.stroke}" stroke-width="2"/></g>`;
  }
  if (shape === 'liquid' || shape === 'dropper') {
    return `<g transform="translate(${x},${y})"><rect x="10" y="3" width="12" height="22" rx="3" fill="${c.fill}" stroke="${c.stroke}" stroke-width="2"/><text x="16" y="18" font-size="7" text-anchor="middle" fill="#0F172A" font-weight="bold">ml</text></g>`;
  }
  return `<g transform="translate(${x},${y})"><circle cx="16" cy="14" r="11" fill="${c.fill}" stroke="${c.stroke}" stroke-width="2"/><line x1="8" y1="14" x2="24" y2="14" stroke="${c.stroke}" stroke-width="1.4"/></g>`;
}

/**
 * Generates an accessible, large-print SVG Medicine Card suitable for WhatsApp media attachment
 * and low-literacy visual comprehension. Never assumes external fonts/CDNs.
 */
export async function buildMedicineCardSvgForCode(
  code: string,
  lang: Language = 'en',
): Promise<{ svg: string; hospitalId: string }> {
  const normalized = normalizeCrockfordCode(code);
  const visit = await Visit.findOne({ medicineCode: normalized }).lean();
  if (!visit) throw new Error('Medicine Hub not found');

  const [hospital, patient, consultation, latestDispense] = await Promise.all([
    Hospital.findById(visit.hospitalId).select('name settings.timezone').lean(),
    Patient.findById(visit.patientId).select('name age ageMonths preferredLanguage').lean(),
    Consultation.findOne({ visitId: visit._id }).lean(),
    Dispense.findOne({ visitId: visit._id }).sort({ createdAt: -1 }).lean(),
  ]);

  const meds = consultation?.medications || [];
  const drugCodes = meds.map((m) => m.drugCode).filter(Boolean);
  const drugs = drugCodes.length ? await Drug.find({ hospitalId: visit.hospitalId, code: { $in: drugCodes } }).lean() : [];
  const drugByCode = new Map(drugs.map((d) => [d.code, d]));

  const appearanceByCode: Record<string, { shape: PillShape; colour: PillColour }> = {};
  for (const d of drugs) {
    const alloc = latestDispense?.batchAllocations?.find((a: any) => a.drugCode === d.code && a.appearance);
    if (alloc?.appearance) {
      appearanceByCode[d.code] = alloc.appearance;
    } else if (Array.isArray(d.batches) && d.batches[0]?.appearance) {
      appearanceByCode[d.code] = d.batches[0].appearance;
    }
  }

  const schedule = buildDoseSchedule(
    meds.map((m) => {
      const d = drugByCode.get(m.drugCode);
      return {
        drugCode: m.drugCode,
        name: m.name,
        doseMg: m.doseMg,
        dosageForm: (m.dosageForm || d?.dosageForm) as any,
        strengthLabel: m.strengthLabel || d?.strengthLabel,
        quantityPerDose: m.quantityPerDose,
        unit: (m.unit || d?.unit) as any,
        packSize: d?.packSize ?? 1,
        foodRelation: m.foodRelation as any,
        frequency: m.frequency,
        days: m.days,
        instructions: m.instructions,
        appearance: appearanceByCode[m.drugCode],
        clinicalStatus: d?.clinicalStatus as any,
      };
    }),
    { language: lang, timezone: hospital?.settings?.timezone },
    latestDispense?.dispensedAt || consultation?.approvedAt || new Date(),
  );

  const activeSlots = BAG_SLOTS.filter((s) => (schedule.slots[s] || []).length > 0);
  const totalRows = activeSlots.reduce((acc, s) => acc + Math.max(1, schedule.slots[s].length), 0);
  const height = Math.max(260, 120 + activeSlots.length * 46 + totalRows * 48 + 44);
  const firstName = String(patient?.name || 'Patient').split(/\s+/)[0];
  const shortTok = visit.shortToken || formatShortOpToken(visit.opNumber, visit.dailyToken);

  let y = 96;
  const blocks: string[] = [];

  for (const slot of activeSlots) {
    const st = SLOT_STYLE[slot];
    const items = schedule.slots[slot];
    const boxH = 38 + items.length * 46;
    blocks.push(
      `<rect x="20" y="${y}" width="560" height="${boxH}" rx="14" fill="${st.bg}" stroke="${st.border}" stroke-width="2.5"/>`,
      `<text x="36" y="${y + 25}" font-family="Inter,Noto Sans Devanagari,Noto Sans Telugu,sans-serif" font-size="16" font-weight="bold" fill="#17201D">${escXml(st.icon)} ${escXml(st.title[lang] || st.title.en)}</text>`,
    );
    let itemY = y + 40;
    for (const d of items) {
      const shape = d.appearance?.shape || 'round';
      const colour = d.appearance?.colour || 'white';
      const foodTxt =
        d.foodRelation === 'before_food' || d.foodRelation === 'empty_stomach'
          ? (lang === 'hi' ? 'खाने से पहले' : lang === 'te' ? 'భోజనానికి ముందు' : 'Before food')
          : (lang === 'hi' ? 'खाने के बाद' : lang === 'te' ? 'భోజనం తర్వాత' : 'After food');
      blocks.push(
        `<rect x="34" y="${itemY}" width="532" height="38" rx="10" fill="#FFFFFF" fill-opacity="0.92"/>`,
        renderMiniPillSvg(shape, colour, 42, itemY + 5),
        `<text x="86" y="${itemY + 18}" font-family="Inter,Noto Sans Devanagari,Noto Sans Telugu,sans-serif" font-size="14" font-weight="bold" fill="#17201D">${escXml(d.name)}</text>`,
        `<text x="86" y="${itemY + 33}" font-family="Inter,Noto Sans Devanagari,Noto Sans Telugu,sans-serif" font-size="12" fill="#0B4F44" font-weight="bold">${escXml(d.quantityDisplay)} · ${escXml(foodTxt)} · ${d.days}d</text>`,
      );
      itemY += 46;
    }
    y += boxH + 14;
  }

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="600" height="${height}" viewBox="0 0 600 ${height}">
  <rect width="600" height="${height}" rx="20" fill="#FFFCE8"/>
  <rect x="0" y="0" width="600" height="78" rx="20" fill="#0B4F44"/>
  <text x="24" y="34" font-family="Georgia,serif" font-size="22" font-weight="bold" fill="#FFFCE8">${escXml(hospital?.name || 'VaidyaVani')} · Dawa Saathi Card</text>
  <text x="24" y="58" font-family="Inter,sans-serif" font-size="13" fill="#C0E8E0">${escXml(firstName)} · ${escXml(shortTok)} · Audio Hub: /m/${escXml(normalized)}</text>
  ${blocks.join('\n  ')}
  <text x="300" y="${height - 16}" text-anchor="middle" font-family="Inter,sans-serif" font-size="11" fill="#17201D">Tap /m/${escXml(normalized)} with your 4-digit PIN for voice read-aloud &amp; Pill Finder</text>
</svg>`;

  return { svg, hospitalId: visit.hospitalId.toString() };
}

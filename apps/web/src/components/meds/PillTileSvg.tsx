// Deterministic offline SVG pill & food-timing pictograms (no CDN requests).
import type { BagSlot, FoodRelation, Language, PillColour, PillShape } from '@vaidyavani/shared';

const COLOUR_HEX: Record<PillColour, { fill: string; secondary?: string; stroke: string }> = {
  white: { fill: '#FFFFFF', stroke: '#334155' },
  cream: { fill: '#FEF3C7', stroke: '#78350F' },
  yellow: { fill: '#FACC15', stroke: '#854D0E' },
  orange: { fill: '#FB923C', stroke: '#9A3412' },
  pink: { fill: '#F472B6', stroke: '#9D174D' },
  blue: { fill: '#38BDF8', stroke: '#075985' },
  green: { fill: '#34D399', stroke: '#065F46' },
  brown: { fill: '#B45309', stroke: '#451A03' },
  'two-tone': { fill: '#EF4444', secondary: '#FDE68A', stroke: '#1E293B' },
};

export function PillTileSvg({
  shape = 'round',
  colour = 'white',
  size = 36,
  className = '',
  label,
}: {
  shape?: PillShape;
  colour?: PillColour;
  size?: number;
  className?: string;
  label?: string;
}) {
  const palette = COLOUR_HEX[colour] || COLOUR_HEX.white;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      role="img"
      aria-label={label || `${colour} ${shape}`}
      className={`shrink-0 ${className}`}
    >
      {shape === 'round' && (
        <g>
          <circle cx="20" cy="20" r="14" fill={palette.fill} stroke={palette.stroke} strokeWidth="2.4" />
          <line x1="10" y1="20" x2="30" y2="20" stroke={palette.stroke} strokeWidth="1.6" strokeOpacity="0.65" />
          <circle cx="15" cy="14" r="2.2" fill="#FFFFFF" fillOpacity="0.55" />
        </g>
      )}
      {shape === 'oval' && (
        <g>
          <ellipse cx="20" cy="20" rx="16" ry="10" fill={palette.fill} stroke={palette.stroke} strokeWidth="2.4" />
          <line x1="20" y1="11" x2="20" y2="29" stroke={palette.stroke} strokeWidth="1.5" strokeOpacity="0.6" />
        </g>
      )}
      {shape === 'oblong' && (
        <g>
          <rect x="4" y="12" width="32" height="16" rx="8" fill={palette.fill} stroke={palette.stroke} strokeWidth="2.4" />
          <line x1="20" y1="13" x2="20" y2="27" stroke={palette.stroke} strokeWidth="1.5" strokeOpacity="0.55" />
        </g>
      )}
      {shape === 'square' && (
        <g>
          <rect x="8" y="8" width="24" height="24" rx="4" fill={palette.fill} stroke={palette.stroke} strokeWidth="2.4" />
          <line x1="12" y1="20" x2="28" y2="20" stroke={palette.stroke} strokeWidth="1.5" strokeOpacity="0.5" />
        </g>
      )}
      {shape === 'capsule' && (
        <g transform="rotate(-25 20 20)">
          <rect x="4" y="13" width="16" height="14" rx="7" fill={palette.fill} stroke={palette.stroke} strokeWidth="2.2" />
          <rect
            x="20"
            y="13"
            width="16"
            height="14"
            rx="7"
            fill={palette.secondary || '#F8FAFC'}
            stroke={palette.stroke}
            strokeWidth="2.2"
          />
          <line x1="20" y1="13" x2="20" y2="27" stroke={palette.stroke} strokeWidth="2" />
        </g>
      )}
      {shape === 'liquid' && (
        <g>
          <rect x="16" y="4" width="8" height="6" rx="1.5" fill="#334155" />
          <path d="M14 11 H26 L29 17 V34 C29 35.5 27.8 36.5 26 36.5 H14 C12.2 36.5 11 35.5 11 34 V17 Z" fill={palette.fill} stroke={palette.stroke} strokeWidth="2.2" />
          <rect x="14" y="21" width="12" height="8" rx="1.5" fill="#FFFFFF" fillOpacity="0.85" />
          <text x="20" y="27" textAnchor="middle" fontSize="6.5" fontWeight="700" fill="#0F172A">ml</text>
        </g>
      )}
      {shape === 'dropper' && (
        <g>
          <rect x="17" y="4" width="6" height="7" rx="3" fill="#334155" />
          <path d="M15 11 H25 L26 24 L20 34 L14 24 Z" fill={palette.fill} stroke={palette.stroke} strokeWidth="2.2" />
          <circle cx="20" cy="36" r="2.2" fill="#0284C7" />
        </g>
      )}
    </svg>
  );
}

export const FOOD_LABELS: Record<FoodRelation, Record<Language, string>> = {
  before_food: { en: 'Before food (20–30m)', hi: 'खाने से पहले', te: 'భోజనానికి ముందు' },
  empty_stomach: { en: 'Empty stomach', hi: 'खाली पेट', te: 'ఖాళీ కడుపుతో' },
  after_food: { en: 'After food', hi: 'खाने के बाद', te: 'భోజనం తర్వాత' },
  with_food: { en: 'With meal', hi: 'खाने के साथ', te: 'భోజనంతో పాటు' },
  anytime: { en: 'Anytime', hi: 'किसी भी समय', te: 'ఎప్పుడైనా' },
};

export function FoodPictogramSvg({
  relation,
  language = 'en',
  size = 24,
}: {
  relation: FoodRelation;
  language?: Language;
  size?: number;
}) {
  const label = FOOD_LABELS[relation]?.[language] || FOOD_LABELS.after_food.en;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium">
      <svg width={size} height={size} viewBox="0 0 28 28" aria-hidden="true" className="shrink-0">
        {relation === 'empty_stomach' ? (
          <g>
            <path d="M8 5 H20 L18.5 23 H9.5 Z" fill="#E0F2FE" stroke="#0369A1" strokeWidth="1.8" />
            <path d="M9.5 14 H18.5" stroke="#0284C7" strokeWidth="1.6" />
          </g>
        ) : (
          <g>
            <circle cx="15" cy="14" r="8" fill="#FEF9C3" stroke="#854D0E" strokeWidth="1.7" />
            <circle cx="15" cy="14" r="4" fill="#FDE047" />
            {relation === 'before_food' && (
              <path d="M3 8 L7 14 L3 20" fill="none" stroke="#B91C1C" strokeWidth="2.2" strokeLinecap="round" />
            )}
            {relation === 'after_food' && (
              <path d="M24 8 L27 14 L24 20" fill="none" stroke="#15803D" strokeWidth="2.2" strokeLinecap="round" />
            )}
            {relation === 'with_food' && (
              <circle cx="15" cy="14" r="2" fill="#1D4ED8" />
            )}
          </g>
        )}
      </svg>
      <span>{label}</span>
    </span>
  );
}

export const SLOT_VISUAL_META: Record<
  BagSlot,
  {
    colorHex: string;
    bgClass: string;
    borderClass: string;
    badgeTextClass: string;
    labels: Record<Language, string>;
    timeHint: Record<Language, string>;
    symbol: string;
  }
> = {
  morning: {
    colorHex: '#EAB308',
    bgClass: 'bg-amber-50 dark:bg-amber-950/30',
    borderClass: 'border-amber-400 dark:border-amber-600',
    badgeTextClass: 'text-amber-900 dark:text-amber-200',
    labels: { en: 'Morning Bag', hi: 'सुबह की थैली', te: 'ఉదయం ప్యాక్' },
    timeHint: { en: '08:00 AM – 10:00 AM', hi: 'सुबह 8–10 बजे', te: 'ఉదయం 8–10 గం.' },
    symbol: '☀',
  },
  afternoon: {
    colorHex: '#F97316',
    bgClass: 'bg-orange-50 dark:bg-orange-950/30',
    borderClass: 'border-orange-400 dark:border-orange-600',
    badgeTextClass: 'text-orange-900 dark:text-orange-200',
    labels: { en: 'Afternoon Bag', hi: 'दोपहर की थैली', te: 'మధ్యాహ్నం ప్యాక్' },
    timeHint: { en: '01:00 PM – 02:30 PM', hi: 'दोपहर 1–2:30 बजे', te: 'మధ్యాహ్నం 1–2:30 గం.' },
    symbol: '☼',
  },
  night: {
    colorHex: '#4F46E5',
    bgClass: 'bg-indigo-50 dark:bg-indigo-950/30',
    borderClass: 'border-indigo-400 dark:border-indigo-600',
    badgeTextClass: 'text-indigo-900 dark:text-indigo-200',
    labels: { en: 'Night Bag', hi: 'रात की थैली', te: 'రాత్రి ప్యాక్' },
    timeHint: { en: '08:00 PM – 09:00 PM', hi: 'रात 8–9 बजे', te: 'రాత్రి 8–9 గం.' },
    symbol: '☾',
  },
  sos: {
    colorHex: '#64748B',
    bgClass: 'bg-slate-100 dark:bg-slate-800/60',
    borderClass: 'border-slate-400 dark:border-slate-600',
    badgeTextClass: 'text-slate-900 dark:text-slate-200',
    labels: { en: 'Only If Needed (SOS)', hi: 'ज़रूरत पड़ने पर', te: 'అవసరమైనప్పుడు మాత్రమే' },
    timeHint: { en: 'Observe minimum gap', hi: 'कम से कम अंतर रखें', te: 'కనీస సమయ విరామం పాటించండి' },
    symbol: '✚',
  },
};

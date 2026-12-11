import type { BagSlot, Language } from '@vaidyavani/shared';
import { BAG_SLOTS } from '@vaidyavani/shared';
import { PillTileSvg, FoodPictogramSvg, SLOT_VISUAL_META } from '../meds/PillTileSvg';
import { QrCodeSvg } from '../QrCodeSvg';

export interface SlotBagPrintViewProps {
  hospital?: { name?: string; phone?: string };
  patient?: { name?: string; uhid?: string; age?: number; preferredLanguage?: Language };
  medicineCode?: string;
  schedulePlan?: {
    slots?: Record<BagSlot, any[]>;
    honestFit?: { recommendedFormat?: string; reason?: string };
    outOfScopeItems?: Array<{ drugCode: string; name: string; reason: string }>;
  };
  language?: Language;
  printedWithUnverifiedOverride?: boolean;
}

export function SlotBagPrintView({
  hospital,
  patient,
  medicineCode,
  schedulePlan,
  language = 'en',
  printedWithUnverifiedOverride = false,
}: SlotBagPrintViewProps) {
  if (!schedulePlan?.slots) return null;

  const firstName = String(patient?.name || 'Patient').trim().split(/\s+/)[0] || 'Patient';
  const hubUrl =
    medicineCode && typeof window !== 'undefined'
      ? `${window.location.origin}/m/${medicineCode}`
      : medicineCode
        ? `/m/${medicineCode}`
        : '';

  const nonEmptySlots = BAG_SLOTS.filter((slot) => (schedulePlan.slots?.[slot] || []).length > 0);
  if (nonEmptySlots.length === 0) return null;

  return (
    <div
      data-testid="slot-bag-print-view"
      className="hidden print:block print-a4 font-indic bg-white text-black p-4 space-y-4"
    >
      <div className="border-b-2 border-black pb-2 flex items-center justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider">{hospital?.name || 'VaidyaVani OPD Pharmacy'}</p>
          <h1 className="text-base font-bold">
            Dawa Saathi Slot Bag Stickers · {firstName}
            {patient?.age != null ? ` (${patient.age}y)` : ''}
          </h1>
          <p className="text-[11px] font-mono">
            {patient?.uhid ? `UHID: ${patient.uhid} · ` : ''}
            {medicineCode ? `Medicine Hub: /m/${medicineCode}` : ''}
          </p>
        </div>
        {hubUrl && <QrCodeSvg value={hubUrl} size={64} label="Medicine Hub QR" />}
      </div>

      {printedWithUnverifiedOverride && (
        <div className="border-2 border-black bg-amber-100 px-3 py-1.5 text-xs font-bold">
          UNVERIFIED FORMULARY OVERRIDE RECORDED IN AUDIT LOG
        </div>
      )}

      {schedulePlan.honestFit?.recommendedFormat === 'strip_stickers_and_weekly_organizer' && (
        <div className="border border-black px-3 py-1.5 text-xs">
          <strong>Course &gt;14d / &gt;5 drugs:</strong> Use strip stickers &amp; weekly pill organizer as primary guide.
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {nonEmptySlots.map((slot) => {
          const meta = SLOT_VISUAL_META[slot];
          const doses = schedulePlan.slots![slot] || [];
          return (
            <section
              key={slot}
              className="border-2 border-black rounded-lg p-3 break-inside-avoid"
              style={{ borderLeftWidth: '8px', borderLeftColor: meta.colorHex }}
            >
              <header className="flex items-center justify-between border-b border-black pb-1.5 mb-2">
                <div>
                  <span className="text-sm font-bold block">
                    {meta.symbol} {meta.labels[language]} / {meta.labels.en}
                  </span>
                  <span className="text-[10px]">{meta.timeHint[language]}</span>
                </div>
                <span className="font-mono text-xs font-bold border border-black px-1.5 py-0.5">
                  {firstName} · {doses[0]?.daysLeft ?? doses[0]?.days ?? 1}d
                </span>
              </header>

              <ul className="space-y-2">
                {doses.map((dose: any, idx: number) => (
                  <li key={`${dose.drugCode}-${idx}`} className="flex items-start gap-2.5 text-xs border-b border-dashed border-gray-400 pb-1.5 last:border-none">
                    <PillTileSvg
                      shape={dose.appearance?.shape || 'round'}
                      colour={dose.appearance?.colour || 'white'}
                      size={32}
                    />
                    <div className="flex-1 min-w-0">
                      <p className="font-bold text-sm leading-tight">{dose.name}</p>
                      <p className="text-xs font-semibold">{dose.quantityDisplay} · {dose.strengthLabel}</p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2">
                        <FoodPictogramSvg relation={dose.foodRelation || 'after_food'} language={language} size={18} />
                        {dose.dailyMaxText && <span className="text-[10px] font-bold">({dose.dailyMaxText})</span>}
                      </div>
                      {dose.needsPharmacistCounselling && (
                        <p className="text-[10px] font-bold mt-0.5">
                          COUNSELLING AT COUNTER: {dose.counsellingReason}
                        </p>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      {hospital?.phone && (
        <p className="text-[10px] text-center border-t border-black pt-2">
          Lost bag or confused? Give a missed call to {hospital.phone} or open /m/{medicineCode} with your 4-digit PIN.
        </p>
      )}
    </div>
  );
}

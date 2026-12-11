import { useState } from 'react';
import { CheckCircle2, AlertTriangle, ShieldCheck } from 'lucide-react';
import { Badge, Card } from './index';
import type { BagSlot } from '@vaidyavani/shared';

interface SlotPlanEntry {
  slot: BagSlot;
  items: Array<{
    drugCode: string;
    name: string;
    quantityPerDose?: number;
    unit?: string;
    foodRelation?: string;
  }>;
}

interface StripToBagGuardProps {
  slots: SlotPlanEntry[];
  onAllMatched?: (matchedSlots: BagSlot[]) => void;
}

const SLOT_LABELS: Record<BagSlot, { label: string; emoji: string; accent: string }> = {
  morning: { label: 'Morning', emoji: '☀️', accent: 'border-amber-400 bg-amber-50 dark:bg-amber-950/30' },
  afternoon: { label: 'Afternoon', emoji: '🌤️', accent: 'border-orange-400 bg-orange-50 dark:bg-orange-950/30' },
  night: { label: 'Night', emoji: '🌙', accent: 'border-indigo-400 bg-indigo-50 dark:bg-indigo-950/30' },
  sos: { label: 'SOS / Pain', emoji: '🆘', accent: 'border-rose-400 bg-rose-50 dark:bg-rose-950/30' },
};

function playMismatchBeep() {
  try {
    if (typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = 340;
      gain.gain.value = 0.08;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.18);
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance('Wrong medicine bag selected! Please verify label.');
      u.rate = 1.05;
      window.speechSynthesis.speak(u);
    }
  } catch {
    // Ignore audio context restrictions
  }
}

export function StripToBagGuard({ slots, onAllMatched }: StripToBagGuardProps) {
  // Flatten expected (drugCode -> expected BagSlot[])
  const expectedByDrug = new Map<string, { name: string; slots: BagSlot[] }>();
  for (const s of slots) {
    for (const item of s.items || []) {
      const cur = expectedByDrug.get(item.drugCode) || { name: item.name, slots: [] };
      if (!cur.slots.includes(s.slot)) cur.slots.push(s.slot);
      expectedByDrug.set(item.drugCode, cur);
    }
  }

  const [verifiedMap, setVerifiedMap] = useState<Record<string, BagSlot[]>>({});
  const [mismatchAlert, setMismatchAlert] = useState<string | null>(null);

  const drugs = Array.from(expectedByDrug.entries());
  if (drugs.length === 0) return null;

  const activeSlots = slots.map((s) => s.slot);
  const allVerified = drugs.every(([code, info]) => {
    const done = verifiedMap[code] || [];
    return info.slots.every((s) => done.includes(s));
  });

  function handleTapBag(drugCode: string, drugName: string, expectedSlots: BagSlot[], tappedSlot: BagSlot) {
    if (!expectedSlots.includes(tappedSlot)) {
      const expectedText = expectedSlots.map((s) => SLOT_LABELS[s]?.label || s).join(', ');
      setMismatchAlert(
        `WRONG BAG ALERT: "${drugName}" belongs in [${expectedText}] bag — NOT ${SLOT_LABELS[tappedSlot]?.label || tappedSlot}! Prevents misplacement.`,
      );
      playMismatchBeep();
      return;
    }

    setMismatchAlert(null);
    const next = {
      ...verifiedMap,
      [drugCode]: Array.from(new Set([...(verifiedMap[drugCode] || []), tappedSlot])),
    };
    setVerifiedMap(next);

    const completedSlots = new Set<BagSlot>();
    for (const [, info] of drugs) {
      for (const s of info.slots) completedSlots.add(s);
    }
    const fullyMatched = drugs.every(([c, i]) => i.slots.every((s) => (next[c] || []).includes(s)));
    if (fullyMatched) {
      onAllMatched?.(Array.from(completedSlots));
    }
  }

  return (
    <Card padding="md" className="bg-cream/60 dark:bg-dark-bg/70 border-border dark:border-dark-border space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-display text-sm font-semibold text-primary dark:text-dark-primary flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" />
            Strip-to-Bag Mismatch Guard (1-Tap Counter Check)
          </p>
          <p className="text-[11px] text-ink/75 dark:text-dark-ink/75">
            Tap each dose bag as you place the strip inside to block wrong-envelope errors for elderly &amp; low-literacy patients.
          </p>
        </div>
        <Badge variant={allVerified ? 'success' : 'warning'}>
          {allVerified ? 'All Strips Verified' : 'Verify Bags'}
        </Badge>
      </div>

      {mismatchAlert && (
        <div
          role="alert"
          className="rounded-xl border border-danger/50 bg-danger-light dark:bg-danger/20 px-3.5 py-2.5 text-xs font-semibold text-danger-dark dark:text-red-300 flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{mismatchAlert}</span>
        </div>
      )}

      <div className="space-y-2">
        {drugs.map(([code, info]) => {
          const done = verifiedMap[code] || [];
          const drugOk = info.slots.every((s) => done.includes(s));
          return (
            <div
              key={code}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-card px-3 py-2 text-xs"
            >
              <div className="flex items-center gap-2">
                {drugOk ? (
                  <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
                ) : (
                  <span className="w-2.5 h-2.5 rounded-full bg-amber shrink-0" />
                )}
                <div>
                  <p className="font-semibold">{info.name}</p>
                  <p className="text-[10px] text-ink/75 dark:text-dark-ink/75">
                    Expected: {info.slots.map((s) => `${SLOT_LABELS[s]?.emoji || ''} ${SLOT_LABELS[s]?.label || s}`).join(' · ')}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(['morning', 'afternoon', 'night', 'sos'] as BagSlot[])
                  .filter((s) => activeSlots.includes(s) || s === 'sos')
                  .map((slot) => {
                    const isVerified = done.includes(slot);
                    const meta = SLOT_LABELS[slot];
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => handleTapBag(code, info.name, info.slots, slot)}
                        className={`rounded-xl border px-2.5 py-1 text-[11px] font-semibold transition ${
                          isVerified
                            ? 'border-primary bg-primary text-white dark:border-dark-primary dark:bg-dark-primary dark:text-dark-bg'
                            : meta.accent
                        }`}
                      >
                        {meta.emoji} {meta.label} {isVerified ? '✓' : ''}
                      </button>
                    );
                  })}
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

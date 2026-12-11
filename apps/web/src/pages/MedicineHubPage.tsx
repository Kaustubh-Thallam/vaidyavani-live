import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  BAG_SLOTS,
  PILL_COLOURS,
  PILL_SHAPES,
  MEAL_GUIDANCE_TEMPLATES,
  type BagSlot,
  type Language,
  type PillColour,
  type PillShape,
} from '@vaidyavani/shared';
import { Card, CardTitle } from '../components/Card';
import { Button } from '../components/Button';
import { Badge } from '../components/Badge';
import { FlagBanner } from '../components/FlagBanner';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { Skeleton } from '../components/Skeleton';
import { PillTileSvg, FoodPictogramSvg, SLOT_VISUAL_META } from '../components/meds/PillTileSvg';
import { toast } from '../components/Toast';
import { PourText, BookFlip, useIsCompactViewport } from '../motion';
import { downloadFollowUpIcs } from '../lib/ics';
import { formatDoctorTitle } from '../lib/format-doctor';
import {
  getMedicineHubTeaser,
  unlockMedicineHub,
  queryMedicinePillFinder,
  ackMedicineDose,
} from '../lib/api-actions';
import {
  Lock,
  Unlock,
  Volume2,
  VolumeX,
  CheckCircle2,
  Search,
  Calendar,
  FileText,
  Type,
  AlertTriangle,
  ShieldCheck,
} from 'lucide-react';

export function MedicineHubPage() {
  const { code: paramCode } = useParams();
  const navigate = useNavigate();

  const [codeInput, setCodeInput] = useState((paramCode || '').toUpperCase());
  const activeCode = (paramCode || '').trim().toUpperCase();

  const [teaser, setTeaser] = useState<any>(null);
  const [teaserError, setTeaserError] = useState('');
  const [loadingTeaser, setLoadingTeaser] = useState(false);

  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [unlockedPin, setUnlockedPin] = useState('');
  const [hub, setHub] = useState<any>(null);

  const [lang, setLang] = useState<Language>('en');
  const [largeType, setLargeType] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [activeTab, setActiveTab] = useState<'medicines' | 'finder' | 'records'>('medicines');
  const isCompact = useIsCompactViewport(479);

  // Pill Finder scoped strictly to active Rx
  const [finderShape, setFinderShape] = useState<PillShape | ''>('');
  const [finderColour, setFinderColour] = useState<PillColour | ''>('');
  const [finderResult, setFinderResult] = useState<any>(null);
  const [finderLoading, setFinderLoading] = useState(false);

  const [ackingSlot, setAckingSlot] = useState<string | null>(null);

  useEffect(() => {
    if (!activeCode) {
      setTeaser(null);
      return;
    }
    setLoadingTeaser(true);
    setTeaserError('');
    getMedicineHubTeaser(activeCode)
      .then((res) => {
        setTeaser(res);
      })
      .catch((err: any) => {
        setTeaserError(err.message || 'Medicine code not found.');
      })
      .finally(() => setLoadingTeaser(false));
  }, [activeCode]);

  useEffect(() => {
    if (hub?.patient?.preferredLanguage) {
      setLang(hub.patient.preferredLanguage as Language);
    }
    if (hub?.patient?.readingHelp === 'yes') {
      setLargeType(true);
    }
  }, [hub]);

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    if (!activeCode || pinInput.trim().length !== 4) {
      setPinError('Enter your 4-digit PIN.');
      return;
    }
    setUnlocking(true);
    setPinError('');
    try {
      const data = await unlockMedicineHub(activeCode, pinInput.trim());
      setHub(data);
      setUnlockedPin(pinInput.trim());
    } catch (err: any) {
      setPinError(err.message || 'Incorrect PIN.');
      if (err?.code === 'MEDICINE_HUB_LOCKED') {
        getMedicineHubTeaser(activeCode).then(setTeaser).catch(() => {});
      }
    } finally {
      setUnlocking(false);
    }
  }

  async function handlePillFinderCheck() {
    if (!activeCode || !unlockedPin) return;
    if (!finderShape && !finderColour) {
      toast.warning('Pick a tablet shape or colour first.');
      return;
    }
    setFinderLoading(true);
    try {
      const res = await queryMedicinePillFinder(activeCode, {
        pin: unlockedPin,
        shape: finderShape || undefined,
        colour: finderColour || undefined,
      });
      setFinderResult(res);
    } catch (err: any) {
      toast.error(err.message || 'Unable to verify tablet appearance.');
    } finally {
      setFinderLoading(false);
    }
  }

  async function handleDoseAck(slot: BagSlot, actor: 'patient' | 'caregiver') {
    if (!activeCode || !unlockedPin) return;
    setAckingSlot(`${slot}:${actor}`);
    try {
      await ackMedicineDose(activeCode, { pin: unlockedPin, slot, actor });
      toast.success(`Recorded ${slot} dose taken (${actor}).`);
      const refreshed = await unlockMedicineHub(activeCode, unlockedPin);
      setHub(refreshed);
    } catch (err: any) {
      toast.error(err.message || 'Could not record dose acknowledgement.');
    } finally {
      setAckingSlot(null);
    }
  }

  function toggleAudio() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !hub) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const items = (hub.schedulePlan?.items || []) as any[];
    const summary = items
      .map((item) => {
        const meal = MEAL_GUIDANCE_TEMPLATES[item.foodRelation as keyof typeof MEAL_GUIDANCE_TEMPLATES]?.[lang] || '';
        return `${item.name}: ${item.quantityPerDose} ${item.unit}, ${item.activeSlots.join(', ')}. ${meal}`;
      })
      .join('. ');
    const utterance = new SpeechSynthesisUtterance(
      `${hub.hospital?.name || 'Hospital'}. ${hub.patient?.firstName || ''}. ${summary || 'No active medicines.'}`,
    );
    utterance.lang = lang === 'hi' ? 'hi-IN' : lang === 'te' ? 'te-IN' : 'en-IN';
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utterance);
  }

  // Entry form when opened at /m without a code
  if (!activeCode) {
    return (
      <div className="min-h-screen bg-cream dark:bg-dark-bg px-4 py-10 flex items-center justify-center">
        <Card padding="lg" className="max-w-md w-full space-y-4">
          <div className="flex items-center gap-2 text-primary dark:text-dark-primary">
            <ShieldCheck size={22} />
            <h1 className="font-display text-xl font-bold">VaidyaVani Medicine &amp; Care Hub</h1>
          </div>
          <p className="text-sm text-ink/75 dark:text-dark-ink/75">
            Enter the 8-character Medicine Hub code printed on your OPD slip or slot bags.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (codeInput.trim().length >= 8) {
                navigate(`/m/${codeInput.trim().toUpperCase()}`);
              }
            }}
            className="space-y-3"
          >
            <input
              type="text"
              aria-label="Medicine Hub code"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
              placeholder="e.g. X7K9M2P4"
              className="w-full px-4 py-3 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-bg font-mono text-lg tracking-widest text-center uppercase"
            />
            <Button type="submit" className="w-full" disabled={codeInput.trim().length < 8}>
              Open Medicine Hub
            </Button>
          </form>
        </Card>
      </div>
    );
  }

  return (
    <div className={`min-h-screen bg-cream dark:bg-dark-bg text-ink dark:text-dark-ink font-indic ${largeType ? 'text-base' : 'text-sm'}`}>
      <header className="bg-surface dark:bg-dark-surface border-b border-border dark:border-dark-border sticky top-0 z-20">
        <div className="max-w-3xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <PourText tone="primary" className="rounded-xl px-2 py-0.5 -mx-2">
            <p className="text-xs font-bold uppercase tracking-wider text-primary dark:text-dark-primary">
              {hub?.hospital?.name || teaser?.hospitalName || 'VaidyaVani OPD'}
            </p>
            <h1 className="font-display font-bold text-lg">Medicine &amp; Care Hub · {activeCode}</h1>
          </PourText>
          <LanguageSwitcher value={lang} onChange={setLang} />
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-5 space-y-4">
        {loadingTeaser && <Skeleton className="h-44 w-full" />}
        {teaserError && (
          <FlagBanner variant="danger" title="Code not found">{teaserError}</FlagBanner>
        )}

        {/* Pre-PIN non-PII unlock wall */}
        {!hub && teaser && !teaserError && (
          <Card padding="lg" className="max-w-md mx-auto space-y-4">
            <div className="flex items-center gap-2 text-primary dark:text-dark-primary">
              <Lock size={20} />
              <h2 className="font-display text-lg font-semibold text-ink dark:text-dark-ink">Unlock Your Personal Medicine Plan</h2>
            </div>
            <p className="text-xs text-ink/75 dark:text-dark-ink/75">
              For privacy, patient name and prescriptions stay hidden until unlocked. {teaser.unlockHint}
            </p>

            {teaser.locked ? (
              <FlagBanner variant="danger" title="Locked for 10 minutes">
                Too many incorrect PIN attempts. Wait until {new Date(teaser.lockUntilIso).toLocaleTimeString()} or ask the clinic desk.
              </FlagBanner>
            ) : (
              <form onSubmit={handleUnlock} className="space-y-3">
                <div>
                  <label htmlFor="hub-pin-input" className="block text-xs font-semibold mb-1">
                    4-digit Unlock PIN (Remaining attempts: {teaser.remainingAttempts})
                  </label>
                  <input
                    id="hub-pin-input"
                    aria-label="4-digit PIN"
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="••••"
                    className="w-full px-4 py-3 rounded-xl border border-border dark:border-dark-border bg-cream dark:bg-dark-bg font-mono text-2xl tracking-[0.5em] text-center"
                  />
                </div>
                {pinError && (
                  <p role="alert" className="text-xs font-semibold text-danger-dark dark:text-red-300">
                    {pinError}
                  </p>
                )}
                <Button type="submit" className="w-full" icon={<Unlock size={16} />} loading={unlocking}>
                  Unlock Medicine Schedule
                </Button>
              </form>
            )}
          </Card>
        )}

        {/* Unlocked Personal Hub */}
        {hub && (() => {
          const summarySection = (
            <Card padding="md">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="font-display font-bold text-lg">{hub.patient?.name}</h2>
                    {hub.patient?.uhid && <Badge variant="default" className="font-mono">{hub.patient.uhid}</Badge>}
                    {hub.risk?.kitLevel && <Badge variant={hub.risk.kitLevel === 'C' ? 'danger' : 'info'}>Kit {hub.risk.kitLevel}</Badge>}
                  </div>
                  <p className="text-xs text-ink/75 dark:text-dark-ink/75 mt-0.5">
                    {hub.patient?.ageDisplay} · Token {hub.visit?.shortToken}
                    {hub.visit?.doctorName ? ` · ${formatDoctorTitle(hub.visit.doctorName)}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="primary" onClick={toggleAudio} icon={speaking ? <VolumeX size={14} /> : <Volume2 size={14} />}>
                    {speaking ? 'Stop' : 'Listen'}
                  </Button>
                  <Button type="button" size="sm" variant={largeType ? 'primary' : 'secondary'} onClick={() => setLargeType((v) => !v)} icon={<Type size={14} />}>
                    Large Text
                  </Button>
                  {hub.visit?.followUpDate && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      icon={<Calendar size={14} />}
                      onClick={() => downloadFollowUpIcs({
                        hospitalName: hub.hospital?.name || 'Hospital',
                        patientName: hub.patient?.name || 'Patient',
                        followUpDate: hub.visit.followUpDate,
                        doctorName: hub.visit.doctorName || undefined,
                      })}
                    >
                      .ics
                    </Button>
                  )}
                </div>
              </div>
              {hub.patient?.allergies?.length > 0 && (
                <FlagBanner variant="danger" title="Allergies" className="mt-3">
                  {hub.patient.allergies.join(', ')}
                </FlagBanner>
              )}
            </Card>
          );

          const medicinesSection = (
            <div className="space-y-4">
              {hub.schedulePlan?.honestFit && !hub.schedulePlan.honestFit.useSlotBagsByDefault && (
                <FlagBanner variant="warning" title="Extended Course Notice">
                  {hub.schedulePlan.honestFit.reason}
                </FlagBanner>
              )}

              {BAG_SLOTS.filter((s) => (hub.schedulePlan?.slots?.[s] || []).length > 0).map((slot) => {
                const meta = SLOT_VISUAL_META[slot];
                const doses = hub.schedulePlan.slots[slot] || [];
                const slotAcked = (hub.reminders || []).find((r: any) => r.slot === slot && r.status === 'acknowledged');
                const pourTone = slot === 'morning' ? 'morning' : slot === 'afternoon' ? 'afternoon' : slot === 'night' ? 'night' : 'primary';
                return (
                  <Card key={slot} padding="md" className={`${meta.bgClass} ${meta.borderClass} border-2`}>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <PourText tone={pourTone} className="rounded-xl px-2 py-0.5 -mx-2">
                        <h3 className={`font-bold text-base ${meta.badgeTextClass}`}>
                          {meta.symbol} {meta.labels[lang]}
                        </h3>
                        <p className="text-xs text-ink/75 dark:text-dark-ink/75">{meta.timeHint[lang]}</p>
                      </PourText>
                      <div className="flex flex-wrap items-center gap-2">
                        {slotAcked ? (
                          <Badge variant="success">Taken ({slotAcked.ackedBy || 'patient'})</Badge>
                        ) : (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant="primary"
                              icon={<CheckCircle2 size={14} />}
                              loading={ackingSlot === `${slot}:patient`}
                              onClick={() => handleDoseAck(slot, 'patient')}
                            >
                              Mark taken
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              loading={ackingSlot === `${slot}:caregiver`}
                              onClick={() => handleDoseAck(slot, 'caregiver')}
                            >
                              Caregiver ack
                            </Button>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      {doses.map((d: any, idx: number) => (
                        <div key={`${d.drugCode}-${idx}`} className="rounded-xl bg-white/90 dark:bg-dark-bg/90 p-3 flex items-start gap-3">
                          <PillTileSvg
                            shape={d.appearance?.shape || 'round'}
                            colour={d.appearance?.colour || 'white'}
                            size={40}
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="font-bold">{d.name}</p>
                              <Badge variant="default">{d.daysLeft}d left</Badge>
                            </div>
                            <p className="font-semibold text-primary dark:text-dark-primary mt-0.5">
                              {d.quantityDisplay} · {d.strengthLabel}
                            </p>
                            <div className="mt-1 text-ink/80 dark:text-dark-ink/80">
                              <FoodPictogramSvg relation={d.foodRelation || 'after_food'} language={lang} size={18} />
                            </div>
                            {d.needsPharmacistCounselling && (
                              <p className="mt-1 text-xs font-semibold text-warning-dark dark:text-amber-300 flex items-center gap-1">
                                <AlertTriangle size={13} /> {d.counsellingReason}
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </Card>
                );
              })}

              <Card padding="md" className="space-y-2">
                <CardTitle>Guidance &amp; Red-Flag Warnings</CardTitle>
                <p className="text-xs text-ink/80 dark:text-dark-ink/80">
                  <strong>Missed dose:</strong> {hub.schedulePlan?.missedDoseAdvice?.[lang]}
                </p>
                <ul className="list-disc pl-5 text-xs text-danger-dark dark:text-red-300 space-y-1">
                  {(hub.schedulePlan?.redFlagWarnings?.[lang] || []).map((w: string, i: number) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
                <p className="text-[11px] text-ink/75 dark:text-dark-ink/75 border-t border-border/50 dark:border-dark-border/50 pt-2">
                  {hub.adherenceHypothesisNote}
                </p>
              </Card>
            </div>
          );

          const finderSection = (
            <Card padding="lg" className="space-y-4">
              <CardTitle>Which tablet is this? (Scoped to your active prescription)</CardTitle>
              <p className="text-xs text-ink/75 dark:text-dark-ink/75">
                Match a loose tablet against ONLY the medicines prescribed for this visit. Unmatched tablets are never guessed.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <p className="text-xs font-semibold mb-2">1. Select shape</p>
                  <div className="flex flex-wrap gap-2">
                    {PILL_SHAPES.map((shape) => (
                      <button
                        key={shape}
                        type="button"
                        aria-label={shape}
                        onClick={() => setFinderShape(finderShape === shape ? '' : shape)}
                        className={`px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 ${
                          finderShape === shape
                            ? 'border-primary bg-primary/10 text-primary dark:border-dark-primary dark:text-dark-primary'
                            : 'border-border dark:border-dark-border'
                        }`}
                      >
                        <PillTileSvg shape={shape} colour={finderColour || 'white'} size={20} />
                        {shape}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="text-xs font-semibold mb-2">2. Select colour</p>
                  <div className="flex flex-wrap gap-2">
                    {PILL_COLOURS.map((colour) => (
                      <button
                        key={colour}
                        type="button"
                        aria-label={colour}
                        onClick={() => setFinderColour(finderColour === colour ? '' : colour)}
                        className={`px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 ${
                          finderColour === colour
                            ? 'border-primary bg-primary/10 text-primary dark:border-dark-primary dark:text-dark-primary'
                            : 'border-border dark:border-dark-border'
                        }`}
                      >
                        <PillTileSvg shape={finderShape || 'round'} colour={colour} size={20} />
                        {colour}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <Button type="button" loading={finderLoading} onClick={handlePillFinderCheck} icon={<Search size={14} />}>
                Check against my active prescription
              </Button>

              {finderResult && (
                <FlagBanner
                  variant={finderResult.exactMatch ? 'success' : finderResult.notInPrescription ? 'danger' : 'warning'}
                  title={
                    finderResult.exactMatch
                      ? 'Matched in your prescription'
                      : finderResult.notInPrescription
                        ? 'Not in your prescription — Do NOT take'
                        : 'Multiple possible matches'
                  }
                >
                  <p className="text-sm font-medium">{finderResult.safeMessage}</p>
                  {finderResult.matches?.length > 0 && (
                    <ul className="mt-2 space-y-1 text-xs">
                      {finderResult.matches.map((m: any) => (
                        <li key={m.drugCode}>
                          <strong>{m.name}</strong> ({m.quantityLabel}) — Slots: {m.slots.join(', ')}
                        </li>
                      ))}
                    </ul>
                  )}
                </FlagBanner>
              )}
            </Card>
          );

          const recordsSection = (
            <div className="space-y-4">
              {hub.records?.labResults?.length > 0 && (
                <Card padding="lg">
                  <CardTitle>Lab results from this visit</CardTitle>
                  <div className="mt-3 space-y-2">
                    {hub.records.labResults.map((l: any, i: number) => (
                      <div key={i} className="flex items-center justify-between p-2.5 rounded-xl bg-ink/5 dark:bg-dark-ink/5">
                        <span>{l.test}</span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold">{l.value} {l.unit}</span>
                          <Badge variant={l.flag === 'normal' ? 'success' : l.flag === 'critical' ? 'critical' : 'warning'}>
                            {l.flag?.toUpperCase()}
                          </Badge>
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              )}

              <Card padding="lg">
                <CardTitle>Past visits &amp; vitals</CardTitle>
                {hub.records?.vitals && (
                  <p className="text-xs text-ink/75 dark:text-dark-ink/75 mt-2">
                    Vitals: BP {hub.records.vitals.systolic}/{hub.records.vitals.diastolic} · Pulse {hub.records.vitals.pulse} · SpO2 {hub.records.vitals.spo2}%
                  </p>
                )}
                <div className="mt-3 space-y-2">
                  {(hub.records?.pastVisits || []).length === 0 ? (
                    <p className="text-xs text-ink/75 dark:text-dark-ink/75">No previous hospital visits on file.</p>
                  ) : (
                    hub.records.pastVisits.map((pv: any) => (
                      <div key={pv.visitId} className="p-2.5 rounded-xl border border-border dark:border-dark-border flex items-center justify-between text-xs">
                        <div>
                          <p className="font-semibold">{pv.diagnosis || pv.complaint || 'OPD Visit'}</p>
                          <p className="text-ink/75 dark:text-dark-ink/75">
                            {new Date(pv.visitedAt).toLocaleDateString('en-IN')} · {pv.doctorName || 'OPD'}
                          </p>
                        </div>
                        <Badge variant="default">{pv.medicationCount} med(s)</Badge>
                      </div>
                    ))
                  )}
                </div>
              </Card>
            </div>
          );

          if (isCompact || largeType) {
            return (
              <>
                {summarySection}
                {/* Mobile / Large-Text Navigation Tabs */}
                <div className="grid grid-cols-3 gap-2">
                  <Button
                    type="button"
                    variant={activeTab === 'medicines' ? 'primary' : 'secondary'}
                    onClick={() => setActiveTab('medicines')}
                  >
                    My Medicines
                  </Button>
                  <Button
                    type="button"
                    variant={activeTab === 'finder' ? 'primary' : 'secondary'}
                    icon={<Search size={14} />}
                    onClick={() => setActiveTab('finder')}
                  >
                    Pill Finder
                  </Button>
                  <Button
                    type="button"
                    variant={activeTab === 'records' ? 'primary' : 'secondary'}
                    icon={<FileText size={14} />}
                    onClick={() => setActiveTab('records')}
                  >
                    My Records
                  </Button>
                </div>
                {activeTab === 'medicines' && medicinesSection}
                {activeTab === 'finder' && finderSection}
                {activeTab === 'records' && recordsSection}
              </>
            );
          }

          return (
            <BookFlip
              label="Medicine & Care Hub booklet"
              largeText={largeType}
              pages={[
                { id: 'summary', title: 'Summary', content: summarySection },
                { id: 'medicines', title: 'My Medicines', content: medicinesSection },
                { id: 'finder', title: 'Pill Finder', content: finderSection },
                { id: 'records', title: 'My Records', content: recordsSection },
              ]}
            />
          );
        })()}
      </main>
    </div>
  );
}

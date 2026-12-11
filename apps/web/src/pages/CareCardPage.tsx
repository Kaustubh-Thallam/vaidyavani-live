import { useState, useEffect } from 'react';
import { useSearchParams, useParams } from 'react-router-dom';
import type { Language } from '@vaidyavani/shared';
import { Card, CardTitle } from '../components/Card';
import { Button } from '../components/Button';
import { Badge } from '../components/Badge';
import { FlagBanner } from '../components/FlagBanner';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { Skeleton } from '../components/Skeleton';
import { QrCodeSvg } from '../components/QrCodeSvg';
import { PillTileSvg, FoodPictogramSvg } from '../components/meds/PillTileSvg';
import { toast } from '../components/Toast';
import { PourText, BookFlip } from '../motion';
import { getPublicCareCard, submitCareCardTeachBack } from '../lib/api-actions';
import { downloadFollowUpIcs } from '../lib/ics';
import {
  Volume2, VolumeX, Sunrise, Sun, Moon, Clock,
  Calendar, Share2, CheckCircle2, AlertTriangle, Type, QrCode, Mic,
} from 'lucide-react';

const STRINGS: Record<Language, {
  title: string;
  token: string;
  doctor: string;
  diagnosis: string;
  allergies: string;
  medicinesTitle: string;
  noMedicines: string;
  pendingConsult: string;
  morning: string;
  noon: string;
  night: string;
  asNeeded: string;
  days: string;
  followUpTitle: string;
  addToCalendar: string;
  listen: string;
  stopAudio: string;
  largeText: string;
  share: string;
  teachBackTitle: string;
  teachBackMedQ: (med: string) => string;
  teachBackFollowQ: string;
  correctMsg: string;
  retryMsg: string;
  disclaimer: string;
}> = {
  en: {
    title: 'Your Care Card',
    token: 'Visit token',
    doctor: 'Doctor',
    diagnosis: 'Assessment',
    allergies: 'Recorded allergies',
    medicinesTitle: 'Your medicine schedule',
    noMedicines: 'No medicines prescribed during this visit.',
    pendingConsult: 'Waiting for doctor consultation — your assessment and medicine schedule will appear once approved.',
    morning: 'Morning',
    noon: 'Afternoon',
    night: 'Night',
    asNeeded: 'As needed',
    days: 'days',
    followUpTitle: 'Follow-up visit',
    addToCalendar: 'Add to calendar (.ics)',
    listen: 'Listen aloud',
    stopAudio: 'Stop reading',
    largeText: 'Large text',
    share: 'Share with family',
    teachBackTitle: 'Quick check — did everything make sense?',
    teachBackMedQ: (med) => `When should you take ${med}?`,
    teachBackFollowQ: 'In how many days should you come back for follow-up?',
    correctMsg: 'That is right! Remember to complete your course and call the hospital if symptoms worsen.',
    retryMsg: 'Almost — check the Morning / Afternoon / Night badges above and try once more.',
    disclaimer: 'Decision support and visit summary only. Follow your clinician\'s advice.',
  },
  hi: {
    title: 'आपका केयर कार्ड',
    token: 'टोकन',
    doctor: 'डॉक्टर',
    diagnosis: 'जांच सारांश',
    allergies: 'दर्ज एलर्जी',
    medicinesTitle: 'आपकी दवाइयों का समय',
    noMedicines: 'इस विज़िट में कोई दवाई नहीं लिखी गई।',
    pendingConsult: 'डॉक्टर जांच बाकी है — जांच के बाद यहां आपकी दवाइयां और सलाह दिखाई देंगी।',
    morning: 'सुबह',
    noon: 'दोपहर',
    night: 'रात',
    asNeeded: 'जरूरत पड़ने पर',
    days: 'दिन',
    followUpTitle: 'अगली जांच (फॉलो-अप)',
    addToCalendar: 'कैलेंडर में जोड़ें (.ics)',
    listen: 'सुनें (ऑडियो)',
    stopAudio: 'रोकें',
    largeText: 'बड़ा टेक्स्ट',
    share: 'परिवार को भेजें',
    teachBackTitle: 'त्वरित जांच — क्या सब समझ आया?',
    teachBackMedQ: (med) => `आपको ${med} कब लेनी है?`,
    teachBackFollowQ: 'आपको कितने दिनों बाद दोबारा जांच के लिए आना है?',
    correctMsg: 'बिल्कुल सही! अपनी दवाई का कोर्स पूरा करें और किसी भी परेशानी में अस्पताल से संपर्क करें।',
    retryMsg: 'कृपया ऊपर सुबह / दोपहर / रात के निशान देखकर फिर से चुनें।',
    disclaimer: 'केवल मरीज सारांश। अपने डॉक्टर की सलाह का पालन करें।',
  },
  te: {
    title: 'మీ కేర్ కార్డ్',
    token: 'టోకెన్',
    doctor: 'డాక్టర్',
    diagnosis: 'నిర్ధారణ',
    allergies: 'అలెర్జీలు',
    medicinesTitle: 'మీ మందుల సమయం',
    noMedicines: 'ఈ విజిట్‌లో మందులు రాయలేదు.',
    pendingConsult: 'డాక్టర్ పరీక్ష పూర్తయిన తర్వాత మీ మందుల వివరాలు ఇక్కడ కనిపిస్తాయి.',
    morning: 'ఉదయం',
    noon: 'మధ్యాహ్నం',
    night: 'రాత్రి',
    asNeeded: 'అవసరమైనప్పుడు',
    days: 'రోజులు',
    followUpTitle: 'తదుపరి పరీక్ష తేదీ',
    addToCalendar: 'క్యాలెండర్‌లో చేర్చండి (.ics)',
    listen: 'వినండి (ఆడియో)',
    stopAudio: 'ఆపండి',
    largeText: 'పెద్ద అక్షరాలు',
    share: 'కుటుంబంతో పంచుకోండి',
    teachBackTitle: 'చిన్న ప్రశ్న — అన్నీ అర్థమయ్యాయా?',
    teachBackMedQ: (med) => `మీరు ${med} ఎప్పుడు వేసుకోవాలి?`,
    teachBackFollowQ: 'మీరు ఎన్ని రోజుల తర్వాత మళ్ళీ రావాలి?',
    correctMsg: 'సరైన సమాధానం! దయచేసి మందులు సమయానికి వేసుకోండి.',
    retryMsg: 'పైన ఉన్న ఉదయం / మధ్యాహ్నం / రాత్రి గుర్తులు చూసి మళ్ళీ ప్రయత్నించండి.',
    disclaimer: 'ఇది సమాచార సారాంశం మాత్రమే. మీ డాక్టర్ సలహాను పాటించండి.',
  },
};

export function CareCardPage() {
  const [searchParams] = useSearchParams();
  const { token: paramToken } = useParams();
  const token = searchParams.get('token') || paramToken || '';

  const [card, setCard] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [language, setLanguage] = useState<Language>('en');
  const [largeType, setLargeType] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [teachBackResult, setTeachBackResult] = useState<'correct' | 'wrong' | null>(null);
  const [selectedAns, setSelectedAns] = useState<string | null>(null);
  const [listeningAnswer, setListeningAnswer] = useState(false);
  const [spokenAnswerText, setSpokenAnswerText] = useState('');

  useEffect(() => {
    if (!token) {
      setError('No care card token was provided in this link.');
      setLoading(false);
      return;
    }
    setLoading(true);
    getPublicCareCard(token)
      .then((data) => {
        setCard(data);
        if (data.patient?.preferredLanguage) {
          setLanguage(data.patient.preferredLanguage);
        }
        if (data.patient?.readingHelp === 'yes') {
          setLargeType(true);
        }
        setError(null);
      })
      .catch((err: any) => {
        setError(err.message || 'Unable to load care card.');
      })
      .finally(() => setLoading(false));

    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, [token]);

  const t = STRINGS[language];

  function toggleAudio() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      toast.warning('Audio playback is not supported in this browser.');
      return;
    }
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    if (!card) return;

    const parts: string[] = [];
    parts.push(`${t.title}. ${card.hospital?.name}.`);
    parts.push(`${card.patient?.name}, ${t.token} ${card.patient?.token}.`);
    if (card.visit?.diagnosis) parts.push(`${t.diagnosis}: ${card.visit.diagnosis}.`);
    if (card.medications?.length) {
      parts.push(`${t.medicinesTitle}:`);
      for (const m of card.medications) {
        const times = [
          m.schedule.morning ? t.morning : '',
          m.schedule.noon ? t.noon : '',
          m.schedule.night ? t.night : '',
          m.schedule.asNeeded ? t.asNeeded : '',
        ].filter(Boolean).join(', ');
        parts.push(`${m.name}, ${m.doseMg} milligram, ${times}, ${m.days} ${t.days}.`);
      }
    }
    if (card.visit?.followUpDays != null) {
      parts.push(`${t.followUpTitle}: ${card.visit.followUpDays} ${t.days}.`);
    }

    const utterance = new SpeechSynthesisUtterance(parts.join(' '));
    utterance.lang = language === 'hi' ? 'hi-IN' : language === 'te' ? 'te-IN' : 'en-IN';
    utterance.rate = 0.92;
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  }

  async function handleShare() {
    const shareUrl = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${card?.patient?.name} — VaidyaVani Care Card`,
          text: `Visit summary & medicine schedule from ${card?.hospital?.name}`,
          url: shareUrl,
        });
        return;
      } catch {
        // User cancelled or share failed; fall back to copy
      }
    }
    await navigator.clipboard.writeText(shareUrl);
    toast.success('Care card link copied to clipboard.');
  }

  async function handleTeachBack(ans: string) {
    setSelectedAns(ans);
    try {
      const res = await submitCareCardTeachBack(token, ans);
      setTeachBackResult(res.correct ? 'correct' : 'wrong');
    } catch {
      setTeachBackResult('wrong');
    }
  }

  function handleVoiceTeachBack() {
    const Ctor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!Ctor) {
      toast.info('Voice recognition unavailable in this browser — tap an option below.');
      return;
    }
    const rec = new Ctor();
    rec.lang = language === 'hi' ? 'hi-IN' : language === 'te' ? 'te-IN' : 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    setListeningAnswer(true);
    rec.onresult = (ev: any) => {
      const raw = String(ev.results?.[0]?.[0]?.transcript || '').toLowerCase();
      setSpokenAnswerText(raw);
      setListeningAnswer(false);
      if (card?.teachBack?.type === 'medicine') {
        const hasM = raw.includes('morning') || raw.includes('subah') || raw.includes('सुबह') || raw.includes('ఉదయం');
        const hasA = raw.includes('noon') || raw.includes('afternoon') || raw.includes('dopahar') || raw.includes('दोपहर') || raw.includes('మధ్యాహ్నం');
        const hasN = raw.includes('night') || raw.includes('evening') || raw.includes('shaam') || raw.includes('raat') || raw.includes('रात') || raw.includes('రాత్రి');
        if (raw.includes('need') || raw.includes('sos')) handleTeachBack('sos');
        else if (hasM && hasA && hasN) handleTeachBack('morning+noon+night');
        else if (hasM && hasN) handleTeachBack('morning+night');
        else if (hasM) handleTeachBack('morning');
        else toast.info(`Heard "${raw}" — tap the matching slot below.`);
      } else {
        const num = raw.match(/\d+/);
        if (num) handleTeachBack(num[0]);
        else toast.info(`Heard "${raw}" — tap the matching follow-up day below.`);
      }
    };
    rec.onerror = () => setListeningAnswer(false);
    rec.onend = () => setListeningAnswer(false);
    try { rec.start(); } catch { setListeningAnswer(false); }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-cream dark:bg-dark-bg p-6">
        <div className="max-w-2xl mx-auto space-y-4">
          <Skeleton className="h-12 w-64" />
          <Skeleton className="h-44 w-full rounded-2xl" />
          <Skeleton className="h-56 w-full rounded-2xl" />
        </div>
      </div>
    );
  }

  if (error || !card) {
    return (
      <div className="min-h-screen bg-cream dark:bg-dark-bg flex items-center justify-center p-6">
        <Card padding="lg" className="max-w-md w-full text-center space-y-4">
          <AlertTriangle size={40} className="mx-auto text-danger" />
          <h1 className="font-display text-xl font-bold">Care Card Unavailable</h1>
          <p className="text-sm text-ink/60 dark:text-dark-ink/60">{error || 'Link invalid or expired.'}</p>
        </Card>
      </div>
    );
  }

  const tbOptions = card.teachBack?.type === 'medicine'
    ? [
        { value: 'morning', label: t.morning },
        { value: 'morning+night', label: `${t.morning} + ${t.night}` },
        { value: 'morning+noon+night', label: `${t.morning} + ${t.noon} + ${t.night}` },
        { value: 'sos', label: t.asNeeded },
      ]
    : [
        { value: '3', label: `3 ${t.days}` },
        { value: String(card.teachBack?.followUpDays ?? 7), label: `${card.teachBack?.followUpDays ?? 7} ${t.days}` },
        { value: '30', label: `30 ${t.days}` },
      ];

  const summaryPage = (
    <Card padding="lg">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h2 className={`font-display font-bold break-words ${largeType ? 'text-2xl' : 'text-xl'}`}>
            {card.patient?.name}
          </h2>
          <p className="text-sm text-ink/80 dark:text-dark-ink/80 mt-0.5">
            {card.patient?.ageDisplay || `${card.patient?.age}y`} · {card.patient?.sex}
            {card.visit?.doctorName
              ? ` · ${t.doctor}: ${card.visit.doctorName}${card.visit?.roomNumber ? ` (${card.visit.roomNumber})` : ''}`
              : ' · Clinician assignment pending'}
          </p>
          {card.patient?.caregiverName && (
            <p className="text-xs text-ink/70 dark:text-dark-ink/70 mt-1">
              Caregiver: {card.patient.caregiverName}
            </p>
          )}
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0">
          {card.visit?.shortToken && (
            <Badge variant="primary" className="font-mono font-bold text-sm">
              {card.visit.shortToken}
            </Badge>
          )}
          <span className="font-mono text-[11px] text-ink/80 dark:text-dark-ink/80">
            {t.token}: {card.patient?.token}
          </span>
        </div>
      </div>

      {!card.visit?.consultationApproved && (
        <FlagBanner variant="warning" title="Pre-consultation status" className="mt-3">
          {t.pendingConsult}
        </FlagBanner>
      )}

      {card.visit?.hasUnverifiedFormulary && (
        <FlagBanner variant="warning" title="Unverified formulary rules" className="mt-3">
          One or more listed medicines still carry unverified demo formulary rules. Confirm dosing instructions directly with your pharmacist or doctor.
        </FlagBanner>
      )}

      {card.visit?.diagnosis && (
        <div className="mt-4 p-3 rounded-xl bg-primary/5 dark:bg-primary/10 border border-primary/15">
          <p className="text-xs text-ink/80 dark:text-dark-ink/80">{t.diagnosis}</p>
          <p className="font-semibold mt-0.5">{card.visit.diagnosis}</p>
        </div>
      )}

      {card.patient?.allergies?.length > 0 && (
        <FlagBanner variant="danger" title={t.allergies} className="mt-3">
          {card.patient.allergies.join(', ')}
        </FlagBanner>
      )}

      {card.visit?.medicineCode && (
        <div className="mt-3 pt-3 border-t border-border/50 dark:border-dark-border/50 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-ink/80 dark:text-dark-ink/80">
            Interactive Pill Finder &amp; Dose Hub: <strong className="font-mono">/m/{card.visit.medicineCode}</strong>
          </span>
          <a
            href={`/m/${card.visit.medicineCode}`}
            className="font-semibold text-primary dark:text-dark-primary underline"
          >
            Open Medicine Hub
          </a>
        </div>
      )}
    </Card>
  );

  const medicinesPage = (
    <Card padding="lg">
      <PourText tone="morning" className="rounded-xl px-2 py-1 -mx-2 mb-1">
        <CardTitle className={largeType ? 'text-xl' : undefined}>{t.medicinesTitle}</CardTitle>
      </PourText>
      {card.medications?.length === 0 ? (
        <p className="mt-3 text-sm text-ink/80 dark:text-dark-ink/80">
          {card.visit?.consultationApproved ? t.noMedicines : t.pendingConsult}
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          {card.medications.map((m: any, idx: number) => (
            <div key={idx} className="p-4 rounded-2xl border border-border dark:border-dark-border bg-cream/60 dark:bg-dark-bg space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  {m.appearance && (
                    <PillTileSvg
                      shape={m.appearance.shape}
                      colour={m.appearance.colour}
                      size={36}
                    />
                  )}
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className={`font-semibold ${largeType ? 'text-xl' : 'text-base'}`}>{m.name}</p>
                      {m.clinicalStatus && m.clinicalStatus !== 'verified' && (
                        <Badge variant="warning">Unverified rules</Badge>
                      )}
                    </div>
                    <p className="text-sm text-ink/80 dark:text-dark-ink/80">
                      {m.quantityPerDose != null && m.unit ? `${m.quantityPerDose} ${m.unit}` : `${m.doseMg} mg`} · {m.days} {t.days} {m.instructions ? `· ${m.instructions}` : ''}
                    </p>
                    {m.foodRelation && (
                      <div className="mt-1 text-ink/80 dark:text-dark-ink/80">
                        <FoodPictogramSvg relation={m.foodRelation} language={language} size={18} />
                      </div>
                    )}
                  </div>
                </div>
                <Badge variant="default">{m.frequency}</Badge>
              </div>

              {/* Morning / Afternoon / Night Pictorial Slots */}
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2" aria-label="Dosage timing schedule">
                <div className={`flex items-center gap-2 px-3 py-2 rounded-xl border ${m.schedule.morning ? 'bg-amber/15 border-amber/40 font-semibold' : 'bg-ink/5 dark:bg-dark-ink/5 text-ink/80 dark:text-dark-ink/80 border-border/60 dark:border-dark-border/60'}`}>
                  <Sunrise size={18} className="text-amber-700 dark:text-amber shrink-0" />
                  <span className="text-xs">{t.morning}</span>
                </div>
                <div className={`flex items-center gap-2 px-3 py-2 rounded-xl border ${m.schedule.noon ? 'bg-coral/15 border-coral/40 font-semibold' : 'bg-ink/5 dark:bg-dark-ink/5 text-ink/80 dark:text-dark-ink/80 border-border/60 dark:border-dark-border/60'}`}>
                  <Sun size={18} className="text-coral shrink-0" />
                  <span className="text-xs">{t.noon}</span>
                </div>
                <div className={`flex items-center gap-2 px-3 py-2 rounded-xl border ${m.schedule.night ? 'bg-lilac/30 border-lilac font-semibold' : 'bg-ink/5 dark:bg-dark-ink/5 text-ink/80 dark:text-dark-ink/80 border-border/60 dark:border-dark-border/60'}`}>
                  <Moon size={18} className="text-primary dark:text-lilac shrink-0" />
                  <span className="text-xs">{t.night}</span>
                </div>
                {m.schedule.asNeeded && (
                  <div className="flex items-center gap-2 px-3 py-2 rounded-xl border bg-info-light dark:bg-info/20 dark:text-sky-300 border-info/30 font-semibold">
                    <Clock size={18} className="text-info dark:text-sky-300 shrink-0" />
                    <span className="text-xs">{t.asNeeded}</span>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );

  const followUpPage = card.visit?.followUpDate ? (
    <Card padding="lg" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <Calendar size={24} className="text-primary dark:text-dark-primary shrink-0" />
        <div>
          <p className="font-semibold">{t.followUpTitle}</p>
          <p className="text-sm text-ink/80 dark:text-dark-ink/80">
            {new Date(card.visit.followUpDate).toLocaleDateString(
              language === 'hi' ? 'hi-IN' : language === 'te' ? 'te-IN' : 'en-IN',
              { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' },
            )} ({card.visit.followUpDays} {t.days})
          </p>
        </div>
      </div>
      <Button
        type="button"
        variant="secondary"
        onClick={() =>
          downloadFollowUpIcs({
            patientName: card.patient.name,
            hospitalName: card.hospital.name,
            followUpDate: card.visit.followUpDate,
            doctorName: card.visit.doctorName,
            complaint: card.visit.complaint,
          })
        }
        icon={<Calendar size={16} />}
      >
        {t.addToCalendar}
      </Button>
    </Card>
  ) : (
    <Card padding="lg" className="space-y-2">
      <CardTitle>{t.followUpTitle}</CardTitle>
      <p className="text-sm text-ink/80 dark:text-dark-ink/80">
        {card.visit?.consultationApproved
          ? 'No follow-up visit scheduled yet. Return promptly if symptoms worsen.'
          : t.pendingConsult}
      </p>
    </Card>
  );

  const teachBackPage = (
    <Card padding="lg">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle className={largeType ? 'text-xl' : undefined}>{t.teachBackTitle}</CardTitle>
        <Button
          type="button"
          size="sm"
          variant={listeningAnswer ? 'primary' : 'secondary'}
          icon={<Mic size={14} />}
          onClick={handleVoiceTeachBack}
        >
          {listeningAnswer ? 'Listening…' : 'Answer by Voice'}
        </Button>
      </div>
      {spokenAnswerText && (
        <p className="text-xs text-primary dark:text-dark-primary mt-1">
          Heard: &ldquo;{spokenAnswerText}&rdquo;
        </p>
      )}
      <p className="mt-2 font-medium">
        {card.teachBack?.type === 'medicine'
          ? t.teachBackMedQ(card.teachBack.medName)
          : t.teachBackFollowQ}
      </p>
      <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {tbOptions.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => handleTeachBack(opt.value)}
            className={`px-4 py-3 rounded-xl border text-left text-sm font-medium min-h-[44px] transition-colors ${
              selectedAns === opt.value
                ? 'border-primary bg-primary/10 text-primary dark:text-dark-primary'
                : 'border-border dark:border-dark-border hover:border-primary/40'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
      {teachBackResult === 'correct' && (
        <div className="mt-3 flex items-start gap-2 p-3 rounded-xl bg-success-light text-success-dark text-sm">
          <CheckCircle2 size={18} className="shrink-0 mt-0.5" />
          <span>{t.correctMsg}</span>
        </div>
      )}
      {teachBackResult === 'wrong' && (
        <div className="mt-3 flex items-start gap-2 p-3 rounded-xl bg-warning-light text-warning-dark text-sm">
          <AlertTriangle size={18} className="shrink-0 mt-0.5" />
          <span>{t.retryMsg}</span>
        </div>
      )}
    </Card>
  );

  return (
    <div className={`min-h-screen bg-cream dark:bg-dark-bg text-ink dark:text-dark-ink py-6 px-4 ${largeType ? 'text-lg leading-relaxed' : ''}`}>
      <div className="max-w-2xl mx-auto space-y-5">
        {/* Top Controls */}
        <PourText tone="primary" className="rounded-2xl p-2 -mx-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-primary dark:text-dark-primary">
                {card.hospital?.name}
              </p>
              <h1 className={`font-display font-bold ${largeType ? 'text-3xl' : 'text-2xl'}`}>{t.title}</h1>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <LanguageSwitcher value={language} onChange={setLanguage} />
              <Button
                type="button"
                variant={largeType ? 'primary' : 'secondary'}
                size="sm"
                aria-pressed={largeType}
                onClick={() => setLargeType((v) => !v)}
                icon={<Type size={16} />}
              >
                {t.largeText}
              </Button>
            </div>
          </div>
        </PourText>

        {/* Action bar */}
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={toggleAudio} icon={speaking ? <VolumeX size={16} /> : <Volume2 size={16} />}>
            {speaking ? t.stopAudio : t.listen}
          </Button>
          <Button type="button" variant="secondary" onClick={handleShare} icon={<Share2 size={16} />}>
            {t.share}
          </Button>
          <Button type="button" variant="ghost" onClick={() => setShowQr((s) => !s)} icon={<QrCode size={16} />}>
            QR
          </Button>
        </div>

        {showQr && (
          <Card padding="md" className="flex flex-col items-center gap-2">
            <QrCodeSvg value={window.location.href} size={140} label="Patient Care Card QR" />
            <p className="text-xs text-ink/80 dark:text-dark-ink/80">Scan on family member phone to open this Care Card</p>
          </Card>
        )}

        <BookFlip
          label={t.title}
          largeText={largeType}
          pages={[
            { id: 'summary', title: 'Summary', content: summaryPage },
            { id: 'medicines', title: t.medicinesTitle, content: medicinesPage },
            { id: 'follow-up', title: t.followUpTitle, content: followUpPage },
            { id: 'teach-back', title: t.teachBackTitle, content: teachBackPage },
          ]}
        />

        <p className="text-center text-xs text-ink/80 dark:text-dark-ink/80 pb-6">{t.disclaimer}</p>
      </div>
    </div>
  );
}


import { useEffect, useRef, useState } from 'react';
import { PhoneCall, PhoneOff, Mic, MicOff, Send, Volume2, VolumeX, CheckCircle2, Sparkles, RotateCcw, PhoneIncoming } from 'lucide-react';
import { Button } from './Button';
import { Badge } from './Badge';
import { QrCodeSvg } from './QrCodeSvg';
import { BarcodeSvg } from './BarcodeSvg';
import { requestPublicVoiceCallback, sendVoiceBookingTurn } from '../lib/api-actions';
import type { Language } from '@vaidyavani/shared';

interface VoiceCallAgentModalProps {
  hospitalId?: string;
  hospitalName?: string;
  telephony?: {
    voiceCallbackAvailable?: boolean;
    twilioVoiceNumber?: string | null;
  };
  onBooked?: (result: any) => void;
  onOpenWhatsapp?: (bookingCode: string) => void;
}

interface TurnBubble {
  id: string;
  role: 'agent' | 'caller';
  text: string;
}

const GREETINGS: Record<Language, string> = {
  en: 'Namaste! Welcome to VaidyaVani Voice OPD Booking. Speak or type your Name, Mobile Number, Age & Symptoms.',
  hi: 'नमस्ते! वैद्यवाणी वॉइस ओपीडी बुकिंग में स्वागत है। कृपया नाम, मोबाइल नंबर, उम्र और लक्षण बोलें या लिखें।',
  te: 'నమస్కారం! వైద్యవాణి వాయిస్ ఓపీడీ బుకింగ్‌కు స్వాగతం. మీ పేరు, మొబైల్ నంబర్, వయస్సు మరియు లక్షణాలు చెప్పండి.',
};

const QUICK_SCRIPTS: Record<Language, Array<{ label: string; text: string }>> = {
  en: [
    {
      label: 'Adult Fever (1-Shot)',
      text: 'My name is Ramesh Nair, phone 9876543210, age 48 years male, high fever and cough since 3 days, yes confirm booking.',
    },
    {
      label: 'Child ENT/Pediatrics',
      text: 'My name is Baby Ananya, phone 9876501122, age 4 years female, ear pain and fever, yes I confirm.',
    },
    {
      label: 'Part 1: Name & Phone',
      text: 'My name is Kavita Devi, phone 9848011223',
    },
  ],
  hi: [
    {
      label: 'बुखार और खांसी (एक बार में)',
      text: 'मेरा नाम रमेश नायर है, मोबाइल 9876543210, उम्र 48 साल, तेज बुखार और खांसी है, हाँ बुकिंग पक्की करें।',
    },
    {
      label: 'बच्चे की जांच',
      text: 'मेरा नाम आरव शर्मा, उम्र 5 साल, फोन 9876502211, बच्चे को बुखार है, हाँ सहमति है।',
    },
  ],
  te: [
    {
      label: 'జ్వరం & దగ్గు (ఒక్కసారిగా)',
      text: 'నా పేరు లక్ష్మీ దేవి, ఫోన్ 9876543210, వయస్సు 45 సంవత్సరాలు, జ్వరం మరియు దగ్గు ఉంది, అవును బుక్ చేయండి.',
    },
  ],
};

export function VoiceCallAgentPanel({
  hospitalId,
  hospitalName,
  telephony,
  onBooked,
  onOpenWhatsapp,
}: VoiceCallAgentModalProps) {
  const [language, setLanguage] = useState<Language>('en');
  const [callbackPhone, setCallbackPhone] = useState('');
  const [callbackBusy, setCallbackBusy] = useState(false);
  const [callbackMsg, setCallbackMsg] = useState<string | null>(null);
  const [callbackErr, setCallbackErr] = useState<string | null>(null);
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [listening, setListening] = useState(false);
  const [liveCallActive, setLiveCallActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [input, setInput] = useState('');
  const [sessionState, setSessionState] = useState<Record<string, any>>({});
  const [recommendation, setRecommendation] = useState<any>(null);
  const [recommendedDoctor, setRecommendedDoctor] = useState<any>(null);
  const [bookedResult, setBookedResult] = useState<any>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [messages, setMessages] = useState<TurnBubble[]>([
    { id: 'greet-0', role: 'agent', text: GREETINGS.en },
  ]);

  const recognitionRef = useRef<any>(null);
  const liveCallActiveRef = useRef(false);
  const sessionStateRef = useRef<Record<string, any>>({});
  const languageRef = useRef<Language>('en');
  const bookedRef = useRef(false);

  sessionStateRef.current = sessionState;
  languageRef.current = language;
  bookedRef.current = Boolean(bookedResult?.appointment);

  function stopMic() {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore already-stopped recognition
      }
      recognitionRef.current = null;
    }
    setListening(false);
  }

  function startListeningOnce() {
    if (typeof window === 'undefined') return;
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setErrorMsg('Browser microphone speech API unavailable here — type or click a 1-tap sample voice script below.');
      liveCallActiveRef.current = false;
      setLiveCallActive(false);
      return;
    }
    stopMic();
    const rec = new SpeechRec();
    const lang = languageRef.current;
    rec.lang = lang === 'hi' ? 'hi-IN' : lang === 'te' ? 'te-IN' : 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev: any) => {
      const spoken = ev.results?.[0]?.[0]?.transcript || '';
      recognitionRef.current = null;
      setListening(false);
      if (spoken) submitTurn(spoken);
    };
    rec.onerror = () => {
      recognitionRef.current = null;
      setListening(false);
    };
    rec.onend = () => {
      recognitionRef.current = null;
      setListening(false);
    };
    recognitionRef.current = rec;
    setListening(true);
    try {
      rec.start();
    } catch {
      setListening(false);
    }
  }

  function speakText(text: string, langCode: Language, afterSpeak?: () => void) {
    if (!ttsEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      afterSpeak?.();
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = langCode === 'hi' ? 'hi-IN' : langCode === 'te' ? 'te-IN' : 'en-IN';
      u.rate = 0.96;
      if (afterSpeak) {
        u.onend = () => afterSpeak();
        u.onerror = () => afterSpeak();
      }
      window.speechSynthesis.speak(u);
    } catch {
      afterSpeak?.();
    }
  }

  useEffect(() => {
    return () => {
      liveCallActiveRef.current = false;
      stopMic();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try { window.speechSynthesis.cancel(); } catch { /* ignore speech cancel error */ }
      }
    };
  }, []);

  useEffect(() => {
    liveCallActiveRef.current = false;
    setLiveCallActive(false);
    stopMic();
    setMessages([{ id: `greet-${language}`, role: 'agent', text: GREETINGS[language] }]);
    setSessionState({});
    setBookedResult(null);
    setRecommendation(null);
    setRecommendedDoctor(null);
    setErrorMsg(null);
  }, [language]);

  async function submitTurn(transcriptRaw: string, confirmBooking?: boolean) {
    const transcript = transcriptRaw.trim();
    if (!transcript && !confirmBooking) return;
    setErrorMsg(null);
    setBusy(true);
    if (transcript) {
      setMessages((prev) => [...prev, { id: `c-${Date.now()}`, role: 'caller', text: transcript }]);
    }
    setInput('');
    try {
      const currentLang = languageRef.current;
      const res = await sendVoiceBookingTurn({
        hospitalId,
        language: currentLang,
        transcript: transcript || 'Yes confirm booking',
        sessionState: sessionStateRef.current,
        confirmBooking,
        autoConfirmOtp: true,
      });
      setSessionState(res.sessionState || {});
      sessionStateRef.current = res.sessionState || {};
      if (res.recommendation) setRecommendation(res.recommendation);
      if (res.recommendedDoctor) setRecommendedDoctor(res.recommendedDoctor);
      setMessages((prev) => [...prev, { id: `a-${Date.now()}`, role: 'agent', text: res.replyText }]);

      const isBookedNow = res.status === 'BOOKED' && Boolean(res.appointment);
      if (isBookedNow) {
        liveCallActiveRef.current = false;
        setLiveCallActive(false);
        setBookedResult(res);
        onBooked?.(res);
      }

      speakText(res.replyText, currentLang, () => {
        if (liveCallActiveRef.current && !isBookedNow) {
          startListeningOnce();
        }
      });
    } catch (e: any) {
      setErrorMsg(e?.message || 'Voice turn failed. Please retry.');
      liveCallActiveRef.current = false;
      setLiveCallActive(false);
    } finally {
      setBusy(false);
    }
  }

  function toggleLiveHandsFreeCall() {
    if (liveCallActiveRef.current) {
      liveCallActiveRef.current = false;
      setLiveCallActive(false);
      stopMic();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try { window.speechSynthesis.cancel(); } catch { /* ignore speech cancel error */ }
      }
      return;
    }
    liveCallActiveRef.current = true;
    setLiveCallActive(true);
    setErrorMsg(null);
    speakText(GREETINGS[language], language, () => {
      if (liveCallActiveRef.current && !bookedRef.current) {
        startListeningOnce();
      }
    });
  }

  function toggleMic() {
    if (listening) {
      stopMic();
      return;
    }
    startListeningOnce();
  }

  function resetCall() {
    liveCallActiveRef.current = false;
    setLiveCallActive(false);
    stopMic();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch { /* ignore speech cancel error */ }
    }
    setMessages([{ id: `greet-${Date.now()}`, role: 'agent', text: GREETINGS[language] }]);
    setSessionState({});
    setBookedResult(null);
    setRecommendation(null);
    setRecommendedDoctor(null);
    setErrorMsg(null);
  }

  const qrAbsoluteUrl =
    typeof window !== 'undefined' && bookedResult?.qrPayload
      ? `${window.location.origin}${bookedResult.qrPayload}`
      : bookedResult?.qrPayload || '';

  async function handleRequestCallback() {
    if (!callbackPhone.trim()) return;
    setCallbackBusy(true);
    setCallbackMsg(null);
    setCallbackErr(null);
    try {
      const res = await requestPublicVoiceCallback({
        phone: callbackPhone.trim(),
        hospitalId,
        language,
      });
      setCallbackMsg(res.message);
    } catch (e: any) {
      setCallbackErr(e?.message || 'Unable to place callback.');
    } finally {
      setCallbackBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Free India-Friendly PSTN Callback Box + Helpline Info */}
      <div className="rounded-xl border border-[#0B4F44]/25 dark:border-[#5FD4C0]/30 bg-cream/80 dark:bg-dark-bg/80 p-3.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#0B4F44] dark:text-[#5FD4C0]">
            <PhoneIncoming className="w-4 h-4 shrink-0" />
            <span>Free AI Phone Call — We Ring Your Mobile (₹0 India Carrier Cost)</span>
          </div>
          {telephony?.twilioVoiceNumber && (
            <Badge variant="info">Clinic Helpline (US Twilio): {telephony.twilioVoiceNumber}</Badge>
          )}
        </div>
        <p className="text-[11px] text-ink/80 dark:text-dark-ink/80">
          No international calling pack needed in India — enter your 10-digit mobile and VaidyaVani AI calls you directly (or use the free browser microphone agent below).
        </p>
        <div className="flex flex-wrap gap-2">
          <input
            type="tel"
            value={callbackPhone}
            onChange={(e) => setCallbackPhone(e.target.value)}
            placeholder="Your 10-digit mobile (e.g. 9000746870)"
            aria-label="Mobile number for free AI phone callback"
            className="flex-1 min-w-[200px] rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-card px-3 py-2 text-xs font-mono"
          />
          <Button
            type="button"
            size="sm"
            loading={callbackBusy}
            disabled={!callbackPhone.trim()}
            onClick={handleRequestCallback}
            icon={<PhoneCall className="w-3.5 h-3.5" />}
          >
            Ring My Phone Free
          </Button>
        </div>
        {callbackMsg && (
          <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">{callbackMsg}</p>
        )}
        {callbackErr && (
          <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">{callbackErr}</p>
        )}
      </div>

      {/* Top Call Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-primary dark:bg-dark-primary/20 text-white dark:text-dark-ink px-4 py-3 border border-primary/20 dark:border-dark-primary/40">
        <div className="flex items-center gap-2.5">
          <div className={`w-9 h-9 rounded-full flex items-center justify-center ${listening ? 'bg-rose-500 animate-pulse' : 'bg-white/20 dark:bg-dark-primary/30'}`}>
            <PhoneCall className="w-4 h-4" />
          </div>
          <div>
            <p className="text-sm font-bold">
              Automated Voice Calling OP Agent {hospitalName ? `· ${hospitalName}` : ''}
            </p>
            <p className="text-[11px] opacity-85">
              Zero-key multilingual IVR + instant specialist routing &amp; WhatsApp pass
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {(['en', 'hi', 'te'] as const).map((lng) => (
            <button
              key={lng}
              type="button"
              onClick={() => setLanguage(lng)}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                language === lng
                  ? 'bg-white text-primary dark:bg-dark-primary dark:text-[#0F1A17]'
                  : 'bg-white/15 hover:bg-white/25'
              }`}
            >
              {lng === 'en' ? 'EN' : lng === 'hi' ? 'हिन्दी' : 'తెలుగు'}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setTtsEnabled((v) => !v)}
            className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25"
            aria-label={ttsEnabled ? 'Mute voice playback' : 'Enable voice playback'}
            title={ttsEnabled ? 'Voice Audio On' : 'Voice Audio Muted'}
          >
            {ttsEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={resetCall}
            className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25"
            aria-label="Restart voice call"
            title="New Call"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Live Extracted Slot Tracker */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
        {[
          { k: 'Name', v: sessionState.patientName || 'Listening…' },
          { k: 'Mobile', v: sessionState.phone || 'Needed' },
          { k: 'Age', v: sessionState.age !== undefined ? `${sessionState.age} yrs` : 'Needed' },
          {
            k: 'Specialist',
            v: recommendedDoctor
              ? `${recommendedDoctor.name} (${recommendation?.department || recommendedDoctor.department})`
              : recommendation?.department || 'Auto-assign',
          },
        ].map((slot) => (
          <div
            key={slot.k}
            className="rounded-lg border border-border dark:border-dark-border bg-white/80 dark:bg-dark-card px-2.5 py-1.5"
          >
            <p className="text-[10px] uppercase tracking-wider text-ink/75 dark:text-dark-ink/75">{slot.k}</p>
            <p className="font-semibold text-ink dark:text-dark-ink truncate">{slot.v}</p>
          </div>
        ))}
      </div>

      {/* Call Dialog Transcript */}
      <div className="max-h-60 overflow-y-auto rounded-xl border border-border dark:border-dark-border bg-cream/50 dark:bg-dark-bg/70 p-3 space-y-2">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex ${m.role === 'caller' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                m.role === 'caller'
                  ? 'bg-primary text-white dark:bg-dark-primary dark:text-[#0F1A17] rounded-br-sm'
                  : 'bg-white dark:bg-dark-card border border-border dark:border-dark-border text-ink dark:text-dark-ink rounded-bl-sm'
              }`}
            >
              <span className="block text-[9px] font-bold uppercase opacity-70 mb-0.5">
                {m.role === 'caller' ? 'Caller Voice' : 'VaidyaVani AI Voice Desk'}
              </span>
              {m.text}
            </div>
          </div>
        ))}
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
          {errorMsg}
        </div>
      )}

      {/* Booked Success Card with QR + Barcode */}
      {bookedResult?.appointment ? (
        <div className="rounded-2xl border-2 border-emerald-500/40 bg-emerald-50/70 dark:bg-emerald-950/25 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 font-bold text-sm">
              <CheckCircle2 className="w-5 h-5" />
              <span>Voice OP Booking Confirmed · Code {bookedResult.appointment.bookingCode}</span>
            </div>
            {bookedResult.demoOtp && <Badge variant="success">OTP: {bookedResult.demoOtp}</Badge>}
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <div className="bg-white p-2 rounded-xl border border-emerald-200">
              <QrCodeSvg value={qrAbsoluteUrl} size={112} label="Booking Pass QR" />
            </div>
            <div className="space-y-2 flex-1 min-w-[210px]">
              <BarcodeSvg value={bookedResult.barcodeValue} height={44} />
              <p className="text-xs text-ink/80 dark:text-dark-ink/80">
                Doctor: <strong>{bookedResult.appointment.doctor?.name || 'Auto-assigned'}</strong> ·{' '}
                {bookedResult.appointment.doctor?.roomNumber || 'OPD'}
              </p>
              <div className="flex flex-wrap gap-2">
                <a
                  href={bookedResult.qrPayload}
                  className="inline-flex items-center gap-1 rounded-lg bg-primary text-white px-3 py-1.5 text-xs font-semibold hover:opacity-90"
                >
                  Open Booking Pass
                </a>
                {onOpenWhatsapp && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => onOpenWhatsapp(bookedResult.appointment.bookingCode)}
                  >
                    Preview WhatsApp Update
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Quick Interactive Voice Samples */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold text-ink/75 dark:text-dark-ink/75 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-primary dark:text-dark-primary" />
              Tap to simulate spoken caller phrase (or use Microphone / type below):
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(QUICK_SCRIPTS[language] || QUICK_SCRIPTS.en).map((s) => (
                <button
                  key={s.label}
                  type="button"
                  disabled={busy}
                  onClick={() => submitTurn(s.text)}
                  className="rounded-lg border border-border dark:border-dark-border bg-white dark:bg-dark-card px-2.5 py-1 text-[11px] font-medium text-ink dark:text-dark-ink hover:border-primary transition"
                >
                  {s.label}
                </button>
              ))}
              {sessionState.patientName && sessionState.phone && sessionState.age !== undefined && sessionState.complaint && !bookedResult && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => submitTurn('Yes confirm my appointment', true)}
                  className="rounded-lg bg-emerald-600 text-white px-2.5 py-1 text-[11px] font-bold"
                >
                  Say &ldquo;Yes, Confirm Booking&rdquo;
                </button>
              )}
            </div>
          </div>

          {/* Input Bar */}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant={liveCallActive ? 'danger' : 'primary'}
              onClick={toggleLiveHandsFreeCall}
              aria-label={liveCallActive ? 'Hang up hands-free call' : 'Start hands-free live voice call'}
            >
              {liveCallActive ? <PhoneOff className="w-4 h-4 mr-1" /> : <PhoneCall className="w-4 h-4 mr-1" />}
              {liveCallActive ? 'End Call' : 'Start Live Call'}
            </Button>
            <Button
              type="button"
              variant={listening ? 'danger' : 'secondary'}
              onClick={toggleMic}
              aria-label={listening ? 'Stop microphone' : 'Speak into microphone'}
            >
              {listening ? <MicOff className="w-4 h-4 mr-1" /> : <Mic className="w-4 h-4 mr-1" />}
              {listening ? 'Listening…' : 'Speak'}
            </Button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitTurn(input);
              }}
              placeholder="Speak or type e.g. 'Name Arjun, age 32, phone 9876543210, fever since yesterday, yes confirm'"
              className="flex-1 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-card px-3 py-2 text-xs text-ink dark:text-dark-ink"
            />
            <Button type="button" disabled={busy || !input.trim()} onClick={() => submitTurn(input)}>
              <Send className="w-4 h-4" />
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

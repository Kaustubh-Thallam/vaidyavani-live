import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { clsx } from 'clsx';
import type { Language, Desk } from '@vaidyavani/shared';
import { LANGUAGE_LABELS } from '@vaidyavani/shared';
import { MicButton } from './MicButton';
import { Waveform } from './Waveform';
import { Badge } from './Badge';
import { Button } from './Button';
import { useVoiceCapture } from '../hooks/useVoiceCapture';
import { useHotkey } from '../hooks/useHotkeys';
import { useVoiceCaptureActive } from '../motion/tokens';
import { Sparkles, AlertCircle, AlertTriangle, Clock, Keyboard, Mic, Radio, Zap } from 'lucide-react';

interface VoiceConsoleProps {
  desk: Desk;
  language: Language;
  visitId?: string;
  patientName?: string;
  onExtracted: (
    data: Record<string, unknown>,
    confidence: Record<string, number>,
    voiceEventId: string | null,
  ) => void;
  onCommand?: (command: string) => void;
  className?: string;
}

type VoiceTabMode = 'wispr' | 'browser' | 'server';

const GENERAL_COMMANDS = [
  'confirm', 'cancel', 'undo', 'next patient',
  'go to overview', 'go to reception', 'go to triage',
  'go to doctor', 'go to lab', 'go to pharmacy', 'go to billing', 'go to display',
];

function matchVoiceCommand(rawTranscript: string, desk: Desk): { command: string | null; standaloneOnly: boolean } {
  const transcript = rawTranscript.toLowerCase().replace(/[.!?]+$/, '').trim();

  // Standalone general commands
  for (const cmd of GENERAL_COMMANDS) {
    if (transcript === cmd) {
      return { command: cmd, standaloneOnly: true };
    }
  }
  if (transcript === 'theek hai' || transcript === 'confirm karo') return { command: 'confirm', standaloneOnly: true };
  if (transcript === 'raddh' || transcript === 'cancel karo') return { command: 'cancel', standaloneOnly: true };
  if (transcript === 'wapas' || transcript === 'undo karo') return { command: 'undo', standaloneOnly: true };
  if (transcript === 'agla patient') return { command: 'next patient', standaloneOnly: true };

  // Doctor rich commands
  if (desk === 'doctor') {
    const tmplMatch = transcript.match(/^(?:apply|use|load)\s+template\s+(.+)$/i);
    if (tmplMatch) return { command: `apply template:${tmplMatch[1].trim()}`, standaloneOnly: true };
    if (transcript === 'repeat last prescription' || transcript === 'repeat prescription' || transcript === 'repeat rx') {
      return { command: 'repeat last prescription', standaloneOnly: true };
    }
    if (transcript === 'print prescription' || transcript === 'print rx') {
      return { command: 'print prescription', standaloneOnly: true };
    }
    const removeMatch = transcript.match(/^(?:remove|delete|hatao)\s+(.+)$/i);
    if (removeMatch) return { command: `remove:${removeMatch[1].trim()}`, standaloneOnly: true };

    const changeMatch = transcript.match(/^change\s+(.+?)\s+to\s+(\d+(?:\.\d+)?)\s*(?:mg)?$/i);
    if (changeMatch) return { command: `change:${changeMatch[1].trim()}:${changeMatch[2]}`, standaloneOnly: true };

    const addMatch = transcript.match(/^add\s+(.+)$/i);
    if (addMatch) return { command: `add:${addMatch[1].trim()}`, standaloneOnly: true };
  }

  // Trailing spoken action trigger inside a multi-field dictation ("...and register", "...save vitals", etc.)
  if (desk === 'reception' && /(?:^|[,.—–-]\s*|\s+(?:and|aur)\s+)register$/i.test(transcript)) {
    return { command: 'register', standaloneOnly: transcript === 'register' };
  }
  if (desk === 'triage' && /(?:^|[,.—–-]\s*|\s+(?:and|aur)\s+)save\s+vitals$/i.test(transcript)) {
    return { command: 'save vitals', standaloneOnly: transcript === 'save vitals' };
  }
  if (desk === 'doctor' && /(?:^|[,.—–-]\s*|\s+(?:and|aur)\s+)approve(?:\s+prescription)?$/i.test(transcript)) {
    return { command: 'approve', standaloneOnly: /^approve(?:\s+prescription)?$/.test(transcript) };
  }
  if (desk === 'lab' && /(?:^|[,.—–-]\s*|\s+(?:and|aur)\s+)complete\s+lab$/i.test(transcript)) {
    return { command: 'complete lab', standaloneOnly: transcript === 'complete lab' };
  }
  if (desk === 'pharmacy' && (transcript === 'dispense all' || transcript === 'dispense all medications')) {
    return { command: 'dispense all', standaloneOnly: true };
  }
  if (desk === 'billing' && /(?:^|[,.—–-]\s*|\s+(?:and|aur)\s+)(?:settle\s+bill|confirm)$/i.test(transcript)) {
    return { command: 'settle bill', standaloneOnly: /^(?:settle\s+bill|confirm)$/.test(transcript) };
  }

  return { command: null, standaloneOnly: false };
}

const DESK_EXAMPLES: Record<Desk, string> = {
  reception: 'e.g. "Rahul Sharma, age 42, male, phone 9876543210, allergic to penicillin, fever for 3 days"',
  triage: 'e.g. "BP 130 over 84, pulse 82, weight 68 kg, temp 100.4, SpO2 97"',
  doctor: 'e.g. "Diagnosis viral fever, prescribe paracetamol 500mg BD 5 days, order CBC, follow up 5 days"',
  lab: 'e.g. "CBC result is 11.4"',
  pharmacy: 'e.g. "dispense all medications"',
  billing: 'e.g. "payment by UPI confirm"',
};

const DESK_SAMPLE_CHIPS: Record<Desk, Array<{ label: string; text: string }>> = {
  reception: [
    { label: 'EN Sample', text: 'Rahul Sharma, age 42, male, phone 9876543210, allergic to penicillin, fever and headache for 3 days' },
    { label: 'हिन्दी Sample', text: 'नाम सुनीता देवी उम्र 35 साल महिला बुखार और खांसी तीन दिन से' },
    { label: 'తెలుగు Sample', text: 'పేరు రాము వయస్సు 40 సంవత్సరాలు మగ జ్వరం మరియు దగ్గు' },
  ],
  triage: [
    { label: 'EN Vitals', text: 'BP 132 over 84, pulse 88, weight 66 kg, temp 100.8, SpO2 97' },
    { label: 'URGENT Sample', text: 'BP 158 over 96, pulse 108, temp 101.6, SpO2 92, weight 72 kg' },
    { label: 'हिन्दी Vitals', text: 'बीपी 130/80 पल्स 84 वजन 64 किलो तापमान 100.4 ऑक्सीजन 98' },
  ],
  doctor: [
    { label: 'Viral Fever Rx', text: 'Complaint fever and headache, diagnosis viral fever, prescribe paracetamol 500mg BD 5 days, order CBC, follow up 5 days' },
    { label: 'Hinglish Rx', text: 'Diagnosis upper respiratory infection, cetirizine 10mg subah shaam 5 din, paracetamol 500mg BD 3 days' },
    { label: 'Template Cmd', text: 'apply template Acute Viral Fever' },
  ],
  lab: [
    { label: 'CBC Sample', text: 'CBC result is 13.4' },
    { label: 'Blood Sugar', text: 'Blood Sugar 152' },
    { label: 'हिन्दी Lab', text: 'सीबीसी 11.2' },
  ],
  pharmacy: [
    { label: 'EN Dispense', text: 'dispense all medications' },
    { label: 'हिन्दी Dispense', text: 'सभी दवा दे दो' },
    { label: 'తెలుగు Dispense', text: 'అన్ని మందులు ఇవ్వు' },
  ],
  billing: [
    { label: 'UPI Confirm', text: 'payment by UPI confirm' },
    { label: 'Cash Sample', text: 'cash payment ok' },
    { label: 'हिन्दी UPI', text: 'यूपीआई से भुगतान पुष्टि' },
  ],
};

function buildEntityPills(data: Record<string, unknown>): Array<{ label: string; value: string }> {
  const pills: Array<{ label: string; value: string }> = [];
  if (data.name) pills.push({ label: 'Name', value: String(data.name) });
  if (data.age != null) pills.push({ label: 'Age', value: `${data.age}y` });
  if (data.sex) pills.push({ label: 'Sex', value: String(data.sex) });
  if (data.phone) pills.push({ label: 'Phone', value: String(data.phone) });
  if (data.complaint) pills.push({ label: 'Complaint', value: String(data.complaint) });
  if (Array.isArray(data.allergies) && data.allergies.length > 0) {
    pills.push({ label: 'Allergies', value: data.allergies.join(', ') });
  }
  if (data.systolic || data.diastolic) {
    pills.push({ label: 'BP', value: `${data.systolic || '—'}/${data.diastolic || '—'}` });
  }
  if (data.pulse != null) pills.push({ label: 'Pulse', value: `${data.pulse}` });
  if (data.temperatureF != null) pills.push({ label: 'Temp', value: `${data.temperatureF}°F` });
  if (data.spo2 != null) pills.push({ label: 'SpO2', value: `${data.spo2}%` });
  if (data.weightKg != null) pills.push({ label: 'Weight', value: `${data.weightKg}kg` });
  if (data.diagnosis) pills.push({ label: 'Diagnosis', value: String(data.diagnosis) });
  if (Array.isArray(data.medications) && data.medications.length > 0) {
    pills.push({ label: 'Rx', value: `${data.medications.length} med(s)` });
  }
  if (Array.isArray(data.labOrders) && data.labOrders.length > 0) {
    pills.push({ label: 'Labs', value: data.labOrders.join(', ') });
  }
  if (data.followUpDays != null) pills.push({ label: 'Follow-up', value: `${data.followUpDays}d` });
  if (data.test) pills.push({ label: 'Test', value: `${data.test}${data.value != null ? ` = ${data.value}` : ''}` });
  if (data.paymentMethod) pills.push({ label: 'Payment', value: String(data.paymentMethod).toUpperCase() });
  return pills;
}

export function VoiceConsole({
  desk, language, visitId, patientName, onExtracted, onCommand, className,
}: VoiceConsoleProps) {
  const dictateId = useId();
  const modePillId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const autoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [mode, setMode] = useState<VoiceTabMode>('wispr');
  const [dictatedText, setDictatedText] = useState('');
  const [autoFillOnDictate, setAutoFillOnDictate] = useState(true);
  const [wisprFocused, setWisprFocused] = useState(false);

  const voice = useVoiceCapture({
    desk,
    language,
    visitId,
    patientName,
    onExtracted: (data, confidence, transcript, voiceEventId) => {
      const { command, standaloneOnly } = matchVoiceCommand(transcript, desk);
      const hasExtractedKeys = Object.keys(data).some((k) => {
        const v = data[k];
        return v !== undefined && v !== null && (!Array.isArray(v) || v.length > 0);
      });

      if (hasExtractedKeys) {
        onExtracted(data, confidence, voiceEventId);
      }

      if (command && (standaloneOnly || !hasExtractedKeys || command === 'register' || command === 'save vitals' || command === 'approve' || command === 'complete lab' || command === 'settle bill')) {
        if (standaloneOnly) {
          onCommand?.(command);
        } else {
          // Slight tick so React state from onExtracted flushes before submit/confirm
          setTimeout(() => onCommand?.(command), 120);
        }
      }
    },
  });

  const setVoiceCapturing = useVoiceCaptureActive((s) => s.setCapturing);
  useEffect(() => {
    setVoiceCapturing(voice.state === 'listening' || voice.isExtracting || wisprFocused);
    return () => setVoiceCapturing(false);
  }, [voice.state, voice.isExtracting, wisprFocused, setVoiceCapturing]);

  useEffect(() => {
    return () => {
      if (autoTimerRef.current) clearTimeout(autoTimerRef.current);
    };
  }, []);

  const handleModeSelect = (nextMode: VoiceTabMode) => {
    setMode(nextMode);
    if (nextMode === 'browser') voice.switchSpeechMode('browser');
    if (nextMode === 'server') voice.switchSpeechMode('server');
    if (nextMode === 'wispr') {
      setTimeout(() => textareaRef.current?.focus(), 20);
    }
  };

  const handleArmWispr = useCallback(() => {
    setMode('wispr');
    textareaRef.current?.focus();
  }, []);

  // 'w' hotkey arms Wispr Flow box cleanly outside input fields
  useHotkey('w', handleArmWispr, true);

  const handleDictateChange = (nextVal: string) => {
    const delta = nextVal.length - dictatedText.length;
    setDictatedText(nextVal);
    if (autoTimerRef.current) clearTimeout(autoTimerRef.current);

    // Detect Wispr Flow / OS dictation burst or paste (>=10 chars inserted in one event)
    if (autoFillOnDictate && delta >= 10 && nextVal.trim().split(/\s+/).length >= 2) {
      autoTimerRef.current = setTimeout(() => {
        voice.extractFromText(nextVal, 'wispr_flow');
      }, 550);
    }
  };

  const handleFillNow = (textOverride?: string) => {
    if (autoTimerRef.current) clearTimeout(autoTimerRef.current);
    const target = (textOverride ?? dictatedText).trim();
    if (!target) return;
    if (textOverride !== undefined) setDictatedText(textOverride);
    voice.extractFromText(target, 'wispr_flow');
  };

  const toggleMic = useCallback(() => {
    if (voice.state === 'listening') {
      voice.stopListening();
    } else if (voice.state === 'idle' || voice.state === 'error' || voice.state === 'needs_review') {
      voice.startListening();
    }
  }, [voice.state, voice.startListening, voice.stopListening]);

  // Spacebar push-to-talk when not inside inputs
  useHotkey('space', toggleMic, voice.state !== 'processing' && mode !== 'wispr');

  const entityPills = useMemo(() => buildEntityPills(voice.extractedData), [voice.extractedData]);
  const sampleChips = DESK_SAMPLE_CHIPS[desk] || [];

  const stateBadge =
    voice.state === 'listening' ? <Badge variant="primary" dot>Listening</Badge>
      : voice.state === 'processing' ? <Badge variant="info">Extracting…</Badge>
        : voice.state === 'needs_review' ? <Badge variant="warning" dot>Needs review</Badge>
          : voice.state === 'error' ? <Badge variant="danger">Error</Badge>
            : wisprFocused && mode === 'wispr' ? <Badge variant="success" dot>Wispr Armed</Badge>
              : null;

  return (
    <div
      className={clsx(
        'rounded-2xl border p-4 transition-all duration-200',
        voice.state === 'listening' || (wisprFocused && mode === 'wispr')
          ? 'border-primary/40 bg-primary/[0.04] dark:border-dark-primary/40 dark:bg-dark-primary/[0.08] ring-2 ring-primary/15 dark:ring-dark-primary/15'
          : voice.state === 'needs_review'
            ? 'border-amber/40 bg-amber/5 dark:bg-amber/10'
            : voice.state === 'error'
              ? 'border-danger/30 bg-danger/5'
              : 'border-border dark:border-dark-border bg-white dark:bg-dark-card',
        className,
      )}
    >
      {/* Header + 3-Mode Voice Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-semibold text-ink dark:text-dark-ink">Voice-first input</span>
          <Badge variant="primary">{LANGUAGE_LABELS[language]}</Badge>
          {voice.provider && <Badge variant="default">{voice.provider}</Badge>}
          {stateBadge}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {voice.estimatedTapsSaved > 0 && (
            <Badge variant="success" className="font-mono text-[11px]">
              <Zap size={11} />
              {voice.fieldsExtractedCount} fields · {voice.estimatedTapsSaved} taps saved
            </Badge>
          )}
          {voice.latencyMs !== null && (
            <span className="flex items-center gap-1 text-xs text-ink/75 dark:text-dark-ink/75">
              <Clock size={10} /> {voice.latencyMs}ms
            </span>
          )}
        </div>
      </div>

      {/* Mode Selector Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="inline-flex gap-1 p-1 rounded-xl bg-ink/5 dark:bg-dark-ink/10" role="tablist" aria-label="Voice capture mode">
          {[
            { key: 'wispr' as const, label: 'Wispr Flow', hint: 'Caps Lock', icon: Keyboard },
            { key: 'browser' as const, label: 'Browser Mic', icon: Mic },
            { key: 'server' as const, label: 'Server Audio', icon: Radio },
          ].map((tab) => {
            const active = mode === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleModeSelect(tab.key)}
                className={clsx(
                  'relative flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors min-h-[34px]',
                  active
                    ? 'text-primary dark:text-dark-primary'
                    : 'text-ink/70 dark:text-dark-ink/70 hover:text-ink dark:hover:text-dark-ink',
                )}
              >
                {active && (
                  <motion.span
                    layoutId={`voice-mode-${modePillId}`}
                    transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                    className="absolute inset-0 rounded-lg bg-white dark:bg-dark-card shadow-sm"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10 flex items-center gap-1.5">
                  <tab.icon size={13} />
                  <span>{tab.label}</span>
                  {tab.hint && (
                    <kbd className="hidden sm:inline px-1 py-0.5 rounded bg-ink/5 dark:bg-dark-ink/10 text-[10px] font-mono">
                      {tab.hint}
                    </kbd>
                  )}
                </span>
              </button>
            );
          })}
        </div>

        {mode === 'wispr' && (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={handleArmWispr}
            icon={<Sparkles size={13} />}
          >
            Arm Wispr (W)
          </Button>
        )}
      </div>

      {/* Live Mic Row (shown prominently in Browser/Server mode, compact visualizer in Wispr mode) */}
      {mode !== 'wispr' ? (
        <div className="flex items-center gap-4 mb-3">
          <MicButton
            state={voice.state}
            isAvailable={voice.isAvailable}
            onToggle={toggleMic}
            size="md"
          />
          <div className="flex-1 min-w-0 space-y-1.5">
            <Waveform
              state={voice.state}
              shouldCaptureAudioStream={voice.speechMode === 'server'}
              activitySeed={voice.interimTranscript || voice.transcript}
            />
            <div className="min-h-[28px] text-sm" role="status" aria-live="polite">
              {voice.state === 'listening' && (
                <p className="text-ink/80 dark:text-dark-ink/80">
                  {voice.transcript && <span>{voice.transcript} </span>}
                  {voice.interimTranscript && (
                    <span className="text-ink/75 dark:text-dark-ink/75 italic">{voice.interimTranscript}</span>
                  )}
                  {!voice.transcript && !voice.interimTranscript && (
                    <span className="text-ink/75 dark:text-dark-ink/75">Listening ({voice.speechMode} mode)… speak now</span>
                  )}
                </p>
              )}
              {voice.state === 'processing' && (
                <p className="text-ink/75 dark:text-dark-ink/75 flex items-center gap-1.5">
                  <Sparkles size={14} className="text-primary dark:text-dark-primary animate-pulse" />
                  Extracting fields from transcript…
                </p>
              )}
              {voice.state === 'needs_review' && (
                <p className="text-warning-dark dark:text-amber flex items-center gap-1.5">
                  <AlertTriangle size={14} className="shrink-0" />
                  Some fields have low confidence. Please review before confirming.
                </p>
              )}
              {(voice.state === 'idle' || voice.state === 'error') && voice.transcript && (
                <p className="text-ink/75 dark:text-dark-ink/75 truncate">{voice.transcript}</p>
              )}
              {voice.state === 'idle' && !voice.transcript && (
                <p className="text-ink/75 dark:text-dark-ink/75">
                  Tap the mic or press <kbd className="px-1.5 py-0.5 rounded bg-ink/5 dark:bg-dark-ink/5 text-xs font-mono">Space</kbd> to talk
                </p>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="mb-3">
          <Waveform
            state={voice.state}
            shouldCaptureAudioStream={false}
            isWisprActive={wisprFocused}
            activitySeed={dictatedText}
            className="h-9"
          />
        </div>
      )}

      {/* Wispr Flow / Single-Sentence Multi-Field Dictation Box */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor={dictateId} className="text-xs font-medium text-ink/80 dark:text-dark-ink/80">
            {mode === 'wispr'
              ? 'Dictate here with Wispr Flow (Caps Lock) — 1 utterance fills all fields'
              : 'Or dictate with Wispr Flow (Caps Lock) / paste a full sentence below'}
          </label>
          <label className="inline-flex items-center gap-1.5 text-xs text-ink/75 dark:text-dark-ink/75 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoFillOnDictate}
              onChange={(e) => setAutoFillOnDictate(e.target.checked)}
              className="rounded border-border h-3.5 w-3.5 accent-primary"
            />
            Auto-extract on burst
          </label>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-end">
          <textarea
            ref={textareaRef}
            id={dictateId}
            rows={2}
            value={dictatedText}
            onFocus={() => setWisprFocused(true)}
            onBlur={() => setWisprFocused(false)}
            onChange={(e) => handleDictateChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleFillNow();
              }
            }}
            placeholder={DESK_EXAMPLES[desk]}
            className="flex-1 px-3.5 py-2.5 rounded-xl border border-border dark:border-dark-border bg-cream dark:bg-dark-bg text-sm text-ink dark:text-dark-ink placeholder:text-ink/60 dark:placeholder:text-dark-ink/60 focus:ring-2 focus:ring-primary/25 focus:border-primary dark:focus:border-dark-primary min-h-[54px]"
          />
          <Button
            type="button"
            variant="primary"
            size="md"
            loading={voice.isExtracting}
            disabled={!dictatedText.trim()}
            onClick={() => handleFillNow()}
            icon={<Sparkles size={15} />}
          >
            Fill fields
          </Button>
        </div>

        {/* One-Click Multilingual Wispr Flow Sample Utterances */}
        {sampleChips.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <span className="text-[11px] font-medium text-ink/65 dark:text-dark-ink/65 mr-1">
              Quick voice test:
            </span>
            {sampleChips.map((sample) => (
              <button
                key={sample.label}
                type="button"
                onClick={() => handleFillNow(sample.text)}
                className="px-2.5 py-1 rounded-full text-[11px] font-medium border border-border dark:border-dark-border bg-cream/70 dark:bg-dark-bg/70 hover:border-primary/50 hover:bg-primary/5 dark:hover:bg-dark-primary/10 text-ink/80 dark:text-dark-ink/80 transition-colors"
              >
                {sample.label}
              </button>
            ))}
          </div>
        )}

        {/* Live Parsed Clinical Entity Preview Pills */}
        {entityPills.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-border/60 dark:border-dark-border/60">
            <span className="text-[11px] font-medium text-primary dark:text-dark-primary mr-1">
              Extracted:
            </span>
            {entityPills.map((pill) => (
              <span
                key={pill.label}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-primary/10 dark:bg-dark-primary/15 text-primary dark:text-dark-primary"
              >
                <span className="font-normal">{pill.label}:</span>
                <span className="font-semibold">{pill.value}</span>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Error */}
      {voice.error && (
        <div className="mt-3 flex items-start gap-2 text-sm text-danger-dark dark:text-red-300" role="alert">
          <AlertCircle size={14} className="mt-0.5 shrink-0" />
          <p>{voice.error}</p>
        </div>
      )}

      {!voice.isAvailable && mode !== 'wispr' && (
        <p className="mt-2 text-xs text-ink/75 dark:text-dark-ink/75">
          Browser speech recognition unavailable. Switch to Wispr Flow mode above to dictate with Caps Lock.
        </p>
      )}
    </div>
  );
}

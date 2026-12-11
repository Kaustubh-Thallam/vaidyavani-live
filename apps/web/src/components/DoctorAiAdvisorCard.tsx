import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Brain, Sparkles, Check, ShieldAlert, Cpu } from 'lucide-react';
import { Badge, Button, Card, toast } from './index';
import { getOllamaModels, streamAiSuggestConsultation } from '../lib/api-actions';

interface DoctorAiAdvisorCardProps {
  visitId: string;
  complaint: string;
  onApplyDiagnosis: (dx: string) => void;
  onApplyLabs: (labs: string[]) => void;
  onApplyMedications: (meds: any[]) => void;
}

export function DoctorAiAdvisorCard({
  visitId,
  complaint,
  onApplyDiagnosis,
  onApplyLabs,
  onApplyMedications,
}: DoctorAiAdvisorCardProps) {
  const [selectedModel, setSelectedModel] = useState('');
  const [preferOllama, setPreferOllama] = useState(true);
  const [streaming, setStreaming] = useState(false);
  const [streamText, setStreamText] = useState('');
  const [suggestion, setSuggestion] = useState<any>(null);

  const ollamaQ = useQuery({
    queryKey: ['ollama-models-doctor'],
    queryFn: () => getOllamaModels(false),
    staleTime: 30_000,
  });

  const models = ollamaQ.data?.models || [];
  const ollamaReady = Boolean(ollamaQ.data?.available && models.length > 0);

  async function handleAskAi() {
    setStreaming(true);
    setStreamText('');
    setSuggestion(null);
    try {
      const res = await streamAiSuggestConsultation(
        {
          visitId,
          complaint: complaint.trim() || undefined,
          model: selectedModel || undefined,
          preferOllama: ollamaReady && preferOllama,
        },
        (tok) => setStreamText((prev) => prev + tok),
      );
      setSuggestion(res);
    } catch (e: any) {
      toast.error(e?.message || 'Unable to generate clinical suggestions.');
    } finally {
      setStreaming(false);
    }
  }

  return (
    <Card className="p-4 border border-primary/25 dark:border-dark-primary/30 bg-primary/[0.03] dark:bg-dark-primary/[0.05] space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Brain className="w-4 h-4 text-primary dark:text-dark-primary" />
          <span className="text-xs font-bold text-primary dark:text-dark-primary">
            AI Clinical Decision Advisor (Rx, Dx &amp; Advice)
          </span>
          <Badge variant={ollamaReady ? 'success' : 'info'}>
            <Cpu className="w-3 h-3 mr-1 inline" />
            {ollamaReady ? `Ollama Ready (${models.length} local)` : 'Zero-Key Clinical Engine'}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {ollamaReady && (
            <select
              value={selectedModel}
              onChange={(e) => {
                setSelectedModel(e.target.value);
                setPreferOllama(true);
              }}
              aria-label="Ollama local model"
              className="rounded-lg border border-border dark:border-dark-border bg-white dark:bg-dark-card px-2 py-1 text-[11px]"
            >
              <option value="">Auto ({models[0]?.name})</option>
              {models.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.name}
                </option>
              ))}
            </select>
          )}
          <Button size="sm" disabled={streaming} onClick={handleAskAi}>
            <Sparkles className={`w-3.5 h-3.5 mr-1 ${streaming ? 'animate-spin' : ''}`} />
            {streaming ? 'Streaming Advice…' : 'Suggest Plan'}
          </Button>
        </div>
      </div>

      {streamText && (
        <pre className="rounded-xl bg-white/90 dark:bg-dark-bg border border-border dark:border-dark-border p-2.5 text-[11px] font-mono whitespace-pre-wrap text-ink/85 dark:text-dark-ink/85">
          {streamText}
        </pre>
      )}

      {suggestion && (
        <div className="space-y-3 pt-1 text-xs">
          {suggestion.differentialHints?.length > 0 && (
            <div className="space-y-1">
              <p className="font-bold text-ink/75 dark:text-dark-ink/75">Differential Diagnosis Hints:</p>
              <div className="flex flex-wrap gap-1.5">
                {suggestion.differentialHints.map((d: any) => (
                  <button
                    key={d.diagnosis}
                    type="button"
                    onClick={() => onApplyDiagnosis(d.diagnosis)}
                    className="inline-flex items-center gap-1 rounded-lg border border-primary/30 bg-white dark:bg-dark-card px-2.5 py-1 hover:border-primary"
                  >
                    <Check className="w-3 h-3 text-emerald-600" />
                    <span className="font-semibold">{d.diagnosis}</span>
                    <span className="text-[10px] opacity-80">({Math.round((d.confidence || 0.7) * 100)}%)</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {suggestion.suggestedLabOrders?.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-ink/75 dark:text-dark-ink/75">Suggested Labs:</span>
              {suggestion.suggestedLabOrders.map((l: string) => (
                <Badge key={l} variant="info">{l}</Badge>
              ))}
              <Button size="sm" variant="secondary" onClick={() => onApplyLabs(suggestion.suggestedLabOrders)}>
                Apply Labs
              </Button>
            </div>
          )}

          {suggestion.suggestedMedications?.length > 0 && (
            <div className="space-y-1.5 rounded-xl bg-white/90 dark:bg-dark-bg border border-border dark:border-dark-border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold">Allergy-Filtered &amp; In-Stock Rx Draft ({suggestion.suggestedMedications.length}):</span>
                <Button size="sm" onClick={() => onApplyMedications(suggestion.suggestedMedications)}>
                  Apply Safe Rx Draft
                </Button>
              </div>
              <ul className="space-y-1">
                {suggestion.suggestedMedications.map((m: any) => (
                  <li key={m.drugCode} className="text-[11px] flex justify-between gap-2">
                    <span>
                      <strong>{m.name}</strong> ({m.doseMg}mg · {m.frequency} × {m.days}d)
                    </span>
                    <span className="text-ink/75">{m.foodRelation || 'after_food'}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {suggestion.clinicalAdvice?.length > 0 && (
            <div className="space-y-1">
              <p className="font-bold text-ink/75 dark:text-dark-ink/75">Patient Advice:</p>
              <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-ink/80 dark:text-dark-ink/80">
                {suggestion.clinicalAdvice.map((a: string) => (
                  <li key={a}>{a}</li>
                ))}
              </ul>
            </div>
          )}

          <p className="flex items-center gap-1.5 text-[10px] text-amber-800 dark:text-amber-300 font-medium">
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            {suggestion.disclaimer || 'AI advisory only — licensed doctor must review and sign before dispensing.'}
          </p>
        </div>
      )}
    </Card>
  );
}

import { useState, useCallback, useRef } from 'react';
import { updateVoiceEvent } from '../lib/api-actions';

/**
 * Tracks AI-extracted field confidence, highlight state, clinician edits
 * for VoiceEvent.editedFields telemetry, low-confidence review gate, and 10s undo handler.
 */
export function useVoiceFields() {
  const [confidence, setConfidence] = useState<Record<string, number>>({});
  const [aiFilled, setAiFilled] = useState<Record<string, boolean>>({});
  const [editedFields, setEditedFields] = useState<string[]>([]);
  const [reviewedFields, setReviewedFields] = useState<Record<string, boolean>>({});
  const voiceEventIdRef = useRef<string | null>(null);
  const undoActionRef = useRef<(() => Promise<void> | void) | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const applyExtraction = useCallback((
    extractedConf: Record<string, number>,
    eventId: string | null,
    filledKeys?: string[],
  ) => {
    voiceEventIdRef.current = eventId;
    setConfidence((prev) => ({ ...prev, ...extractedConf }));
    const keys = filledKeys ?? Object.keys(extractedConf);
    setAiFilled((prev) => {
      const next = { ...prev };
      for (const k of keys) next[k] = true;
      return next;
    });
    setEditedFields([]);
    setReviewedFields({});
  }, []);

  const markEdited = useCallback((field: string) => {
    setEditedFields((prev) => (prev.includes(field) ? prev : [...prev, field]));
    setReviewedFields((prev) => ({ ...prev, [field]: true }));
  }, []);

  const markAllReviewed = useCallback(() => {
    setReviewedFields((prev) => {
      const next = { ...prev };
      for (const k of Object.keys(confidence)) next[k] = true;
      return next;
    });
  }, [confidence]);

  const unreviewedLowFields = Object.entries(confidence)
    .filter(([field, val]) => val < 0.5 && !reviewedFields[field])
    .map(([field]) => field);

  const syncVoiceEvent = useCallback(async (finalJson: Record<string, unknown>) => {
    const id = voiceEventIdRef.current;
    if (!id) return;
    try {
      await updateVoiceEvent(id, { editedFields, finalJson });
    } catch {
      // Telemetry sync failure should not block clinical confirmation
    }
  }, [editedFields]);

  const registerUndo = useCallback((fn: () => Promise<void> | void) => {
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    undoActionRef.current = fn;
    undoTimerRef.current = setTimeout(() => {
      undoActionRef.current = null;
    }, 10000);
  }, []);

  const triggerUndo = useCallback(async (): Promise<boolean> => {
    const fn = undoActionRef.current;
    if (!fn) return false;
    undoActionRef.current = null;
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    await fn();
    return true;
  }, []);

  const resetVoiceFields = useCallback(() => {
    voiceEventIdRef.current = null;
    setConfidence({});
    setAiFilled({});
    setEditedFields([]);
    setReviewedFields({});
  }, []);

  return {
    confidence,
    aiFilled,
    editedFields,
    unreviewedLowFields,
    needsReview: unreviewedLowFields.length > 0,
    applyExtraction,
    markEdited,
    markAllReviewed,
    syncVoiceEvent,
    registerUndo,
    triggerUndo,
    resetVoiceFields,
  };
}


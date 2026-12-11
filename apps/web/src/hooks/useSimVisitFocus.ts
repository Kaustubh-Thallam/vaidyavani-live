import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getVisit } from '../lib/api-actions';

/**
 * Automatically focuses a specific visit when `?visitId=` is passed (used by /simulation to drive real desk UIs).
 * Leaves standard clinical workflows untouched when `visitId` is absent.
 */
export function useSimVisitFocus(
  queueItems: any[] | undefined,
  onSelect: (visit: any) => void | Promise<void>,
  enabled = true,
) {
  const [searchParams] = useSearchParams();
  const targetVisitId = searchParams.get('visitId');
  const loadedForRef = useRef<string | null>(null);

  useEffect(() => {
    if (!enabled || !targetVisitId) return;
    if (loadedForRef.current === targetVisitId) return;

    const match = (queueItems || []).find((v) => v?._id === targetVisitId);
    if (match) {
      loadedForRef.current = targetVisitId;
      void onSelect(match);
      return;
    }

    let cancelled = false;
    loadedForRef.current = targetVisitId;
    getVisit(targetVisitId)
      .then((visit: any) => {
        if (!cancelled && visit?._id) {
          void onSelect(visit);
        }
      })
      .catch(() => {
        loadedForRef.current = null;
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, queueItems, onSelect, targetVisitId]);
}

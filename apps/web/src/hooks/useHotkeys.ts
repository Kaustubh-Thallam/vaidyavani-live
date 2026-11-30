import { useEffect, useCallback } from 'react';

type KeyCombo = string; // e.g. 'ctrl+k', 'shift+enter', 'space'

export function useHotkey(combo: KeyCombo, callback: () => void, enabled = true) {
  const handler = useCallback(
    (e: KeyboardEvent) => {
      if (!enabled) return;

      const parts = combo.toLowerCase().split('+');
      const key = parts[parts.length - 1];
      const needsCtrl = parts.includes('ctrl') || parts.includes('cmd') || parts.includes('mod');
      const needsShift = parts.includes('shift');
      const needsAlt = parts.includes('alt');

      const ctrlMatch = needsCtrl ? (e.ctrlKey || e.metaKey) : !(e.ctrlKey || e.metaKey);
      const shiftMatch = needsShift ? e.shiftKey : !e.shiftKey;
      const altMatch = needsAlt ? e.altKey : !e.altKey;

      const keyMap: Record<string, string> = {
        space: ' ',
        enter: 'enter',
        escape: 'escape',
        esc: 'escape',
      };
      const targetKey = keyMap[key] || key;

      if (ctrlMatch && shiftMatch && altMatch && e.key.toLowerCase() === targetKey) {
        // Don't intercept keys while user is typing in text inputs
        const tag = (e.target as HTMLElement)?.tagName;
        const editable = (e.target as HTMLElement)?.isContentEditable;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || editable) return;
        e.preventDefault();
        callback();
      }
    },
    [combo, callback, enabled],
  );

  useEffect(() => {
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [handler]);
}


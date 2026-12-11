import { useEffect, useMemo, useState } from 'react';

export function useDebouncedValue<T>(value: T, delayMs = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(t);
  }, [value, delayMs]);
  return debounced;
}

/**
 * Lightweight zero-dependency list virtualization hook for long tables/queues/logs.
 */
export function useVirtualList<T>(
  items: T[],
  options: { rowHeight: number; viewportHeight: number; overscan?: number },
) {
  const [scrollTop, setScrollTop] = useState(0);
  const overscan = options.overscan ?? 6;
  const { rowHeight, viewportHeight } = options;

  const windowSlice = useMemo(() => {
    if (items.length <= 35) {
      return {
        visibleItems: items.map((item, index) => ({ item, index })),
        paddingTop: 0,
        paddingBottom: 0,
      };
    }
    const startIdx = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
    const visibleCount = Math.ceil(viewportHeight / rowHeight) + overscan * 2;
    const endIdx = Math.min(items.length, startIdx + visibleCount);
    const visibleItems = items.slice(startIdx, endIdx).map((item, idx) => ({
      item,
      index: startIdx + idx,
    }));
    return {
      visibleItems,
      paddingTop: startIdx * rowHeight,
      paddingBottom: Math.max(0, (items.length - endIdx) * rowHeight),
    };
  }, [items, scrollTop, rowHeight, viewportHeight, overscan]);

  return {
    ...windowSlice,
    onScroll: (e: React.UIEvent<HTMLElement>) => {
      setScrollTop(e.currentTarget.scrollTop);
    },
  };
}

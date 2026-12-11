// Zero-dependency Real User Monitoring (RUM) Web Vitals collector (LCP, INP, CLS, TTFB)
export function initRumWebVitals(): void {
  if (typeof window === 'undefined' || typeof PerformanceObserver === 'undefined') return;

  let lcpMs = 0;
  let cls = 0;
  let inpMs = 0;
  let sent = false;

  const navEntry = performance.getEntriesByType?.('navigation')?.[0] as PerformanceNavigationTiming | undefined;
  const ttfbMs = navEntry ? Math.max(0, Math.round(navEntry.responseStart)) : undefined;

  try {
    const lcpObs = new PerformanceObserver((list) => {
      const entries = list.getEntries();
      const last = entries[entries.length - 1];
      if (last) lcpMs = Math.round(last.startTime);
    });
    lcpObs.observe({ type: 'largest-contentful-paint', buffered: true });
  } catch {
    // Unsupported browser metric
  }

  try {
    const clsObs = new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as any[]) {
        if (!entry.hadRecentInput) {
          cls += Number(entry.value || 0);
        }
      }
    });
    clsObs.observe({ type: 'layout-shift', buffered: true });
  } catch {
    // Unsupported
  }

  try {
    const inpObs = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.duration > inpMs) inpMs = Math.round(entry.duration);
      }
    });
    inpObs.observe({ type: 'event', buffered: true } as any);
  } catch {
    // Unsupported
  }

  const flush = () => {
    if (sent) return;
    sent = true;
    const conn = (navigator as any)?.connection;
    const payload = {
      route: window.location.pathname || '/',
      ...(lcpMs > 0 ? { lcpMs } : {}),
      ...(inpMs > 0 ? { inpMs } : {}),
      ...(cls > 0 ? { cls: Number(cls.toFixed(4)) } : {}),
      ...(ttfbMs !== undefined ? { ttfbMs } : {}),
      ...(conn?.effectiveType ? { effectiveType: String(conn.effectiveType) } : {}),
    };
    const body = JSON.stringify(payload);
    if (navigator.sendBeacon) {
      const blob = new Blob([body], { type: 'application/json' });
      navigator.sendBeacon('/api/v1/health/rum', blob);
    } else {
      fetch('/api/v1/health/rum', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        keepalive: true,
      }).catch(() => {});
    }
  };

  window.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });
  window.addEventListener('pagehide', flush);
}

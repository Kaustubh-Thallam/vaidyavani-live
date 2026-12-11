import { useEffect, useMemo, useRef, useState } from 'react';
import { clsx } from 'clsx';
import { formatShortOpToken } from '@vaidyavani/shared';
import { CheckCircle2, Mic, AlertTriangle } from 'lucide-react';
import { useCalmMode, usePrefersReducedMotion } from './tokens';
import { useSidebarStore } from '../hooks/useSidebar';
import { RECEPTION_HOTSPOTS, computeHomographyMatrix3d } from './receptionHotspots';

export interface ReceptionFormSnapshot {
  name: string;
  age: string;
  sex: string;
  complaint: string;
  lowConfidenceFields: string[];
  recentlyHighlightedFields: Record<string, boolean>;
}

export interface ReceptionStageProps {
  visits: any[];
  formSnapshot: ReceptionFormSnapshot;
  captureActive: boolean;
  signalPulseCount: number;
  justRegisteredToken?: string | null;
  collapsed?: boolean;
  featureEnabled?: boolean;
  rightShowcaseOpen?: boolean;
  debugHotspots?: boolean;
  onPerfDegradeChange?: (degraded: boolean) => void;
}

const MONITOR_VIRTUAL_W = 280;
const MONITOR_VIRTUAL_H = 196;

const DUST_MOTES = [
  { x: 14, y: 18, size: 3, delay: '0s', dur: '6.2s' },
  { x: 22, y: 28, size: 4, delay: '0.8s', dur: '7.4s' },
  { x: 31, y: 15, size: 2.5, delay: '1.5s', dur: '5.8s' },
  { x: 42, y: 24, size: 3.5, delay: '2.1s', dur: '6.9s' },
  { x: 54, y: 19, size: 3, delay: '0.4s', dur: '7.1s' },
  { x: 66, y: 27, size: 4, delay: '1.9s', dur: '6.5s' },
  { x: 75, y: 21, size: 2.5, delay: '2.7s', dur: '5.6s' },
  { x: 84, y: 31, size: 3.5, delay: '1.1s', dur: '6.8s' },
  { x: 48, y: 42, size: 3, delay: '0.6s', dur: '7.6s' },
  { x: 61, y: 38, size: 2.5, delay: '2.4s', dur: '6.1s' },
];

export default function ReceptionStage({
  visits,
  formSnapshot,
  captureActive,
  signalPulseCount,
  justRegisteredToken,
  collapsed = false,
  featureEnabled = true,
  rightShowcaseOpen = false,
  debugHotspots = false,
  onPerfDegradeChange,
}: ReceptionStageProps) {
  const sidebarCollapsed = useSidebarStore((s) => s.collapsed);
  const calmMode = useCalmMode((s) => s.calmMode);
  const osReduced = usePrefersReducedMotion();

  const [tabHidden, setTabHidden] = useState(() => (typeof document !== 'undefined' ? document.hidden : false));
  const [perfDegraded, setPerfDegraded] = useState(false);
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [signalActive, setSignalActive] = useState(false);
  const [successPulse, setSuccessPulse] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const depthLayerRef = useRef<HTMLDivElement>(null);
  const dimScrimRef = useRef<HTMLDivElement>(null);
  const tiltWrapRef = useRef<HTMLDivElement>(null);
  const farRef = useRef<HTMLDivElement>(null);
  const midRef = useRef<HTMLDivElement>(null);
  const nearRef = useRef<HTMLDivElement>(null);

  const [stageBox, setStageBox] = useState<{ w: number; h: number }>({ w: 1184, h: 900 });

  const isStill = collapsed || !featureEnabled || calmMode || osReduced || tabHidden || perfDegraded;
  const isMobile = stageBox.w < 768;

  // Compute exact 3:2 SceneCanvas geometry per breakpoint
  const canvasRect = useMemo(() => {
    const ratio = RECEPTION_HOTSPOTS.imageDimensions.width / RECEPTION_HOTSPOTS.imageDimensions.height; // 1.5
    const { w, h } = stageBox;
    if (w < 768) {
      // Mobile (<768px): scale scene cleanly to full width (~38vh top window under mobile bar) — NO cover-crop
      const maxTopH = Math.max(210, Math.round(h * (RECEPTION_HOTSPOTS.breakpoints.mobileTopWindowVh / 100)));
      const widthByW = w;
      const heightByW = widthByW / ratio;
      const topBarOffset = 52;
      const finalH = Math.min(heightByW, maxTopH - topBarOffset * 0.4);
      const finalW = finalH * ratio;
      return {
        width: Math.round(finalW),
        height: Math.round(finalH),
        left: Math.round((w - finalW) / 2),
        top: Math.round(Math.max(0, (maxTopH - finalH) * 0.72)),
        hasSideGap: finalW < w - 4,
      };
    }

    // Desktop (>=768px): zoomed-out panoramic framing showing full queue, stanchions, mic, receptionist & monitor cleanly.
    // When Registered today is collapsed (`rightShowcaseOpen`), glide the diorama rightward into the open showcase bay.
    const drawW = rightShowcaseOpen
      ? Math.round(Math.min(w - 24, Math.max(820, h * 1.06)))
      : Math.round(Math.min(Math.max(700, w * 0.9), Math.max(800, h * 1.0)));
    const drawH = Math.round(drawW / ratio);

    const openCenteredLeft = Math.round((w - drawW) * 0.5);
    const showcaseRightLeft = Math.round(w - drawW - 14);
    const left = Math.max(
      Math.min(0, w - drawW),
      Math.min(w - drawW, rightShowcaseOpen ? showcaseRightLeft : openCenteredLeft),
    );

    // Keep full ceiling arch, sunlit window, characters, mic & monitor visible above cards at scroll=0
    const topBarPx = 60;
    const openTop = topBarPx;
    const showcaseTop = Math.round(Math.min(108, Math.max(topBarPx, (h - drawH) * 0.28)));
    const top = rightShowcaseOpen ? showcaseTop : openTop;

    return {
      width: drawW,
      height: drawH,
      left,
      top,
      hasSideGap: true,
    };
  }, [stageBox, rightShowcaseOpen]);

  // Precompute exact CSS matrix3d homography for the opaque monitor panel
  const monitorMatrix3d = useMemo(() => {
    const cw = Math.max(1, canvasRect.width);
    const ch = Math.max(1, canvasRect.height);
    const { tl, tr, bl, br } = RECEPTION_HOTSPOTS.monitorCorners;
    return computeHomographyMatrix3d(MONITOR_VIRTUAL_W, MONITOR_VIRTUAL_H, {
      tl: { x: (tl.x / 100) * cw, y: (tl.y / 100) * ch },
      tr: { x: (tr.x / 100) * cw, y: (tr.y / 100) * ch },
      bl: { x: (bl.x / 100) * cw, y: (bl.y / 100) * ch },
      br: { x: (br.x / 100) * cw, y: (br.y / 100) * ch },
    });
  }, [canvasRect.width, canvasRect.height]);

  // Measure fixed viewport content box (updates automatically when sidebar toggles)
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setStageBox({ w: Math.round(r.width), h: Math.round(r.height) });
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure, { passive: true });
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [sidebarCollapsed]);

  // Visibility pause listener
  useEffect(() => {
    const onVis = () => setTabHidden(document.hidden);
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // Touch detection (disable hover pointer parallax cleanly on touch)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(hover: none), (pointer: coarse)');
    setIsTouchDevice(mq.matches);
    const handler = (e: MediaQueryListEvent) => setIsTouchDevice(e.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handler);
      return () => mq.removeEventListener('change', handler);
    }
    return undefined;
  }, []);

  // Trigger 600ms Mic -> Monitor signal beam on voice activity
  useEffect(() => {
    if (signalPulseCount <= 0 || isStill) return;
    setSignalActive(true);
    const t = window.setTimeout(() => setSignalActive(false), 620);
    return () => window.clearTimeout(t);
  }, [signalPulseCount, isStill]);

  // Restrained mint check pulse near monitor on patient confirmation
  useEffect(() => {
    if (!justRegisteredToken) return;
    setSuccessPulse(true);
    const t = window.setTimeout(() => setSuccessPulse(false), 1400);
    return () => window.clearTimeout(t);
  }, [justRegisteredToken]);

  // Scroll-linked depth: 0 -> 60vh => scale 1 -> 1.05, blur 0 -> 4px, dim 0 -> 12%
  useEffect(() => {
    const applyScrollDepth = () => {
      const depthEl = depthLayerRef.current;
      const dimEl = dimScrimRef.current;
      if (!depthEl || !dimEl) return;
      if (isStill) {
        depthEl.style.transform = 'scale(1)';
        depthEl.style.filter = 'none';
        dimEl.style.opacity = '0';
        return;
      }
      const maxScroll = Math.max(1, window.innerHeight * 0.6);
      const p = Math.min(1, Math.max(0, window.scrollY / maxScroll));
      const scale = 1 + (rightShowcaseOpen ? 0.03 : 0.05) * p;
      const blur = (rightShowcaseOpen ? 1.2 : 4) * p;
      const dim = (rightShowcaseOpen ? 0.05 : 0.12) * p;
      depthEl.style.transform = `scale(${scale.toFixed(4)})`;
      depthEl.style.filter = blur > 0.05 ? `blur(${blur.toFixed(2)}px)` : 'none';
      dimEl.style.opacity = dim.toFixed(3);
    };

    applyScrollDepth();
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        applyScrollDepth();
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, [isStill, rightShowcaseOpen]);

  // Spring cursor parallax (3 masked planes + ±1.5° tilt) AND 24ms/2s adaptive degrade monitor
  useEffect(() => {
    const resetTransforms = () => {
      if (tiltWrapRef.current) tiltWrapRef.current.style.transform = 'perspective(1200px) rotateX(0deg) rotateY(0deg)';
      if (farRef.current) farRef.current.style.transform = 'translate3d(0px, 0px, 0) scale(1.02)';
      if (midRef.current) midRef.current.style.transform = 'translate3d(0px, 0px, 0) scale(1.02)';
      if (nearRef.current) nearRef.current.style.transform = 'translate3d(0px, 0px, 0) scale(1.02)';
    };

    if (isStill || isTouchDevice || isMobile) {
      resetTransforms();
      return;
    }

    const target = { x: 0, y: 0 };
    const current = { x: 0, y: 0 };
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
      target.x = Math.max(-1, Math.min(1, nx));
      target.y = Math.max(-1, Math.min(1, ny));
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    let rafId = 0;
    let lastTs = performance.now();
    const frameWindow: Array<{ ts: number; dt: number }> = [];

    const tick = (now: number) => {
      const dt = now - lastTs;
      lastTs = now;

      // Adaptive performance guard: average frame time > 24ms across >= 2000ms
      if (dt > 0 && dt < 500) {
        frameWindow.push({ ts: now, dt });
        while (frameWindow.length > 0 && now - frameWindow[0].ts > 2000) {
          frameWindow.shift();
        }
        if (
          frameWindow.length >= 24 &&
          now - frameWindow[0].ts >= 1950
        ) {
          const avgDt = frameWindow.reduce((s, f) => s + f.dt, 0) / frameWindow.length;
          if (avgDt > 24) {
            setPerfDegraded(true);
            onPerfDegradeChange?.(true);
            return;
          }
        }
      }

      const ease = 0.085;
      current.x += (target.x - current.x) * ease;
      current.y += (target.y - current.y) * ease;

      const { farPx, midPx, nearPx, tiltDeg } = RECEPTION_HOTSPOTS.parallax;
      if (tiltWrapRef.current) {
        tiltWrapRef.current.style.transform = `perspective(1200px) rotateX(${(-current.y * tiltDeg).toFixed(3)}deg) rotateY(${(current.x * tiltDeg).toFixed(3)}deg)`;
      }
      if (farRef.current) {
        farRef.current.style.transform = `translate3d(${(-current.x * farPx).toFixed(2)}px, ${(-current.y * farPx).toFixed(2)}px, 0) scale(1.022)`;
      }
      if (midRef.current) {
        midRef.current.style.transform = `translate3d(${(-current.x * midPx).toFixed(2)}px, ${(-current.y * midPx).toFixed(2)}px, 0) scale(1.022)`;
      }
      if (nearRef.current) {
        nearRef.current.style.transform = `translate3d(${(-current.x * nearPx).toFixed(2)}px, ${(-current.y * nearPx).toFixed(2)}px, 0) scale(1.022)`;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.cancelAnimationFrame(rafId);
      resetTransforms();
    };
  }, [isStill, isTouchDevice, isMobile, onPerfDegradeChange]);

  const waitingVisits = visits.slice(0, 5);
  const extraQueueCount = Math.max(0, visits.length - 5);
  const hasLowConf = formSnapshot.lowConfidenceFields.length > 0;
  const rendererTag = collapsed ? 'collapsed' : isStill ? 'fallback-25d' : 'stage-parallax';

  if (collapsed) {
    return (
      <div
        ref={stageRef}
        data-reception-stage={rendererTag}
        className={clsx(
          'fixed inset-0 z-0 pointer-events-none bg-cream dark:bg-dark-bg transition-[left] duration-200',
          sidebarCollapsed ? 'lg:left-[72px]' : 'lg:left-64',
        )}
        aria-hidden="true"
      />
    );
  }

  return (
    <div
      ref={stageRef}
      data-reception-stage={rendererTag}
      className={clsx(
        'fixed inset-0 z-0 pointer-events-none overflow-hidden select-none bg-[#FBF9F1] dark:bg-[#0D1815] transition-[left] duration-200',
        sidebarCollapsed ? 'lg:left-[72px]' : 'lg:left-64',
      )}
      aria-hidden="true"
    >
      {/* Blurred colour-matched room atmosphere (`02a`) blending gently behind the perimeter edges */}
      <img
        src="/scenes/reception-ext-1280.webp"
        srcSet="/scenes/reception-ext-1280.webp 1280w, /scenes/reception-ext-1536.webp 1536w"
        sizes="(max-width: 1280px) 100vw, 1536px"
        width={1536}
        height={1024}
        alt=""
        decoding="async"
        className={clsx(
          'absolute inset-0 w-full h-full object-cover blur-2xl scale-125 transition-opacity duration-500',
          isMobile || canvasRect.hasSideGap ? 'opacity-45 dark:opacity-25' : 'opacity-25 dark:opacity-15',
        )}
      />

      {/* Ambient architectural ground tint for clean readability & zero hard contrast seams */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#FAF7EC]/55 via-[#F4EFE2]/35 to-[#EAE3D2]/65 dark:from-[#0D1815]/70 dark:via-[#0D1815]/60 dark:to-[#0A1310]/85 pointer-events-none" />

      {/* Scroll-linked depth container */}
      <div
        ref={depthLayerRef}
        className="absolute inset-0 transition-transform duration-100 will-change-transform"
      >
        {/* Spring tilt & breathing wrapper */}
        <div
          ref={tiltWrapRef}
          className="absolute inset-0 will-change-transform"
        >
          <div
            className={clsx(
              'relative',
              !isMobile && 'transition-[left,top,width,height] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]',
            )}
            style={{
              width: `${canvasRect.width}px`,
              height: `${canvasRect.height}px`,
              left: `${canvasRect.left}px`,
              top: `${canvasRect.top}px`,
              animation: !isStill ? 'vv-scene-breathe 6s ease-in-out infinite' : 'none',
            }}
          >
            {/* Feathered perimeter mask wrapping ONLY artwork planes so code overlays (monitor, beads, mic rings) stay razor crisp */}
            <div
              className="absolute inset-0"
              style={!isMobile ? {
                WebkitMaskImage: 'linear-gradient(to right, transparent 0%, rgba(0,0,0,0.45) 6%, black 15%, black 96.5%, transparent 100%)',
                maskImage: 'linear-gradient(to right, transparent 0%, rgba(0,0,0,0.45) 6%, black 15%, black 96.5%, transparent 100%)',
              } : undefined}
            >
              <div
                className="absolute inset-0"
                style={!isMobile ? {
                  WebkitMaskImage: 'linear-gradient(to bottom, black 0%, black 80%, transparent 100%)',
                  maskImage: 'linear-gradient(to bottom, black 0%, black 80%, transparent 100%)',
                } : {
                  WebkitMaskImage: 'linear-gradient(to bottom, black 90%, transparent 100%)',
                  maskImage: 'linear-gradient(to bottom, black 90%, transparent 100%)',
                }}
              >
                {/* Depth Plane 1 (Far ±4px): Base complete 02b room & people */}
                <div
                  ref={farRef}
                  className="absolute inset-0 will-change-transform"
                  style={{ transform: 'scale(1.02)' }}
                >
                  <img
                    src="/scenes/reception-scene-1280.webp"
                    srcSet="/scenes/reception-scene-1280.webp 1280w, /scenes/reception-scene-1536.webp 1536w"
                    sizes="(max-width: 1280px) 100vw, 1536px"
                    width={1536}
                    height={1024}
                    alt=""
                    decoding="async"
                    className="w-full h-full object-fill block dark:saturate-[0.85]"
                  />
                </div>

                {/* Depth Plane 2 (Mid ±8px): Feathered mask over queue & receptionist */}
                {!isStill && !isMobile && (
                  <div
                    ref={midRef}
                    className="absolute inset-0 will-change-transform pointer-events-none"
                    style={{
                      transform: 'scale(1.02)',
                      WebkitMaskImage: 'radial-gradient(ellipse 56% 52% at 46% 54%, rgba(0,0,0,1) 34%, rgba(0,0,0,0) 78%)',
                      maskImage: 'radial-gradient(ellipse 56% 52% at 46% 54%, rgba(0,0,0,1) 34%, rgba(0,0,0,0) 78%)',
                    }}
                  >
                    <img
                      src="/scenes/reception-scene-1280.webp"
                      srcSet="/scenes/reception-scene-1280.webp 1280w, /scenes/reception-scene-1536.webp 1536w"
                      sizes="(max-width: 1280px) 100vw, 1536px"
                      width={1536}
                      height={1024}
                      alt=""
                      decoding="async"
                      className="w-full h-full object-fill block dark:saturate-[0.85]"
                    />
                  </div>
                )}

                {/* Depth Plane 3 (Near ±14px): Feathered mask over desk counter, mic & monitor */}
                {!isStill && !isMobile && (
                  <div
                    ref={nearRef}
                    className="absolute inset-0 will-change-transform pointer-events-none"
                    style={{
                      transform: 'scale(1.02)',
                      WebkitMaskImage: 'radial-gradient(ellipse 38% 42% at 75% 63%, rgba(0,0,0,1) 30%, rgba(0,0,0,0) 74%)',
                      maskImage: 'radial-gradient(ellipse 38% 42% at 75% 63%, rgba(0,0,0,1) 30%, rgba(0,0,0,0) 74%)',
                    }}
                  >
                    <img
                      src="/scenes/reception-scene-1280.webp"
                      srcSet="/scenes/reception-scene-1280.webp 1280w, /scenes/reception-scene-1536.webp 1536w"
                      sizes="(max-width: 1280px) 100vw, 1536px"
                      width={1536}
                      height={1024}
                      alt=""
                      decoding="async"
                      className="w-full h-full object-fill block dark:saturate-[0.85]"
                    />
                  </div>
                )}

                {/* Ambient Window Sunbeams + Shimmer */}
                {!isStill && (
                  <>
                    <div
                      className="dark:hidden absolute pointer-events-none overflow-hidden"
                      style={{
                        left: '2%',
                        top: '8%',
                        width: '36%',
                        height: '58%',
                      }}
                    >
                      <div
                        className="w-2/3 h-full bg-gradient-to-br from-amber-50/45 via-white/25 to-transparent blur-sm"
                        style={{ animation: 'vv-sunbeam-drift 9s ease-in-out infinite' }}
                      />
                    </div>
                    <div
                      className="absolute overflow-hidden pointer-events-none rounded-lg"
                      style={{
                        left: `${RECEPTION_HOTSPOTS.windowShimmerBox.leftPct}%`,
                        top: `${RECEPTION_HOTSPOTS.windowShimmerBox.topPct}%`,
                        width: `${RECEPTION_HOTSPOTS.windowShimmerBox.widthPct}%`,
                        height: `${RECEPTION_HOTSPOTS.windowShimmerBox.heightPct}%`,
                      }}
                    >
                      <div
                        className="w-1/2 h-full bg-gradient-to-r from-transparent via-white/45 to-transparent"
                        style={{ animation: 'vv-window-shimmer 7s ease-in-out infinite' }}
                      />
                    </div>
                  </>
                )}

                {/* Reception Counter Under-Edge Mint Ambient Pulse */}
                {!isStill && (
                  <div
                    className="absolute pointer-events-none rounded-full bg-[#14B89A]/35 blur-md"
                    style={{
                      left: '56%',
                      top: '77%',
                      width: '36%',
                      height: '3.2%',
                      animation: 'vv-counter-glow 4.6s ease-in-out infinite',
                    }}
                  />
                )}

                {/* Dark Mode Dusk Filter */}
                <div className="hidden dark:block absolute inset-0 bg-[#0D1815]/50 pointer-events-none" />
              </div>
            </div>

            {/* Up to 10 CSS Dust Motes */}
            {!isStill && (
              <div className="absolute inset-0 overflow-hidden pointer-events-none">
                {DUST_MOTES.map((m, idx) => (
                  <span
                    key={idx}
                    className="absolute rounded-full bg-white/80 dark:bg-teal-200/50 shadow-[0_0_6px_rgba(255,255,255,0.65)]"
                    style={{
                      left: `${m.x}%`,
                      top: `${m.y}%`,
                      width: `${m.size}px`,
                      height: `${m.size}px`,
                      animation: `vv-mote-drift ${m.dur} ease-in-out ${m.delay} infinite`,
                    }}
                  />
                ))}
              </div>
            )}

            {/* Opaque matrix3d Code-Drawn Monitor Overlay (covers baked UI cleanly; no phone PII) */}
            <div
              data-monitor-overlay="true"
              className="absolute left-0 top-0 overflow-hidden rounded-[6px] bg-[#FAFDFC] dark:bg-[#0F1E1A] border-2 border-[#14B89A]/85 shadow-[0_0_20px_rgba(20,184,154,0.35)] text-ink dark:text-dark-ink flex flex-col justify-between p-3"
              style={{
                width: `${MONITOR_VIRTUAL_W}px`,
                height: `${MONITOR_VIRTUAL_H}px`,
                transformOrigin: '0 0',
                transform: monitorMatrix3d,
              }}
            >
              <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#0B4F44]/15 dark:border-teal-300/20">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#14B89A] shrink-0" />
                  <span className="text-[11px] font-bold tracking-wide text-[#0B4F44] dark:text-teal-300 uppercase truncate">
                    OPD Intake
                  </span>
                </div>
                <span
                  className={clsx(
                    'text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 shrink-0',
                    captureActive
                      ? 'bg-[#14B89A]/20 text-[#0B4F44] dark:text-teal-200'
                      : hasLowConf
                        ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-200'
                        : 'bg-[#0B4F44] text-white dark:bg-teal-400 dark:text-[#0D1815]',
                  )}
                >
                  {hasLowConf ? (
                    <><AlertTriangle size={10} /> Review</>
                  ) : captureActive ? (
                    <>
                      <Mic size={10} />
                      <span>Listening</span>
                      <span className="inline-flex items-end gap-0.5 h-2.5 ml-0.5" aria-hidden="true">
                        <span className="w-0.5 h-2.5 bg-[#14B89A] rounded-full origin-bottom" style={{ animation: 'vv-eq-bar 0.55s ease-in-out infinite' }} />
                        <span className="w-0.5 h-2.5 bg-[#14B89A] rounded-full origin-bottom" style={{ animation: 'vv-eq-bar 0.45s ease-in-out 0.15s infinite' }} />
                        <span className="w-0.5 h-2.5 bg-[#14B89A] rounded-full origin-bottom" style={{ animation: 'vv-eq-bar 0.6s ease-in-out 0.3s infinite' }} />
                      </span>
                    </>
                  ) : (
                    <><CheckCircle2 size={10} /> Synced</>
                  )}
                </span>
              </div>

              <div className="space-y-1.5 my-auto py-1">
                <div
                  className={clsx(
                    'rounded-lg px-2.5 py-1.5 border transition-colors duration-280 bg-white dark:bg-[#142923]',
                    formSnapshot.recentlyHighlightedFields.name
                      ? 'border-[#14B89A] ring-2 ring-[#14B89A]/40'
                      : formSnapshot.lowConfidenceFields.includes('name')
                        ? 'border-amber-500 bg-amber-50/70 dark:bg-amber-900/20'
                        : 'border-[#DCE7E3] dark:border-[#244038]',
                  )}
                >
                  <p className="text-[9px] uppercase tracking-wider text-ink/60 dark:text-teal-100/60 font-semibold leading-none">
                    Patient
                  </p>
                  <p className="text-[13px] font-bold truncate mt-0.5 leading-tight">
                    {formSnapshot.name || 'Ready for intake…'}
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  <div
                    className={clsx(
                      'col-span-1 rounded-lg px-2 py-1 border transition-colors duration-280 bg-white dark:bg-[#142923]',
                      formSnapshot.recentlyHighlightedFields.age || formSnapshot.recentlyHighlightedFields.sex
                        ? 'border-[#14B89A] ring-2 ring-[#14B89A]/40'
                        : 'border-[#DCE7E3] dark:border-[#244038]',
                    )}
                  >
                    <p className="text-[9px] uppercase text-ink/60 dark:text-teal-100/60 font-semibold leading-none">
                      Age/Sex
                    </p>
                    <p className="text-[12px] font-bold truncate mt-0.5 leading-tight">
                      {formSnapshot.age ? `${formSnapshot.age}y ${formSnapshot.sex.charAt(0).toUpperCase()}` : '—'}
                    </p>
                  </div>

                  <div
                    className={clsx(
                      'col-span-2 rounded-lg px-2 py-1 border transition-colors duration-280 bg-white dark:bg-[#142923]',
                      formSnapshot.recentlyHighlightedFields.complaint
                        ? 'border-[#14B89A] ring-2 ring-[#14B89A]/40'
                        : formSnapshot.lowConfidenceFields.includes('complaint')
                          ? 'border-amber-500 bg-amber-50/70 dark:bg-amber-900/20'
                          : 'border-[#DCE7E3] dark:border-[#244038]',
                    )}
                  >
                    <p className="text-[9px] uppercase text-ink/60 dark:text-teal-100/60 font-semibold leading-none">
                      Complaint
                    </p>
                    <p className="text-[12px] font-semibold truncate mt-0.5 leading-tight">
                      {formSnapshot.complaint || 'Awaiting chief complaint'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1 border-t border-[#0B4F44]/10 dark:border-teal-300/15">
                <span className="text-[10px] font-medium text-[#0B4F44] dark:text-teal-200">
                  {visits.length} waiting in queue
                </span>
                <span className="text-[10px] font-mono font-bold text-[#14B89A]">
                  {justRegisteredToken ? `Issued ${justRegisteredToken}` : 'Voice live'}
                </span>
              </div>
            </div>

            {/* Mic Hotspot: ambient mint base halo + 1.2s voice sonar rings & acoustic wave arcs */}
            {!isStill && (
              <div
                className="absolute -translate-x-1/2 -translate-y-1/2 w-10 h-3 rounded-full bg-[#14B89A]/35 blur-sm pointer-events-none"
                style={{
                  left: `${RECEPTION_HOTSPOTS.mic.base.x}%`,
                  top: `${RECEPTION_HOTSPOTS.mic.base.y}%`,
                  animation: 'vv-counter-glow 3.4s ease-in-out infinite',
                }}
              />
            )}

            {captureActive && !isStill && (
              <div
                className="absolute pointer-events-none"
                style={{
                  left: `${RECEPTION_HOTSPOTS.mic.head.x}%`,
                  top: `${RECEPTION_HOTSPOTS.mic.head.y}%`,
                }}
              >
                <span
                  className="absolute w-14 h-14 rounded-full border-2 border-[#14B89A]"
                  style={{ animation: 'vv-mic-ring 1.2s ease-out infinite' }}
                />
                <span
                  className="absolute w-14 h-14 rounded-full border-2 border-teal-300"
                  style={{ animation: 'vv-mic-ring 1.2s ease-out 0.6s infinite' }}
                />
                <svg viewBox="0 0 40 40" className="w-10 h-10 -translate-x-7 -translate-y-5 opacity-85" aria-hidden="true">
                  <path d="M24 12 C19 16, 19 24, 24 28" fill="none" stroke="#14B89A" strokeWidth="2.2" strokeLinecap="round" />
                  <path d="M18 8 C11 14, 11 26, 18 32" fill="none" stroke="#5FD4C0" strokeWidth="1.8" strokeLinecap="round" opacity="0.7" />
                </svg>
              </div>
            )}

            {/* Signal Arc: 600ms luminous curved mint trace + spark dot from Mic to Monitor */}
            {signalActive && !isStill && (
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="absolute inset-0 w-full h-full pointer-events-none"
              >
                <path
                  d={`M ${RECEPTION_HOTSPOTS.mic.head.x} ${RECEPTION_HOTSPOTS.mic.head.y} Q ${(RECEPTION_HOTSPOTS.mic.head.x + RECEPTION_HOTSPOTS.signalTarget.x) / 2} ${Math.min(RECEPTION_HOTSPOTS.mic.head.y, RECEPTION_HOTSPOTS.signalTarget.y) - 8} ${RECEPTION_HOTSPOTS.signalTarget.x} ${RECEPTION_HOTSPOTS.signalTarget.y}`}
                  fill="none"
                  stroke="#14B89A"
                  strokeWidth="0.5"
                  strokeDasharray="2.2 1.1"
                  strokeLinecap="round"
                >
                  <animate
                    attributeName="stroke-dashoffset"
                    from="14"
                    to="0"
                    dur="0.6s"
                    repeatCount="1"
                  />
                </path>
              </svg>
            )}

            {/* Restrained Mint Check Pulse near Monitor on Registration */}
            {successPulse && (
              <div
                className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none"
                style={{
                  left: `${RECEPTION_HOTSPOTS.successCheckAnchor.x}%`,
                  top: `${RECEPTION_HOTSPOTS.successCheckAnchor.y}%`,
                }}
              >
                <div className="w-11 h-11 rounded-full bg-[#14B89A] text-white flex items-center justify-center shadow-lg ring-4 ring-[#14B89A]/35 animate-pulse">
                  <CheckCircle2 size={22} />
                </div>
              </div>
            )}

            {/* Queue Overlay: Real Socket.IO visits (max 5 + '+N'), P1 coral overtake arc */}
            <div className="absolute inset-0 pointer-events-none">
              {waitingVisits.map((v, idx) => {
                const isP1 = v.priorityLevel === 'P1' || v.priority === 'CRITICAL';
                const pos = isP1 && idx > 0
                  ? RECEPTION_HOTSPOTS.p1OvertakeAnchor
                  : RECEPTION_HOTSPOTS.queueSlots[idx] || RECEPTION_HOTSPOTS.queueSlots[4];
                const short = v.shortToken || formatShortOpToken(v.opNumber, v.dailyToken || v.patientId?.token);
                return (
                  <div
                    key={v._id}
                    className={clsx(
                      'absolute -translate-x-1/2 -translate-y-1/2 flex items-center gap-0.5 md:gap-1 px-1.5 py-0.5 md:px-2 md:py-0.5 rounded-full text-[8px] md:text-[10px] font-mono font-bold shadow-sm border transition-[left,top,transform] duration-500 ease-[cubic-bezier(0.34,1.56,0.64,1)]',
                      isP1
                        ? 'bg-[#F43F5E] text-white border-[#FECDD3] shadow-[0_2px_10px_rgba(244,63,94,0.35)]'
                        : 'bg-white/90 dark:bg-[#0D1815]/90 text-[#0B4F44] dark:text-teal-200 border-[#14B89A]/50',
                    )}
                    style={{
                      left: `${pos.x}%`,
                      top: `${pos.y}%`,
                      animation: !isStill ? `vv-droplet-float 3.2s ease-in-out ${(idx * 0.45).toFixed(2)}s infinite` : 'none',
                    }}
                  >
                    <span className={clsx('w-1.5 h-1.5 md:w-2 md:h-2 rounded-full', isP1 ? 'bg-white' : 'bg-[#14B89A]')} />
                    <span>{short}</span>
                  </div>
                );
              })}

              {extraQueueCount > 0 && (
                <div
                  className="absolute -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded-full bg-[#0B4F44] text-white text-[10px] font-mono font-bold shadow"
                  style={{
                    left: `${RECEPTION_HOTSPOTS.queueOverflowChip.x}%`,
                    top: `${RECEPTION_HOTSPOTS.queueOverflowChip.y}%`,
                  }}
                >
                  +{extraQueueCount}
                </div>
              )}
            </div>

            {/* Editable Debug Hotspots Mode (?debugHotspots=1) */}
            {debugHotspots && (
              <div className="absolute inset-0 pointer-events-none border-2 border-dashed border-blue-500/60">
                <div
                  className="absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full border-2 border-blue-600 bg-blue-500/20"
                  style={{ left: `${RECEPTION_HOTSPOTS.mic.head.x}%`, top: `${RECEPTION_HOTSPOTS.mic.head.y}%` }}
                />
                {Object.entries(RECEPTION_HOTSPOTS.monitorCorners).map(([k, pt]) => (
                  <div
                    key={k}
                    className="absolute -translate-x-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-red-600 text-[8px] text-white flex items-center justify-center font-mono"
                    style={{ left: `${pt.x}%`, top: `${pt.y}%` }}
                  >
                    {k}
                  </div>
                ))}
                {RECEPTION_HOTSPOTS.queueSlots.map((pt, i) => (
                  <div
                    key={i}
                    className="absolute -translate-x-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-amber-500 border border-black"
                    style={{ left: `${pt.x}%`, top: `${pt.y}%` }}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Scroll-driven soft dim overlay (0% -> 12% max) */}
      <div
        ref={dimScrimRef}
        className="absolute inset-0 bg-[#0D1815] pointer-events-none transition-opacity duration-75"
        style={{ opacity: 0 }}
      />

      {/* Mobile bottom gradient blending smoothly into alabaster/dark floor below the ~38vh top window */}
      {isMobile && (
        <div
          className="absolute inset-x-0 bottom-0 h-[62vh] bg-gradient-to-b from-transparent via-[#FBF9F1]/90 to-[#FBF9F1] dark:via-[#0D1815]/90 dark:to-[#0D1815] pointer-events-none"
        />
      )}
    </div>
  );
}

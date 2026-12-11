import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { formatShortOpToken } from '@vaidyavani/shared';
import { Sparkles, EyeOff, Eye, ChevronUp, ChevronDown } from 'lucide-react';
import { useCalmMode, usePrefersReducedMotion } from './tokens';

export interface LobbyVisitOrb {
  _id: string;
  shortToken?: string;
  opNumber?: number;
  dailyToken?: string;
  priority?: string;
  priorityLevel?: string;
  patientId?: { name?: string; token?: string };
}

interface LobbySceneProps {
  visits?: LobbyVisitOrb[];
  className?: string;
  compact?: boolean;
}

const SESSION_INTRO_KEY = 'vv_lobby_intro_seen';

function supportsWebGL(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  const mem = (navigator as unknown as { deviceMemory?: number }).deviceMemory;
  if (typeof mem === 'number' && mem < 2) return false;
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('webgl2') || canvas.getContext('webgl');
    return Boolean(ctx);
  } catch {
    return false;
  }
}

function getOrbTier(v: LobbyVisitOrb): 'p1' | 'urgent' | 'normal' {
  if (v.priorityLevel === 'P1' || v.priority === 'CRITICAL') return 'p1';
  if (v.priorityLevel === 'P2' || v.priority === 'URGENT') return 'urgent';
  return 'normal';
}

export default function LobbyScene({ visits = [], className = '', compact = false }: LobbySceneProps) {
  const calmMode = useCalmMode((s) => s.calmMode);
  const toggleCalmMode = useCalmMode((s) => s.toggleCalmMode);
  const osReduced = usePrefersReducedMotion();
  const shouldCalm = calmMode || osReduced;

  const [collapsed, setCollapsed] = useState(false);
  const [webglFailed, setWebglFailed] = useState(() => !supportsWebGL());
  const [showCurtainIntro, setShowCurtainIntro] = useState(() => {
    try {
      return !shouldCalm && !sessionStorage.getItem(SESSION_INTRO_KEY);
    } catch {
      return false;
    }
  });

  const mountRef = useRef<HTMLDivElement>(null);
  const pointerRef = useRef({ x: 0, y: 0 });

  const orderedOrbs = useMemo(() => {
    const rank = { p1: 0, urgent: 1, normal: 2 };
    return [...visits]
      .sort((a, b) => rank[getOrbTier(a)] - rank[getOrbTier(b)])
      .slice(0, 12);
  }, [visits]);

  const orbSignature = orderedOrbs.map((v) => `${v._id}:${getOrbTier(v)}`).join('|');
  const latestOrbsRef = useRef(orderedOrbs);
  latestOrbsRef.current = orderedOrbs;

  const p1Count = orderedOrbs.filter((v) => getOrbTier(v) === 'p1').length;
  const queueHealth: 'calm' | 'moderate' | 'busy' =
    p1Count > 0 || orderedOrbs.length >= 8 ? 'busy' : orderedOrbs.length >= 4 ? 'moderate' : 'calm';

  const healthColorHex =
    queueHealth === 'busy' ? 0xff6b4a : queueHealth === 'moderate' ? 0xd97706 : 0x16a34a;
  const healthBadgeClass =
    queueHealth === 'busy'
      ? 'bg-danger/15 text-danger-dark dark:text-red-300 border-danger/30'
      : queueHealth === 'moderate'
        ? 'bg-warning/15 text-warning-dark dark:text-amber-300 border-warning/30'
        : 'bg-success/15 text-success-dark dark:text-emerald-300 border-success/30';

  useEffect(() => {
    if (!showCurtainIntro) return;
    try {
      sessionStorage.setItem(SESSION_INTRO_KEY, '1');
    } catch {
      /* ignore */
    }
    const timer = window.setTimeout(() => setShowCurtainIntro(false), 1800);
    return () => window.clearTimeout(timer);
  }, [showCurtainIntro]);

  useEffect(() => {
    if (shouldCalm || webglFailed || collapsed) return;
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch {
      setWebglFailed(true);
      return;
    }

    const width = Math.max(container.clientWidth || 640, 320);
    const height = compact ? 180 : 220;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(width, height);
    renderer.domElement.tabIndex = -1;
    renderer.domElement.setAttribute('aria-hidden', 'true');
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 40);
    camera.position.set(0, 2.9, 7.6);
    camera.lookAt(0, 0.4, 0);

    // Soft editorial lighting
    const ambient = new THREE.AmbientLight(0xffffff, 0.9);
    scene.add(ambient);
    const keyLight = new THREE.DirectionalLight(0xfffce8, 1.1);
    keyLight.position.set(4, 7, 5);
    scene.add(keyLight);

    // Architectural clinic floor & reception desk & cabin arch (low-poly <= 30 meshes total)
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const track = <T extends THREE.BufferGeometry | THREE.Material>(item: T): T => {
      if (item instanceof THREE.BufferGeometry) geometries.push(item);
      else materials.push(item);
      return item;
    };

    const floorGeo = track(new THREE.BoxGeometry(10.5, 0.16, 4.4));
    const floorMat = track(new THREE.MeshStandardMaterial({ color: 0xe8e2c4, roughness: 0.85 }));
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.set(0, -0.55, 0);
    scene.add(floor);

    // Health strip along floor walkway
    const stripGeo = track(new THREE.BoxGeometry(8.2, 0.04, 0.16));
    const stripMat = track(new THREE.MeshStandardMaterial({ color: healthColorHex, emissive: healthColorHex, emissiveIntensity: 0.45 }));
    const strip = new THREE.Mesh(stripGeo, stripMat);
    strip.position.set(0, -0.45, 0.45);
    scene.add(strip);

    // Glass reception desk (left foreground)
    const deskGeo = track(new THREE.BoxGeometry(2.2, 0.85, 0.8));
    const deskMat = track(new THREE.MeshStandardMaterial({ color: 0x0b4f44, roughness: 0.35, metalness: 0.15 }));
    const desk = new THREE.Mesh(deskGeo, deskMat);
    desk.position.set(-3.1, -0.05, -0.6);
    scene.add(desk);

    // Waiting chairs (center-back)
    const chairGeo = track(new THREE.BoxGeometry(0.75, 0.42, 0.65));
    const chairMat = track(new THREE.MeshStandardMaterial({ color: 0x5fd4c0, roughness: 0.6 }));
    for (let i = 0; i < 3; i++) {
      const chair = new THREE.Mesh(chairGeo, chairMat);
      chair.position.set(-1.1 + i * 1.15, -0.25, -1.05);
      scene.add(chair);
    }

    // Doctor Cabin Doorway (right)
    const frameGeo = track(new THREE.BoxGeometry(1.3, 1.9, 0.3));
    const frameMat = track(new THREE.MeshStandardMaterial({ color: 0x0b4f44, roughness: 0.4 }));
    const doorFrame = new THREE.Mesh(frameGeo, frameMat);
    doorFrame.position.set(3.6, 0.45, -0.35);
    scene.add(doorFrame);

    const doorGlowGeo = track(new THREE.BoxGeometry(0.95, 1.55, 0.34));
    const doorGlowMat = track(new THREE.MeshStandardMaterial({ color: 0x5fd4c0, emissive: 0x33ac99, emissiveIntensity: 0.4 }));
    const doorGlow = new THREE.Mesh(doorGlowGeo, doorGlowMat);
    doorGlow.position.set(3.6, 0.35, -0.35);
    scene.add(doorGlow);

    // Live patient token orbs streaming from Reception (-3) -> Doctor Door (+3.2)
    const orbGeo = track(new THREE.SphereGeometry(0.24, 16, 14));
    const p1Mat = track(new THREE.MeshStandardMaterial({ color: 0xff6b4a, emissive: 0xdc2626, emissiveIntensity: 0.55 }));
    const urgentMat = track(new THREE.MeshStandardMaterial({ color: 0xffb547, emissive: 0xd97706, emissiveIntensity: 0.35 }));
    const normalMat = track(new THREE.MeshStandardMaterial({ color: 0x16a34a, emissive: 0x0b4f44, emissiveIntensity: 0.25 }));

    const activeOrbs = latestOrbsRef.current;
    const orbCount = Math.max(1, Math.min(8, activeOrbs.length));
    const orbs: Array<{ mesh: THREE.Mesh; tier: 'p1' | 'urgent' | 'normal'; phase: number; baseX: number }> = [];
    for (let i = 0; i < orbCount; i++) {
      const item = activeOrbs[i];
      const tier = item ? getOrbTier(item) : 'normal';
      const mesh = new THREE.Mesh(orbGeo, tier === 'p1' ? p1Mat : tier === 'urgent' ? urgentMat : normalMat);
      // Closest index 0 stands near Doctor cabin doorway (+2.5); tail near reception (-2.6)
      const baseX = 2.5 - i * 0.7;
      mesh.position.set(baseX, 0.12, 0.45);
      scene.add(mesh);
      orbs.push({ mesh, tier, phase: i * 0.9, baseX });
    }

    let rafId = 0;
    const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();

    const animate = () => {
      if (document.hidden) return;
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const t = (nowMs - startMs) * 0.001;

      // Subtle damped pointer parallax (<= 0.08 rad / gentle translation)
      const targetCamX = pointerRef.current.x * 0.45;
      const targetCamY = 2.9 + pointerRef.current.y * 0.2;
      camera.position.x += (targetCamX - camera.position.x) * 0.08;
      camera.position.y += (targetCamY - camera.position.y) * 0.08;
      camera.lookAt(0, 0.35, 0);

      for (const orb of orbs) {
        const bob = Math.sin(t * 2.2 + orb.phase) * 0.08;
        orb.mesh.position.y = 0.14 + bob;
        if (orb.tier === 'p1') {
          const s = 1.08 + Math.sin(t * 4.5) * 0.12;
          orb.mesh.scale.set(s, s, s);
        }
      }

      renderer.render(scene, camera);
      rafId = window.requestAnimationFrame(animate);
    };

    const handleVisibility = () => {
      if (document.hidden) {
        if (rafId) window.cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (!rafId) {
        rafId = window.requestAnimationFrame(animate);
      }
    };

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(container.clientWidth || 640, 320);
      camera.aspect = w / height;
      camera.updateProjectionMatrix();
      renderer.setSize(w, height);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('resize', handleResize);
    if (!document.hidden) rafId = window.requestAnimationFrame(animate);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      renderer.dispose();
    };
  }, [shouldCalm, webglFailed, collapsed, compact, orbSignature, healthColorHex]);

  const useFallback25D = shouldCalm || webglFailed;

  return (
    <section
      aria-label="Live clinic lobby stream"
      data-lobby-renderer={collapsed ? 'collapsed' : useFallback25D ? 'fallback-25d' : 'webgl-three'}
      className={`relative rounded-card border border-border dark:border-dark-border bg-white/85 dark:bg-dark-card/90 shadow-card overflow-hidden ${className}`}
      onPointerMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        pointerRef.current.x = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
        pointerRef.current.y = -((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
      }}
    >
      {/* Compact Header Controls — never blocks form below */}
      <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-border/60 dark:border-dark-border/60 bg-cream/70 dark:bg-dark-bg/60">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Sparkles size={14} className="text-primary dark:text-dark-primary shrink-0" />
          <span className="font-semibold text-ink dark:text-dark-ink">Live Lobby View</span>
          <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${healthBadgeClass}`}>
            {orderedOrbs.length} registered today{p1Count > 0 ? ` · ${p1Count} P1 Priority` : ''}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleCalmMode}
            aria-pressed={calmMode}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border border-border dark:border-dark-border hover:border-primary/40 min-h-[30px]"
          >
            {calmMode ? <Eye size={12} /> : <EyeOff size={12} />}
            <span>{calmMode ? 'Calm mode: ON' : 'Calm mode'}</span>
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-expanded={!collapsed}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium border border-border dark:border-dark-border hover:border-primary/40 min-h-[30px]"
          >
            {collapsed ? <ChevronDown size={13} /> : <ChevronUp size={13} />}
            <span>{collapsed ? 'Show lobby' : 'Collapse'}</span>
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className={`relative ${compact ? 'h-[180px]' : 'h-[220px]'} w-full bg-gradient-to-b from-cream/70 to-primary/5 dark:from-dark-bg dark:to-dark-primary/10`}>
          {useFallback25D ? (
            /* Crisp 2.5D CSS/SVG Fallback Lobby */
            <div className="h-full w-full px-5 py-4 flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs text-ink/75 dark:text-dark-ink/75">
                <span className="px-2.5 py-1 rounded-lg bg-primary/10 dark:bg-dark-primary/15 text-primary dark:text-teal-200 font-semibold">
                  Reception Desk
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-success/15 text-success-dark dark:text-emerald-300 font-semibold">
                  Doctor Cabin Door →
                </span>
              </div>

              <div className="relative flex items-center justify-between gap-2 px-2 py-4">
                <div
                  aria-hidden="true"
                  className={`absolute inset-x-4 top-1/2 -translate-y-1/2 h-1.5 rounded-full ${
                    queueHealth === 'busy'
                      ? 'bg-coral/60'
                      : queueHealth === 'moderate'
                        ? 'bg-amber/60'
                        : 'bg-success/50'
                  }`}
                />
                {orderedOrbs.length === 0 ? (
                  <p className="relative z-10 mx-auto text-xs bg-white dark:bg-dark-card px-3 py-1.5 rounded-full border border-border dark:border-dark-border text-ink/75 dark:text-dark-ink/75">
                    Ready for first check-in — token orbs stream here live
                  </p>
                ) : (
                  <div className="relative z-10 flex items-center gap-2.5 overflow-x-auto w-full py-1" tabIndex={0}>
                    {orderedOrbs.slice(0, 8).map((v) => {
                      const tier = getOrbTier(v);
                      const short = v.shortToken || formatShortOpToken(v.opNumber, v.dailyToken || v.patientId?.token);
                      return (
                        <div
                          key={v._id}
                          className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-mono font-bold shadow-sm border ${
                            tier === 'p1'
                              ? 'bg-coral text-ink border-red-800'
                              : tier === 'urgent'
                                ? 'bg-amber text-ink border-amber-800'
                                : 'bg-white dark:bg-dark-card text-primary dark:text-teal-200 border-primary/35 dark:border-dark-primary/40'
                          }`}
                        >
                          {short}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <p className="text-[11px] text-ink/75 dark:text-dark-ink/75 text-center">
                {shouldCalm ? '2.5D Calm Lobby active (low-motion)' : '2.5D SVG Lobby active (software GPU mode)'}
              </p>
            </div>
          ) : (
            <div ref={mountRef} className="h-full w-full" />
          )}

          {/* Once-per-session silk curtain intro overlay (skippable, never blocks inputs below) */}
          {showCurtainIntro && !shouldCalm && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex justify-between z-20"
            >
              <div className="w-1/2 h-full bg-gradient-to-r from-primary/25 to-cream/80 dark:from-dark-primary/25 dark:to-dark-bg/80 animate-pulse" />
              <div className="w-1/2 h-full bg-gradient-to-l from-primary/25 to-cream/80 dark:from-dark-primary/25 dark:to-dark-bg/80 animate-pulse" />
            </div>
          )}
        </div>
      )}
    </section>
  );
}

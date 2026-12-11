import { Suspense, lazy, useState } from 'react';
import { AppLayout } from '../components/AppLayout';
import { Card, CardTitle } from '../components/Card';
import { Button } from '../components/Button';
import { Badge } from '../components/Badge';
import { Skeleton } from '../components/Skeleton';
import {
  SilkHeroReveal,
  SilkTransition,
  PourText,
  BookFlip,
  GlassShatter,
  useCalmMode,
  usePrefersReducedMotion,
} from '../motion';
import { Sparkles, EyeOff, Eye, Zap } from 'lucide-react';

const LobbyScene = lazy(() => import('../motion/LobbyScene'));
const PillJarPhysics = lazy(() => import('../motion/PillJarPhysics'));

const DEMO_ORBS = [
  { _id: '1', shortToken: 'OP 1', priorityLevel: 'P1' },
  { _id: '2', shortToken: 'OP 2', priorityLevel: 'P2' },
  { _id: '3', shortToken: 'OP 3', priorityLevel: 'P3' },
  { _id: '4', shortToken: 'OP 4', priorityLevel: 'P3' },
];

export function MotionGalleryPage() {
  const calmMode = useCalmMode((s) => s.calmMode);
  const toggleCalmMode = useCalmMode((s) => s.toggleCalmMode);
  const osReduced = usePrefersReducedMotion();

  const [silkCount, setSilkCount] = useState(0);
  const [shatterCount, setShatterCount] = useState(0);
  const [pourProgress, setPourProgress] = useState(55);

  return (
    <AppLayout
      title="Motion Lab (/dev/motion)"
      subtitle="Admin gallery for Silk, Pour, BookFlip, GlassShatter, 3D Reception & Physics Pill Jar"
    >
      <div className="space-y-6">
        <Card padding="lg" className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Sparkles size={18} className="text-primary dark:text-dark-primary" />
              <CardTitle>Motion Governance &amp; Calm Controls</CardTitle>
            </div>
            <p className="text-xs text-ink/75 dark:text-dark-ink/75">
              OS prefers-reduced-motion: <strong>{osReduced ? 'reduce' : 'no-preference'}</strong> · Persistent Calm mode:{' '}
              <strong>{calmMode ? 'ON' : 'OFF'}</strong>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant={calmMode ? 'primary' : 'secondary'}
              icon={calmMode ? <Eye size={14} /> : <EyeOff size={14} />}
              onClick={toggleCalmMode}
            >
              {calmMode ? 'Calm mode: ON' : 'Enable Calm mode'}
            </Button>
          </div>
        </Card>

        {/* 1. SilkHeroReveal + SilkTransition */}
        <Card padding="lg" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>1. Silk Page &amp; Hero Reveal</CardTitle>
            <Button type="button" size="sm" variant="secondary" onClick={() => setSilkCount((c) => c + 1)}>
              Replay Silk Sweep ({silkCount})
            </Button>
          </div>
          <SilkTransition routeKey={`gallery-${silkCount}`}>
            <SilkHeroReveal>
              <div className="rounded-xl border border-border dark:border-dark-border p-4 bg-cream/60 dark:bg-dark-bg">
                <p className="font-display font-bold text-base text-primary dark:text-dark-primary">
                  Speak Once. Care Safely.
                </p>
                <p className="text-xs text-ink/75 dark:text-dark-ink/75 mt-1">
                  Interruptible silk fabric sweep (280–520 ms) using Light #FFFCE8/#0B4F44 and Dark #0F1A17/#5FD4C0 tokens.
                </p>
              </div>
            </SilkHeroReveal>
          </SilkTransition>
        </Card>

        {/* 2. Pour scroll-follow progress */}
        <Card padding="lg" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>2. Pour Scroll-Follow Liquid Headers</CardTitle>
            <label className="text-xs flex items-center gap-2">
              <span>Fill ({pourProgress}%)</span>
              <input
                type="range"
                min={10}
                max={100}
                value={pourProgress}
                onChange={(e) => setPourProgress(Number(e.target.value))}
                aria-label="Pour fill percentage"
              />
            </label>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <PourText tone="morning" progressOverride={pourProgress}>
              <p className="font-bold text-sm">☀ Morning Slot</p>
              <p className="text-xs text-ink/75 dark:text-dark-ink/75">0.13 liquid wash preserves WCAG AA</p>
            </PourText>
            <PourText tone="afternoon" progressOverride={pourProgress}>
              <p className="font-bold text-sm">☼ Afternoon Slot</p>
              <p className="text-xs text-ink/75 dark:text-dark-ink/75">Smooth wave progression</p>
            </PourText>
            <PourText tone="night" progressOverride={pourProgress}>
              <p className="font-bold text-sm">☾ Night Slot</p>
              <p className="text-xs text-ink/75 dark:text-dark-ink/75">High-contrast static Calm variant</p>
            </PourText>
          </div>
        </Card>

        {/* 3. Accessible 4-Page BookFlip */}
        <Card padding="lg" className="space-y-3">
          <CardTitle>3. 4-Page Accessible BookFlip (with inert &amp; Arrow-Key Navigation)</CardTitle>
          <BookFlip
            label="Sample Care Card Book"
            pages={[
              { id: 'cover', title: 'Cover', badge: 'OP 11', content: <p className="text-sm">Patient summary, allergies &amp; instructions cover sheet.</p> },
              { id: 'meds', title: 'Medicines', badge: 'Morning / Night', content: <p className="text-sm">Morning &amp; Night pictogram schedule with food relation timing.</p> },
              { id: 'labs', title: 'Labs & Follow-up', badge: 'Day 5', content: <p className="text-sm">Ordered tests, flagged values, and .ics calendar reminder.</p> },
              { id: 'help', title: 'Help & Pill Finder', badge: '/m/CODE', content: <p className="text-sm">Strictly scoped pill finder and counter teach-back check.</p> },
            ]}
          />
        </Card>

        {/* 4. Sparse Glass Shatter */}
        <Card padding="lg" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>4. Sparse Voronoi GlassShatter (Safety Block / P1 / Sign-In)</CardTitle>
            <Button
              type="button"
              size="sm"
              variant="danger"
              icon={<Zap size={14} />}
              onClick={() => setShatterCount((c) => c + 1)}
            >
              Trigger Block Shatter ({shatterCount})
            </Button>
          </div>
          <div className="relative overflow-hidden rounded-xl border border-danger/40 bg-danger/10 p-4">
            <GlassShatter triggerKey={shatterCount} tone="danger" />
            <div className="flex items-center gap-2">
              <Badge variant="danger">422 SAFETY_BLOCK</Badge>
              <span className="text-sm font-medium text-danger-dark dark:text-red-300">
                Non-blocking 720 ms shard overlay suppressed automatically during voice capture and Calm Mode.
              </span>
            </div>
          </div>
        </Card>

        {/* 5 & 6. Lazy 3D Reception & Matter Physics Pill Jar */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div>
            <Suspense fallback={<Skeleton className="h-[220px] w-full rounded-card" />}>
              <LobbyScene visits={DEMO_ORBS} compact />
            </Suspense>
          </div>
          <Card padding="md" className="flex flex-col items-center justify-center space-y-2">
            <CardTitle>6. Matter.js 404 Physics Pill Jar</CardTitle>
            <Suspense fallback={<Skeleton className="w-[320px] h-[220px] rounded-2xl" />}>
              <PillJarPhysics />
            </Suspense>
          </Card>
        </div>
      </div>
    </AppLayout>
  );
}

import { Suspense, lazy, useState } from 'react';
import { AppLayout } from '../components/AppLayout';
import { Card, CardTitle } from '../components/Card';
import { Button } from '../components/Button';
import { useTheme } from '../hooks/useTheme';
import { GlassShatter, PourText } from '../motion';
import { WebGLSilkWipe } from '../landing/WebGLSilkWipe';
import { LiquidTimelineRail, CalmFooterControl, useLandingDegradeState } from '../landing/LandingSystems';

const TabletPhysicsCanvas = lazy(() => import('../landing/TabletPhysicsCanvas'));

export function LandingKitPage() {
  const { resolved } = useTheme();
  const dark = resolved === 'dark';
  const { calmMode, toggleCalmMode, osReduced, lowEnd, perfDegraded, shouldSimplify } = useLandingDegradeState();
  const [shatterKey, setShatterKey] = useState(0);
  const [dropKey, setDropKey] = useState(0);

  return (
    <AppLayout
      title="Landing Motion & Shader Kit (/dev/landing-kit)"
      subtitle="Admin sandbox inspecting WebGLSilkWipe, Liquid Timeline, GlassShatter, Matter.js Physics & fallback state"
    >
      <div className="space-y-6">
        <Card padding="lg" className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <CardTitle>Adaptive Motion Governance</CardTitle>
            <p className="text-xs text-ink/75 dark:text-dark-ink/75">
              OS Reduced: <strong>{String(osReduced)}</strong> · Calm Mode: <strong>{String(calmMode)}</strong> · Low-end CPU/SaveData:{' '}
              <strong>{String(lowEnd)}</strong> · Frame Degraded: <strong>{String(perfDegraded)}</strong>
            </p>
          </div>
          <CalmFooterControl calmMode={calmMode} onToggle={toggleCalmMode} label="Calm mode" />
        </Card>

        <Card padding="lg" className="space-y-3">
          <CardTitle>1. Raw WebGL Silk Shader (&lt;8KB, Auto CSS Fallback)</CardTitle>
          <WebGLSilkWipe reduced={shouldSimplify} dark={dark} />
        </Card>

        <Card padding="lg" className="relative overflow-hidden space-y-3">
          <GlassShatter triggerKey={shatterKey} tone="primary" />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>2. CTA Glass Shatter + Pour Text</CardTitle>
            <Button type="button" size="sm" onClick={() => setShatterKey((k) => k + 1)}>
              Preview Glass Shatter
            </Button>
          </div>
          <PourText tone="primary">
            <span className="font-display font-bold text-base">Speak once. Care safely.</span>
          </PourText>
        </Card>

        <Card padding="lg" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>3. Lazy Matter.js Tablet Spill</CardTitle>
            <Button type="button" size="sm" variant="secondary" onClick={() => setDropKey((k) => k + 1)}>
              Drop Tablets Again
            </Button>
          </div>
          <Suspense fallback={<div className="h-[110px] rounded-2xl bg-cream" />}>
            <TabletPhysicsCanvas dropTrigger={dropKey} />
          </Suspense>
        </Card>

        <div className="hidden xl:block">
          <LiquidTimelineRail lang="en" progress={0.48} activeActIdx={3} />
        </div>
      </div>
    </AppLayout>
  );
}

export default LandingKitPage;

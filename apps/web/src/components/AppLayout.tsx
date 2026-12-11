import { useState, useEffect, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { clsx } from 'clsx';
import { SilkTransition } from '../motion/SilkTransition';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { ToastContainer } from './Toast';
import { CommandPalette } from './CommandPalette';
import { OfflineBanner } from './OfflineBanner';
import { WisprArchitectureModal } from './WisprArchitectureModal';
import { useHotkey } from '../hooks/useHotkeys';
import { useSocketQueue } from '../hooks/useSocketQueue';
import { useSidebarStore } from '../hooks/useSidebar';

interface AppLayoutProps {
  children: ReactNode;
  title: string;
  subtitle?: string;
  stageSlot?: ReactNode;
  transparentStage?: boolean;
}

export function AppLayout({
  children,
  title,
  subtitle,
  stageSlot,
  transparentStage = false,
}: AppLayoutProps) {
  const location = useLocation();
  const sidebarCollapsed = useSidebarStore((s) => s.collapsed);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [wisprOpen, setWisprOpen] = useState(false);

  useSocketQueue();
  useHotkey('ctrl+k', () => setPaletteOpen((o) => !o), true);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileMenuOpen]);

  return (
    <div
      className={clsx(
        'min-h-screen relative',
        transparentStage ? 'bg-transparent' : 'bg-cream dark:bg-dark-bg',
      )}
    >
      {stageSlot}

      <div className="print:hidden">
        <Sidebar mobileOpen={mobileMenuOpen} onCloseMobile={() => setMobileMenuOpen(false)} />
      </div>

      <div
        className={clsx(
          'relative z-10 transition-[padding] duration-200 print:pl-0',
          sidebarCollapsed ? 'lg:pl-[72px]' : 'lg:pl-64',
        )}
      >
        <TopBar
          title={title}
          subtitle={subtitle}
          onOpenCommandPalette={() => setPaletteOpen(true)}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenWisprGuide={() => setWisprOpen(true)}
        />
        <OfflineBanner />
        <main className="p-4 sm:p-6 print:p-0">
          <SilkTransition routeKey={location.pathname}>
            {children}
          </SilkTransition>
        </main>
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onOpenWisprGuide={() => setWisprOpen(true)}
      />
      <WisprArchitectureModal open={wisprOpen} onClose={() => setWisprOpen(false)} />
      <ToastContainer />
    </div>
  );
}

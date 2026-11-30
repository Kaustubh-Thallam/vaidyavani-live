import { useState, useEffect, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { ToastContainer } from './Toast';
import { CommandPalette } from './CommandPalette';
import { OfflineBanner } from './OfflineBanner';
import { WisprArchitectureModal } from './WisprArchitectureModal';
import { useHotkey } from '../hooks/useHotkeys';
import { useSocketQueue } from '../hooks/useSocketQueue';

interface AppLayoutProps {
  children: ReactNode;
  title: string;
  subtitle?: string;
}

export function AppLayout({ children, title, subtitle }: AppLayoutProps) {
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
    <div className="min-h-screen bg-cream dark:bg-dark-bg">
      <div className="print:hidden">
        <Sidebar mobileOpen={mobileMenuOpen} onCloseMobile={() => setMobileMenuOpen(false)} />
      </div>
      <div className="lg:pl-64 print:pl-0">
        <TopBar
          title={title}
          subtitle={subtitle}
          onOpenCommandPalette={() => setPaletteOpen(true)}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenWisprGuide={() => setWisprOpen(true)}
        />
        <OfflineBanner />
        <motion.main
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
          className="p-4 sm:p-6 print:p-0"
        >
          {children}
        </motion.main>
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

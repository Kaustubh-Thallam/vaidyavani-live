import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTheme } from '../hooks/useTheme';
import { LANDING_COPY, type LandingLang } from '../landing/landingI18n';
import {
  useLandingDegradeState,
  LandingIntroVeil,
  LandingNavbar,
  LiquidTimelineRail,
  LandingCursorFX,
} from '../landing/LandingSystems';
import { HeroSection } from '../landing/HeroSection';
import { ProblemAndDesksSections } from '../landing/ProblemAndDesksSections';
import { PatientJourneySections } from '../landing/PatientJourneySections';
import { ProofAndCtaSections } from '../landing/ProofAndCtaSections';

export function LandingPage() {
  const navigate = useNavigate();
  const { resolved: resolvedTheme } = useTheme();
  const isDark = resolvedTheme === 'dark';

  const [lang, setLang] = useState<LandingLang>('en');
  const [scrolled, setScrolled] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [activeActIdx, setActiveActIdx] = useState(0);

  const { calmMode, toggleCalmMode, perfDegraded, shouldSimplify } = useLandingDegradeState();

  // Keep <html lang> synchronized for typography & screen readers
  useEffect(() => {
    document.documentElement.lang = lang;
    return () => {
      document.documentElement.lang = 'en';
    };
  }, [lang]);

  // Single passive scroll tracker for Liquid Timeline & Sticky Nav glass transitions
  useEffect(() => {
    const acts = LANDING_COPY[lang].acts;
    const onScroll = () => {
      const top = window.scrollY || 0;
      const docHeight = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const ratio = Math.min(1, Math.max(0, top / docHeight));
      setScrolled(top > 48);
      setScrollProgress(ratio);

      for (let i = acts.length - 1; i >= 0; i--) {
        const el = document.getElementById(acts[i].id);
        if (el && el.getBoundingClientRect().top <= window.innerHeight * 0.45) {
          setActiveActIdx(i);
          break;
        }
      }
    };

    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [lang]);

  return (
    <div className="min-h-screen bg-[#FBF9F1] text-[#17201D] dark:bg-[#0D1815] dark:text-[#E8E2C4]">
      <a
        href="#hero"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-[#0B4F44] focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
      >
        Skip to content
      </a>

      <LandingIntroVeil disabled={shouldSimplify} />

      <LandingNavbar
        lang={lang}
        onLangChange={setLang}
        onEnterDemo={() => navigate('/login')}
        scrolled={scrolled}
      />

      <LiquidTimelineRail lang={lang} progress={scrollProgress} activeActIdx={activeActIdx} />

      <LandingCursorFX disabled={shouldSimplify}>
        <main>
          <HeroSection lang={lang} onLangChange={setLang} reduced={shouldSimplify} />
          <ProblemAndDesksSections lang={lang} reduced={shouldSimplify} dark={isDark} />
          <PatientJourneySections lang={lang} reduced={shouldSimplify} />
          <ProofAndCtaSections
            lang={lang}
            onLangChange={setLang}
            reduced={shouldSimplify}
            dark={isDark}
            calmMode={calmMode}
            onToggleCalm={toggleCalmMode}
          />
        </main>
      </LandingCursorFX>

      {perfDegraded && (
        <div className="mx-auto max-w-7xl px-4 pb-8 text-right sm:px-6 lg:px-10">
          <span className="inline-block rounded-full border border-amber-500/40 bg-white/95 px-3 py-1 text-[11px] font-medium text-amber-900 shadow-sm dark:bg-[#142420] dark:text-amber-200">
            Calm mode on (performance)
          </span>
        </div>
      )}
    </div>
  );
}

export default LandingPage;

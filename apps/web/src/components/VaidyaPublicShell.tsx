import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Moon, Sun, Monitor } from 'lucide-react';
import { clsx } from 'clsx';
import { SilkTransition } from '../motion/SilkTransition';
import { ToastContainer } from './Toast';
import { Button } from './Button';
import { Badge } from './Badge';
import { useTheme } from '../hooks/useTheme';
import { useAuthStore } from '../lib/auth-store';

interface VaidyaPublicShellProps {
  title: string;
  subtitle?: string;
  badgeText?: string;
  rightSlot?: ReactNode;
  maxWidthClass?: string;
  hideNavLinks?: boolean;
  children: ReactNode;
}

const PUBLIC_NAV = [
  { to: '/book', label: 'OP Booking' },
  { to: '/simulation', label: 'Live Simulation' },
  { to: '/architecture', label: 'Architecture' },
  { to: '/showcase', label: 'Showcase' },
];

export function VaidyaPublicShell({
  title,
  subtitle,
  badgeText,
  rightSlot,
  maxWidthClass = 'max-w-6xl',
  hideNavLinks = false,
  children,
}: VaidyaPublicShellProps) {
  const { pathname } = useLocation();
  const { theme, setTheme } = useTheme();
  const user = useAuthStore((s) => s.user);
  const embedded = typeof window !== 'undefined' && window.self !== window.top;

  if (embedded) {
    return (
      <div className="min-h-screen bg-cream dark:bg-dark-bg clinic-ambient text-ink dark:text-dark-ink">
        <main className={clsx(maxWidthClass, 'mx-auto p-4 sm:p-6 space-y-5')}>
          {children}
        </main>
        <ToastContainer />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-cream dark:bg-dark-bg clinic-ambient text-ink dark:text-dark-ink">
      <header className="glass-bar sticky top-0 z-20 px-4 sm:px-6 py-3 print:hidden">
        <div className={clsx(maxWidthClass, 'mx-auto flex flex-wrap items-center justify-between gap-3')}>
          <div className="flex items-center gap-4 min-w-0">
            <Link to="/" className="shrink-0 group">
              <span className="font-display text-xl font-bold text-primary dark:text-dark-primary">
                VaidyaVani
              </span>
              <span className="block text-[11px] text-ink/70 dark:text-dark-ink/70 leading-none">
                Voice-first OPD · Wispr Flow
              </span>
            </Link>
            <div className="hidden sm:block h-7 w-px bg-border dark:bg-dark-border" />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-display text-lg font-semibold text-ink dark:text-dark-ink truncate">
                  {title}
                </h1>
                {badgeText && <Badge variant="primary">{badgeText}</Badge>}
              </div>
              {subtitle && (
                <p className="text-xs text-ink/75 dark:text-dark-ink/75 truncate">{subtitle}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!hideNavLinks && (
              <nav aria-label="Public OPD navigation" className="hidden md:flex items-center gap-1">
                {PUBLIC_NAV.map((item) => {
                  const active = pathname === item.to || (item.to !== '/' && pathname.startsWith(item.to));
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      className={clsx(
                        'px-3 py-1.5 rounded-xl text-xs font-medium transition-colors',
                        active
                          ? 'bg-primary/10 text-primary dark:bg-dark-primary/15 dark:text-dark-primary font-semibold'
                          : 'text-ink/75 dark:text-dark-ink/75 hover:bg-ink/5 dark:hover:bg-dark-ink/10',
                      )}
                    >
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
            )}

            <div className="inline-flex rounded-xl border border-border dark:border-dark-border bg-white/80 dark:bg-dark-card p-0.5">
              {(
                [
                  { k: 'light', icon: Sun, label: 'Light' },
                  { k: 'dark', icon: Moon, label: 'Dark' },
                  { k: 'system', icon: Monitor, label: 'System' },
                ] as const
              ).map(({ k, icon: Icon, label }) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setTheme(k)}
                  aria-label={`${label} theme`}
                  aria-pressed={theme === k}
                  className={clsx(
                    'p-1.5 rounded-lg transition-colors',
                    theme === k
                      ? 'bg-primary text-white dark:bg-dark-primary dark:text-dark-bg'
                      : 'text-ink/70 dark:text-dark-ink/70 hover:text-ink dark:hover:text-dark-ink',
                  )}
                >
                  <Icon size={13} />
                </button>
              ))}
            </div>

            {rightSlot}

            <Link to={user ? '/' : '/login'}>
              <Button size="sm" variant="primary">
                {user ? 'Open Dashboard' : 'Staff Portal'}
              </Button>
            </Link>
          </div>
        </div>
      </header>

      <main className={clsx(maxWidthClass, 'mx-auto p-4 sm:p-6')}>
        <SilkTransition routeKey={pathname}>
          {children}
        </SilkTransition>
      </main>
      <ToastContainer />
    </div>
  );
}

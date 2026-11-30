import { NavLink } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { clsx } from 'clsx';
import { LogOut, Moon, Sun, Monitor, X } from 'lucide-react';
import { useAuthStore } from '../lib/auth-store';
import { getNavForRole, type NavItem } from '../lib/navigation';
import { useTheme } from '../hooks/useTheme';
import { useLogout } from '../hooks/useAuth';
import type { Role } from '@vaidyavani/shared';

interface SidebarProps {
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

function SidebarLink({ item, onNavigate, pillLayoutId }: { item: NavItem; onNavigate?: () => void; pillLayoutId: string }) {
  return (
    <NavLink
      to={item.path}
      end={item.path === '/'}
      onClick={onNavigate}
      className={({ isActive }) =>
        clsx(
          'relative flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-colors duration-150 min-h-[44px]',
          isActive
            ? 'text-primary dark:text-dark-primary'
            : 'text-ink/75 dark:text-dark-ink/75 hover:text-ink dark:hover:text-dark-ink hover:bg-ink/5 dark:hover:bg-dark-ink/5',
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && (
            <motion.span
              layoutId={pillLayoutId}
              transition={{ type: 'spring', stiffness: 450, damping: 35 }}
              className="absolute inset-0 rounded-xl bg-primary/10 dark:bg-dark-primary/15"
              aria-hidden="true"
            />
          )}
          <item.icon size={18} className="relative z-10 shrink-0" />
          <span className="relative z-10">{item.label}</span>
        </>
      )}
    </NavLink>
  );
}

function ThemeToggle() {
  const { theme, setTheme } = useTheme();

  const options = [
    { value: 'light' as const, icon: Sun, label: 'Light' },
    { value: 'dark' as const, icon: Moon, label: 'Dark' },
    { value: 'system' as const, icon: Monitor, label: 'System' },
  ];

  return (
    <div className="flex gap-1 p-1 rounded-xl bg-ink/5 dark:bg-dark-ink/10">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => setTheme(opt.value)}
          aria-label={opt.label}
          className={clsx(
            'flex-1 flex items-center justify-center p-2 rounded-lg transition-colors min-h-[36px]',
            theme === opt.value
              ? 'bg-white dark:bg-dark-card text-primary dark:text-dark-primary shadow-sm'
              : 'text-ink/75 dark:text-dark-ink/75 hover:text-ink dark:hover:text-dark-ink',
          )}
        >
          <opt.icon size={14} />
        </button>
      ))}
    </div>
  );
}

function SidebarContent({ onNavigate, onCloseMobile, pillLayoutId }: { onNavigate?: () => void; onCloseMobile?: () => void; pillLayoutId: string }) {
  const user = useAuthStore((s) => s.user);
  const logoutMutation = useLogout();
  if (!user) return null;

  const { main, admin } = getNavForRole(user.role as Role);

  return (
    <div className="flex flex-col h-full bg-white dark:bg-dark-card border-r border-border dark:border-dark-border">
      {/* Logo */}
      <div className="px-5 py-5 border-b border-border dark:border-dark-border flex items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-xl font-bold text-primary dark:text-dark-primary">
            VaidyaVani
          </h1>
          <p className="text-xs text-ink/75 dark:text-dark-ink/75 mt-0.5">
            Voice-first OPD · Wispr Flow
          </p>
        </div>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden p-2 rounded-lg text-ink/75 dark:text-dark-ink/75 hover:bg-ink/5 dark:hover:bg-dark-ink/10 min-h-[40px] min-w-[40px] flex items-center justify-center"
            aria-label="Close navigation menu"
          >
            <X size={18} />
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Main navigation">
        {main.map((item) => (
          <SidebarLink key={item.key} item={item} onNavigate={onNavigate} pillLayoutId={pillLayoutId} />
        ))}

        {admin.length > 0 && (
          <>
            <div className="pt-4 pb-2 px-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink/75 dark:text-dark-ink/75">
                Administration
              </p>
            </div>
            {admin.map((item) => (
              <SidebarLink key={item.key} item={item} onNavigate={onNavigate} pillLayoutId={pillLayoutId} />
            ))}
          </>
        )}
      </nav>

      {/* Footer */}
      <div className="p-4 border-t border-border dark:border-dark-border space-y-3">
        <ThemeToggle />

        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-primary/10 dark:bg-dark-primary/15 flex items-center justify-center text-sm font-semibold text-primary dark:text-dark-primary shrink-0">
            {user.name.charAt(0).toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{user.name}</p>
            <p className="text-xs text-ink/75 dark:text-dark-ink/75 capitalize">
              {user.role.replace('_', ' ')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => logoutMutation.mutate()}
            className="p-2 rounded-lg text-ink/75 dark:text-dark-ink/75 hover:text-danger hover:bg-danger-light dark:hover:bg-danger/10 transition-colors min-h-[38px] min-w-[38px] flex items-center justify-center"
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}

export function Sidebar({ mobileOpen = false, onCloseMobile }: SidebarProps) {
  const user = useAuthStore((s) => s.user);
  if (!user) return null;

  return (
    <>
      {/* Desktop persistent sidebar (>= 1024px) */}
      <aside className="hidden lg:block fixed left-0 top-0 bottom-0 w-64 z-30">
        <SidebarContent pillLayoutId="sidebar-active-desktop" />
      </aside>

      {/* Tablet & Mobile slide-over drawer (< 1024px) */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="absolute inset-0 bg-ink/40 dark:bg-black/60 backdrop-blur-sm"
              onClick={onCloseMobile}
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ type: 'spring', stiffness: 380, damping: 36 }}
              className="relative w-72 max-w-[85vw] h-full shadow-2xl"
            >
              <SidebarContent
                pillLayoutId="sidebar-active-mobile"
                onNavigate={onCloseMobile}
                onCloseMobile={onCloseMobile}
              />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}

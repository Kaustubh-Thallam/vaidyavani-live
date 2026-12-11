import { NavLink } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { clsx } from 'clsx';
import { LogOut, Moon, Sun, Monitor, X, EyeOff, Eye, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useAuthStore } from '../lib/auth-store';
import { getNavForRole, type NavItem } from '../lib/navigation';
import { useTheme } from '../hooks/useTheme';
import { useCalmMode } from '../motion/tokens';
import { useLogout } from '../hooks/useAuth';
import { useSidebarStore } from '../hooks/useSidebar';
import type { Role } from '@vaidyavani/shared';

interface SidebarProps {
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

function SidebarLink({
  item,
  onNavigate,
  pillLayoutId,
  collapsed = false,
}: {
  item: NavItem;
  onNavigate?: () => void;
  pillLayoutId: string;
  collapsed?: boolean;
}) {
  return (
    <NavLink
      to={item.path}
      end={item.path === '/'}
      onClick={onNavigate}
      aria-label={collapsed ? item.label : undefined}
      title={collapsed ? item.label : undefined}
      className={({ isActive }) =>
        clsx(
          'group relative flex items-center rounded-xl text-sm font-medium transition-colors duration-150 min-h-[44px]',
          collapsed ? 'justify-center px-0' : 'gap-3 px-3 py-2.5',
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
          {collapsed ? (
            <>
              <span className="sr-only">{item.label}</span>
              <span
                role="tooltip"
                className="pointer-events-none fixed left-[78px] z-50 px-2.5 py-1 rounded-lg bg-ink text-white dark:bg-dark-ink dark:text-dark-bg text-xs font-medium shadow-lg whitespace-nowrap opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 group-focus-visible:opacity-100 group-focus-visible:translate-x-0 transition-all duration-150"
              >
                {item.label}
              </span>
            </>
          ) : (
            <span className="relative z-10 truncate">{item.label}</span>
          )}
        </>
      )}
    </NavLink>
  );
}

export function ThemeToggle({ collapsed = false }: { collapsed?: boolean }) {
  const { theme, setTheme } = useTheme();
  const calmMode = useCalmMode((s) => s.calmMode);
  const toggleCalmMode = useCalmMode((s) => s.toggleCalmMode);

  const options = [
    { value: 'light' as const, icon: Sun, label: 'Light' },
    { value: 'dark' as const, icon: Moon, label: 'Dark' },
    { value: 'system' as const, icon: Monitor, label: 'System' },
  ];

  if (collapsed) {
    const nextTheme = theme === 'light' ? 'dark' : theme === 'dark' ? 'system' : 'light';
    const CurrentIcon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor;
    return (
      <div className="flex flex-col items-center gap-1.5">
        <button
          type="button"
          onClick={() => setTheme(nextTheme)}
          aria-label={`Theme: ${theme} (switch to ${nextTheme})`}
          title={`Theme: ${theme} (click for ${nextTheme})`}
          className="w-10 h-10 flex items-center justify-center rounded-xl bg-ink/5 dark:bg-dark-ink/10 text-primary dark:text-dark-primary hover:bg-ink/10 dark:hover:bg-dark-ink/20 transition-colors"
        >
          <CurrentIcon size={15} />
        </button>
        <button
          type="button"
          onClick={toggleCalmMode}
          aria-pressed={calmMode}
          aria-label={calmMode ? 'Calm motion: ON' : 'Calm mode'}
          title={calmMode ? 'Calm motion: ON' : 'Calm mode'}
          className={clsx(
            'w-10 h-9 flex items-center justify-center rounded-xl border transition-colors',
            calmMode
              ? 'bg-primary/10 text-primary border-primary/30 dark:bg-dark-primary/15 dark:text-dark-primary dark:border-dark-primary/30'
              : 'border-border/70 dark:border-dark-border text-ink/75 dark:text-dark-ink/75 hover:text-ink dark:hover:text-dark-ink',
          )}
        >
          {calmMode ? <Eye size={14} /> : <EyeOff size={14} />}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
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
      <button
        type="button"
        onClick={toggleCalmMode}
        aria-pressed={calmMode}
        className={clsx(
          'w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium transition-colors border min-h-[34px]',
          calmMode
            ? 'bg-primary/10 text-primary border-primary/30 dark:bg-dark-primary/15 dark:text-dark-primary dark:border-dark-primary/30'
            : 'border-border/70 dark:border-dark-border text-ink/75 dark:text-dark-ink/75 hover:text-ink dark:hover:text-dark-ink',
        )}
      >
        {calmMode ? <Eye size={13} /> : <EyeOff size={13} />}
        <span>{calmMode ? 'Calm motion: ON' : 'Calm mode'}</span>
      </button>
    </div>
  );
}

function SidebarContent({
  onNavigate,
  onCloseMobile,
  pillLayoutId,
  collapsed = false,
  onToggleCollapse,
}: {
  onNavigate?: () => void;
  onCloseMobile?: () => void;
  pillLayoutId: string;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
}) {
  const user = useAuthStore((s) => s.user);
  const logoutMutation = useLogout();
  if (!user) return null;

  const { main, admin } = getNavForRole(user.role as Role);

  return (
    <div className="flex flex-col h-full bg-white dark:bg-dark-card border-r border-border dark:border-dark-border">
      {/* Header / Brand + Collapse Toggle */}
      <div
        className={clsx(
          'border-b border-border dark:border-dark-border flex items-center gap-2',
          collapsed ? 'flex-col py-3.5 px-2 justify-center' : 'px-4 py-4 justify-between',
        )}
      >
        {collapsed ? (
          <span
            className="w-9 h-9 rounded-xl bg-primary/10 dark:bg-dark-primary/15 text-primary dark:text-dark-primary font-display font-bold text-sm flex items-center justify-center"
            title="VaidyaVani"
          >
            VV
          </span>
        ) : (
          <div className="min-w-0">
            <h1 className="font-display text-xl font-bold text-primary dark:text-dark-primary truncate">
              VaidyaVani
            </h1>
            <p className="text-xs text-ink/75 dark:text-dark-ink/75 mt-0.5 truncate">
              Voice-first OPD · Wispr Flow
            </p>
          </div>
        )}

        {onToggleCollapse && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Minimize sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Minimize sidebar'}
            className="hidden lg:inline-flex p-2 rounded-xl text-ink/70 dark:text-dark-ink/75 hover:text-primary dark:hover:text-dark-primary hover:bg-ink/5 dark:hover:bg-dark-ink/10 transition-colors min-h-[36px] min-w-[36px] items-center justify-center shrink-0"
          >
            {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          </button>
        )}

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
      <nav
        className={clsx('flex-1 overflow-y-auto py-3 space-y-1', collapsed ? 'px-2' : 'px-3')}
        aria-label="Main navigation"
      >
        {main.map((item) => (
          <SidebarLink
            key={item.key}
            item={item}
            onNavigate={onNavigate}
            pillLayoutId={pillLayoutId}
            collapsed={collapsed}
          />
        ))}

        {admin.length > 0 && (
          <>
            {collapsed ? (
              <div className="h-px bg-border/80 dark:bg-dark-border my-2.5 mx-1.5" aria-hidden="true" />
            ) : (
              <div className="pt-4 pb-2 px-3">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-ink/75 dark:text-dark-ink/75">
                  Administration
                </p>
              </div>
            )}
            {admin.map((item) => (
              <SidebarLink
                key={item.key}
                item={item}
                onNavigate={onNavigate}
                pillLayoutId={pillLayoutId}
                collapsed={collapsed}
              />
            ))}
          </>
        )}
      </nav>

      {/* Footer */}
      <div className={clsx('border-t border-border dark:border-dark-border space-y-3', collapsed ? 'p-2.5' : 'p-4')}>
        <ThemeToggle collapsed={collapsed} />

        {collapsed ? (
          <div className="flex flex-col items-center gap-2">
            <div
              className="w-9 h-9 rounded-full bg-primary/10 dark:bg-dark-primary/15 flex items-center justify-center text-sm font-semibold text-primary dark:text-dark-primary"
              title={`${user.name} (${user.role.replace('_', ' ')})`}
            >
              {user.name.charAt(0).toUpperCase()}
            </div>
            <button
              type="button"
              onClick={() => logoutMutation.mutate()}
              className="w-10 h-9 rounded-xl text-ink/75 dark:text-dark-ink/75 hover:text-danger hover:bg-danger-light dark:hover:bg-danger/10 transition-colors flex items-center justify-center"
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut size={16} />
            </button>
          </div>
        ) : (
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
        )}
      </div>
    </div>
  );
}

export function Sidebar({ mobileOpen = false, onCloseMobile }: SidebarProps) {
  const user = useAuthStore((s) => s.user);
  const collapsed = useSidebarStore((s) => s.collapsed);
  const toggleCollapsed = useSidebarStore((s) => s.toggleCollapsed);
  if (!user) return null;

  return (
    <>
      {/* Desktop persistent sidebar (>= 1024px) */}
      <aside
        data-sidebar-collapsed={collapsed ? 'true' : 'false'}
        className={clsx(
          'hidden lg:block fixed left-0 top-0 bottom-0 z-30 transition-[width] duration-200',
          collapsed ? 'w-[72px]' : 'w-64',
        )}
      >
        <SidebarContent
          pillLayoutId="sidebar-active-desktop"
          collapsed={collapsed}
          onToggleCollapse={toggleCollapsed}
        />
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
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="relative w-72 max-w-[85vw] h-full shadow-2xl"
            >
              <SidebarContent
                pillLayoutId="sidebar-active-mobile"
                onNavigate={onCloseMobile}
                onCloseMobile={onCloseMobile}
              />
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}

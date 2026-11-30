import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Bell, Search, Command, Check, Menu, Sparkles } from 'lucide-react';
import { getNotifications, markNotificationRead } from '../lib/api-actions';

interface TopBarProps {
  title: string;
  subtitle?: string;
  onOpenCommandPalette?: () => void;
  onOpenMobileMenu?: () => void;
  onOpenWisprGuide?: () => void;
}

export function TopBar({
  title,
  subtitle,
  onOpenCommandPalette,
  onOpenMobileMenu,
  onOpenWisprGuide,
}: TopBarProps) {
  const [notifOpen, setNotifOpen] = useState(false);
  const queryClient = useQueryClient();

  const notifQ = useQuery({
    queryKey: ['notifications'],
    queryFn: () => getNotifications() as Promise<any[]>,
    refetchInterval: 15000,
  });

  const readMutation = useMutation({
    mutationFn: (id: string) => markNotificationRead(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const notifications = notifQ.data || [];
  const unreadCount = notifications.filter((n) => !n.readAt).length;

  return (
    <header className="glass-bar sticky top-0 z-20 px-4 sm:px-6 py-3 print:hidden">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {onOpenMobileMenu && (
            <button
              type="button"
              onClick={onOpenMobileMenu}
              className="lg:hidden p-2 rounded-xl border border-border dark:border-dark-border bg-white/80 dark:bg-dark-card hover:bg-ink/5 dark:hover:bg-dark-ink/10 min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0"
              aria-label="Open navigation menu"
            >
              <Menu size={18} />
            </button>
          )}
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold text-ink dark:text-dark-ink truncate">
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs sm:text-sm text-ink/75 dark:text-dark-ink/75 truncate">{subtitle}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 relative shrink-0">
          {onOpenWisprGuide && (
            <button
              type="button"
              onClick={onOpenWisprGuide}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-primary/10 text-primary dark:bg-dark-primary/15 dark:text-dark-primary hover:bg-primary/20 dark:hover:bg-dark-primary/25 transition-colors min-h-[40px]"
            >
              <Sparkles size={13} />
              <span>Wispr Flow</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="hidden md:flex items-center gap-2 px-3 py-2 rounded-xl text-sm text-ink/75 dark:text-dark-ink/75 bg-ink/5 dark:bg-dark-ink/5 hover:bg-ink/10 dark:hover:bg-dark-ink/10 transition-colors min-h-[40px]"
            aria-label="Open command palette (Ctrl+K)"
          >
            <Search size={14} />
            <span>Search…</span>
            <kbd className="ml-2 text-xs bg-ink/10 dark:bg-dark-ink/10 px-1.5 py-0.5 rounded">
              <Command size={10} className="inline" />K
            </kbd>
          </button>

          <button
            type="button"
            onClick={() => setNotifOpen((o) => !o)}
            className="relative p-2.5 rounded-xl hover:bg-ink/5 dark:hover:bg-dark-ink/10 transition-colors min-h-[44px] min-w-[44px] flex items-center justify-center"
            aria-label={`Notifications${unreadCount ? ` (${unreadCount} unread)` : ''}`}
            aria-expanded={notifOpen}
          >
            <Bell size={18} className="text-ink/75 dark:text-dark-ink/75" />
            {unreadCount > 0 && (
              <span className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-coral" />
            )}
          </button>

          <AnimatePresence>
            {notifOpen && (
              <motion.div
                initial={{ opacity: 0, y: -6, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.97 }}
                transition={{ duration: 0.14 }}
                className="absolute right-0 top-12 w-80 max-w-[calc(100vw-2rem)] rounded-2xl bg-white dark:bg-dark-card border border-border dark:border-dark-border shadow-xl p-3 space-y-2 z-50"
              >
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-semibold uppercase tracking-wider text-ink/75 dark:text-dark-ink/75">
                    Notifications
                  </span>
                  <span className="text-xs text-ink/75 dark:text-dark-ink/75">{unreadCount} unread</span>
                </div>
                <div className="max-h-72 overflow-y-auto space-y-1.5">
                  {notifications.length === 0 ? (
                    <p className="text-xs text-ink/75 dark:text-dark-ink/75 py-4 text-center">No notifications.</p>
                  ) : (
                    notifications.map((n: any) => (
                      <div
                        key={n._id}
                        className={`p-2.5 rounded-xl text-xs flex items-start justify-between gap-2 ${
                          n.readAt ? 'opacity-60' : 'bg-primary/5 dark:bg-dark-primary/10'
                        }`}
                      >
                        <div>
                          <p className="font-medium text-ink dark:text-dark-ink">{n.message}</p>
                          <p className="text-[10px] text-ink/75 dark:text-dark-ink/75 mt-0.5">
                            {new Date(n.createdAt).toLocaleTimeString()}
                          </p>
                        </div>
                        {!n.readAt && (
                          <button
                            type="button"
                            onClick={() => readMutation.mutate(n._id)}
                            className="p-1.5 rounded hover:bg-ink/10 shrink-0"
                            aria-label="Mark read"
                          >
                            <Check size={12} />
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </header>
  );
}

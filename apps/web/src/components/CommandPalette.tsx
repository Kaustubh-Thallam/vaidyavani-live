import { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuthStore } from '../lib/auth-store';
import { ROLE_DESK_MAP, type Role } from '@vaidyavani/shared';
import { useTheme } from '../hooks/useTheme';
import { useLogout } from '../hooks/useAuth';
import { listPatients } from '../lib/api-actions';
import { Search, Sun, Moon, LogOut, ArrowRight, FileBarChart, User, Tv, Sparkles } from 'lucide-react';

interface PaletteAction {
  id: string;
  label: string;
  section: 'Desk' | 'Patient' | 'Action';
  hint?: string;
  onSelect: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onOpenWisprGuide?: () => void;
}

const DESK_ACTIONS: Array<{ desk: string; label: string; path: string }> = [
  { desk: 'overview',  label: 'Overview pipeline',    path: '/' },
  { desk: 'reception', label: 'Reception desk',       path: '/reception' },
  { desk: 'triage',    label: 'Triage desk',          path: '/triage' },
  { desk: 'doctor',    label: 'Doctor workspace',     path: '/doctor' },
  { desk: 'lab',       label: 'Lab desk',             path: '/lab' },
  { desk: 'pharmacy',  label: 'Pharmacy desk',        path: '/pharmacy' },
  { desk: 'billing',   label: 'Billing desk',         path: '/billing' },
  { desk: 'insights',  label: 'Insights analytics',   path: '/insights' },
  { desk: 'insights',  label: 'Pilot report',         path: '/pilot-report' },
  { desk: 'admin',     label: 'Users management',     path: '/admin/users' },
  { desk: 'audit',     label: 'Audit log',            path: '/admin/audit' },
  { desk: 'admin',     label: 'Hospital settings',    path: '/admin/settings' },
];

export function CommandPalette({ open, onClose, onOpenWisprGuide }: CommandPaletteProps) {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const { resolved: theme, setTheme } = useTheme();
  const logout = useLogout();

  const [query, setQuery] = useState('');
  const [patients, setPatients] = useState<any[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  // Search patients when query >= 2 chars
  useEffect(() => {
    if (!open || query.trim().length < 2) {
      setPatients([]);
      return;
    }
    const canViewPatients = ['admin', 'receptionist', 'doctor', 'nurse'].includes(user?.role || '');
    if (!canViewPatients) return;

    let cancelled = false;
    listPatients(query.trim(), 1)
      .then((res: any) => {
        if (!cancelled) setPatients((res?.data || []).slice(0, 5));
      })
      .catch(() => {
        if (!cancelled) setPatients([]);
      });
    return () => { cancelled = true; };
  }, [open, query, user?.role]);

  const actions = useMemo<PaletteAction[]>(() => {
    const allowed = ROLE_DESK_MAP[(user?.role as Role) || 'receptionist'] || [];
    const q = query.trim().toLowerCase();

    const deskItems: PaletteAction[] = DESK_ACTIONS
      .filter((d) => allowed.includes(d.desk))
      .map((d) => ({
        id: `desk-${d.path}`,
        label: d.label,
        section: 'Desk',
        hint: d.path,
        onSelect: () => { navigate(d.path); onClose(); },
      }));

    if (['admin', 'doctor', 'receptionist', 'nurse'].includes(user?.role || '')) {
      deskItems.push({
        id: 'desk-patients',
        label: 'Patient records',
        section: 'Desk',
        hint: '/patients',
        onSelect: () => { navigate('/patients'); onClose(); },
      });
    }

    if (['admin', 'doctor', 'receptionist'].includes(user?.role || '')) {
      deskItems.push({
        id: 'desk-display',
        label: 'Waiting room TV board',
        section: 'Desk',
        hint: '/display',
        onSelect: () => { navigate('/display'); onClose(); },
      });
    }

    const patientItems: PaletteAction[] = patients.map((p) => ({
      id: `pat-${p._id}`,
      label: `${p.name} (${p.uhid || p.token})`,
      section: 'Patient',
      hint: `${p.age}y ${p.sex}`,
      onSelect: () => { navigate(`/patients/${p._id}`); onClose(); },
    }));

    const quickActions: PaletteAction[] = [
      ...(onOpenWisprGuide
        ? [{
          id: 'act-wispr',
          label: 'How Wispr Flow powers VaidyaVani',
          section: 'Action' as const,
          onSelect: () => { onClose(); onOpenWisprGuide(); },
        }]
        : []),
      {
        id: 'act-theme',
        label: theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
        section: 'Action',
        onSelect: () => { setTheme(theme === 'dark' ? 'light' : 'dark'); onClose(); },
      },
      {
        id: 'act-logout',
        label: 'Sign out',
        section: 'Action',
        onSelect: () => { onClose(); logout.mutate(); },
      },
    ];

    const all = [...patientItems, ...deskItems, ...quickActions];
    if (!q) return all;
    return all.filter((item) =>
      item.label.toLowerCase().includes(q) ||
      item.section.toLowerCase().includes(q) ||
      (item.hint || '').toLowerCase().includes(q),
    );
  }, [user?.role, query, patients, theme, navigate, onClose, onOpenWisprGuide, setTheme, logout]);

  useEffect(() => {
    setActiveIndex(0);
  }, [actions.length]);

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(actions.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && actions[activeIndex]) {
      e.preventDefault();
      actions[activeIndex].onSelect();
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-20 px-4"
          role="dialog"
          aria-modal="true"
          aria-label="Command palette"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            className="absolute inset-0 bg-ink/40 dark:bg-black/60 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="relative w-full max-w-lg rounded-card bg-white dark:bg-dark-card border border-border dark:border-dark-border shadow-xl overflow-hidden"
            onKeyDown={onKeyDown}
          >
            <div className="flex items-center gap-3 px-4 py-3 border-b border-border dark:border-dark-border">
              <Search size={18} className="text-ink/75 dark:text-dark-ink/75" />
              <input
                ref={inputRef}
                type="text"
                aria-label="Search commands and patients"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Jump to a desk, search patient name/token, or run action…"
                className="flex-1 bg-transparent text-sm outline-none text-ink dark:text-dark-ink placeholder:text-ink/65 dark:placeholder:text-dark-ink/65 min-h-[36px]"
              />
              <kbd className="text-xs px-1.5 py-0.5 rounded bg-ink/5 dark:bg-dark-ink/10 text-ink/75 dark:text-dark-ink/75">Esc</kbd>
            </div>

            <div className="max-h-80 overflow-y-auto p-2 space-y-1">
              {actions.length === 0 ? (
                <p className="py-8 text-center text-sm text-ink/75 dark:text-dark-ink/75">No matching commands or patients.</p>
              ) : (
                actions.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={item.onSelect}
                    onMouseEnter={() => setActiveIndex(idx)}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm text-left transition-colors min-h-[42px] ${
                      idx === activeIndex
                        ? 'bg-primary/10 text-primary dark:bg-dark-primary/15 dark:text-dark-primary'
                        : 'text-ink/80 dark:text-dark-ink/80 hover:bg-ink/5'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {item.section === 'Patient' ? <User size={15} />
                        : item.id === 'act-wispr' ? <Sparkles size={15} />
                          : item.id === 'desk-display' ? <Tv size={15} />
                            : item.id === 'act-theme' ? (theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />)
                              : item.id === 'act-logout' ? <LogOut size={15} />
                                : item.label.includes('report') ? <FileBarChart size={15} />
                                  : <ArrowRight size={15} />}
                      <span className="font-medium truncate">{item.label}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {item.hint && <span className="text-xs text-ink/40 dark:text-dark-ink/40">{item.hint}</span>}
                      <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-ink/5 dark:bg-dark-ink/10 text-ink/60 dark:text-dark-ink/60">
                        {item.section}
                      </span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

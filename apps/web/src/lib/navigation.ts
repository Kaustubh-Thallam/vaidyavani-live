import type { Role } from '@vaidyavani/shared';
import {
  LayoutDashboard,
  UserPlus,
  HeartPulse,
  Stethoscope,
  FlaskConical,
  Pill,
  Receipt,
  Users,
  BarChart3,
  ClipboardList,
  Settings,
  FileText,
  FileBarChart,
  Tv,
  UserCheck,
  BellRing,
  Sparkles,
  Rocket,
  AlertTriangle,
  QrCode,
  Play,
  Layers,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  key: string;
  label: string;
  path: string;
  icon: LucideIcon;
  roles: Role[];  // which roles can see this item
  group?: 'main' | 'admin';
}

export const NAV_ITEMS: NavItem[] = [
  // ── Main ──
  { key: 'overview',  label: 'Overview',  path: '/',          icon: LayoutDashboard, roles: ['admin', 'receptionist', 'nurse', 'doctor', 'lab_technician', 'pharmacist', 'billing', 'attendant'], group: 'main' },
  { key: 'reception', label: 'Reception', path: '/reception', icon: UserPlus,        roles: ['admin', 'receptionist'], group: 'main' },
  { key: 'triage',    label: 'Triage',    path: '/triage',    icon: HeartPulse,      roles: ['admin', 'nurse'], group: 'main' },
  { key: 'attendant', label: 'Marshal',   path: '/attendant', icon: UserCheck,       roles: ['admin', 'attendant', 'nurse', 'receptionist'], group: 'main' },
  { key: 'doctor',    label: 'Doctor',    path: '/doctor',    icon: Stethoscope,     roles: ['admin', 'doctor'], group: 'main' },
  { key: 'lab',       label: 'Lab',       path: '/lab',       icon: FlaskConical,    roles: ['admin', 'lab_technician'], group: 'main' },
  { key: 'pharmacy',  label: 'Pharmacy',  path: '/pharmacy',  icon: Pill,            roles: ['admin', 'pharmacist'], group: 'main' },
  { key: 'billing',   label: 'Billing',   path: '/billing',   icon: Receipt,         roles: ['admin', 'billing'], group: 'main' },

  // ── Admin ──
  { key: 'insights',     label: 'Insights',     path: '/insights',       icon: BarChart3,     roles: ['admin'], group: 'admin' },
  { key: 'pilot-report', label: 'Pilot report', path: '/pilot-report',   icon: FileBarChart,  roles: ['admin'], group: 'admin' },
  { key: 'outbox',       label: 'Outbox & IVR', path: '/admin/outbox',   icon: BellRing,      roles: ['admin'], group: 'admin' },
  { key: 'users',        label: 'Users',        path: '/admin/users',    icon: Users,         roles: ['admin'], group: 'admin' },
  { key: 'audit',     label: 'Audit log', path: '/admin/audit', icon: ClipboardList,  roles: ['admin'], group: 'admin' },
  { key: 'settings',   label: 'Settings',    path: '/admin/settings',   icon: Settings,      roles: ['admin'], group: 'admin' },
  { key: 'onboarding', label: 'Onboarding',  path: '/admin/onboarding', icon: Rocket,        roles: ['admin'], group: 'admin' },
  { key: 'motion',     label: 'Motion Lab',  path: '/dev/motion',       icon: Sparkles,      roles: ['admin'], group: 'admin' },
  { key: 'patients',   label: 'Patients',    path: '/patients',         icon: FileText,      roles: ['admin', 'doctor', 'receptionist'], group: 'admin' },
  { key: 'display',    label: 'Waiting TV',  path: '/display',          icon: Tv,            roles: ['admin', 'doctor', 'receptionist'], group: 'admin' },
  { key: 'book-qr',    label: 'QR & Voice OP', path: '/book',           icon: QrCode,        roles: ['admin', 'receptionist', 'nurse', 'doctor', 'attendant'], group: 'admin' },
  { key: 'simulation', label: 'Live Sim',    path: '/simulation',       icon: Play,          roles: ['admin', 'receptionist', 'nurse', 'doctor', 'lab_technician', 'pharmacist', 'billing', 'attendant'], group: 'admin' },
  { key: 'arch',       label: 'Architecture', path: '/architecture',    icon: Layers,        roles: ['admin', 'receptionist', 'nurse', 'doctor', 'lab_technician', 'pharmacist', 'billing', 'attendant'], group: 'admin' },
  { key: 'showcase',   label: 'Showcase',    path: '/showcase',         icon: Sparkles,      roles: ['admin', 'receptionist', 'nurse', 'doctor', 'lab_technician', 'pharmacist', 'billing', 'attendant'], group: 'admin' },
  { key: 'limits',     label: 'Known Limits', path: '/known-limits',    icon: AlertTriangle, roles: ['admin', 'receptionist', 'nurse', 'doctor', 'lab_technician', 'pharmacist', 'billing', 'attendant'], group: 'admin' },
];

export function getNavForRole(role: Role): { main: NavItem[]; admin: NavItem[] } {
  const allowed = NAV_ITEMS.filter((item) => item.roles.includes(role));
  return {
    main: allowed.filter((i) => i.group === 'main'),
    admin: allowed.filter((i) => i.group === 'admin'),
  };
}


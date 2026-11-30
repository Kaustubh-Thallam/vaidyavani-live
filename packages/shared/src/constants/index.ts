// ── Roles ──
export const ROLES = [
  'admin',
  'receptionist',
  'nurse',
  'doctor',
  'lab_technician',
  'pharmacist',
  'billing',
] as const;
export type Role = (typeof ROLES)[number];

// ── Visit States ──
export const VISIT_STATES = [
  'REGISTERED',
  'TRIAGED',
  'WITH_DOCTOR',
  'LAB_PENDING',
  'DOCTOR_REVIEW',
  'PHARMACY',
  'BILLING',
  'COMPLETED',
  'ABANDONED',
] as const;
export type VisitState = (typeof VISIT_STATES)[number];

// ── Allowed transitions: { from -> to[] } ──
export const VISIT_TRANSITIONS: Record<VisitState, VisitState[]> = {
  REGISTERED: ['TRIAGED', 'ABANDONED'],
  TRIAGED: ['WITH_DOCTOR', 'ABANDONED'],
  WITH_DOCTOR: ['LAB_PENDING', 'PHARMACY', 'ABANDONED'], // skip labs if no orders
  LAB_PENDING: ['DOCTOR_REVIEW', 'ABANDONED'],
  DOCTOR_REVIEW: ['PHARMACY', 'ABANDONED'],
  PHARMACY: ['BILLING', 'ABANDONED'],
  BILLING: ['COMPLETED', 'ABANDONED'],
  COMPLETED: [],
  ABANDONED: [],
};

// ── Role -> which transitions they can trigger ──
export const ROLE_TRANSITION_MAP: Record<Role, VisitState[]> = {
  admin: [...VISIT_STATES], // can override anything
  receptionist: ['REGISTERED', 'ABANDONED'],
  nurse: ['TRIAGED', 'ABANDONED'],
  doctor: ['WITH_DOCTOR', 'LAB_PENDING', 'PHARMACY', 'DOCTOR_REVIEW', 'ABANDONED'],
  lab_technician: ['DOCTOR_REVIEW'],
  pharmacist: ['BILLING', 'ABANDONED'],
  billing: ['COMPLETED', 'ABANDONED'],
};

// ── Role -> which desks they can access ──
export const ROLE_DESK_MAP: Record<Role, string[]> = {
  admin: ['overview', 'reception', 'triage', 'doctor', 'lab', 'pharmacy', 'billing', 'admin', 'insights', 'audit'],
  receptionist: ['overview', 'reception'],
  nurse: ['overview', 'triage'],
  doctor: ['overview', 'doctor', 'doctor-review'],
  lab_technician: ['overview', 'lab'],
  pharmacist: ['overview', 'pharmacy'],
  billing: ['overview', 'billing'],
};

// ── Languages ──
export const LANGUAGES = ['en', 'hi', 'te'] as const;
export type Language = (typeof LANGUAGES)[number];

export const LANGUAGE_LABELS: Record<Language, string> = {
  en: 'English',
  hi: 'हिन्दी',
  te: 'తెలుగు',
};

// ── Priority ──
export const PRIORITIES = ['ROUTINE', 'URGENT', 'CRITICAL'] as const;
export type Priority = (typeof PRIORITIES)[number];

// ── Desks ──
export const DESKS = [
  'reception',
  'triage',
  'doctor',
  'lab',
  'pharmacy',
  'billing',
] as const;
export type Desk = (typeof DESKS)[number];

// ── Audit Actions ──
export const AUDIT_ACTIONS = [
  'CREATE',
  'UPDATE',
  'DELETE',
  'TRANSITION',
  'APPROVE',
  'OVERRIDE',
  'VERIFY',
  'LOGIN',
  'LOGOUT',
  'EXPORT',
  'DISPENSE',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const FORMULARY_STATUSES = ['demo_unverified', 'verified', 'deprecated'] as const;
export type FormularyStatus = (typeof FORMULARY_STATUSES)[number];

// ── Voice Input Sources ──
export const VOICE_INPUT_SOURCES = [
  'wispr_flow',
  'browser_stt',
  'server_stt',
  'typed_transcript',
] as const;
export type VoiceInputSource = (typeof VOICE_INPUT_SOURCES)[number];

// ── Entity Types ──
export const ENTITY_TYPES = [
  'Hospital',
  'User',
  'Patient',
  'Visit',
  'Vitals',
  'Consultation',
  'ConsultationTemplate',
  'LabResult',
  'Dispense',
  'Bill',
  'Drug',
  'VoiceEvent',
  'AuditLog',
  'Notification',
] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];

// ── Safety Flag Severity ──
export const SAFETY_SEVERITIES = ['BLOCK', 'WARN'] as const;
export type SafetySeverity = (typeof SAFETY_SEVERITIES)[number];

// ── Common LOINC codes for vitals ──
export const LOINC = {
  SYSTOLIC: '8480-6',
  DIASTOLIC: '8462-4',
  PULSE: '8867-4',
  WEIGHT: '29463-7',
  TEMPERATURE: '8310-5',
  SPO2: '2708-6',
} as const;

// ── Payment Methods ──
export const PAYMENT_METHODS = ['cash', 'upi', 'card'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

// ── Consent Versions ──
export const CURRENT_CONSENT_VERSION = '1.0';

// ── Bill Statuses ──
export const BILL_STATUSES = ['PENDING', 'PAID', 'CANCELLED'] as const;
export type BillStatus = (typeof BILL_STATUSES)[number];


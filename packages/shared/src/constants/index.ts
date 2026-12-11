// ── Roles ──
export const ROLES = [
  'admin',
  'receptionist',
  'nurse',
  'doctor',
  'lab_technician',
  'pharmacist',
  'billing',
  'attendant',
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
  'NO_SHOW',
  'ABANDONED',
] as const;
export type VisitState = (typeof VISIT_STATES)[number];

// ── Allowed transitions: { from -> to[] } ──
export const VISIT_TRANSITIONS: Record<VisitState, VisitState[]> = {
  REGISTERED: ['TRIAGED', 'NO_SHOW', 'ABANDONED'],
  TRIAGED: ['WITH_DOCTOR', 'NO_SHOW', 'ABANDONED'],
  WITH_DOCTOR: ['LAB_PENDING', 'PHARMACY', 'NO_SHOW', 'ABANDONED'], // skip labs if no orders
  LAB_PENDING: ['DOCTOR_REVIEW', 'ABANDONED'],
  DOCTOR_REVIEW: ['PHARMACY', 'ABANDONED'],
  PHARMACY: ['BILLING', 'ABANDONED'],
  BILLING: ['COMPLETED', 'ABANDONED'],
  COMPLETED: [],
  NO_SHOW: ['TRIAGED', 'REGISTERED', 'ABANDONED'],
  ABANDONED: [],
};

// ── Role -> which transitions they can trigger ──
export const ROLE_TRANSITION_MAP: Record<Role, VisitState[]> = {
  admin: [...VISIT_STATES], // can override anything
  receptionist: ['REGISTERED', 'TRIAGED', 'NO_SHOW', 'ABANDONED'],
  nurse: ['TRIAGED', 'NO_SHOW', 'ABANDONED'],
  doctor: ['WITH_DOCTOR', 'LAB_PENDING', 'PHARMACY', 'DOCTOR_REVIEW', 'NO_SHOW', 'ABANDONED'],
  lab_technician: ['DOCTOR_REVIEW'],
  pharmacist: ['BILLING', 'ABANDONED'],
  billing: ['COMPLETED', 'ABANDONED'],
  attendant: ['TRIAGED', 'REGISTERED', 'NO_SHOW', 'ABANDONED'],
};

// ── Role -> which desks they can access ──
export const ROLE_DESK_MAP: Record<Role, string[]> = {
  admin: ['overview', 'reception', 'triage', 'doctor', 'lab', 'pharmacy', 'billing', 'attendant', 'admin', 'insights', 'audit'],
  receptionist: ['overview', 'reception', 'attendant'],
  nurse: ['overview', 'triage', 'attendant'],
  doctor: ['overview', 'doctor', 'doctor-review'],
  lab_technician: ['overview', 'lab'],
  pharmacist: ['overview', 'pharmacy'],
  billing: ['overview', 'billing'],
  attendant: ['overview', 'attendant'],
};

// ── Languages ──
export const LANGUAGES = ['en', 'hi', 'te'] as const;
export type Language = (typeof LANGUAGES)[number];

export const LANGUAGE_LABELS: Record<Language, string> = {
  en: 'English',
  hi: 'हिन्दी',
  te: 'తెలుగు',
};

// ── Priority (5-level V2 + backward-compatible legacy V1) ──
export const PRIORITIES = ['ROUTINE', 'URGENT', 'CRITICAL'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const PRIORITY_LEVELS = ['P1', 'P2', 'P3', 'P4', 'P5'] as const;
export type PriorityLevel = (typeof PRIORITY_LEVELS)[number];

export const ANY_PRIORITIES = ['P1', 'P2', 'P3', 'P4', 'P5', 'CRITICAL', 'URGENT', 'ROUTINE'] as const;
export type AnyPriority = (typeof ANY_PRIORITIES)[number];

export const PRIORITY_META: Record<
  PriorityLevel,
  { level: PriorityLevel; label: string; shortLabel: string; legacy: Priority; rank: number; description: string }
> = {
  P1: { level: 'P1', label: 'Critical', shortLabel: 'P1 · Critical', legacy: 'CRITICAL', rank: 5, description: 'Highest urgency; handled immediately' },
  P2: { level: 'P2', label: 'High', shortLabel: 'P2 · High', legacy: 'URGENT', rank: 4, description: 'Major issue, fast resolution' },
  P3: { level: 'P3', label: 'Moderate', shortLabel: 'P3 · Moderate', legacy: 'ROUTINE', rank: 3, description: 'Standard OPD priority (default)' },
  P4: { level: 'P4', label: 'Low', shortLabel: 'P4 · Low', legacy: 'ROUTINE', rank: 2, description: 'Minor symptoms, normal queue window' },
  P5: { level: 'P5', label: 'Planning', shortLabel: 'P5 · Planning', legacy: 'ROUTINE', rank: 1, description: 'Non-urgent, scheduled or review visit' },
};

export const READING_HELP_LEVELS = ['no', 'some', 'yes'] as const;
export type ReadingHelpLevel = (typeof READING_HELP_LEVELS)[number];

export const DEFAULT_HOSPITAL_TIMEZONE = 'Asia/Kolkata';

// ── Crockford Base32 Short Codes (>= 40 bits at 8 chars, excludes I,L,O,U) ──
export const CROCKFORD_BASE32_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const SHORT_CODE_REGEX = /^[0-9A-HJKMNP-TV-Z]{8}$/i;

// ── Notifications & Turn Tracker Events ──
export const NOTIFICATION_CHANNELS = ['whatsapp', 'sms', 'voice', 'tv'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const NOTIFICATION_EVENT_TYPES = [
  'BOOKED',
  'BOOKING_OTP',
  'BOOKING_REJECTED',
  'REGISTERED',
  'TRIAGED',
  'WITH_DOCTOR',
  'LAB_PENDING',
  'DOCTOR_REVIEW',
  'PHARMACY',
  'BILLING',
  'COMPLETED',
  'NO_SHOW',
  'HEADS_UP',
  'NEXT_IN_LINE',
  'DELAY',
  'DOCTOR_BREAK',
  'TRIAGE_BROADCAST',
  'MISSED_TURN',
  'AFTER_CONSULT',
  'MEDICINE_CARD',
  'CAREGIVER_ALERT',
] as const;
export type NotificationEventType = (typeof NOTIFICATION_EVENT_TYPES)[number];

// ── Appointment Pre-Arrival Booking & Doctor Availability ──
export const APPOINTMENT_STATUSES = [
  'PENDING_CHECKIN',
  'BOOKED',
  'CHECKED_IN',
  'CANCELLED',
  'EXPIRED',
] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export const DOCTOR_AVAILABILITY_STATUSES = ['AVAILABLE', 'ON_BREAK', 'STOPPED'] as const;
export type DoctorAvailabilityStatus = (typeof DOCTOR_AVAILABILITY_STATUSES)[number];

export const DEPARTMENTS = [
  'General Medicine',
  'Pediatrics',
  'Cardiology',
  'ENT',
  'Orthopedics',
  'Dermatology',
  'Gynecology',
  'Internal Medicine',
] as const;
export type DepartmentName = (typeof DEPARTMENTS)[number];

export const OUTBOX_STATUSES = ['pending', 'processing', 'sent', 'delivered', 'failed', 'skipped', 'stopped'] as const;
export type OutboxStatus = (typeof OUTBOX_STATUSES)[number];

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
  'NotificationOutbox',
  'EtaSnapshot',
  'DoseReminder',
  'Appointment',
] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];

// ── Dawa Saathi: Dosage Forms, Batch Appearance & Kit Constants ──
export const DOSAGE_FORMS = ['tablet', 'capsule', 'syrup', 'drops', 'cream', 'inhaler', 'injection', 'other'] as const;
export type DosageForm = (typeof DOSAGE_FORMS)[number];

export const DOSAGE_UNITS = ['tablet', 'capsule', 'ml', 'drop', 'puff', 'unit', 'application'] as const;
export type DosageUnit = (typeof DOSAGE_UNITS)[number];

export const STOCK_UNITS = ['tablet', 'capsule', 'bottle', 'tube', 'inhaler', 'vial', 'sachet'] as const;
export type StockUnit = (typeof STOCK_UNITS)[number];

export const FOOD_RELATIONS = ['before_food', 'after_food', 'with_food', 'empty_stomach', 'anytime'] as const;
export type FoodRelation = (typeof FOOD_RELATIONS)[number];

export const PILL_SHAPES = ['round', 'oval', 'capsule', 'oblong', 'square', 'liquid', 'dropper'] as const;
export type PillShape = (typeof PILL_SHAPES)[number];

export const PILL_COLOURS = ['white', 'cream', 'yellow', 'orange', 'pink', 'blue', 'green', 'brown', 'two-tone'] as const;
export type PillColour = (typeof PILL_COLOURS)[number];

export const KIT_LEVELS = ['A', 'B', 'C'] as const;
export type KitLevel = (typeof KIT_LEVELS)[number];

export const BAG_SLOTS = ['morning', 'afternoon', 'night', 'sos'] as const;
export type BagSlot = (typeof BAG_SLOTS)[number];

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


import { z } from 'zod';
import {
  ROLES,
  VISIT_STATES,
  PRIORITIES,
  LANGUAGES,
  DESKS,
  AUDIT_ACTIONS,
  ENTITY_TYPES,
  SAFETY_SEVERITIES,
  PAYMENT_METHODS,
  BILL_STATUSES,
  VOICE_INPUT_SOURCES,
} from '../constants/index.js';

// ── Helpers ──
const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid ObjectId');
const isoDate = z.string().datetime().or(z.date());

// ══════════════════════════════════════════════
// 1. Hospital
// ══════════════════════════════════════════════
export const HospitalTariffSchema = z.object({
  consultationFee: z.number().nonnegative().default(300),
  triageFee: z.number().nonnegative().default(50),
  defaultLabFee: z.number().nonnegative().default(150),
  followUpFreeDays: z.number().int().nonnegative().default(7),
  taxRatePercent: z.number().min(0).max(28).default(0),
});
export type HospitalTariffInput = z.infer<typeof HospitalTariffSchema>;

export const HospitalSchema = z.object({
  name: z.string().min(1).max(200),
  address: z.string().max(500).optional(),
  phone: z.string().max(20).optional(),
  settings: z.object({
    consultationFee: z.number().nonnegative().default(0),
    languagesEnabled: z.array(z.enum(LANGUAGES)).default(['en']),
    currency: z.string().default('INR'),
    tariff: HospitalTariffSchema.optional(),
    displayToken: z.string().max(64).optional(),
  }).default({}),
});
export type HospitalInput = z.infer<typeof HospitalSchema>;

// ══════════════════════════════════════════════
// 2. User
// ══════════════════════════════════════════════
export const UserSchema = z.object({
  name: z.string().min(1).max(100),
  email: z.string().email(),
  password: z.string().min(8).max(128),
  role: z.enum(ROLES),
  hospitalId: objectId,
  active: z.boolean().default(true),
});
export type UserInput = z.infer<typeof UserSchema>;

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
export type LoginInput = z.infer<typeof LoginSchema>;

// ══════════════════════════════════════════════
// 3. Patient
// ══════════════════════════════════════════════
export const ConsentSchema = z.object({
  givenAt: isoDate,
  method: z.enum(['verbal', 'written', 'digital']).default('digital'),
  version: z.string().default('1.0'),
});

export const PatientSchema = z.object({
  token: z.string().optional(), // auto-generated
  uhid: z.string().max(40).optional(),
  name: z.string().min(1).max(200),
  age: z.number().int().min(0).max(150),
  sex: z.enum(['male', 'female', 'other']),
  phone: z.string().regex(/^\+?[\d\s-]{7,15}$/).optional(),
  preferredLanguage: z.enum(LANGUAGES).default('en'),
  allergies: z.array(z.string().max(100)).default([]),
  consent: ConsentSchema.optional(),
  abhaId: z.string().max(50).optional(),
  hospitalId: objectId,
});
export type PatientInput = z.infer<typeof PatientSchema>;

export const ExistingPatientVisitSchema = z.object({
  complaint: z.string().max(1000).optional(),
  consent: ConsentSchema.optional(),
  allergies: z.array(z.string().max(100)).optional(),
});
export type ExistingPatientVisitInput = z.infer<typeof ExistingPatientVisitSchema>;

// ══════════════════════════════════════════════
// 4. Visit
// ══════════════════════════════════════════════
export const VisitSchema = z.object({
  patientId: objectId,
  hospitalId: objectId,
  state: z.enum(VISIT_STATES).default('REGISTERED'),
  priority: z.enum(PRIORITIES).default('ROUTINE'),
  complaint: z.string().max(1000).optional(),
  assignedDoctor: objectId.optional(),
  timestamps: z.record(z.enum(VISIT_STATES), isoDate).default({}),
  version: z.number().int().nonnegative().default(0), // optimistic locking
});
export type VisitInput = z.infer<typeof VisitSchema>;

export const VisitTransitionSchema = z.object({
  targetState: z.enum(VISIT_STATES),
  version: z.number().int().nonnegative(), // must match current
});
export type VisitTransitionInput = z.infer<typeof VisitTransitionSchema>;

// ══════════════════════════════════════════════
// 5. Vitals
// ══════════════════════════════════════════════
export const VitalsSchema = z.object({
  visitId: objectId,
  systolic: z.number().int().min(40).max(300).optional(),
  diastolic: z.number().int().min(20).max(200).optional(),
  pulse: z.number().int().min(20).max(250).optional(),
  weightKg: z.number().min(0.5).max(500).optional(),
  temperatureF: z.number().min(85).max(115).optional(),
  spo2: z.number().int().min(50).max(100).optional(),
  recordedBy: objectId,
  source: z.enum(['voice', 'typed']).default('typed'),
});
export type VitalsInput = z.infer<typeof VitalsSchema>;

// ══════════════════════════════════════════════
// 6. Consultation
// ══════════════════════════════════════════════
export const MedicationSchema = z.object({
  drugCode: z.string().min(1),
  name: z.string().min(1),
  doseMg: z.number().positive(),
  frequency: z.string().min(1), // OD, BD, TDS, QID, etc.
  days: z.number().int().positive(),
  instructions: z.string().max(500).optional(),
});
export type MedicationInput = z.infer<typeof MedicationSchema>;

export const LabOrderSchema = z.object({
  test: z.string().min(1),
  loincCode: z.string().optional(),
  instructions: z.string().max(500).optional(),
});

export const ConsultationSchema = z.object({
  visitId: objectId,
  complaint: z.string().min(1).max(2000),
  diagnosis: z.string().max(2000).optional(),
  medications: z.array(MedicationSchema).default([]),
  labOrders: z.array(LabOrderSchema).default([]),
  followUpDays: z.number().int().nonnegative().optional(),
  approvedBy: objectId.optional(),
  approvedAt: isoDate.optional(),
  version: z.number().int().nonnegative().default(0),
});
export type ConsultationInput = z.infer<typeof ConsultationSchema>;

// ══════════════════════════════════════════════
// 7. LabResult
// ══════════════════════════════════════════════
export const LabResultSchema = z.object({
  visitId: objectId,
  test: z.string().min(1),
  value: z.number(),
  unit: z.string().min(1),
  refLow: z.number().optional(),
  refHigh: z.number().optional(),
  flag: z.enum(['normal', 'low', 'high', 'critical']).default('normal'),
  recordedBy: objectId,
  loincCode: z.string().optional(),
});
export type LabResultInput = z.infer<typeof LabResultSchema>;

// ══════════════════════════════════════════════
// 8. Dispense
// ══════════════════════════════════════════════
export const DispenseItemSchema = z.object({
  drugCode: z.string().min(1),
  name: z.string().min(1),
  qty: z.number().int().positive(),
});

export const DispenseSchema = z.object({
  visitId: objectId,
  items: z.array(DispenseItemSchema).min(1),
  dispensedBy: objectId,
  version: z.number().int().nonnegative().default(0),
});
export type DispenseInput = z.infer<typeof DispenseSchema>;

// ══════════════════════════════════════════════
// 9. Bill
// ══════════════════════════════════════════════
export const BillItemSchema = z.object({
  description: z.string().min(1),
  amount: z.number().nonnegative(),
  qty: z.number().int().positive().default(1),
});

export const BillSchema = z.object({
  visitId: objectId,
  items: z.array(BillItemSchema).min(1),
  total: z.number().nonnegative(),
  status: z.enum(BILL_STATUSES).default('PENDING'),
  paymentMethod: z.enum(PAYMENT_METHODS).optional(),
  paidAt: isoDate.optional(),
  version: z.number().int().nonnegative().default(0),
});
export type BillInput = z.infer<typeof BillSchema>;

// ══════════════════════════════════════════════
// 10. Drug
// ══════════════════════════════════════════════
export const DrugBatchSchema = z.object({
  batchNumber: z.string().min(1).max(60),
  expiryDate: isoDate,
  qty: z.number().int().nonnegative(),
  receivedAt: isoDate.optional(),
});
export type DrugBatchInput = z.infer<typeof DrugBatchSchema>;

export const DrugSchema = z.object({
  code: z.string().min(1).max(20),
  name: z.string().min(1).max(200),
  class: z.string().max(100).optional(),
  maxSingleDoseMg: z.number().positive().optional(),
  maxDailyDoseMg: z.number().positive().optional(),
  maxSingleMgPerKg: z.number().positive().optional(),
  maxDailyMgPerKg: z.number().positive().optional(),
  minAgeYears: z.number().int().min(0).max(18).optional(),
  allergyClasses: z.array(z.string()).default([]),
  interactions: z.array(z.string()).default([]), // drugCodes
  stock: z.number().int().nonnegative().default(0),
  batches: z.array(DrugBatchSchema).optional(),
  reorderLevel: z.number().int().nonnegative().default(10),
  unitPrice: z.number().nonnegative().default(0),
  clinicalStatus: z.enum(['demo_unverified', 'verified', 'deprecated']).default('demo_unverified'),
  formularySource: z.string().max(120).optional(),
  reviewedByName: z.string().max(120).optional(),
  reviewedAt: isoDate.optional(),
  reviewNotes: z.string().max(500).optional(),
  hospitalId: objectId,
});
export type DrugInput = z.infer<typeof DrugSchema>;

// ══════════════════════════════════════════════
// 10b. ConsultationTemplate
// ══════════════════════════════════════════════
export const ConsultationTemplateSchema = z.object({
  name: z.string().min(1).max(120),
  category: z.string().max(60).optional(),
  complaint: z.string().max(1000).optional(),
  diagnosis: z.string().max(1000).optional(),
  medications: z.array(MedicationSchema).default([]),
  labOrders: z.array(LabOrderSchema).default([]),
  followUpDays: z.number().int().nonnegative().optional(),
});
export type ConsultationTemplateInput = z.infer<typeof ConsultationTemplateSchema>;

// ══════════════════════════════════════════════
// 11. VoiceEvent
// ══════════════════════════════════════════════
export const FieldConfidenceSchema = z.record(z.string(), z.number().min(0).max(1));

export const VoiceEventSchema = z.object({
  visitId: objectId.optional(),
  desk: z.enum(DESKS),
  transcript: z.string(),
  language: z.enum(LANGUAGES).default('en'),
  extractedJson: z.record(z.string(), z.unknown()).optional(),
  confidenceByField: FieldConfidenceSchema.optional(),
  editedFields: z.array(z.string()).default([]),
  finalJson: z.record(z.string(), z.unknown()).optional(),
  latencyMs: z.number().int().nonnegative().optional(),
  provider: z.string().optional(),
  inputSource: z.enum(VOICE_INPUT_SOURCES).optional(),
  fieldsFilledCount: z.number().int().nonnegative().optional(),
  estimatedTapsSaved: z.number().int().nonnegative().optional(),
  userId: objectId,
  hospitalId: objectId,
});
export type VoiceEventInput = z.infer<typeof VoiceEventSchema>;

// ══════════════════════════════════════════════
// 12. AuditLog
// ══════════════════════════════════════════════
export const AuditLogSchema = z.object({
  actorId: objectId,
  role: z.enum(ROLES),
  action: z.enum(AUDIT_ACTIONS),
  entityType: z.enum(ENTITY_TYPES),
  entityId: objectId.optional(),
  before: z.record(z.string(), z.unknown()).optional(),
  after: z.record(z.string(), z.unknown()).optional(),
  reason: z.string().max(500).optional(), // for overrides
  ip: z.string().optional(),
  hospitalId: objectId,
});
export type AuditLogInput = z.infer<typeof AuditLogSchema>;

// ══════════════════════════════════════════════
// 13. Notification
// ══════════════════════════════════════════════
export const NotificationSchema = z.object({
  targetRole: z.enum(ROLES).optional(),
  targetUserId: objectId.optional(),
  type: z.enum(['info', 'warning', 'critical', 'lab_result', 'stock_alert', 'queue']),
  message: z.string().min(1).max(500),
  entityType: z.enum(ENTITY_TYPES).optional(),
  entityId: objectId.optional(),
  readAt: isoDate.optional(),
  hospitalId: objectId,
});
export type NotificationInput = z.infer<typeof NotificationSchema>;

// ══════════════════════════════════════════════
// Safety Rule Result
// ══════════════════════════════════════════════
export const SafetyFlagSchema = z.object({
  severity: z.enum(SAFETY_SEVERITIES),
  rule: z.string(),
  message: z.string(),
  details: z.record(z.string(), z.unknown()).optional(),
});
export type SafetyFlag = z.infer<typeof SafetyFlagSchema>;

// ══════════════════════════════════════════════
// API Error Shape
// ══════════════════════════════════════════════
export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

// ══════════════════════════════════════════════
// Pagination
// ══════════════════════════════════════════════
export const PaginationQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  sort: z.string().optional(),
  order: z.enum(['asc', 'desc']).default('desc'),
});
export type PaginationQuery = z.infer<typeof PaginationQuerySchema>;


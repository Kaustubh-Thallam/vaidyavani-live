import { z } from 'zod';
import {
  ROLES,
  VISIT_STATES,
  PRIORITIES,
  PRIORITY_LEVELS,
  ANY_PRIORITIES,
  READING_HELP_LEVELS,
  DEFAULT_HOSPITAL_TIMEZONE,
  LANGUAGES,
  DESKS,
  AUDIT_ACTIONS,
  ENTITY_TYPES,
  SAFETY_SEVERITIES,
  PAYMENT_METHODS,
  BILL_STATUSES,
  VOICE_INPUT_SOURCES,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_EVENT_TYPES,
  OUTBOX_STATUSES,
  DOSAGE_FORMS,
  DOSAGE_UNITS,
  STOCK_UNITS,
  FOOD_RELATIONS,
  PILL_SHAPES,
  PILL_COLOURS,
  KIT_LEVELS,
  BAG_SLOTS,
  APPOINTMENT_STATUSES,
  DOCTOR_AVAILABILITY_STATUSES,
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

export const HospitalFeaturesSchema = z.object({
  turnTracker: z.boolean().default(true),
  kitWorkflow: z.boolean().default(true),
  ivrReminders: z.boolean().default(true),
  lobby3d: z.boolean().default(true),
});
export type HospitalFeaturesInput = z.infer<typeof HospitalFeaturesSchema>;

export const HospitalBranchSchema = z.object({
  code: z.string().trim().min(1).max(24).transform((s) => s.toUpperCase()),
  name: z.string().trim().min(1).max(120),
  address: z.string().trim().max(300).optional(),
  phone: z.string().trim().max(20).optional(),
  active: z.boolean().default(true),
});
export type HospitalBranchInput = z.infer<typeof HospitalBranchSchema>;

export const HospitalSchema = z.object({
  name: z.string().min(1).max(200),
  address: z.string().max(500).optional(),
  phone: z.string().max(20).optional(),
  settings: z.object({
    consultationFee: z.number().nonnegative().default(0),
    languagesEnabled: z.array(z.enum(LANGUAGES)).default(['en']),
    currency: z.string().default('INR'),
    timezone: z.string().max(64).default(DEFAULT_HOSPITAL_TIMEZONE),
    tariff: HospitalTariffSchema.optional(),
    displayToken: z.string().max(64).optional(),
    features: HospitalFeaturesSchema.optional(),
    whatsappJourney: z.object({
      everyStage: z.boolean().default(true),
      sendMedicineCards: z.boolean().default(true),
      detailedClinical: z.boolean().default(false),
    }).optional(),
    branches: z.array(HospitalBranchSchema).optional(),
    onboardingCompletedAt: isoDate.optional(),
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
  roomNumber: z.string().max(40).optional(),
  department: z.string().max(80).optional(),
  branchCode: z.string().max(24).optional(),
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

export const CaregiverSchema = z.object({
  name: z.string().max(120).optional(),
  phone: z.string().regex(/^\+?[\d\s-]{7,15}$/).or(z.literal('')).optional(),
  relationship: z.string().max(60).optional(),
});
export type CaregiverInput = z.infer<typeof CaregiverSchema>;

export const GranularConsentsSchema = z.object({
  clinical: ConsentSchema.optional(),
  notifications: z.object({
    granted: z.boolean().default(false),
    givenAt: isoDate.optional(),
    method: z.enum(['verbal', 'written', 'digital']).optional(),
    version: z.string().optional(),
    channel: z.enum(['whatsapp', 'sms', 'voice', 'none']).optional(),
  }).optional(),
  caregiverSharing: z.object({
    granted: z.boolean().default(false),
    givenAt: isoDate.optional(),
    method: z.enum(['verbal', 'written', 'digital']).optional(),
    version: z.string().optional(),
  }).optional(),
  voiceReminders: z.object({
    granted: z.boolean().default(false),
    givenAt: isoDate.optional(),
    method: z.enum(['verbal', 'written', 'digital']).optional(),
    version: z.string().optional(),
  }).optional(),
});
export type GranularConsentsInput = z.infer<typeof GranularConsentsSchema>;

export const PatientAccessibilityFlagsSchema = z.object({
  pregnancy: z.boolean().default(false),
  mobilityOrSensory: z.boolean().default(false),
  visionOrHearing: z.boolean().default(false),
  livesAlone: z.boolean().default(false),
});
export type PatientAccessibilityFlagsInput = z.infer<typeof PatientAccessibilityFlagsSchema>;

export const PatientSchema = z.object({
  token: z.string().optional(), // auto-generated
  uhid: z.string().max(40).optional(),
  name: z.string().min(1).max(200),
  age: z.number().int().min(0).max(150),
  ageMonths: z.number().int().min(0).max(11).optional(),
  birthYear: z.number().int().min(1900).max(2100).optional(),
  sex: z.enum(['male', 'female', 'other']),
  phone: z.string().regex(/^\+?[\d\s-]{7,15}$/).optional(),
  preferredLanguage: z.enum(LANGUAGES).default('en'),
  allergies: z.array(z.string().max(100)).default([]),
  readingHelp: z.enum(READING_HELP_LEVELS).optional(),
  caregiver: CaregiverSchema.optional(),
  consent: ConsentSchema.optional(),
  consents: GranularConsentsSchema.optional(),
  accessibilityFlags: PatientAccessibilityFlagsSchema.optional(),
  abhaId: z.string().max(50).optional(),
  assignedDoctor: objectId.optional(),
  hospitalId: objectId,
});
export type PatientInput = z.infer<typeof PatientSchema>;

export const ExistingPatientVisitSchema = z.object({
  complaint: z.string().max(1000).optional(),
  assignedDoctor: objectId.optional(),
  consent: ConsentSchema.optional(),
  consents: GranularConsentsSchema.optional(),
  allergies: z.array(z.string().max(100)).optional(),
  readingHelp: z.enum(READING_HELP_LEVELS).optional(),
  caregiver: CaregiverSchema.optional(),
  accessibilityFlags: PatientAccessibilityFlagsSchema.optional(),
});
export type ExistingPatientVisitInput = z.infer<typeof ExistingPatientVisitSchema>;

// ══════════════════════════════════════════════
// 4. Visit
// ══════════════════════════════════════════════
export const VisitSchema = z.object({
  patientId: objectId,
  hospitalId: objectId,
  opNumber: z.number().int().positive().optional(),
  shortToken: z.string().max(20).optional(),
  state: z.enum(VISIT_STATES).default('REGISTERED'),
  priority: z.enum(PRIORITIES).default('ROUTINE'),
  priorityLevel: z.enum(PRIORITY_LEVELS).default('P3'),
  complaint: z.string().max(1000).optional(),
  assignedDoctor: objectId.optional(),
  timestamps: z.record(z.enum(VISIT_STATES), isoDate).default({}),
  version: z.number().int().nonnegative().default(0), // optimistic locking
  isDemoSeed: z.boolean().optional(),
});
export type VisitInput = z.infer<typeof VisitSchema>;

export const VisitTransitionSchema = z.object({
  targetState: z.enum(VISIT_STATES),
  version: z.number().int().nonnegative(), // must match current
});
export type VisitTransitionInput = z.infer<typeof VisitTransitionSchema>;

export const VisitPriorityUpdateSchema = z.object({
  priority: z.enum(ANY_PRIORITIES),
  reason: z.string().trim().min(3).max(300),
  version: z.number().int().nonnegative().optional(),
});
export type VisitPriorityUpdateInput = z.infer<typeof VisitPriorityUpdateSchema>;

export const StepOutSchema = z.object({
  minutes: z.coerce.number().int().min(5).max(45).default(20),
});
export type StepOutInput = z.infer<typeof StepOutSchema>;

export const DoctorDelaySchema = z.object({
  delayMinutes: z.coerce.number().int().min(0).max(120),
  reason: z.string().trim().max(300).optional(),
});
export type DoctorDelayInput = z.infer<typeof DoctorDelaySchema>;

export const NotificationOutboxSchema = z.object({
  hospitalId: objectId,
  visitId: objectId.optional(),
  patientId: objectId.optional(),
  idempotencyKey: z.string().min(1).max(160),
  eventType: z.enum(NOTIFICATION_EVENT_TYPES),
  channel: z.enum(NOTIFICATION_CHANNELS),
  recipientPhone: z.string().max(30).optional(),
  language: z.enum(LANGUAGES).default('en'),
  message: z.string().min(1).max(1200),
  templateId: z.string().max(120).optional(),
  status: z.enum(OUTBOX_STATUSES).default('pending'),
});
export type NotificationOutboxInput = z.infer<typeof NotificationOutboxSchema>;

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
  frequency: z.string().min(1), // OD, BD, TDS, QID, HS, SOS, 1-0-1
  days: z.number().int().positive(),
  instructions: z.string().max(500).optional(),
  dosageForm: z.enum(DOSAGE_FORMS).optional(),
  strengthLabel: z.string().max(40).optional(),
  quantityPerDose: z.number().positive().optional(),
  unit: z.enum(DOSAGE_UNITS).optional(),
  foodRelation: z.enum(FOOD_RELATIONS).optional(),
  minimumGapHours: z.number().positive().max(48).optional(),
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

export const DispenseTeachBackSchema = z.object({
  required: z.boolean().default(false),
  status: z.enum(['passed', 'demonstrated', 'skipped', 'not_required']).default('not_required'),
  attempts: z.number().int().nonnegative().default(0),
  spokenTranscript: z.string().max(400).optional(),
  overrideReason: z.string().max(300).optional(),
});
export type DispenseTeachBackInput = z.infer<typeof DispenseTeachBackSchema>;

export const DispenseSchema = z.object({
  visitId: objectId,
  items: z.array(DispenseItemSchema).min(1),
  dispensedBy: objectId,
  version: z.number().int().nonnegative().default(0),
  kitLevel: z.enum(KIT_LEVELS).optional(),
  riskScore: z.number().nonnegative().optional(),
  riskReasons: z.array(z.string()).optional(),
  packConfirmed: z.boolean().optional(),
  packConfirmedSlots: z.array(z.enum(BAG_SLOTS)).optional(),
  teachBack: DispenseTeachBackSchema.optional(),
  unverifiedPrintOverrideReason: z.string().max(300).optional(),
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
export const BatchAppearanceSchema = z.object({
  shape: z.enum(PILL_SHAPES).default('round'),
  colour: z.enum(PILL_COLOURS).default('white'),
});
export type BatchAppearanceInput = z.infer<typeof BatchAppearanceSchema>;

export const DrugBatchSchema = z.object({
  batchNumber: z.string().min(1).max(60),
  expiryDate: isoDate,
  qty: z.number().int().nonnegative(),
  receivedAt: isoDate.optional(),
  appearance: BatchAppearanceSchema.optional(),
});
export type DrugBatchInput = z.infer<typeof DrugBatchSchema>;

export const ReceiveStockBatchSchema = z.object({
  batchNumber: z.string().trim().min(1).max(60),
  expiryDate: isoDate,
  qty: z.coerce.number().int().positive(),
  appearance: BatchAppearanceSchema.default({ shape: 'round', colour: 'white' }),
  unitPrice: z.coerce.number().nonnegative().optional(),
});
export type ReceiveStockBatchInput = z.infer<typeof ReceiveStockBatchSchema>;

export const DrugSchema = z.object({
  code: z.string().min(1).max(20),
  name: z.string().min(1).max(200),
  class: z.string().max(100).optional(),
  dosageForm: z.enum(DOSAGE_FORMS).default('tablet'),
  strengthLabel: z.string().max(40).optional(),
  unit: z.enum(DOSAGE_UNITS).default('tablet'),
  stockUnit: z.enum(STOCK_UNITS).default('tablet'),
  packSize: z.number().positive().default(1),
  highAlert: z.boolean().default(false),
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

export const MedicineHubUnlockSchema = z.object({
  pin: z.string().trim().regex(/^\d{4}$/, 'Enter the 4-digit phone last-4 digits or birth year.'),
});
export type MedicineHubUnlockInput = z.infer<typeof MedicineHubUnlockSchema>;

export const PillFinderQuerySchema = z.object({
  pin: z.string().trim().regex(/^\d{4}$/),
  shape: z.enum(PILL_SHAPES),
  colour: z.enum(PILL_COLOURS),
});
export type PillFinderQueryInput = z.infer<typeof PillFinderQuerySchema>;

export const DoseAckSchema = z.object({
  pin: z.string().trim().regex(/^\d{4}$/),
  slot: z.enum(BAG_SLOTS),
  drugCode: z.string().max(20).optional(),
  actor: z.enum(['patient', 'caregiver']).default('patient'),
});
export type DoseAckInput = z.infer<typeof DoseAckSchema>;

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
  isDemoSeed: z.boolean().optional(),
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

// ══════════════════════════════════════════════
// 14. QR & Voice Appointment Booking, Availability, AI Advisor & Telemetry
// ══════════════════════════════════════════════
export const PublicBookingSchema = z.object({
  hospitalId: objectId,
  branchCode: z.string().trim().max(24).optional(),
  bookingSource: z.enum(['qr', 'voice_agent', 'reception']).default('qr'),
  patientName: z.string().trim().min(1).max(200),
  age: z.coerce.number().int().min(0).max(150),
  ageMonths: z.coerce.number().int().min(0).max(11).optional(),
  sex: z.enum(['male', 'female', 'other']).default('male'),
  phone: z.string().trim().regex(/^\+?[\d\s-]{7,15}$/, 'Valid mobile number required for OTP & WhatsApp updates.'),
  preferredLanguage: z.enum(LANGUAGES).default('en'),
  complaint: z.string().trim().min(2).max(1000),
  readingHelp: z.enum(READING_HELP_LEVELS).default('no'),
  doctorId: objectId.optional(),
  department: z.string().trim().max(80).optional(),
  slotDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  slotWindow: z.string().trim().max(40).default('Next Available'),
  consentMethod: z.enum(['verbal', 'digital', 'written']).default('digital'),
  notifyConsent: z.boolean().default(true),
  birthYear: z.coerce.number().int().min(1900).max(2100).optional(),
});
export type PublicBookingInput = z.infer<typeof PublicBookingSchema>;

export const VerifyBookingOtpSchema = z.object({
  otp: z.string().trim().regex(/^\d{4,6}$/, 'Enter the 4-digit OTP code.'),
});
export type VerifyBookingOtpInput = z.infer<typeof VerifyBookingOtpSchema>;

export const AppointmentCheckInSchema = z.object({
  patientName: z.string().trim().min(1).max(200).optional(),
  age: z.coerce.number().int().min(0).max(150).optional(),
  ageMonths: z.coerce.number().int().min(0).max(11).optional(),
  sex: z.enum(['male', 'female', 'other']).optional(),
  phone: z.string().trim().max(20).optional(),
  preferredLanguage: z.enum(LANGUAGES).optional(),
  complaint: z.string().trim().max(1000).optional(),
  readingHelp: z.enum(READING_HELP_LEVELS).optional(),
  doctorId: objectId.optional(),
  priority: z.enum(ANY_PRIORITIES).optional(),
  otp: z.string().trim().max(10).optional(),
  skipOtpByStaff: z.boolean().default(true),
});
export type AppointmentCheckInInput = z.infer<typeof AppointmentCheckInSchema>;

export const AppointmentRejectSchema = z.object({
  reason: z.string().trim().min(3).max(300),
});
export type AppointmentRejectInput = z.infer<typeof AppointmentRejectSchema>;

export const DoctorAvailabilitySchema = z.object({
  status: z.enum(DOCTOR_AVAILABILITY_STATUSES),
  breakMinutes: z.coerce.number().int().min(0).max(240).optional(),
  reason: z.string().trim().max(300).optional(),
  doctorId: objectId.optional(),
});
export type DoctorAvailabilityInput = z.infer<typeof DoctorAvailabilitySchema>;

export const TriageBroadcastSchema = z.object({
  message: z.string().trim().min(2).max(300),
  doctorId: objectId.optional(),
  notifyTriageNurse: z.boolean().default(true),
});
export type TriageBroadcastInput = z.infer<typeof TriageBroadcastSchema>;

export const BatchReassignSchema = z.object({
  fromDoctorId: objectId.optional(),
  toDoctorId: objectId,
  reason: z.string().trim().max(300).optional(),
});
export type BatchReassignInput = z.infer<typeof BatchReassignSchema>;

export const AiClinicalSuggestRequestSchema = z.object({
  visitId: objectId,
  complaint: z.string().trim().max(2000).optional(),
  model: z.string().trim().max(120).optional(),
  preferOllama: z.boolean().optional(),
});
export type AiClinicalSuggestRequestInput = z.infer<typeof AiClinicalSuggestRequestSchema>;

export const AiClinicalSuggestResponseSchema = z.object({
  differentialHints: z.array(z.object({
    diagnosis: z.string(),
    confidence: z.number().min(0).max(1),
    rationale: z.string(),
  })).default([]),
  suggestedLabOrders: z.array(z.string()).default([]),
  suggestedMedications: z.array(z.object({
    drugCode: z.string(),
    name: z.string(),
    doseMg: z.number().positive(),
    frequency: z.string(),
    days: z.number().int().positive(),
    instructions: z.string().optional(),
    dosageForm: z.enum(DOSAGE_FORMS).optional(),
    quantityPerDose: z.number().positive().optional(),
    unit: z.enum(DOSAGE_UNITS).optional(),
    foodRelation: z.enum(FOOD_RELATIONS).optional(),
  })).default([]),
  clinicalAdvice: z.array(z.string()).default([]),
  provider: z.enum(['rule', 'ollama', 'gemini', 'openai']),
  model: z.string().optional(),
  disclaimer: z.string(),
});
export type AiClinicalSuggestResponse = z.infer<typeof AiClinicalSuggestResponseSchema>;

export const RumTelemetrySchema = z.object({
  route: z.string().trim().min(1).max(120),
  lcpMs: z.number().nonnegative().max(120000).optional(),
  inpMs: z.number().nonnegative().max(60000).optional(),
  cls: z.number().nonnegative().max(20).optional(),
  ttfbMs: z.number().nonnegative().max(60000).optional(),
  effectiveType: z.string().max(30).optional(),
});
export type RumTelemetryInput = z.infer<typeof RumTelemetrySchema>;


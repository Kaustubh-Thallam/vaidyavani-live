import type {
  Role,
  VisitState,
  Language,
  Priority,
  PriorityLevel,
  AnyPriority,
  ReadingHelpLevel,
  Desk,
  AuditAction,
  FormularyStatus,
  EntityType,
  SafetySeverity,
  PaymentMethod,
  BillStatus,
  VoiceInputSource,
  NotificationChannel,
  NotificationEventType,
  OutboxStatus,
  DosageForm,
  DosageUnit,
  StockUnit,
  FoodRelation,
  PillShape,
  PillColour,
  KitLevel,
  BagSlot,
  AppointmentStatus,
  DoctorAvailabilityStatus,
  DepartmentName,
} from '../constants/index.js';

export type {
  Role,
  VisitState,
  Language,
  Priority,
  PriorityLevel,
  AnyPriority,
  ReadingHelpLevel,
  Desk,
  AuditAction,
  FormularyStatus,
  EntityType,
  SafetySeverity,
  PaymentMethod,
  BillStatus,
  VoiceInputSource,
  NotificationChannel,
  NotificationEventType,
  OutboxStatus,
  DosageForm,
  DosageUnit,
  StockUnit,
  FoodRelation,
  PillShape,
  PillColour,
  KitLevel,
  BagSlot,
  AppointmentStatus,
  DoctorAvailabilityStatus,
  DepartmentName,
};

export type {
  HospitalInput,
  HospitalTariffInput,
  HospitalFeaturesInput,
  HospitalBranchInput,
  UserInput,
  LoginInput,
  PatientInput,
  CaregiverInput,
  GranularConsentsInput,
  PatientAccessibilityFlagsInput,
  ExistingPatientVisitInput,
  VisitInput,
  VisitTransitionInput,
  VisitPriorityUpdateInput,
  StepOutInput,
  DoctorDelayInput,
  NotificationOutboxInput,
  VitalsInput,
  ConsultationInput,
  ConsultationTemplateInput,
  MedicationInput,
  LabResultInput,
  DispenseInput,
  DispenseTeachBackInput,
  BillInput,
  DrugInput,
  DrugBatchInput,
  BatchAppearanceInput,
  ReceiveStockBatchInput,
  MedicineHubUnlockInput,
  PillFinderQueryInput,
  DoseAckInput,
  VoiceEventInput,
  AuditLogInput,
  NotificationInput,
  SafetyFlag,
  ApiError,
  PaginationQuery,
  PublicBookingInput,
  VerifyBookingOtpInput,
  AppointmentCheckInInput,
  AppointmentRejectInput,
  DoctorAvailabilityInput,
  TriageBroadcastInput,
  BatchReassignInput,
  AiClinicalSuggestRequestInput,
  AiClinicalSuggestResponse,
  RumTelemetryInput,
} from '../schemas/index.js';

// ── FHIR R4 lightweight types ──
export interface FhirResource {
  resourceType: string;
  id?: string;
  meta?: { lastUpdated?: string };
  [key: string]: unknown;
}

export interface FhirBundle {
  resourceType: 'Bundle';
  type: 'collection';
  timestamp: string;
  entry: Array<{ resource: FhirResource }>;
}

// ── Socket.IO event payloads ──
export interface QueueUpdatePayload {
  visitId: string;
  patientId: string;
  patientName: string;
  fromState: VisitState;
  toState: VisitState;
  priority: Priority;
  priorityLevel?: PriorityLevel;
  opNumber?: number;
  shortToken?: string;
  roomNumber?: string;
  hospitalId: string;
  timestamp: string;
}

// Sanitized non-PII payload broadcast to public Lobby TV rooms (never includes patientName)
export interface DisplayQueueEvent {
  visitId: string;
  dailyToken?: string;
  shortToken?: string;
  opNumber?: number;
  initial: string;
  fromState: VisitState;
  toState: VisitState;
  priority: Priority;
  priorityLevel?: PriorityLevel;
  roomNumber?: string;
  hospitalId: string;
  timestamp: string;
}

export interface NotificationPayload {
  id: string;
  type: string;
  message: string;
  targetRole?: Role;
  targetUserId?: string;
  entityType?: string;
  entityId?: string;
  timestamp: string;
}

// ── Auth response shapes ──
export interface HospitalFeatureFlags {
  turnTracker: boolean;
  kitWorkflow: boolean;
  ivrReminders: boolean;
  lobby3d: boolean;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  hospitalId: string;
  roomNumber?: string;
  department?: string;
  branchCode?: string;
  hospitalFeatures?: HospitalFeatureFlags;
}

export interface AuthResponse {
  user: AuthUser;
}

// ── Generic list response ──
export interface PaginatedResponse<T> {
  data: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

// ── Audit Hash Chain Verification ──
export interface AuditVerifyResult {
  intact: boolean;
  verifiedCount: number;
  brokenAtSeq?: number;
  latestHash?: string;
}

// ── Authoritative Billing Preview ──
export interface BillPreviewItem {
  description: string;
  amount: number;
  qty: number;
  category?: 'consultation' | 'triage' | 'lab' | 'pharmacy' | 'tax' | 'discount';
}

export interface BillPreviewResponse {
  visitId: string;
  items: BillPreviewItem[];
  subtotal: number;
  taxAmount: number;
  taxRatePercent: number;
  total: number;
  followUpWaived: boolean;
  daysSinceLastVisit?: number;
  tariff: {
    consultationFee: number;
    triageFee: number;
    defaultLabFee: number;
    followUpFreeDays: number;
    taxRatePercent: number;
  };
}

// ── Waiting Room TV Display (Non-PII) ──
export interface DisplayQueueItem {
  visitId: string;
  dailyToken: string;
  opNumber?: number;
  shortToken?: string;
  trackerCode?: string;
  initial: string;
  state: VisitState;
  priority: Priority;
  priorityLevel?: PriorityLevel;
  assignedDoctorName?: string;
  roomNumber?: string;
  p50Minutes?: number;
  p80Minutes?: number;
  runningLateMinutes?: number;
  steppedOutActive?: boolean;
  updatedAt: string;
}

export interface DisplayQueueResponse {
  hospitalName: string;
  nowServing: DisplayQueueItem[];
  waiting: DisplayQueueItem[];
  emergencyActive?: boolean;
  emergencyBanner?: string;
  runningLateBanners?: Array<{ doctorName: string; roomNumber?: string; delayMinutes: number; reason?: string }>;
  trackerBaseUrl?: string;
  updatedAt: string;
}

// ── Public Mobile Turn Tracker Response (Non-PII, zero clinical details) ──
export interface PublicTrackerResponse {
  trackerCode: string;
  hospitalName: string;
  hospitalPhone?: string;
  opNumber?: number;
  shortToken: string;
  dailyToken: string;
  initials: string;
  state: VisitState;
  priorityLevel: PriorityLevel;
  assignedDoctorName?: string | null;
  roomNumber?: string | null;
  department?: string | null;
  positionAhead: number;
  p50Minutes: number;
  p80Minutes: number;
  windowStartIso: string;
  windowEndIso: string;
  confidence: 'low' | 'medium' | 'high';
  confidenceReason: string;
  runningLateMinutes: number;
  steppedOut: {
    active: boolean;
    untilAt?: string;
    deferralsUsed: number;
    maxDeferrals: number;
  };
  lastDelayReason?: string;
  lastNotice?: {
    eventType: NotificationEventType;
    message: string;
    channel: NotificationChannel;
    sentAt: string;
  };
  careCardUrl?: string;
  feeEstimate?: {
    consultationFee: number;
    triageFee: number;
    estimatedTotal: number;
    followUpWaived: boolean;
  };
  journeySteps: Array<{
    key: string;
    label: string;
    status: 'done' | 'current' | 'upcoming';
  }>;
  updatedAt: string;
}

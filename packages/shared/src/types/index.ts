import type { Role, VisitState, Language, Priority, Desk, AuditAction, FormularyStatus, EntityType, SafetySeverity, PaymentMethod, BillStatus, VoiceInputSource } from '../constants/index.js';

export type { Role, VisitState, Language, Priority, Desk, AuditAction, FormularyStatus, EntityType, SafetySeverity, PaymentMethod, BillStatus, VoiceInputSource };

export type {
  HospitalInput,
  HospitalTariffInput,
  UserInput,
  LoginInput,
  PatientInput,
  ExistingPatientVisitInput,
  VisitInput,
  VisitTransitionInput,
  VitalsInput,
  ConsultationInput,
  ConsultationTemplateInput,
  MedicationInput,
  LabResultInput,
  DispenseInput,
  BillInput,
  DrugInput,
  DrugBatchInput,
  VoiceEventInput,
  AuditLogInput,
  NotificationInput,
  SafetyFlag,
  ApiError,
  PaginationQuery,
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
export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  hospitalId: string;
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
  initial: string;
  state: VisitState;
  priority: Priority;
  assignedDoctorName?: string;
  updatedAt: string;
}

export interface DisplayQueueResponse {
  hospitalName: string;
  nowServing: DisplayQueueItem[];
  waiting: DisplayQueueItem[];
  updatedAt: string;
}

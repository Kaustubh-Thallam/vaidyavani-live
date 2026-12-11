import mongoose, { Schema, Document, Types } from 'mongoose';
import type { VisitState, Priority, PriorityLevel } from '@vaidyavani/shared';

export interface IVisit extends Document {
  _id: Types.ObjectId;
  patientId: Types.ObjectId;
  hospitalId: Types.ObjectId;
  dailyToken?: string;
  opNumber?: number;
  shortToken?: string;
  trackerCode?: string;
  medicineCode?: string;
  medicineCodeFailedAttempts?: number;
  medicineCodeLockedUntil?: Date;
  state: VisitState;
  priority: Priority;
  priorityLevel: PriorityLevel;
  prioritySuggestedLevel?: PriorityLevel;
  priorityConfirmedBy?: Types.ObjectId;
  priorityConfirmReason?: string;
  priorityConfirmedAt?: Date;
  bumpCount?: number;
  lastPriorityBumpReason?: string;
  steppedOut?: {
    active: boolean;
    untilAt?: Date;
    steppedOutAt?: Date;
    deferralsUsed: number;
  };
  noShowAt?: Date;
  calledAt?: Date;
  lastDelayReason?: string;
  etaCache?: {
    p50Minutes: number;
    p80Minutes: number;
    confidence: 'low' | 'medium' | 'high';
    confidenceReason?: string;
    positionAhead: number;
    windowStartIso: string;
    windowEndIso: string;
    computedAt: Date;
    reason?: string;
  };
  complaint?: string;
  assignedDoctor?: Types.ObjectId;
  branchCode?: string;
  timestamps: Record<string, Date>;
  version: number;
  isDemoSeed?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const visitSchema = new Schema<IVisit>(
  {
    patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
    hospitalId: { type: Schema.Types.ObjectId, ref: 'Hospital', required: true, index: true },
    dailyToken: { type: String, maxlength: 40 },
    opNumber: { type: Number, min: 1 },
    shortToken: { type: String, maxlength: 20 },
    trackerCode: { type: String, maxlength: 16 },
    medicineCode: { type: String, maxlength: 16 },
    medicineCodeFailedAttempts: { type: Number, default: 0, min: 0 },
    medicineCodeLockedUntil: { type: Date },
    state: {
      type: String,
      required: true,
      default: 'REGISTERED',
      enum: [
        'REGISTERED', 'TRIAGED', 'WITH_DOCTOR', 'LAB_PENDING',
        'DOCTOR_REVIEW', 'PHARMACY', 'BILLING', 'COMPLETED', 'NO_SHOW', 'ABANDONED',
      ],
      index: true,
    },
    priority: {
      type: String,
      default: 'ROUTINE',
      enum: ['ROUTINE', 'URGENT', 'CRITICAL'],
    },
    priorityLevel: {
      type: String,
      default: 'P3',
      enum: ['P1', 'P2', 'P3', 'P4', 'P5'],
    },
    prioritySuggestedLevel: {
      type: String,
      enum: ['P1', 'P2', 'P3', 'P4', 'P5'],
    },
    priorityConfirmedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    priorityConfirmReason: { type: String, maxlength: 300 },
    priorityConfirmedAt: { type: Date },
    bumpCount: { type: Number, default: 0, min: 0 },
    lastPriorityBumpReason: { type: String, maxlength: 300 },
    steppedOut: {
      active: { type: Boolean, default: false },
      untilAt: { type: Date },
      steppedOutAt: { type: Date },
      deferralsUsed: { type: Number, default: 0, min: 0 },
    },
    noShowAt: { type: Date },
    calledAt: { type: Date },
    lastDelayReason: { type: String, maxlength: 300 },
    etaCache: { type: Schema.Types.Mixed },
    complaint: { type: String, maxlength: 1000 },
    assignedDoctor: { type: Schema.Types.ObjectId, ref: 'User' },
    branchCode: { type: String, maxlength: 24, default: 'MAIN', index: true },
    timestamps: { type: Schema.Types.Mixed, default: {} },
    version: { type: Number, default: 0 },
    isDemoSeed: { type: Boolean, default: false },
  },
  { timestamps: true },
);

visitSchema.index({ hospitalId: 1, state: 1, priority: -1, createdAt: 1 });
visitSchema.index({ hospitalId: 1, state: 1, createdAt: -1 });
visitSchema.index({ hospitalId: 1, dailyToken: 1 });
visitSchema.index({ hospitalId: 1, assignedDoctor: 1, state: 1, priorityLevel: 1, createdAt: 1 });
visitSchema.index({ trackerCode: 1 }, { sparse: true });
visitSchema.index({ medicineCode: 1 }, { sparse: true });

export const Visit = mongoose.model<IVisit>('Visit', visitSchema);


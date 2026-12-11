import mongoose, { Schema, Document, Types } from 'mongoose';
import type { EtaConfidence } from '@vaidyavani/shared';

export type EtaSnapshotTrigger =
  | 'REGISTERED'
  | 'TRANSITION'
  | 'PRIORITY_CHANGE'
  | 'DELAY'
  | 'STEP_OUT'
  | 'REJOIN'
  | 'CHAOS_DAY';

export interface IEtaSnapshot extends Document {
  _id: Types.ObjectId;
  hospitalId: Types.ObjectId;
  visitId: Types.ObjectId;
  assignedDoctor?: Types.ObjectId;
  p50Minutes: number;
  p80Minutes: number;
  confidence: EtaConfidence;
  positionAhead: number;
  trigger: EtaSnapshotTrigger;
  reason?: string;
  actualCalledAt?: Date;
  actualWaitMinutes?: number;
  errorMinutes?: number;
  withinP80?: boolean;
  isDemoSeed?: boolean;
  createdAt: Date;
}

const etaSnapshotSchema = new Schema<IEtaSnapshot>(
  {
    hospitalId: { type: Schema.Types.ObjectId, ref: 'Hospital', required: true, index: true },
    visitId: { type: Schema.Types.ObjectId, ref: 'Visit', required: true, index: true },
    assignedDoctor: { type: Schema.Types.ObjectId, ref: 'User' },
    p50Minutes: { type: Number, required: true, min: 0 },
    p80Minutes: { type: Number, required: true, min: 0 },
    confidence: { type: String, required: true, enum: ['low', 'medium', 'high'] },
    positionAhead: { type: Number, required: true, min: 0 },
    trigger: {
      type: String,
      required: true,
      enum: ['REGISTERED', 'TRANSITION', 'PRIORITY_CHANGE', 'DELAY', 'STEP_OUT', 'REJOIN', 'CHAOS_DAY'],
    },
    reason: { type: String, maxlength: 300 },
    actualCalledAt: { type: Date },
    actualWaitMinutes: { type: Number },
    errorMinutes: { type: Number },
    withinP80: { type: Boolean },
    isDemoSeed: { type: Boolean, default: false },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

etaSnapshotSchema.index({ hospitalId: 1, visitId: 1, createdAt: -1 });
etaSnapshotSchema.index({ hospitalId: 1, actualCalledAt: 1 });

export const EtaSnapshot = mongoose.model<IEtaSnapshot>('EtaSnapshot', etaSnapshotSchema);

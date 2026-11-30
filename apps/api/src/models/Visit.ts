import mongoose, { Schema, Document, Types } from 'mongoose';
import type { VisitState, Priority } from '@vaidyavani/shared';

export interface IVisit extends Document {
  _id: Types.ObjectId;
  patientId: Types.ObjectId;
  hospitalId: Types.ObjectId;
  dailyToken?: string;
  state: VisitState;
  priority: Priority;
  complaint?: string;
  assignedDoctor?: Types.ObjectId;
  timestamps: Record<string, Date>;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

const visitSchema = new Schema<IVisit>(
  {
    patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
    hospitalId: { type: Schema.Types.ObjectId, ref: 'Hospital', required: true, index: true },
    dailyToken: { type: String, maxlength: 40 },
    state: {
      type: String,
      required: true,
      default: 'REGISTERED',
      enum: [
        'REGISTERED', 'TRIAGED', 'WITH_DOCTOR', 'LAB_PENDING',
        'DOCTOR_REVIEW', 'PHARMACY', 'BILLING', 'COMPLETED', 'ABANDONED',
      ],
      index: true,
    },
    priority: {
      type: String,
      default: 'ROUTINE',
      enum: ['ROUTINE', 'URGENT', 'CRITICAL'],
    },
    complaint: { type: String, maxlength: 1000 },
    assignedDoctor: { type: Schema.Types.ObjectId, ref: 'User' },
    timestamps: { type: Schema.Types.Mixed, default: {} },
    version: { type: Number, default: 0 },
  },
  { timestamps: true },
);

visitSchema.index({ hospitalId: 1, state: 1, priority: -1, createdAt: 1 });

export const Visit = mongoose.model<IVisit>('Visit', visitSchema);


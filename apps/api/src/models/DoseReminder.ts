import mongoose, { Schema, Document, Types } from 'mongoose';
import { BAG_SLOTS, KIT_LEVELS, LANGUAGES, type BagSlot, type KitLevel, type Language } from '@vaidyavani/shared';

export type DoseReminderStatus = 'pending' | 'sent' | 'acknowledged' | 'escalated' | 'stopped' | 'skipped';

export interface IDoseReminder extends Document {
  _id: Types.ObjectId;
  hospitalId: Types.ObjectId;
  visitId: Types.ObjectId;
  patientId: Types.ObjectId;
  idempotencyKey: string;
  kitLevel: KitLevel;
  slot: BagSlot;
  drugNames: string[];
  language: Language;
  recipientPhone?: string;
  caregiverPhone?: string;
  scheduledAt: Date;
  courseEndsAt: Date;
  status: DoseReminderStatus;
  sentAt?: Date;
  ackedAt?: Date;
  ackedBy?: 'patient' | 'caregiver';
  escalatedAt?: Date;
  isDemoSeed?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const doseReminderSchema = new Schema<IDoseReminder>(
  {
    hospitalId: { type: Schema.Types.ObjectId, ref: 'Hospital', required: true, index: true },
    visitId: { type: Schema.Types.ObjectId, ref: 'Visit', required: true, index: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
    idempotencyKey: { type: String, required: true, maxlength: 160 },
    kitLevel: { type: String, required: true, enum: KIT_LEVELS },
    slot: { type: String, required: true, enum: BAG_SLOTS },
    drugNames: { type: [String], default: [] },
    language: { type: String, default: 'en', enum: LANGUAGES },
    recipientPhone: { type: String, maxlength: 30 },
    caregiverPhone: { type: String, maxlength: 30 },
    scheduledAt: { type: Date, required: true, index: true },
    courseEndsAt: { type: Date, required: true },
    status: {
      type: String,
      default: 'pending',
      enum: ['pending', 'sent', 'acknowledged', 'escalated', 'stopped', 'skipped'],
      index: true,
    },
    sentAt: { type: Date },
    ackedAt: { type: Date },
    ackedBy: { type: String, enum: ['patient', 'caregiver'] },
    escalatedAt: { type: Date },
    isDemoSeed: { type: Boolean, default: false },
  },
  { timestamps: true },
);

doseReminderSchema.index({ idempotencyKey: 1 }, { unique: true });
doseReminderSchema.index({ hospitalId: 1, status: 1, scheduledAt: 1 });

export const DoseReminder = mongoose.model<IDoseReminder>('DoseReminder', doseReminderSchema);

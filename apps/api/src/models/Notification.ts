import mongoose, { Schema, Document, Types } from 'mongoose';
import type { Role, EntityType } from '@vaidyavani/shared';

export interface INotification extends Document {
  _id: Types.ObjectId;
  targetRole?: Role;
  targetUserId?: Types.ObjectId;
  type: 'info' | 'warning' | 'critical' | 'lab_result' | 'stock_alert' | 'queue';
  message: string;
  entityType?: EntityType;
  entityId?: Types.ObjectId;
  readAt?: Date;
  hospitalId: Types.ObjectId;
  createdAt: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    targetRole: {
      type: String,
      enum: ['admin', 'receptionist', 'nurse', 'doctor', 'lab_technician', 'pharmacist', 'billing', 'attendant'],
    },
    targetUserId: { type: Schema.Types.ObjectId, ref: 'User' },
    type: {
      type: String,
      required: true,
      enum: ['info', 'warning', 'critical', 'lab_result', 'stock_alert', 'queue'],
    },
    message: { type: String, required: true, maxlength: 500 },
    entityType: {
      type: String,
      enum: ['Hospital', 'User', 'Patient', 'Visit', 'Vitals', 'Consultation', 'LabResult', 'Dispense', 'Bill', 'Drug', 'VoiceEvent', 'AuditLog', 'Notification', 'NotificationOutbox', 'EtaSnapshot', 'DoseReminder', 'Appointment'],
    },
    entityId: { type: Schema.Types.ObjectId },
    readAt: { type: Date },
    hospitalId: { type: Schema.Types.ObjectId, ref: 'Hospital', required: true, index: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

notificationSchema.index({ hospitalId: 1, targetRole: 1, readAt: 1 });
notificationSchema.index({ hospitalId: 1, targetUserId: 1, readAt: 1 });

export const Notification = mongoose.model<INotification>('Notification', notificationSchema);


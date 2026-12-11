import mongoose, { Schema, Document, Types } from 'mongoose';
import type { Role, AuditAction, EntityType } from '@vaidyavani/shared';

export interface IAuditLog extends Document {
  _id: Types.ObjectId;
  actorId: Types.ObjectId;
  role: Role;
  action: AuditAction;
  entityType: EntityType;
  entityId?: Types.ObjectId;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  reason?: string;
  ip?: string;
  hospitalId: Types.ObjectId;
  seq?: number;
  prevHash?: string;
  entryHash?: string;
  createdAt: Date;
}

const auditLogSchema = new Schema<IAuditLog>(
  {
    actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    role: {
      type: String,
      required: true,
      enum: ['admin', 'receptionist', 'nurse', 'doctor', 'lab_technician', 'pharmacist', 'billing', 'attendant'],
    },
    action: {
      type: String,
      required: true,
      enum: ['CREATE', 'UPDATE', 'DELETE', 'TRANSITION', 'APPROVE', 'OVERRIDE', 'VERIFY', 'LOGIN', 'LOGOUT', 'EXPORT', 'DISPENSE'],
    },
    entityType: {
      type: String,
      required: true,
      enum: ['Hospital', 'User', 'Patient', 'Visit', 'Vitals', 'Consultation', 'ConsultationTemplate', 'LabResult', 'Dispense', 'Bill', 'Drug', 'VoiceEvent', 'AuditLog', 'Notification', 'NotificationOutbox', 'EtaSnapshot', 'DoseReminder', 'Appointment'],
    },
    entityId: { type: Schema.Types.ObjectId },
    before: { type: Schema.Types.Mixed },
    after: { type: Schema.Types.Mixed },
    reason: { type: String, maxlength: 500 },
    ip: { type: String },
    hospitalId: { type: Schema.Types.ObjectId, ref: 'Hospital', required: true, index: true },
    seq: { type: Number },
    prevHash: { type: String },
    entryHash: { type: String },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// Block update and delete operations at the schema level
// This is application-level append-only (documented limitation)
auditLogSchema.pre('updateOne', function () {
  throw new Error('AuditLog is append-only. Updates are not allowed.');
});
auditLogSchema.pre('findOneAndUpdate', function () {
  throw new Error('AuditLog is append-only. Updates are not allowed.');
});
auditLogSchema.pre('deleteOne', function () {
  throw new Error('AuditLog is append-only. Deletes are not allowed.');
});
auditLogSchema.pre('findOneAndDelete', function () {
  throw new Error('AuditLog is append-only. Deletes are not allowed.');
});

auditLogSchema.index({ hospitalId: 1, createdAt: -1 });
auditLogSchema.index({ hospitalId: 1, seq: 1 });
auditLogSchema.index({ hospitalId: 1, entityType: 1, entityId: 1 });
auditLogSchema.index({ hospitalId: 1, actorId: 1 });

export const AuditLog = mongoose.model<IAuditLog>('AuditLog', auditLogSchema);


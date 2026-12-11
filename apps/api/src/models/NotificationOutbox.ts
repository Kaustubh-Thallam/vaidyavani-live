import mongoose, { Schema, Document, Types } from 'mongoose';
import {
  NOTIFICATION_EVENT_TYPES,
  type Language,
  type NotificationChannel,
  type NotificationEventType,
  type OutboxStatus,
} from '@vaidyavani/shared';

export interface INotificationOutbox extends Document {
  _id: Types.ObjectId;
  hospitalId: Types.ObjectId;
  visitId?: Types.ObjectId;
  patientId?: Types.ObjectId;
  idempotencyKey: string;
  eventType: NotificationEventType;
  channel: NotificationChannel;
  fallbackChannels: NotificationChannel[];
  recipientPhone?: string;
  recipientLabel?: string;
  language: Language;
  message: string;
  templateId?: string;
  vendorPayload?: Record<string, unknown>;
  status: OutboxStatus;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: Date;
  lastError?: string;
  provider?: string;
  badge?: string;
  externalMessageId?: string;
  sentAt?: Date;
  dryRun?: boolean;
  isDemoSeed?: boolean;
  metadata?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const notificationOutboxSchema = new Schema<INotificationOutbox>(
  {
    hospitalId: { type: Schema.Types.ObjectId, ref: 'Hospital', required: true, index: true },
    visitId: { type: Schema.Types.ObjectId, ref: 'Visit', index: true },
    patientId: { type: Schema.Types.ObjectId, ref: 'Patient' },
    idempotencyKey: { type: String, required: true, maxlength: 160 },
    eventType: {
      type: String,
      required: true,
      enum: [...NOTIFICATION_EVENT_TYPES],
    },
    channel: {
      type: String,
      required: true,
      enum: ['whatsapp', 'sms', 'voice', 'tv'],
    },
    fallbackChannels: {
      type: [String],
      default: ['sms', 'voice'],
      enum: ['whatsapp', 'sms', 'voice', 'tv'],
    },
    recipientPhone: { type: String, maxlength: 30 },
    recipientLabel: { type: String, maxlength: 120 },
    language: { type: String, default: 'en', enum: ['en', 'hi', 'te'] },
    message: { type: String, required: true, maxlength: 1200 },
    templateId: { type: String, maxlength: 120 },
    vendorPayload: { type: Schema.Types.Mixed },
    status: {
      type: String,
      required: true,
      default: 'pending',
      enum: ['pending', 'processing', 'sent', 'delivered', 'failed', 'skipped', 'stopped'],
      index: true,
    },
    attempts: { type: Number, default: 0, min: 0 },
    maxAttempts: { type: Number, default: 3, min: 1 },
    nextAttemptAt: { type: Date, default: () => new Date() },
    lastError: { type: String, maxlength: 500 },
    provider: { type: String, maxlength: 60 },
    badge: { type: String, maxlength: 60 },
    externalMessageId: { type: String, maxlength: 120 },
    sentAt: { type: Date },
    dryRun: { type: Boolean, default: false },
    isDemoSeed: { type: Boolean, default: false },
    metadata: { type: Schema.Types.Mixed },
  },
  { timestamps: true },
);

notificationOutboxSchema.index({ idempotencyKey: 1 }, { unique: true });
notificationOutboxSchema.index({ status: 1, nextAttemptAt: 1 });
notificationOutboxSchema.index({ hospitalId: 1, createdAt: -1 });
notificationOutboxSchema.index({ visitId: 1, hospitalId: 1, status: 1, createdAt: -1 });
notificationOutboxSchema.index({ hospitalId: 1, eventType: 1, createdAt: -1 });

export const NotificationOutbox = mongoose.model<INotificationOutbox>(
  'NotificationOutbox',
  notificationOutboxSchema,
);

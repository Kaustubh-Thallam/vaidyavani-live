import mongoose, { Schema, Document, Types } from 'mongoose';
import type { Desk, Language, VoiceInputSource } from '@vaidyavani/shared';

export interface IVoiceEvent extends Document {
  _id: Types.ObjectId;
  visitId?: Types.ObjectId;
  desk: Desk;
  transcript: string;
  language: Language;
  extractedJson?: Record<string, unknown>;
  confidenceByField?: Record<string, number>;
  editedFields: string[];
  finalJson?: Record<string, unknown>;
  latencyMs?: number;
  provider?: string;
  inputSource?: VoiceInputSource;
  fieldsFilledCount?: number;
  estimatedTapsSaved?: number;
  isDemoSeed?: boolean;
  userId: Types.ObjectId;
  hospitalId: Types.ObjectId;
  createdAt: Date;
}

const voiceEventSchema = new Schema<IVoiceEvent>(
  {
    visitId: { type: Schema.Types.ObjectId, ref: 'Visit', index: true },
    desk: { type: String, required: true, enum: ['reception', 'triage', 'doctor', 'lab', 'pharmacy', 'billing'] },
    transcript: { type: String, required: true },
    language: { type: String, default: 'en', enum: ['en', 'hi', 'te'] },
    extractedJson: { type: Schema.Types.Mixed },
    confidenceByField: { type: Schema.Types.Mixed },
    editedFields: { type: [String], default: [] },
    finalJson: { type: Schema.Types.Mixed },
    latencyMs: { type: Number },
    provider: { type: String },
    inputSource: { type: String, enum: ['wispr_flow', 'browser_stt', 'server_stt', 'typed_transcript'] },
    fieldsFilledCount: { type: Number, min: 0 },
    estimatedTapsSaved: { type: Number, min: 0 },
    isDemoSeed: { type: Boolean, default: false },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    hospitalId: { type: Schema.Types.ObjectId, ref: 'Hospital', required: true, index: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

export const VoiceEvent = mongoose.model<IVoiceEvent>('VoiceEvent', voiceEventSchema);


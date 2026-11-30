import mongoose, { Schema, Document, Types } from 'mongoose';
import type { IMedication, ILabOrder } from './Consultation.js';

export interface IConsultationTemplate extends Document {
  _id: Types.ObjectId;
  hospitalId: Types.ObjectId;
  name: string;
  category?: string;
  complaint?: string;
  diagnosis?: string;
  medications: IMedication[];
  labOrders: ILabOrder[];
  followUpDays?: number;
  createdBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const templateMedSubSchema = new Schema(
  {
    drugCode: { type: String, required: true },
    name: { type: String, required: true },
    doseMg: { type: Number, required: true },
    frequency: { type: String, required: true },
    days: { type: Number, required: true },
    instructions: { type: String },
  },
  { _id: false },
);

const templateLabSubSchema = new Schema(
  {
    test: { type: String, required: true },
    loincCode: { type: String },
    instructions: { type: String },
  },
  { _id: false },
);

const consultationTemplateSchema = new Schema<IConsultationTemplate>(
  {
    hospitalId: { type: Schema.Types.ObjectId, ref: 'Hospital', required: true, index: true },
    name: { type: String, required: true, maxlength: 120 },
    category: { type: String, maxlength: 60 },
    complaint: { type: String, maxlength: 1000 },
    diagnosis: { type: String, maxlength: 1000 },
    medications: { type: [templateMedSubSchema], default: [] },
    labOrders: { type: [templateLabSubSchema], default: [] },
    followUpDays: { type: Number, min: 0 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

consultationTemplateSchema.index({ hospitalId: 1, name: 1 });

export const ConsultationTemplate = mongoose.model<IConsultationTemplate>(
  'ConsultationTemplate',
  consultationTemplateSchema,
);

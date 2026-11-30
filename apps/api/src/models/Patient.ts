import mongoose, { Schema, Document, Types } from 'mongoose';
import type { Language } from '@vaidyavani/shared';

export interface IPatient extends Document {
  _id: Types.ObjectId;
  token: string;
  uhid?: string;
  name: string;
  age: number;
  sex: 'male' | 'female' | 'other';
  phone?: string;
  preferredLanguage: Language;
  allergies: string[];
  consent?: {
    givenAt: Date;
    method: 'verbal' | 'written' | 'digital';
    version: string;
  };
  abhaId?: string;
  hospitalId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const patientSchema = new Schema<IPatient>(
  {
    token: { type: String, required: true },
    uhid: { type: String, maxlength: 40 },
    name: { type: String, required: true, maxlength: 200 },
    age: { type: Number, required: true, min: 0, max: 150 },
    sex: { type: String, required: true, enum: ['male', 'female', 'other'] },
    phone: { type: String },
    preferredLanguage: { type: String, default: 'en', enum: ['en', 'hi', 'te'] },
    allergies: { type: [String], default: [] },
    consent: {
      givenAt: { type: Date },
      method: { type: String, enum: ['verbal', 'written', 'digital'] },
      version: { type: String },
    },
    abhaId: { type: String },
    hospitalId: { type: Schema.Types.ObjectId, ref: 'Hospital', required: true, index: true },
  },
  { timestamps: true },
);

patientSchema.index({ hospitalId: 1, token: 1 }, { unique: true });
patientSchema.index({ hospitalId: 1, uhid: 1 }, { sparse: true });
patientSchema.index({ hospitalId: 1, name: 1, phone: 1 }); // duplicate check

export const Patient = mongoose.model<IPatient>('Patient', patientSchema);


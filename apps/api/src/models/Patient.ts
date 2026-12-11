import mongoose, { Schema, Document, Types } from 'mongoose';
import type { Language, ReadingHelpLevel } from '@vaidyavani/shared';
import { encryptAndIndexPatientData, decryptPatientRecord } from '../services/pii-crypto.js';

export interface IPatient extends Document {
  _id: Types.ObjectId;
  token: string;
  uhid?: string;
  name: string;
  nameTokens?: string[];
  age: number;
  ageMonths?: number;
  birthYear?: number;
  sex: 'male' | 'female' | 'other';
  phone?: string;
  phoneHash?: string;
  phoneLast4Hash?: string;
  caregiverPhoneHash?: string;
  caregiverPhoneLast4Hash?: string;
  piiEncrypted?: boolean;
  preferredLanguage: Language;
  allergies: string[];
  readingHelp?: ReadingHelpLevel;
  caregiver?: {
    name?: string;
    phone?: string;
    relationship?: string;
  };
  consent?: {
    givenAt: Date;
    method: 'verbal' | 'written' | 'digital';
    version: string;
  };
  consents?: {
    clinical?: { givenAt?: Date; method?: 'verbal' | 'written' | 'digital'; version?: string };
    notifications?: { granted?: boolean; givenAt?: Date; method?: 'verbal' | 'written' | 'digital'; version?: string; channel?: 'whatsapp' | 'sms' | 'voice' | 'none' };
    caregiverSharing?: { granted?: boolean; givenAt?: Date; method?: 'verbal' | 'written' | 'digital'; version?: string };
    voiceReminders?: { granted?: boolean; givenAt?: Date; method?: 'verbal' | 'written' | 'digital'; version?: string };
  };
  accessibilityFlags?: {
    pregnancy?: boolean;
    mobilityOrSensory?: boolean;
    visionOrHearing?: boolean;
    livesAlone?: boolean;
  };
  abhaId?: string;
  isDemoSeed?: boolean;
  hospitalId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const patientSchema = new Schema<IPatient>(
  {
    token: { type: String, required: true },
    uhid: { type: String, maxlength: 40 },
    // Storage limit accommodates versioned AES-256-GCM envelope; Zod enforces plaintext maxLength
    name: { type: String, required: true, maxlength: 1024 },
    nameTokens: { type: [String], default: [], select: false },
    age: { type: Number, required: true, min: 0, max: 150 },
    ageMonths: { type: Number, min: 0, max: 11 },
    birthYear: { type: Number, min: 1900, max: 2100 },
    sex: { type: String, required: true, enum: ['male', 'female', 'other'] },
    phone: { type: String, maxlength: 1024 },
    phoneHash: { type: String, select: false },
    phoneLast4Hash: { type: String, select: false },
    caregiverPhoneHash: { type: String, select: false },
    caregiverPhoneLast4Hash: { type: String, select: false },
    piiEncrypted: { type: Boolean, default: true },
    preferredLanguage: { type: String, default: 'en', enum: ['en', 'hi', 'te'] },
    allergies: { type: [String], default: [] },
    readingHelp: { type: String, enum: ['no', 'some', 'yes'] },
    caregiver: {
      name: { type: String, maxlength: 1024 },
      phone: { type: String, maxlength: 1024 },
      relationship: { type: String, maxlength: 60 },
    },
    consent: {
      givenAt: { type: Date },
      method: { type: String, enum: ['verbal', 'written', 'digital'] },
      version: { type: String },
    },
    consents: { type: Schema.Types.Mixed },
    accessibilityFlags: {
      pregnancy: { type: Boolean, default: false },
      mobilityOrSensory: { type: Boolean, default: false },
      visionOrHearing: { type: Boolean, default: false },
      livesAlone: { type: Boolean, default: false },
    },
    abhaId: { type: String, maxlength: 1024 },
    isDemoSeed: { type: Boolean, default: false },
    hospitalId: { type: Schema.Types.ObjectId, ref: 'Hospital', required: true, index: true },
  },
  { timestamps: true },
);

patientSchema.pre('save', function () {
  encryptAndIndexPatientData(this);
});

patientSchema.post('save', function (doc) {
  decryptPatientRecord(doc);
});

patientSchema.pre('insertMany', function (next, docs: any) {
  const list = Array.isArray(docs) ? docs : docs ? [docs] : [];
  for (const d of list) encryptAndIndexPatientData(d);
  next();
});

patientSchema.post('insertMany', function (docs: any) {
  const list = Array.isArray(docs) ? docs : docs ? [docs] : [];
  for (const d of list) decryptPatientRecord(d);
});

patientSchema.post('init', function (doc) {
  decryptPatientRecord(doc);
});

patientSchema.post('find', function (docs: any[]) {
  if (Array.isArray(docs)) {
    for (const d of docs) decryptPatientRecord(d);
  }
});

patientSchema.post('findOne', function (doc: any) {
  if (doc) decryptPatientRecord(doc);
});

patientSchema.post('findOneAndUpdate', function (doc: any) {
  if (doc) decryptPatientRecord(doc);
});

patientSchema.index({ hospitalId: 1, token: 1 }, { unique: true });
patientSchema.index({ hospitalId: 1, uhid: 1 }, { sparse: true });
patientSchema.index({ hospitalId: 1, phone: 1 }, { sparse: true });
patientSchema.index({ hospitalId: 1, phoneHash: 1 }, { sparse: true });
patientSchema.index({ hospitalId: 1, phoneLast4Hash: 1 }, { sparse: true });
patientSchema.index({ hospitalId: 1, caregiverPhoneHash: 1 }, { sparse: true });
patientSchema.index({ hospitalId: 1, nameTokens: 1 });
patientSchema.index({ hospitalId: 1, name: 1, phone: 1 }); // legacy / uniqueness fallback

export const Patient = mongoose.model<IPatient>('Patient', patientSchema);


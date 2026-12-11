import mongoose, { Schema, Document, Types } from 'mongoose';
import {
  APPOINTMENT_STATUSES,
  type AppointmentStatus,
  type Language,
  type ReadingHelpLevel,
} from '@vaidyavani/shared';
import {
  computePhoneBlindHashes,
  decryptPii,
  encryptPii,
  isEncryptedPii,
} from '../services/pii-crypto.js';

export interface IAppointment extends Document {
  _id: Types.ObjectId;
  hospitalId: Types.ObjectId;
  branchCode: string;
  bookingCode: string;
  barcodeValue: string;
  bookingSource: 'qr' | 'voice_agent' | 'reception';
  status: AppointmentStatus;
  patientName: string;
  phone: string;
  phoneHash?: string;
  phoneLast4Hash?: string;
  age: number;
  ageMonths?: number;
  birthYear?: number;
  sex: 'male' | 'female' | 'other';
  preferredLanguage: Language;
  complaint: string;
  readingHelp: ReadingHelpLevel;
  department?: string;
  recommendedDepartment?: string;
  doctorId?: Types.ObjectId;
  slotDate: string;
  slotWindow: string;
  consentMethod: 'verbal' | 'written' | 'digital';
  notifyConsent: boolean;
  otpHash: string;
  otpExpiresAt: Date;
  otpAttempts: number;
  otpLockedUntil?: Date;
  otpVerifiedAt?: Date;
  checkedInAt?: Date;
  checkedInBy?: Types.ObjectId;
  rejectedReason?: string;
  linkedPatientId?: Types.ObjectId;
  linkedVisitId?: Types.ObjectId;
  isDemoSeed?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const appointmentSchema = new Schema<IAppointment>(
  {
    hospitalId: { type: Schema.Types.ObjectId, ref: 'Hospital', required: true, index: true },
    branchCode: { type: String, maxlength: 24, default: 'MAIN' },
    bookingCode: { type: String, required: true, maxlength: 16 },
    barcodeValue: { type: String, required: true, maxlength: 32 },
    bookingSource: { type: String, enum: ['qr', 'voice_agent', 'reception'], default: 'qr' },
    status: { type: String, enum: [...APPOINTMENT_STATUSES], default: 'PENDING_CHECKIN', index: true },
    patientName: { type: String, required: true, maxlength: 1024 },
    phone: { type: String, required: true, maxlength: 1024 },
    phoneHash: { type: String, select: false },
    phoneLast4Hash: { type: String, select: false },
    age: { type: Number, required: true, min: 0, max: 150 },
    ageMonths: { type: Number, min: 0, max: 11 },
    birthYear: { type: Number, min: 1900, max: 2100 },
    sex: { type: String, enum: ['male', 'female', 'other'], default: 'male' },
    preferredLanguage: { type: String, enum: ['en', 'hi', 'te'], default: 'en' },
    complaint: { type: String, required: true, maxlength: 1000 },
    readingHelp: { type: String, enum: ['no', 'some', 'yes'], default: 'no' },
    department: { type: String, maxlength: 80 },
    recommendedDepartment: { type: String, maxlength: 80 },
    doctorId: { type: Schema.Types.ObjectId, ref: 'User' },
    slotDate: { type: String, required: true, maxlength: 12 },
    slotWindow: { type: String, default: 'Next Available', maxlength: 40 },
    consentMethod: { type: String, enum: ['verbal', 'written', 'digital'], default: 'digital' },
    notifyConsent: { type: Boolean, default: true },
    otpHash: { type: String, required: true, select: false },
    otpExpiresAt: { type: Date, required: true },
    otpAttempts: { type: Number, default: 0, min: 0 },
    otpLockedUntil: { type: Date },
    otpVerifiedAt: { type: Date },
    checkedInAt: { type: Date },
    checkedInBy: { type: Schema.Types.ObjectId, ref: 'User' },
    rejectedReason: { type: String, maxlength: 300 },
    linkedPatientId: { type: Schema.Types.ObjectId, ref: 'Patient' },
    linkedVisitId: { type: Schema.Types.ObjectId, ref: 'Visit' },
    isDemoSeed: { type: Boolean, default: false },
  },
  { timestamps: true },
);

function encryptAppointmentFields(doc: any): void {
  if (!doc || typeof doc !== 'object') return;
  if (typeof doc.phone === 'string' && doc.phone && !isEncryptedPii(doc.phone)) {
    const h = computePhoneBlindHashes(doc.phone);
    if (h.full10Hash) doc.phoneHash = h.full10Hash;
    if (h.last4Hash) doc.phoneLast4Hash = h.last4Hash;
    doc.phone = encryptPii(doc.phone);
  }
  if (typeof doc.patientName === 'string' && doc.patientName && !isEncryptedPii(doc.patientName)) {
    doc.patientName = encryptPii(doc.patientName);
  }
}

function decryptAppointmentFields(doc: any): void {
  if (!doc || typeof doc !== 'object') return;
  try {
    if (typeof doc.patientName === 'string' && isEncryptedPii(doc.patientName)) {
      doc.patientName = decryptPii(doc.patientName);
    }
    if (typeof doc.phone === 'string' && isEncryptedPii(doc.phone)) {
      doc.phone = decryptPii(doc.phone);
    }
  } catch {
    // Non-fatal fallback
  }
}

appointmentSchema.pre('save', function () {
  encryptAppointmentFields(this);
});
appointmentSchema.post('save', function (doc) {
  decryptAppointmentFields(doc);
});
appointmentSchema.post('init', function (doc) {
  decryptAppointmentFields(doc);
});
appointmentSchema.post('find', function (docs: any[]) {
  if (Array.isArray(docs)) docs.forEach(decryptAppointmentFields);
});
appointmentSchema.post('findOne', function (doc: any) {
  if (doc) decryptAppointmentFields(doc);
});
appointmentSchema.post('findOneAndUpdate', function (doc: any) {
  if (doc) decryptAppointmentFields(doc);
});

appointmentSchema.index({ bookingCode: 1 }, { unique: true });
appointmentSchema.index({ barcodeValue: 1 }, { unique: true });
appointmentSchema.index({ hospitalId: 1, slotDate: 1, status: 1 });
appointmentSchema.index({ hospitalId: 1, doctorId: 1, slotDate: 1 });
appointmentSchema.index({ hospitalId: 1, phoneHash: 1 });

export const Appointment = mongoose.model<IAppointment>('Appointment', appointmentSchema);

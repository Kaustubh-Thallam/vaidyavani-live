import mongoose, { Schema, Document, Types } from 'mongoose';
import type { DoctorAvailabilityStatus, Role } from '@vaidyavani/shared';

export interface IUser extends Document {
  _id: Types.ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  roomNumber?: string;
  department?: string;
  branchCode?: string;
  availabilityStatus?: DoctorAvailabilityStatus;
  breakUntil?: Date;
  availabilityReason?: string;
  availabilityUpdatedAt?: Date;
  runningLateMinutes?: number;
  runningLateReason?: string;
  runningLateUpdatedAt?: Date;
  hospitalId: Types.ObjectId;
  active: boolean;
  lastLoginAt?: Date;
  refreshTokenHash?: string;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, maxlength: 100 },
    email: { type: String, required: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    role: {
      type: String,
      required: true,
      enum: ['admin', 'receptionist', 'nurse', 'doctor', 'lab_technician', 'pharmacist', 'billing', 'attendant'],
    },
    roomNumber: { type: String, maxlength: 40 },
    department: { type: String, maxlength: 80 },
    branchCode: { type: String, maxlength: 24, default: 'MAIN' },
    availabilityStatus: { type: String, enum: ['AVAILABLE', 'ON_BREAK', 'STOPPED'], default: 'AVAILABLE' },
    breakUntil: { type: Date },
    availabilityReason: { type: String, maxlength: 300 },
    availabilityUpdatedAt: { type: Date },
    runningLateMinutes: { type: Number, min: 0, max: 120, default: 0 },
    runningLateReason: { type: String, maxlength: 300 },
    runningLateUpdatedAt: { type: Date },
    hospitalId: { type: Schema.Types.ObjectId, ref: 'Hospital', required: true, index: true },
    active: { type: Boolean, default: true },
    lastLoginAt: { type: Date },
    refreshTokenHash: { type: String },
  },
  { timestamps: true },
);

// Compound unique index: email must be unique within a hospital
userSchema.index({ email: 1, hospitalId: 1 }, { unique: true });
userSchema.index({ hospitalId: 1, role: 1, active: 1 });

export const User = mongoose.model<IUser>('User', userSchema);


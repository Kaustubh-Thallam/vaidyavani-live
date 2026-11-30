import mongoose, { Schema, Document, Types } from 'mongoose';
import type { Role } from '@vaidyavani/shared';

export interface IUser extends Document {
  _id: Types.ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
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
      enum: ['admin', 'receptionist', 'nurse', 'doctor', 'lab_technician', 'pharmacist', 'billing'],
    },
    hospitalId: { type: Schema.Types.ObjectId, ref: 'Hospital', required: true, index: true },
    active: { type: Boolean, default: true },
    lastLoginAt: { type: Date },
    refreshTokenHash: { type: String },
  },
  { timestamps: true },
);

// Compound unique index: email must be unique within a hospital
userSchema.index({ email: 1, hospitalId: 1 }, { unique: true });

export const User = mongoose.model<IUser>('User', userSchema);


import mongoose, { Schema, Document, Types } from 'mongoose';
import { DOSAGE_FORMS, DOSAGE_UNITS, FOOD_RELATIONS, type DosageForm, type DosageUnit, type FoodRelation } from '@vaidyavani/shared';

export interface IMedication {
  drugCode: string;
  name: string;
  doseMg: number;
  frequency: string;
  days: number;
  instructions?: string;
  dosageForm?: DosageForm;
  strengthLabel?: string;
  quantityPerDose?: number;
  unit?: DosageUnit;
  foodRelation?: FoodRelation;
  minimumGapHours?: number;
}

export interface ILabOrder {
  test: string;
  loincCode?: string;
  instructions?: string;
}

export interface IConsultation extends Document {
  _id: Types.ObjectId;
  visitId: Types.ObjectId;
  complaint: string;
  diagnosis?: string;
  medications: IMedication[];
  labOrders: ILabOrder[];
  followUpDays?: number;
  followUpReminderSentAt?: Date;
  approvedBy?: Types.ObjectId;
  approvedAt?: Date;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

const medicationSubSchema = new Schema(
  {
    drugCode: { type: String, required: true },
    name: { type: String, required: true },
    doseMg: { type: Number, required: true },
    frequency: { type: String, required: true },
    days: { type: Number, required: true },
    instructions: { type: String },
    dosageForm: { type: String, enum: DOSAGE_FORMS },
    strengthLabel: { type: String, maxlength: 40 },
    quantityPerDose: { type: Number, min: 0.1 },
    unit: { type: String, enum: DOSAGE_UNITS },
    foodRelation: { type: String, enum: FOOD_RELATIONS },
    minimumGapHours: { type: Number, min: 1 },
  },
  { _id: false },
);

const labOrderSubSchema = new Schema(
  {
    test: { type: String, required: true },
    loincCode: { type: String },
    instructions: { type: String },
  },
  { _id: false },
);

const consultationSchema = new Schema<IConsultation>(
  {
    visitId: { type: Schema.Types.ObjectId, ref: 'Visit', required: true, index: true },
    complaint: { type: String, required: true, maxlength: 2000 },
    diagnosis: { type: String, maxlength: 2000 },
    medications: { type: [medicationSubSchema], default: [] },
    labOrders: { type: [labOrderSubSchema], default: [] },
    followUpDays: { type: Number, min: 0 },
    followUpReminderSentAt: { type: Date },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    version: { type: Number, default: 0 },
  },
  { timestamps: true },
);

export const Consultation = mongoose.model<IConsultation>('Consultation', consultationSchema);


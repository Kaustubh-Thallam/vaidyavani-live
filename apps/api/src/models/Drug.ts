import mongoose, { Schema, Document, Types } from 'mongoose';
import {
  DOSAGE_FORMS,
  DOSAGE_UNITS,
  PILL_COLOURS,
  PILL_SHAPES,
  STOCK_UNITS,
  type DosageForm,
  type DosageUnit,
  type FormularyStatus,
  type PillColour,
  type PillShape,
  type StockUnit,
} from '@vaidyavani/shared';

export interface IDrugBatchAppearance {
  shape: PillShape;
  colour: PillColour;
}

export interface IDrugBatch {
  batchNumber: string;
  expiryDate: Date;
  qty: number;
  receivedAt: Date;
  appearance?: IDrugBatchAppearance;
}

export interface IDrug extends Document {
  _id: Types.ObjectId;
  code: string;
  name: string;
  class?: string;
  dosageForm: DosageForm;
  strengthLabel?: string;
  unit: DosageUnit;
  stockUnit: StockUnit;
  packSize: number;
  highAlert: boolean;
  maxSingleDoseMg?: number;
  maxDailyDoseMg?: number;
  maxSingleMgPerKg?: number;
  maxDailyMgPerKg?: number;
  minAgeYears?: number;
  allergyClasses: string[];
  interactions: string[]; // drugCodes
  stock: number;
  batches: IDrugBatch[];
  reorderLevel: number;
  unitPrice: number;
  clinicalStatus: FormularyStatus;
  formularySource?: string;
  reviewedBy?: Types.ObjectId;
  reviewedByName?: string;
  reviewedAt?: Date;
  reviewNotes?: string;
  hospitalId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const drugBatchSubSchema = new Schema(
  {
    batchNumber: { type: String, required: true, maxlength: 60 },
    expiryDate: { type: Date, required: true },
    qty: { type: Number, required: true, min: 0 },
    receivedAt: { type: Date, default: Date.now },
    appearance: {
      shape: { type: String, enum: PILL_SHAPES },
      colour: { type: String, enum: PILL_COLOURS },
    },
  },
  { _id: false },
);

const drugSchema = new Schema<IDrug>(
  {
    code: { type: String, required: true, maxlength: 20 },
    name: { type: String, required: true, maxlength: 200 },
    class: { type: String, maxlength: 100 },
    dosageForm: { type: String, default: 'tablet', enum: DOSAGE_FORMS },
    strengthLabel: { type: String, maxlength: 40 },
    unit: { type: String, default: 'tablet', enum: DOSAGE_UNITS },
    stockUnit: { type: String, default: 'tablet', enum: STOCK_UNITS },
    packSize: { type: Number, default: 1, min: 0.1 },
    highAlert: { type: Boolean, default: false },
    maxSingleDoseMg: { type: Number, min: 0 },
    maxDailyDoseMg: { type: Number, min: 0 },
    maxSingleMgPerKg: { type: Number, min: 0 },
    maxDailyMgPerKg: { type: Number, min: 0 },
    minAgeYears: { type: Number, min: 0, max: 18 },
    allergyClasses: { type: [String], default: [] },
    interactions: { type: [String], default: [] },
    stock: { type: Number, default: 0, min: 0 },
    batches: { type: [drugBatchSubSchema], default: [] },
    reorderLevel: { type: Number, default: 10, min: 0 },
    unitPrice: { type: Number, default: 0, min: 0 },
    clinicalStatus: { type: String, default: 'demo_unverified', enum: ['demo_unverified', 'verified', 'deprecated'] },
    formularySource: { type: String, maxlength: 120 },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reviewedByName: { type: String, maxlength: 120 },
    reviewedAt: { type: Date },
    reviewNotes: { type: String, maxlength: 500 },
    hospitalId: { type: Schema.Types.ObjectId, ref: 'Hospital', required: true, index: true },
  },
  { timestamps: true },
);

drugSchema.index({ hospitalId: 1, code: 1 }, { unique: true });

export const Drug = mongoose.model<IDrug>('Drug', drugSchema);


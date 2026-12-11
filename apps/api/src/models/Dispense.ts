import mongoose, { Schema, Document, Types } from 'mongoose';
import { BAG_SLOTS, KIT_LEVELS, PILL_COLOURS, PILL_SHAPES, type BagSlot, type KitLevel, type PillColour, type PillShape } from '@vaidyavani/shared';

export interface IDispenseItem {
  drugCode: string;
  name: string;
  qty: number;
}

export interface IDispenseBatchAllocation {
  drugCode: string;
  batchNumber: string;
  expiryDate: Date;
  qty: number;
  appearance?: { shape: PillShape; colour: PillColour };
}

export interface IDispense extends Document {
  _id: Types.ObjectId;
  hospitalId?: Types.ObjectId;
  visitId: Types.ObjectId;
  items: IDispenseItem[];
  batchAllocations: IDispenseBatchAllocation[];
  kitLevel?: KitLevel;
  riskScore?: number;
  riskReasons?: string[];
  packConfirmed?: boolean;
  packConfirmedSlots?: BagSlot[];
  teachBack?: {
    required: boolean;
    status: 'passed' | 'demonstrated' | 'skipped' | 'not_required';
    attempts: number;
    spokenTranscript?: string;
    overrideReason?: string;
  };
  printedWithUnverifiedOverride?: boolean;
  printedWithUnverifiedOverrideReason?: string;
  dispensedBy: Types.ObjectId;
  dispensedAt: Date;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

const dispenseBatchAllocationSubSchema = new Schema(
  {
    drugCode: { type: String, required: true },
    batchNumber: { type: String, required: true },
    expiryDate: { type: Date, required: true },
    qty: { type: Number, required: true, min: 1 },
    appearance: {
      shape: { type: String, enum: PILL_SHAPES },
      colour: { type: String, enum: PILL_COLOURS },
    },
  },
  { _id: false },
);

const dispenseItemSubSchema = new Schema(
  {
    drugCode: { type: String, required: true },
    name: { type: String, required: true },
    qty: { type: Number, required: true, min: 1 },
  },
  { _id: false },
);

const dispenseSchema = new Schema<IDispense>(
  {
    hospitalId: { type: Schema.Types.ObjectId, ref: 'Hospital', index: true },
    visitId: { type: Schema.Types.ObjectId, ref: 'Visit', required: true, index: true },
    items: { type: [dispenseItemSubSchema], required: true },
    batchAllocations: { type: [dispenseBatchAllocationSubSchema], default: [] },
    kitLevel: { type: String, enum: KIT_LEVELS, default: 'A' },
    riskScore: { type: Number, default: 0 },
    riskReasons: { type: [String], default: [] },
    packConfirmed: { type: Boolean, default: false },
    packConfirmedSlots: { type: [String], enum: BAG_SLOTS, default: [] },
    teachBack: {
      required: { type: Boolean, default: false },
      status: { type: String, enum: ['passed', 'demonstrated', 'skipped', 'not_required'], default: 'not_required' },
      attempts: { type: Number, default: 0 },
      spokenTranscript: { type: String, maxlength: 400 },
      overrideReason: { type: String, maxlength: 300 },
    },
    printedWithUnverifiedOverride: { type: Boolean, default: false },
    printedWithUnverifiedOverrideReason: { type: String, maxlength: 300 },
    dispensedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    dispensedAt: { type: Date, default: Date.now },
    version: { type: Number, default: 0 },
  },
  { timestamps: true },
);

export const Dispense = mongoose.model<IDispense>('Dispense', dispenseSchema);


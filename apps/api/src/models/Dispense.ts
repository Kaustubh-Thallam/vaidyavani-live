import mongoose, { Schema, Document, Types } from 'mongoose';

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
}

export interface IDispense extends Document {
  _id: Types.ObjectId;
  visitId: Types.ObjectId;
  items: IDispenseItem[];
  batchAllocations: IDispenseBatchAllocation[];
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
    visitId: { type: Schema.Types.ObjectId, ref: 'Visit', required: true, index: true },
    items: { type: [dispenseItemSubSchema], required: true },
    batchAllocations: { type: [dispenseBatchAllocationSubSchema], default: [] },
    dispensedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    dispensedAt: { type: Date, default: Date.now },
    version: { type: Number, default: 0 },
  },
  { timestamps: true },
);

export const Dispense = mongoose.model<IDispense>('Dispense', dispenseSchema);


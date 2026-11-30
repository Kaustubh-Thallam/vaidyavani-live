import mongoose, { Schema, Document, Types } from 'mongoose';

export interface ILabResult extends Document {
  _id: Types.ObjectId;
  visitId: Types.ObjectId;
  test: string;
  value: number;
  unit: string;
  refLow?: number;
  refHigh?: number;
  flag: 'normal' | 'low' | 'high' | 'critical';
  recordedBy: Types.ObjectId;
  loincCode?: string;
  createdAt: Date;
  updatedAt: Date;
}

const labResultSchema = new Schema<ILabResult>(
  {
    visitId: { type: Schema.Types.ObjectId, ref: 'Visit', required: true, index: true },
    test: { type: String, required: true },
    value: { type: Number, required: true },
    unit: { type: String, required: true },
    refLow: { type: Number },
    refHigh: { type: Number },
    flag: { type: String, default: 'normal', enum: ['normal', 'low', 'high', 'critical'] },
    recordedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    loincCode: { type: String },
  },
  { timestamps: true },
);

export const LabResult = mongoose.model<ILabResult>('LabResult', labResultSchema);


import mongoose, { Schema, Document, Types } from 'mongoose';

export interface IVitals extends Document {
  _id: Types.ObjectId;
  visitId: Types.ObjectId;
  systolic?: number;
  diastolic?: number;
  pulse?: number;
  weightKg?: number;
  temperatureF?: number;
  spo2?: number;
  recordedBy: Types.ObjectId;
  source: 'voice' | 'typed';
  createdAt: Date;
  updatedAt: Date;
}

const vitalsSchema = new Schema<IVitals>(
  {
    visitId: { type: Schema.Types.ObjectId, ref: 'Visit', required: true, index: true },
    systolic: { type: Number, min: 40, max: 300 },
    diastolic: { type: Number, min: 20, max: 200 },
    pulse: { type: Number, min: 20, max: 250 },
    weightKg: { type: Number, min: 0.5, max: 500 },
    temperatureF: { type: Number, min: 85, max: 115 },
    spo2: { type: Number, min: 50, max: 100 },
    recordedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    source: { type: String, default: 'typed', enum: ['voice', 'typed'] },
  },
  { timestamps: true },
);

export const Vitals = mongoose.model<IVitals>('Vitals', vitalsSchema);


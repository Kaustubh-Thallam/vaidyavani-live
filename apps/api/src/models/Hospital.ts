import mongoose, { Schema, Document } from 'mongoose';

export interface IPilotBaseline {
  receptionToTriage?: number;
  triageToDoctor?: number;
  doctorConsult?: number;
  labTurnaround?: number;
  pharmacyDispense?: number;
  billingSettlement?: number;
}

export interface IHospitalTariff {
  consultationFee: number;
  triageFee: number;
  defaultLabFee: number;
  followUpFreeDays: number;
  taxRatePercent: number;
}

export interface IHospital extends Document {
  name: string;
  address?: string;
  phone?: string;
  settings: {
    consultationFee: number;
    languagesEnabled: string[];
    currency: string;
    tariff?: IHospitalTariff;
    displayToken?: string;
    pilotBaselineSec?: IPilotBaseline;
  };
  createdAt: Date;
  updatedAt: Date;
}

const hospitalSchema = new Schema<IHospital>(
  {
    name: { type: String, required: true, maxlength: 200 },
    address: { type: String, maxlength: 500 },
    phone: { type: String, maxlength: 20 },
    settings: {
      consultationFee: { type: Number, default: 0, min: 0 },
      languagesEnabled: { type: [String], default: ['en'], enum: ['en', 'hi', 'te'] },
      currency: { type: String, default: 'INR' },
      tariff: {
        type: {
          consultationFee: { type: Number, default: 300, min: 0 },
          triageFee: { type: Number, default: 50, min: 0 },
          defaultLabFee: { type: Number, default: 150, min: 0 },
          followUpFreeDays: { type: Number, default: 7, min: 0 },
          taxRatePercent: { type: Number, default: 0, min: 0, max: 28 },
        },
        default: undefined,
      },
      displayToken: { type: String, maxlength: 64 },
      pilotBaselineSec: { type: Schema.Types.Mixed, default: undefined },
    },
  },
  { timestamps: true },
);

export const Hospital = mongoose.model<IHospital>('Hospital', hospitalSchema);

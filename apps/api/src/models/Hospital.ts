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

export interface IHospitalBranch {
  code: string;
  name: string;
  address?: string;
  phone?: string;
  active: boolean;
}

export interface IHospital extends Document {
  name: string;
  address?: string;
  phone?: string;
  settings: {
    consultationFee: number;
    languagesEnabled: string[];
    currency: string;
    timezone?: string;
    tariff?: IHospitalTariff;
    displayToken?: string;
    pilotBaselineSec?: IPilotBaseline;
    features?: {
      turnTracker?: boolean;
      kitWorkflow?: boolean;
      ivrReminders?: boolean;
      lobby3d?: boolean;
    };
    whatsappJourney?: {
      everyStage?: boolean;
      sendMedicineCards?: boolean;
      detailedClinical?: boolean;
    };
    branches?: IHospitalBranch[];
    onboardingCompletedAt?: Date;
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
      timezone: { type: String, default: 'Asia/Kolkata', maxlength: 64 },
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
      features: {
        turnTracker: { type: Boolean, default: true },
        kitWorkflow: { type: Boolean, default: true },
        ivrReminders: { type: Boolean, default: true },
        lobby3d: { type: Boolean, default: true },
      },
      whatsappJourney: {
        everyStage: { type: Boolean, default: true },
        sendMedicineCards: { type: Boolean, default: true },
        detailedClinical: { type: Boolean, default: false },
      },
      branches: {
        type: [
          {
            _id: false,
            code: { type: String, required: true, maxlength: 24 },
            name: { type: String, required: true, maxlength: 120 },
            address: { type: String, maxlength: 300 },
            phone: { type: String, maxlength: 20 },
            active: { type: Boolean, default: true },
          },
        ],
        default: () => [{ code: 'MAIN', name: 'Main OPD Campus', active: true }],
      },
      onboardingCompletedAt: { type: Date },
    },
  },
  { timestamps: true },
);

export const Hospital = mongoose.model<IHospital>('Hospital', hospitalSchema);

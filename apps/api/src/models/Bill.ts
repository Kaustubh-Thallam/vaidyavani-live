import mongoose, { Schema, Document, Types } from 'mongoose';
import type { BillStatus, PaymentMethod } from '@vaidyavani/shared';

export interface IBillItem {
  description: string;
  amount: number;
  qty: number;
}

export interface IBill extends Document {
  _id: Types.ObjectId;
  visitId: Types.ObjectId;
  hospitalId: Types.ObjectId;
  items: IBillItem[];
  total: number;
  status: BillStatus;
  paymentMethod?: PaymentMethod;
  paidAt?: Date;
  externalPaymentId?: string;
  webhookVerifiedAt?: Date;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

const billItemSubSchema = new Schema(
  {
    description: { type: String, required: true },
    amount: { type: Number, required: true, min: 0 },
    qty: { type: Number, default: 1, min: 1 },
  },
  { _id: false },
);

const billSchema = new Schema<IBill>(
  {
    visitId: { type: Schema.Types.ObjectId, ref: 'Visit', required: true, index: true },
    hospitalId: { type: Schema.Types.ObjectId, ref: 'Hospital', required: true, index: true },
    items: { type: [billItemSubSchema], required: true },
    total: { type: Number, required: true, min: 0 },
    status: { type: String, default: 'PENDING', enum: ['PENDING', 'PAID', 'CANCELLED'] },
    paymentMethod: { type: String, enum: ['cash', 'upi', 'card'] },
    paidAt: { type: Date },
    externalPaymentId: { type: String },
    webhookVerifiedAt: { type: Date },
    version: { type: Number, default: 0 },
  },
  { timestamps: true },
);

export const Bill = mongoose.model<IBill>('Bill', billSchema);


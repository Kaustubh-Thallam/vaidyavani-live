// ══════════════════════════════════════════════
// Signed Webhook Receivers (Payment PSP & Messaging Status)
// Verifies raw body HMAC-SHA256 using timingSafeEqual.
// ══════════════════════════════════════════════

import type { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { verifyHmacSignature } from '../services/adapters.js';
import { createError } from '../middleware/error-handler.js';
import { Bill } from '../models/Bill.js';
import { Visit } from '../models/Visit.js';
import { Patient } from '../models/Patient.js';
import { User } from '../models/User.js';
import { Notification } from '../models/Notification.js';
import { writeAudit } from '../services/audit.js';
import { transitionVisit } from '../services/state-machine.js';
import { emitQueueUpdate } from '../sockets/index.js';

const PaymentWebhookSchema = z.object({
  event: z.enum(['payment.captured', 'payment.paid', 'payment.failed']),
  billId: z.string().min(1),
  paymentId: z.string().min(1),
  paymentMethod: z.enum(['upi', 'card', 'cash']).default('upi'),
  amount: z.number().nonnegative().optional(),
});

const MessagingWebhookSchema = z.object({
  messageId: z.string().min(1),
  status: z.enum(['sent', 'delivered', 'read', 'failed']),
  channel: z.enum(['sms', 'whatsapp']).default('whatsapp'),
  to: z.string().optional(),
  visitId: z.string().optional(),
  hospitalId: z.string().optional(),
});

function getRawBodyPayload(req: Request): Buffer | string {
  const raw = (req as any).rawBody as Buffer | undefined;
  return raw ?? JSON.stringify(req.body || {});
}

export async function handlePaymentWebhook(req: Request, res: Response, next: NextFunction) {
  try {
    const signature =
      (req.headers['x-payment-signature'] as string | undefined) ||
      (req.headers['x-razorpay-signature'] as string | undefined);

    const verified = verifyHmacSignature({
      payload: getRawBodyPayload(req),
      signature,
      secret: env.PAYMENT_WEBHOOK_SECRET,
    });

    if (!verified) {
      throw createError(401, 'INVALID_SIGNATURE', 'Missing or invalid webhook HMAC-SHA256 signature.');
    }

    const data = PaymentWebhookSchema.parse(req.body);
    const bill = await Bill.findById(data.billId);
    if (!bill) {
      throw createError(404, 'NOT_FOUND', 'Referenced bill does not exist.');
    }

    if (data.event === 'payment.failed') {
      await Notification.create({
        targetRole: 'billing',
        type: 'warning',
        message: `PSP reported failed payment (${data.paymentId}) for bill ${bill._id.toString().slice(-6)}.`,
        entityType: 'Bill',
        entityId: bill._id,
        hospitalId: bill.hospitalId,
      });
      res.json({ ok: true, recorded: 'payment.failed', billId: bill._id });
      return;
    }

    // Idempotent check for duplicate webhook delivery
    if (bill.status === 'PAID') {
      res.json({ ok: true, idempotent: true, billId: bill._id, externalPaymentId: bill.externalPaymentId });
      return;
    }

    if (data.amount !== undefined && data.amount < bill.total) {
      throw createError(400, 'UNDERPAYMENT', `Webhook payment amount ₹${data.amount} is less than bill total ₹${bill.total}.`);
    }

    const hospitalId = bill.hospitalId.toString();
    const billingOrAdmin = await User.findOne({
      hospitalId,
      role: { $in: ['billing', 'admin'] },
      active: true,
    })
      .select('_id role')
      .lean();

    const actorId = billingOrAdmin?._id?.toString() || bill._id.toString();
    const actorRole = (billingOrAdmin?.role as any) || 'admin';

    bill.status = 'PAID';
    bill.paymentMethod = data.paymentMethod;
    bill.paidAt = new Date();
    bill.externalPaymentId = data.paymentId;
    bill.webhookVerifiedAt = new Date();
    bill.version += 1;
    await bill.save();

    const visit = await Visit.findOne({ _id: bill.visitId, hospitalId });
    if (visit && visit.state === 'BILLING') {
      await transitionVisit({
        visitId: visit._id.toString(),
        targetState: 'COMPLETED',
        actorId,
        actorRole,
        hospitalId,
        version: visit.version,
        ip: (req.ip || '') as string,
      });
      const patient = await Patient.findById(visit.patientId).select('name').lean();
      emitQueueUpdate(hospitalId, {
        visitId: visit._id.toString(),
        patientId: visit.patientId.toString(),
        patientName: patient?.name || '',
        fromState: 'BILLING',
        toState: 'COMPLETED',
        priority: visit.priority as any,
        hospitalId,
        timestamp: new Date().toISOString(),
      });
    }

    await writeAudit({
      actorId,
      role: actorRole,
      action: 'UPDATE',
      entityType: 'Bill',
      entityId: bill._id.toString(),
      before: { status: 'PENDING' },
      after: { status: 'PAID', paymentMethod: data.paymentMethod, externalPaymentId: data.paymentId },
      reason: 'Payment settled via verified HMAC-SHA256 webhook',
      ip: (req.ip || '') as string,
      hospitalId,
    });

    res.json({ ok: true, idempotent: false, billId: bill._id, status: bill.status, externalPaymentId: bill.externalPaymentId });
  } catch (err) {
    next(err);
  }
}

export async function handleMessagingWebhook(req: Request, res: Response, next: NextFunction) {
  try {
    const signature = (req.headers['x-messaging-signature'] as string | undefined) || (req.headers['x-hub-signature-256'] as string | undefined);
    const verified = verifyHmacSignature({
      payload: getRawBodyPayload(req),
      signature,
      secret: env.MESSAGING_WEBHOOK_SECRET || env.PAYMENT_WEBHOOK_SECRET,
    });
    if (!verified) {
      throw createError(401, 'INVALID_SIGNATURE', 'Missing or invalid messaging webhook HMAC-SHA256 signature.');
    }

    const data = MessagingWebhookSchema.parse(req.body);
    if (data.hospitalId && data.status === 'failed') {
      await Notification.create({
        targetRole: 'receptionist',
        type: 'warning',
        message: `${data.channel.toUpperCase()} delivery failed for ${data.to || data.messageId}.`,
        entityType: 'Visit',
        hospitalId: data.hospitalId,
      });
    }

    res.json({ ok: true, messageId: data.messageId, status: data.status });
  } catch (err) {
    next(err);
  }
}


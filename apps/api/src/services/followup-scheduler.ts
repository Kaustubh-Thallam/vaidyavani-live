import { Consultation } from '../models/Consultation.js';
import { Visit } from '../models/Visit.js';
import { Patient } from '../models/Patient.js';
import { Hospital } from '../models/Hospital.js';
import { Notification } from '../models/Notification.js';
import { signCareCardToken } from './care-card.js';
import { smsAdapter } from './adapters.js';
import { writeAudit } from './audit.js';
import { env } from '../config/env.js';

export interface FollowUpReminderRunSummary {
  checkedCount: number;
  sentCount: number;
  skippedNoPhone: number;
  dispatched: Array<{ visitId: string; patientName: string; phone: string; badge: string }>;
}

/**
 * Finds approved consultations whose follow-up date is due within 24h (or already due),
 * sends a Care Card reminder via smsAdapter, marks followUpReminderSentAt, and logs audit.
 */
export async function runFollowUpReminders(hospitalId?: string): Promise<FollowUpReminderRunSummary> {
  const candidates = await Consultation.find({
    followUpDays: { $gt: 0 },
    approvedAt: { $exists: true },
    followUpReminderSentAt: { $exists: false },
  }).limit(100);

  const now = Date.now();
  const oneDayMs = 24 * 60 * 60 * 1000;
  let checkedCount = 0;
  let sentCount = 0;
  let skippedNoPhone = 0;
  const dispatched: FollowUpReminderRunSummary['dispatched'] = [];

  for (const consult of candidates) {
    if (!consult.approvedAt || !consult.followUpDays) continue;
    const dueMs = new Date(consult.approvedAt).getTime() + consult.followUpDays * oneDayMs;
    if (dueMs - now > oneDayMs) continue; // Not within 24h window yet

    const visitQuery: Record<string, unknown> = { _id: consult.visitId, state: 'COMPLETED' };
    if (hospitalId) visitQuery.hospitalId = hospitalId;
    const visit = await Visit.findOne(visitQuery).lean();
    if (!visit) continue;

    checkedCount += 1;
    const patient = await Patient.findById(visit.patientId).lean();
    if (!patient?.phone || !patient.consent?.givenAt) {
      skippedNoPhone += 1;
      continue;
    }

    const hospital = await Hospital.findById(visit.hospitalId).select('name').lean();
    const { token } = signCareCardToken({
      visitId: visit._id.toString(),
      patientId: patient._id.toString(),
      hospitalId: visit.hospitalId.toString(),
    });
    const careCardUrl = `${env.CLIENT_ORIGIN}/care-card/${token}`;
    const message = `Namaste ${patient.name}, reminder for your follow-up visit at ${hospital?.name || 'VaidyaVani Clinic'}. Care Card: ${careCardUrl}`;

    try {
      const delivery = await smsAdapter.send({
        to: patient.phone,
        message,
        channel: 'sms',
      });
      consult.followUpReminderSentAt = new Date();
      await consult.save();

      sentCount += 1;
      dispatched.push({
        visitId: visit._id.toString(),
        patientName: patient.name,
        phone: patient.phone,
        badge: delivery.badge,
      });

      await Notification.create({
        targetRole: 'receptionist',
        type: 'info',
        message: `Follow-up reminder sent to ${patient.name} (${delivery.badge}).`,
        entityType: 'Visit',
        entityId: visit._id,
        hospitalId: visit.hospitalId,
      });

      await writeAudit({
        actorId: (consult.approvedBy || visit.assignedDoctor || patient._id).toString(),
        role: 'admin',
        action: 'UPDATE',
        entityType: 'Consultation',
        entityId: consult._id.toString(),
        after: { followUpReminderSentAt: consult.followUpReminderSentAt, to: patient.phone },
        hospitalId: visit.hospitalId.toString(),
      });
    } catch (err) {
      console.error('Follow-up reminder dispatch failed:', err);
    }
  }

  return { checkedCount, sentCount, skippedNoPhone, dispatched };
}

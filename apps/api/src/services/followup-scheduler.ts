import { Consultation } from '../models/Consultation.js';
import { Visit } from '../models/Visit.js';
import { Patient } from '../models/Patient.js';
import { Hospital } from '../models/Hospital.js';
import { Notification } from '../models/Notification.js';
import { signCareCardToken } from './care-card.js';
import { smsAdapter } from './adapters.js';
import { writeAudit } from './audit.js';
import { env } from '../config/env.js';
import { getPrimaryClientOrigin } from './short-code.js';

export interface FollowUpReminderRunSummary {
  checkedCount: number;
  sentCount: number;
  skippedNoPhone: number;
  skippedQuietHours?: number;
  dispatched: Array<{ visitId: string; initials: string; phoneMask: string; badge: string }>;
}

function isHospitalQuietHours(timeZone = 'Asia/Kolkata', now = new Date()): boolean {
  try {
    const hourStr = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: '2-digit',
      hour12: false,
    }).format(now);
    const hour = Number(hourStr);
    // Quiet window 21:00 -> 07:00 IST (or clinic local time)
    return Number.isFinite(hour) && (hour >= 21 || hour < 7);
  } catch {
    return false;
  }
}

/**
 * Per-hospital scoped follow-up sweep (fixes D14 cross-tenant global limit starvation).
 * Respects clinic timezone quiet hours (21:00-07:00), checks granular consent,
 * and omits raw patient PII from AuditLog payloads.
 */
export async function runFollowUpReminders(
  hospitalId?: string,
  options?: { bypassQuietHours?: boolean },
): Promise<FollowUpReminderRunSummary> {
  const hospitals = hospitalId
    ? await Hospital.find({ _id: hospitalId }).select('name settings.timezone').lean()
    : await Hospital.find({}).select('name settings.timezone').lean();

  const now = Date.now();
  const oneDayMs = 24 * 60 * 60 * 1000;
  let checkedCount = 0;
  let sentCount = 0;
  let skippedNoPhone = 0;
  let skippedQuietHours = 0;
  const dispatched: FollowUpReminderRunSummary['dispatched'] = [];

  for (const hosp of hospitals) {
    const tz = hosp.settings?.timezone || 'Asia/Kolkata';
    if (!options?.bypassQuietHours && isHospitalQuietHours(tz)) {
      skippedQuietHours += 1;
      continue;
    }

    const completedVisits = await Visit.find({
      hospitalId: hosp._id,
      state: 'COMPLETED',
    })
      .select('_id patientId assignedDoctor hospitalId dailyToken shortToken')
      .sort({ createdAt: -1 })
      .limit(200)
      .lean();

    if (completedVisits.length === 0) continue;
    const visitById = new Map(completedVisits.map((v) => [v._id.toString(), v]));

    const candidates = await Consultation.find({
      visitId: { $in: completedVisits.map((v) => v._id) },
      followUpDays: { $gt: 0 },
      approvedAt: { $exists: true },
      followUpReminderSentAt: { $exists: false },
    }).limit(100);

    for (const consult of candidates) {
      if (!consult.approvedAt || !consult.followUpDays) continue;
      const dueMs = new Date(consult.approvedAt).getTime() + consult.followUpDays * oneDayMs;
      if (dueMs - now > oneDayMs) continue;

      const visit = visitById.get(consult.visitId.toString());
      if (!visit) continue;

      checkedCount += 1;
      const patient = await Patient.findOne({ _id: visit.patientId, hospitalId: hosp._id }).lean();
      const hasConsent = Boolean(patient?.consents?.notifications?.granted ?? patient?.consent?.givenAt);
      if (!patient?.phone || !hasConsent) {
        skippedNoPhone += 1;
        continue;
      }

      const { token } = signCareCardToken({
        visitId: visit._id.toString(),
        patientId: patient._id.toString(),
        hospitalId: hosp._id.toString(),
      });
      const careCardUrl = `${getPrimaryClientOrigin()}/care-card/${token}`;
      const message = `Namaste, reminder for your follow-up visit at ${hosp.name || 'VaidyaVani Clinic'}. Care Card: ${careCardUrl}`;

      try {
        const delivery = await smsAdapter.send({
          to: patient.phone,
          message,
          channel: 'sms',
        });
        consult.followUpReminderSentAt = new Date();
        await consult.save();

        const initials = String(patient.name || 'Patient')
          .split(/\s+/)
          .filter(Boolean)
          .map((w) => `${w[0].toUpperCase()}.`)
          .join(' ');
        const phoneMask = `***${patient.phone.slice(-4)}`;

        sentCount += 1;
        dispatched.push({
          visitId: visit._id.toString(),
          initials,
          phoneMask,
          badge: delivery.badge,
        });

        await Notification.create({
          targetRole: 'receptionist',
          type: 'info',
          message: `Follow-up reminder sent for ${visit.shortToken || visit.dailyToken || initials} (${delivery.badge}).`,
          entityType: 'Visit',
          entityId: visit._id,
          hospitalId: hosp._id,
        });

        await writeAudit({
          actorId: (consult.approvedBy || visit.assignedDoctor || patient._id).toString(),
          role: 'admin',
          action: 'UPDATE',
          entityType: 'Consultation',
          entityId: consult._id.toString(),
          after: {
            followUpReminderSentAt: consult.followUpReminderSentAt,
            visitId: visit._id.toString(),
            shortToken: visit.shortToken,
          },
          hospitalId: hosp._id.toString(),
        });
      } catch (err) {
        console.error('Follow-up reminder dispatch failed:', err);
      }
    }
  }

  return { checkedCount, sentCount, skippedNoPhone, skippedQuietHours, dispatched };
}

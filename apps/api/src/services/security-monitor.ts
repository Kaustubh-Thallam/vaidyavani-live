// ══════════════════════════════════════════════
// Priority-Gaming & Safety-Override Security Monitor
// Alerts Admin when a clinician:
//   (1) marks > 30% of >= 10 visits P1/P2 in the rolling 24h window, OR
//   (2) triggers >= 3 safety overrides in the rolling 8h shift window.
// ══════════════════════════════════════════════

import { Types } from 'mongoose';
import { AuditLog } from '../models/AuditLog.js';
import { Notification } from '../models/Notification.js';
import { User } from '../models/User.js';

export interface SecurityAlertItem {
  rule: 'PRIORITY_GAMING_SPIKE' | 'EXCESSIVE_SAFETY_OVERRIDES';
  severity: 'high' | 'medium';
  clinicianId: string;
  clinicianName: string;
  clinicianRole: string;
  metricValue: number;
  thresholdLabel: string;
  details: string;
}

export async function evaluatePriorityGamingAlerts(hospitalId: string): Promise<{
  checkedAt: string;
  alerts: SecurityAlertItem[];
}> {
  const hObjId = new Types.ObjectId(hospitalId);
  const now = Date.now();
  const since24h = new Date(now - 24 * 3600_000);
  const since8h = new Date(now - 8 * 3600_000);

  const [priorityStats, overrideStats] = await Promise.all([
    AuditLog.aggregate([
      {
        $match: {
          hospitalId: hObjId,
          entityType: 'Visit',
          action: 'UPDATE',
          createdAt: { $gte: since24h },
          'after.priorityLevel': { $in: ['P1', 'P2', 'P3', 'P4', 'P5'] },
        },
      },
      {
        $group: {
          _id: '$actorId',
          total: { $sum: 1 },
          highCount: {
            $sum: {
              $cond: [{ $in: ['$after.priorityLevel', ['P1', 'P2']] }, 1, 0],
            },
          },
        },
      },
      { $match: { total: { $gte: 10 } } },
    ]),
    AuditLog.aggregate([
      {
        $match: {
          hospitalId: hObjId,
          action: 'OVERRIDE',
          createdAt: { $gte: since8h },
        },
      },
      {
        $group: {
          _id: '$actorId',
          overrideCount: { $sum: 1 },
        },
      },
      { $match: { overrideCount: { $gte: 3 } } },
    ]),
  ]);

  const flaggedIds = new Set<string>();
  for (const row of priorityStats) {
    if (row.highCount / row.total > 0.3) flaggedIds.add(String(row._id));
  }
  for (const row of overrideStats) {
    flaggedIds.add(String(row._id));
  }

  const users = flaggedIds.size > 0
    ? await User.find({ _id: { $in: Array.from(flaggedIds) }, hospitalId: hObjId })
      .select('name role')
      .lean()
    : [];
  const userMap = new Map(users.map((u) => [u._id.toString(), u]));

  const alerts: SecurityAlertItem[] = [];
  for (const row of priorityStats) {
    const pct = Math.round((row.highCount / row.total) * 100);
    if (row.highCount / row.total > 0.3) {
      const uid = String(row._id);
      const u = userMap.get(uid);
      alerts.push({
        rule: 'PRIORITY_GAMING_SPIKE',
        severity: 'high',
        clinicianId: uid,
        clinicianName: u?.name || `Staff ${uid.slice(-4)}`,
        clinicianRole: u?.role || 'clinician',
        metricValue: pct,
        thresholdLabel: '>30% P1/P2 across >=10 visits (24h)',
        details: `${pct}% (${row.highCount}/${row.total}) priority upgrades marked P1/P2 in last 24h.`,
      });
    }
  }

  for (const row of overrideStats) {
    const uid = String(row._id);
    const u = userMap.get(uid);
    alerts.push({
      rule: 'EXCESSIVE_SAFETY_OVERRIDES',
      severity: 'high',
      clinicianId: uid,
      clinicianName: u?.name || `Staff ${uid.slice(-4)}`,
      clinicianRole: u?.role || 'clinician',
      metricValue: row.overrideCount,
      thresholdLabel: '>=3 safety overrides in 8h shift',
      details: `${row.overrideCount} safety/teach-back overrides logged in rolling 8h shift window.`,
    });
  }

  return {
    checkedAt: new Date(now).toISOString(),
    alerts,
  };
}

export async function checkAndNotifyPriorityGaming(hospitalId: string, actorId?: string): Promise<SecurityAlertItem[]> {
  try {
    const { alerts } = await evaluatePriorityGamingAlerts(hospitalId);
    const matching = actorId ? alerts.filter((a) => a.clinicianId === actorId) : alerts;
    const cutoff = new Date(Date.now() - 2 * 3600_000);

    for (const alert of matching) {
      const exists = await Notification.exists({
        hospitalId,
        targetRole: 'admin',
        type: 'warning',
        createdAt: { $gte: cutoff },
        message: { $regex: alert.rule },
      });
      if (!exists) {
        await Notification.create({
          hospitalId,
          targetRole: 'admin',
          type: 'warning',
          message: `Security Alert [${alert.rule}]: ${alert.clinicianName} — ${alert.details}`,
          entityType: 'AuditLog',
        });
      }
    }
    return alerts;
  } catch {
    return [];
  }
}

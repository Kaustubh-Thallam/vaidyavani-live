// ══════════════════════════════════════════════
// Real Insights & Pilot Comparison Analytics
// All metrics computed directly from MongoDB records.
// Missing / zero-sample metrics return null ("Needs more data").
// ══════════════════════════════════════════════

import { DESKS, LANGUAGES, isCarryoverVisit } from '@vaidyavani/shared';
import { Visit } from '../models/Visit.js';
import { Vitals } from '../models/Vitals.js';
import { VoiceEvent } from '../models/VoiceEvent.js';
import { LabResult } from '../models/LabResult.js';
import { AuditLog } from '../models/AuditLog.js';
import { Drug } from '../models/Drug.js';
import { Dispense } from '../models/Dispense.js';
import { DoseReminder } from '../models/DoseReminder.js';
import { EtaSnapshot } from '../models/EtaSnapshot.js';
import { NotificationOutbox } from '../models/NotificationOutbox.js';
import { Hospital, type IPilotBaseline } from '../models/Hospital.js';
import { applyBranchFilter, normalizeBranchCode } from '../utils/branch-filter.js';

export interface VoiceBenchmarkBucket {
  events: number;
  avgLatencyMs: number | null;
  correctionRatePct: number | null;
  lowConfidenceEvents: number;
}

export interface DeskDurationMetric {
  key: keyof IPilotBaseline;
  label: string;
  avgSec: number | null;
  sampleSize: number;
}

export interface InsightsReport {
  telemetryMode: 'live' | 'all';
  branchCode: string | null;
  branches: Array<{ code: string; name: string; active: boolean }>;
  demoSeedCounts: {
    visits: number;
    voiceEvents: number;
  };
  dateRange: { from: string | null; to: string | null };
  summary: {
    totalVisits: number;
    completedVisits: number;
    abandonedVisits: number;
    activeVisits: number;
    liveActiveVisits: number;
    carryoverActiveVisits: number;
    patientsPerHour: number | null;
    avgQueueWaitSec: number | null;
    queueWaitSampleSize: number;
  };
  deskTimes: DeskDurationMetric[];
  voiceVsTyped: {
    voiceVitals: number;
    typedVitals: number;
    voicePct: number | null;
    totalVoiceEvents: number;
    totalExtractedFields: number;
    totalEditedFields: number;
    correctionRatePct: number | null;
    wisprFlowEvents: number;
    browserSttEvents: number;
    serverSttEvents: number;
    totalFieldsAutoFilled: number;
    totalTapsSaved: number;
    estimatedMinutesSaved: number;
  };
  safetyFlags: {
    criticalVitalsVisits: number;
    urgentVitalsVisits: number;
    abnormalLabResults: number;
    criticalLabResults: number;
    safetyOverrides: number;
    total: number;
  };
  stockHealth: {
    totalDrugs: number;
    healthyCount: number;
    lowStockCount: number;
    outOfStockCount: number;
    verifiedCount: number;
    unverifiedCount: number;
    deprecatedCount: number;
    verifiedPct: number | null;
    lowStockItems: Array<{ code: string; name: string; stock: number; reorderLevel: number }>;
  };
  voiceBenchmarks: {
    byLanguage: Array<{ language: string } & VoiceBenchmarkBucket>;
    byDesk: Array<{ desk: string } & VoiceBenchmarkBucket>;
    byProvider: Array<{ provider: string } & VoiceBenchmarkBucket>;
  };
  waitPromiseAccuracy: {
    sampleSize: number;
    withinP80Pct: number | null;
    meanAbsErrorMin: number | null;
  };
  dawaSaathi: {
    totalDispensed: number;
    kitMix: { A: number; B: number; C: number };
    teachBackEligible: number;
    teachBackPassedCount: number;
    teachBackFirstAttemptPct: number | null;
    remindersSentOrAcked: number;
    remindersAcked: number;
    reminderAckPct: number | null;
    caregiverEscalations: number;
    ivrMedicationRecoveries: number;
    adherenceNote: string;
  };
  noShowStats: {
    noShowCount: number;
    recoveredCount: number;
    recoveryRatePct: number | null;
  };
  modelledMessagingCost: {
    isEstimate: true;
    whatsappSent: number;
    smsSent: number;
    voiceCallsSent: number;
    totalEstimatedInr: number;
    costPerVisitInr: number | null;
    unitRatesInr: { whatsapp: number; sms: number; voice: number };
    disclaimer: string;
  };
}

function summarizeVoiceBucket(events: any[]): VoiceBenchmarkBucket {
  if (events.length === 0) {
    return { events: 0, avgLatencyMs: null, correctionRatePct: null, lowConfidenceEvents: 0 };
  }
  const latencies = events.map((e) => e.latencyMs).filter((ms): ms is number => typeof ms === 'number' && ms >= 0);
  let extracted = 0;
  let edited = 0;
  let lowConf = 0;
  for (const ev of events) {
    const ext = ev.extractedJson
      ? Object.keys(ev.extractedJson).filter((k) => ev.extractedJson[k] !== null && ev.extractedJson[k] !== undefined)
      : [];
    extracted += ext.length;
    edited += ev.editedFields?.length || 0;
    const confs = Object.values(ev.confidenceByField || {}).filter((v): v is number => typeof v === 'number');
    if (confs.some((c) => c < 0.7)) lowConf += 1;
  }
  return {
    events: events.length,
    avgLatencyMs: avgOrNull(latencies),
    correctionRatePct: extracted > 0 ? Math.min(100, Math.round((edited / extracted) * 100)) : null,
    lowConfidenceEvents: lowConf,
  };
}

function diffSec(a?: Date | string, b?: Date | string): number | null {
  if (!a || !b) return null;
  const ms = new Date(b).getTime() - new Date(a).getTime();
  if (!Number.isFinite(ms) || ms < 0) return null;
  return Math.round(ms / 1000);
}

function avgOrNull(values: number[]): number | null {
  if (values.length === 0) return null;
  return Math.round(values.reduce((sum, v) => sum + v, 0) / values.length);
}

export async function computeHospitalInsights(params: {
  hospitalId: string;
  from?: Date;
  to?: Date;
  telemetry?: 'live' | 'all';
  branchCode?: string;
}): Promise<InsightsReport> {
  const { hospitalId, from, to, telemetry = 'live' } = params;
  const normalizedBranch = normalizeBranchCode(params.branchCode);

  const visitFilter: Record<string, any> = { hospitalId };
  const dateFilter: Record<string, any> = {};
  if (from) dateFilter.$gte = from;
  if (to) dateFilter.$lte = to;
  if (from || to) visitFilter.createdAt = dateFilter;
  if (telemetry === 'live') visitFilter.isDemoSeed = { $ne: true };
  applyBranchFilter(visitFilter, normalizedBranch);

  const eventFilter: Record<string, any> = { hospitalId };
  if (from || to) eventFilter.createdAt = dateFilter;
  if (telemetry === 'live') eventFilter.isDemoSeed = { $ne: true };

  const [hospitalDoc, visits, demoSeedVisitsCount, demoSeedEventsCount] = await Promise.all([
    Hospital.findById(hospitalId).select('settings.branches').lean(),
    Visit.find(visitFilter).sort({ createdAt: 1 }).lean(),
    Visit.countDocuments(applyBranchFilter({ hospitalId, isDemoSeed: true }, normalizedBranch)),
    VoiceEvent.countDocuments({ hospitalId, isDemoSeed: true }),
  ]);
  const visitIds = visits.map((v) => v._id);
  const branches = (hospitalDoc?.settings?.branches || [{ code: 'MAIN', name: 'Main OPD Campus', active: true }]).map(
    (b: any) => ({
      code: String(b.code || 'MAIN'),
      name: String(b.name || b.code || 'Main OPD Campus'),
      active: b.active !== false,
    }),
  );

  const branchScopedVisitFilter = normalizedBranch ? { visitId: { $in: visitIds } } : {};

  const [vitalsList, voiceEvents, labResults, auditOverrides, ivrMedRecoveries, drugs, settledSnapshots, dispenses, doseReminders, sentOutbox] = await Promise.all([
    visitIds.length ? Vitals.find({ visitId: { $in: visitIds } }).lean() : Promise.resolve([]),
    VoiceEvent.find(eventFilter).lean(),
    visitIds.length ? LabResult.find({ visitId: { $in: visitIds } }).lean() : Promise.resolve([]),
    AuditLog.countDocuments({
      hospitalId,
      action: 'OVERRIDE',
      ...(from || to ? { createdAt: dateFilter } : {}),
    }),
    AuditLog.countDocuments({
      hospitalId,
      reason: 'IVR_MED_RECOVERY',
      ...(from || to ? { createdAt: dateFilter } : {}),
    }),
    Drug.find({ hospitalId }).sort({ stock: 1 }).lean(),
    EtaSnapshot.find({
      hospitalId,
      actualCalledAt: { $exists: true },
      ...(telemetry === 'live' ? { isDemoSeed: { $ne: true } } : {}),
      ...(from || to ? { createdAt: dateFilter } : {}),
      ...branchScopedVisitFilter,
    }).select('withinP80 errorMinutes').lean(),
    visitIds.length ? Dispense.find({ visitId: { $in: visitIds } }).select('kitLevel teachBack').lean() : Promise.resolve([]),
    DoseReminder.find({
      hospitalId,
      ...(telemetry === 'live' ? { isDemoSeed: { $ne: true } } : {}),
      ...(from || to ? { createdAt: dateFilter } : {}),
      ...branchScopedVisitFilter,
    }).select('status escalatedAt').lean(),
    NotificationOutbox.find({
      hospitalId,
      status: { $in: ['sent', 'delivered'] },
      ...(telemetry === 'live' ? { isDemoSeed: { $ne: true } } : {}),
      ...(from || to ? { createdAt: dateFilter } : {}),
      ...branchScopedVisitFilter,
    }).select('channel').lean(),
  ]);

  // 1. Summary & patients/hour (separate >24h carryover visits cleanly)
  const nowMs = Date.now();
  const totalVisits = visits.length;
  const completedVisits = visits.filter((v) => v.state === 'COMPLETED').length;
  const abandonedVisits = visits.filter((v) => v.state === 'ABANDONED').length;
  const activeVisitsList = visits.filter((v) => v.state !== 'COMPLETED' && v.state !== 'ABANDONED' && v.state !== 'NO_SHOW');
  const activeVisits = activeVisitsList.length;
  const carryoverActiveVisits = activeVisitsList.filter((v) => isCarryoverVisit(v as any, nowMs)).length;
  const liveActiveVisits = activeVisits - carryoverActiveVisits;

  let patientsPerHour: number | null = null;
  if (visits.length >= 2) {
    const firstMs = new Date(visits[0].createdAt).getTime();
    const lastMs = new Date(visits[visits.length - 1].createdAt).getTime();
    const hours = Math.max(1, (lastMs - firstMs) / 3_600_000);
    patientsPerHour = Number((visits.length / hours).toFixed(1));
  }

  // 2. Per-desk average durations from Visit.timestamps
  const buckets: Record<keyof IPilotBaseline, number[]> = {
    receptionToTriage: [],
    triageToDoctor: [],
    doctorConsult: [],
    labTurnaround: [],
    pharmacyDispense: [],
    billingSettlement: [],
  };

  const waitDurations: number[] = [];

  for (const v of visits) {
    const ts = (v.timestamps || {}) as Record<string, Date | string | undefined>;

    const dRegTri = diffSec(ts.REGISTERED, ts.TRIAGED);
    if (dRegTri !== null) { buckets.receptionToTriage.push(dRegTri); waitDurations.push(dRegTri); }

    const dTriDoc = diffSec(ts.TRIAGED, ts.WITH_DOCTOR);
    if (dTriDoc !== null) { buckets.triageToDoctor.push(dTriDoc); waitDurations.push(dTriDoc); }

    const docExit = ts.LAB_PENDING || ts.PHARMACY;
    const dDoc = diffSec(ts.WITH_DOCTOR, docExit);
    if (dDoc !== null) buckets.doctorConsult.push(dDoc);

    const dLab = diffSec(ts.LAB_PENDING, ts.DOCTOR_REVIEW);
    if (dLab !== null) { buckets.labTurnaround.push(dLab); waitDurations.push(dLab); }

    const dPharm = diffSec(ts.PHARMACY, ts.BILLING);
    if (dPharm !== null) buckets.pharmacyDispense.push(dPharm);

    const dBill = diffSec(ts.BILLING, ts.COMPLETED);
    if (dBill !== null) buckets.billingSettlement.push(dBill);
  }

  const deskTimes: DeskDurationMetric[] = [
    { key: 'receptionToTriage', label: 'Reception -> Triage', avgSec: avgOrNull(buckets.receptionToTriage), sampleSize: buckets.receptionToTriage.length },
    { key: 'triageToDoctor', label: 'Triage wait -> Doctor', avgSec: avgOrNull(buckets.triageToDoctor), sampleSize: buckets.triageToDoctor.length },
    { key: 'doctorConsult', label: 'Doctor consultation', avgSec: avgOrNull(buckets.doctorConsult), sampleSize: buckets.doctorConsult.length },
    { key: 'labTurnaround', label: 'Lab turnaround', avgSec: avgOrNull(buckets.labTurnaround), sampleSize: buckets.labTurnaround.length },
    { key: 'pharmacyDispense', label: 'Pharmacy dispensing', avgSec: avgOrNull(buckets.pharmacyDispense), sampleSize: buckets.pharmacyDispense.length },
    { key: 'billingSettlement', label: 'Billing & settlement', avgSec: avgOrNull(buckets.billingSettlement), sampleSize: buckets.billingSettlement.length },
  ];

  // 3. Voice vs typed + AI correction rate
  const voiceVitals = vitalsList.filter((v) => v.source === 'voice').length;
  const typedVitals = vitalsList.filter((v) => v.source === 'typed').length;
  const totalVitals = voiceVitals + typedVitals;
  const voicePct = totalVitals > 0 ? Math.round((voiceVitals / totalVitals) * 100) : null;

  let totalExtractedFields = 0;
  let totalEditedFields = 0;
  let wisprFlowEvents = 0;
  let browserSttEvents = 0;
  let serverSttEvents = 0;
  let totalFieldsAutoFilled = 0;
  let totalTapsSaved = 0;
  for (const ev of voiceEvents) {
    const ext = ev.extractedJson ? Object.keys(ev.extractedJson).filter((k) => ev.extractedJson![k] !== null && ev.extractedJson![k] !== undefined) : [];
    totalExtractedFields += ext.length;
    totalEditedFields += ev.editedFields?.length || 0;
    const filled = typeof (ev as any).fieldsFilledCount === 'number' ? (ev as any).fieldsFilledCount : ext.length;
    totalFieldsAutoFilled += filled;
    const taps = typeof (ev as any).estimatedTapsSaved === 'number' ? (ev as any).estimatedTapsSaved : filled * 2;
    totalTapsSaved += taps;
    const src = (ev as any).inputSource;
    if (src === 'wispr_flow' || ev.provider === 'wispr-flow') wisprFlowEvents += 1;
    else if (src === 'server_stt') serverSttEvents += 1;
    else browserSttEvents += 1;
  }
  const estimatedMinutesSaved = Math.round((totalTapsSaved * 2.5) / 60 * 10) / 10;
  const correctionRatePct = totalExtractedFields > 0
    ? Math.min(100, Math.round((totalEditedFields / totalExtractedFields) * 100))
    : null;

  // 4. Safety flags caught
  const criticalVitalsVisits = visits.filter((v) => v.priority === 'CRITICAL').length;
  const urgentVitalsVisits = visits.filter((v) => v.priority === 'URGENT').length;
  const abnormalLabResults = labResults.filter((l) => l.flag === 'high' || l.flag === 'low').length;
  const criticalLabResults = labResults.filter((l) => l.flag === 'critical').length;

  // 5. Stock health + formulary governance
  const outOfStockCount = drugs.filter((d) => d.stock === 0).length;
  const verifiedCount = drugs.filter((d) => d.clinicalStatus === 'verified').length;
  const deprecatedCount = drugs.filter((d) => d.clinicalStatus === 'deprecated').length;
  const unverifiedCount = drugs.length - verifiedCount - deprecatedCount;
  const lowStockItems = drugs
    .filter((d) => d.stock <= d.reorderLevel)
    .map((d) => ({ code: d.code, name: d.name, stock: d.stock, reorderLevel: d.reorderLevel }));

  // 6. Voice & extraction benchmarks grouped by language, desk, and provider
  const byLanguage = LANGUAGES.map((language) => ({
    language,
    ...summarizeVoiceBucket(voiceEvents.filter((ev) => ev.language === language)),
  }));
  const byDesk = DESKS.map((desk) => ({
    desk,
    ...summarizeVoiceBucket(voiceEvents.filter((ev) => ev.desk === desk)),
  }));
  const providers = Array.from(new Set(voiceEvents.map((ev) => ev.provider || 'unspecified')));
  const byProvider = providers.map((provider) => ({
    provider,
    ...summarizeVoiceBucket(voiceEvents.filter((ev) => (ev.provider || 'unspecified') === provider)),
  }));

  const etaSampleSize = settledSnapshots.length;
  const withinP80Pct = etaSampleSize >= 30
    ? Math.round((settledSnapshots.filter((s) => s.withinP80).length / etaSampleSize) * 100)
    : null;
  const meanAbsErrorMin = etaSampleSize >= 30
    ? Math.round((settledSnapshots.reduce((sum, s) => sum + Math.abs(s.errorMinutes ?? 0), 0) / etaSampleSize) * 10) / 10
    : null;

  // 7. Dawa Saathi adherence & kit analytics (minimum n=10 sample guard -> null "Needs more data")
  const kitMix = { A: 0, B: 0, C: 0 };
  let teachBackEligible = 0;
  let teachBackPassedCount = 0;
  for (const d of dispenses) {
    const k = ((d as any).kitLevel || 'A') as 'A' | 'B' | 'C';
    if (k === 'A' || k === 'B' || k === 'C') kitMix[k] += 1;
    const tb = (d as any).teachBack;
    if (tb?.status) {
      teachBackEligible += 1;
      if (tb.status === 'passed' || tb.status === 'demonstrated') teachBackPassedCount += 1;
    }
  }
  const teachBackFirstAttemptPct = teachBackEligible >= 10
    ? Math.round((teachBackPassedCount / teachBackEligible) * 100)
    : null;

  const remindersSentOrAcked = doseReminders.filter((r: any) =>
    ['sent', 'escalated', 'acknowledged'].includes(r.status),
  ).length;
  const remindersAcked = doseReminders.filter((r: any) => r.status === 'acknowledged').length;
  const caregiverEscalations = doseReminders.filter((r: any) => r.status === 'escalated' || Boolean(r.escalatedAt)).length;
  const reminderAckPct = remindersSentOrAcked >= 10
    ? Math.round((remindersAcked / remindersSentOrAcked) * 100)
    : null;

  const noShowCount = visits.filter((v: any) => v.state === 'NO_SHOW' || Boolean(v.noShowAt)).length;
  const recoveredCount = visits.filter(
    (v: any) => Boolean(v.noShowAt) && v.state !== 'NO_SHOW' && v.state !== 'ABANDONED',
  ).length;
  const recoveryRatePct = noShowCount >= 5 ? Math.round((recoveredCount / noShowCount) * 100) : null;

  const unitRatesInr = { whatsapp: 0.15, sms: 0.18, voice: 0.6 };
  const whatsappSent = sentOutbox.filter((o: any) => o.channel === 'whatsapp').length;
  const smsSent = sentOutbox.filter((o: any) => o.channel === 'sms').length;
  const voiceCallsSent = sentOutbox.filter((o: any) => o.channel === 'voice').length;
  const totalEstimatedInr = Math.round(
    (whatsappSent * unitRatesInr.whatsapp + smsSent * unitRatesInr.sms + voiceCallsSent * unitRatesInr.voice) * 100,
  ) / 100;
  const costPerVisitInr = totalVisits > 0 ? Math.round((totalEstimatedInr / totalVisits) * 100) / 100 : null;

  return {
    telemetryMode: telemetry,
    branchCode: normalizedBranch || null,
    branches,
    demoSeedCounts: {
      visits: demoSeedVisitsCount,
      voiceEvents: demoSeedEventsCount,
    },
    dateRange: { from: from ? from.toISOString() : null, to: to ? to.toISOString() : null },
    summary: {
      totalVisits,
      completedVisits,
      abandonedVisits,
      activeVisits,
      liveActiveVisits,
      carryoverActiveVisits,
      patientsPerHour,
      avgQueueWaitSec: avgOrNull(waitDurations),
      queueWaitSampleSize: waitDurations.length,
    },
    deskTimes,
    voiceVsTyped: {
      voiceVitals,
      typedVitals,
      voicePct,
      totalVoiceEvents: voiceEvents.length,
      totalExtractedFields,
      totalEditedFields,
      correctionRatePct,
      wisprFlowEvents,
      browserSttEvents,
      serverSttEvents,
      totalFieldsAutoFilled,
      totalTapsSaved,
      estimatedMinutesSaved,
    },
    safetyFlags: {
      criticalVitalsVisits,
      urgentVitalsVisits,
      abnormalLabResults,
      criticalLabResults,
      safetyOverrides: auditOverrides,
      total: criticalVitalsVisits + urgentVitalsVisits + abnormalLabResults + criticalLabResults + auditOverrides,
    },
    stockHealth: {
      totalDrugs: drugs.length,
      healthyCount: drugs.length - lowStockItems.length,
      lowStockCount: lowStockItems.length,
      outOfStockCount,
      verifiedCount,
      unverifiedCount,
      deprecatedCount,
      verifiedPct: drugs.length > 0 ? Math.round((verifiedCount / drugs.length) * 100) : null,
      lowStockItems,
    },
    voiceBenchmarks: {
      byLanguage,
      byDesk,
      byProvider,
    },
    waitPromiseAccuracy: {
      sampleSize: etaSampleSize,
      withinP80Pct,
      meanAbsErrorMin,
    },
    dawaSaathi: {
      totalDispensed: dispenses.length,
      kitMix,
      teachBackEligible,
      teachBackPassedCount,
      teachBackFirstAttemptPct,
      remindersSentOrAcked,
      remindersAcked,
      reminderAckPct,
      caregiverEscalations,
      ivrMedicationRecoveries: ivrMedRecoveries,
      adherenceNote: 'Adherence improvement is a pilot measurement hypothesis (minimum n=10 required before reporting percentage).',
    },
    noShowStats: {
      noShowCount,
      recoveredCount,
      recoveryRatePct,
    },
    modelledMessagingCost: {
      isEstimate: true,
      whatsappSent,
      smsSent,
      voiceCallsSent,
      totalEstimatedInr,
      costPerVisitInr,
      unitRatesInr,
      disclaimer: 'Estimated from public India rate cards (WhatsApp ~₹0.15, DLT SMS ~₹0.18, IVR Voice ~₹0.60); not billed invoices.',
    },
  };
}

export async function getPilotReportData(params: { hospitalId: string; from?: Date; to?: Date; telemetry?: 'live' | 'all'; branchCode?: string }) {
  const [insights, hospital] = await Promise.all([
    computeHospitalInsights(params),
    Hospital.findById(params.hospitalId).lean(),
  ]);

  const baseline: IPilotBaseline = hospital?.settings?.pilotBaselineSec || {};
  const rows = insights.deskTimes.map((d) => {
    const baseSec = baseline[d.key] ?? null;
    const measuredSec = d.avgSec;
    let savedSec: number | null = null;
    let savedPct: number | null = null;
    if (baseSec !== null && baseSec > 0 && measuredSec !== null) {
      savedSec = baseSec - measuredSec;
      savedPct = Math.round((savedSec / baseSec) * 100);
    }
    return {
      key: d.key,
      label: d.label,
      baselineSec: baseSec,
      measuredSec,
      savedSec,
      savedPct,
      sampleSize: d.sampleSize,
    };
  });

  return {
    hospitalName: hospital?.name || 'Hospital',
    generatedAt: new Date().toISOString(),
    branchCode: insights.branchCode,
    branches: insights.branches,
    baseline,
    summary: insights.summary,
    voiceVsTyped: insights.voiceVsTyped,
    waitPromiseAccuracy: insights.waitPromiseAccuracy,
    noShowStats: insights.noShowStats,
    dawaSaathi: insights.dawaSaathi,
    modelledMessagingCost: insights.modelledMessagingCost,
    rows,
  };
}

function csvCell(val: string | number | null | undefined): string {
  const str = val === null || val === undefined ? 'Needs more data' : String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function insightsToCsv(report: InsightsReport): string {
  const lines: string[] = [];
  lines.push('Metric,Value,Details');
  lines.push(['Total visits', report.summary.totalVisits, 'All states'].map(csvCell).join(','));
  lines.push(['Completed visits', report.summary.completedVisits, ''].map(csvCell).join(','));
  lines.push(['Patients per hour', report.summary.patientsPerHour, 'Measured span'].map(csvCell).join(','));
  lines.push(['Avg queue wait (sec)', report.summary.avgQueueWaitSec, `n=${report.summary.queueWaitSampleSize}`].map(csvCell).join(','));
  lines.push(['Voice vitals (%)', report.voiceVsTyped.voicePct, `${report.voiceVsTyped.voiceVitals} voice / ${report.voiceVsTyped.typedVitals} typed`].map(csvCell).join(','));
  lines.push(['AI correction rate (%)', report.voiceVsTyped.correctionRatePct, `${report.voiceVsTyped.totalEditedFields} edited / ${report.voiceVsTyped.totalExtractedFields} extracted`].map(csvCell).join(','));
  lines.push(['Safety flags caught', report.safetyFlags.total, `Critical vitals: ${report.safetyFlags.criticalVitalsVisits}; Critical labs: ${report.safetyFlags.criticalLabResults}`].map(csvCell).join(','));
  lines.push(['Low stock drugs', report.stockHealth.lowStockCount, `Total formulary: ${report.stockHealth.totalDrugs}`].map(csvCell).join(','));
  lines.push(['Wait-promise accuracy (%)', report.waitPromiseAccuracy.withinP80Pct, `n=${report.waitPromiseAccuracy.sampleSize} (min 30)`].map(csvCell).join(','));
  lines.push(['Dawa Saathi Kit mix', `${report.dawaSaathi.kitMix.A}/${report.dawaSaathi.kitMix.B}/${report.dawaSaathi.kitMix.C}`, `Total dispensed: ${report.dawaSaathi.totalDispensed} (A/B/C)`].map(csvCell).join(','));
  lines.push(['Counter teach-back pass (%)', report.dawaSaathi.teachBackFirstAttemptPct, `n=${report.dawaSaathi.teachBackEligible} (min 10)`].map(csvCell).join(','));
  lines.push(['Dose reminder ack (%)', report.dawaSaathi.reminderAckPct, `n=${report.dawaSaathi.remindersSentOrAcked} (min 10)`].map(csvCell).join(','));
  lines.push(['Caregiver escalations', report.dawaSaathi.caregiverEscalations, 'Unacked >=90m doses'].map(csvCell).join(','));
  lines.push(['IVR lost-envelope recoveries', report.dawaSaathi.ivrMedicationRecoveries, 'Spoken EN/HI/TE medication lookups'].map(csvCell).join(','));
  lines.push('');
  lines.push('Desk Stage,Average Time (sec),Sample Size (n)');
  for (const d of report.deskTimes) {
    lines.push([d.label, d.avgSec, d.sampleSize].map(csvCell).join(','));
  }
  return lines.join('\r\n');
}


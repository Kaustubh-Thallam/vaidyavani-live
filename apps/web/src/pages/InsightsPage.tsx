import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { AppLayout } from '../components/AppLayout';
import { Card, CardTitle } from '../components/Card';
import { StatCard } from '../components/StatCard';
import { Button } from '../components/Button';
import { Badge } from '../components/Badge';
import { Skeleton } from '../components/Skeleton';
import { EmptyState } from '../components/EmptyState';
import { ErrorState } from '../components/ErrorState';
import { getInsights, getInsightsCsvUrl, getSystemMetrics } from '../lib/api-actions';
import {
  BarChart3, Download, Users, Clock, Mic, ShieldAlert,
  PackageCheck, FileBarChart, Sparkles,
} from 'lucide-react';

function fmtSec(sec: number | null): string {
  if (sec === null) return 'Needs more data';
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s ? `${m}m ${s}s` : `${m}m`;
}

export function InsightsPage() {
  const navigate = useNavigate();
  const [preset, setPreset] = useState<'all' | 'today' | '7d' | '30d'>('all');
  const [telemetry, setTelemetry] = useState<'live' | 'all'>('live');
  const [branchCode, setBranchCode] = useState<string>('');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const rangeParams = (() => {
    const base = { telemetry, ...(branchCode ? { branchCode } : {}) };
    if (customFrom || customTo) return { ...base, from: customFrom || undefined, to: customTo || undefined };
    const now = new Date();
    if (preset === 'today') {
      const start = new Date(); start.setHours(0, 0, 0, 0);
      return { ...base, from: start.toISOString(), to: now.toISOString() };
    }
    if (preset === '7d') {
      return { ...base, from: new Date(now.getTime() - 7 * 86400_000).toISOString(), to: now.toISOString() };
    }
    if (preset === '30d') {
      return { ...base, from: new Date(now.getTime() - 30 * 86400_000).toISOString(), to: now.toISOString() };
    }
    return base;
  })();

  const q = useQuery({
    queryKey: ['admin-insights', rangeParams],
    queryFn: () => getInsights(rangeParams) as Promise<any>,
  });
  const metricsQ = useQuery({
    queryKey: ['admin-metrics'],
    queryFn: () => getSystemMetrics() as Promise<any>,
  });

  const data = q.data;
  const sysMetrics = metricsQ.data;
  const maxDeskSec = Math.max(
    60,
    ...(data?.deskTimes || []).map((d: any) => d.avgSec || 0),
  );

  return (
    <AppLayout title="Insights" subtitle="Operational metrics measured directly from visit & voice logs">
      <div className="space-y-6">
        {/* Filter + Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(['all', 'today', '7d', '30d'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => { setPreset(p); setCustomFrom(''); setCustomTo(''); }}
                className={`px-3 py-2 rounded-xl text-xs font-medium border transition-colors min-h-[40px] ${
                  preset === p && !customFrom && !customTo
                    ? 'bg-primary text-white border-primary'
                    : 'bg-white dark:bg-dark-card border-border dark:border-dark-border hover:border-primary/40'
                }`}
              >
                {p === 'all' ? 'All data' : p === 'today' ? 'Today' : p === '7d' ? 'Last 7 days' : 'Last 30 days'}
              </button>
            ))}
            <input
              type="date"
              aria-label="From date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="px-3 py-2 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-card text-xs min-h-[40px]"
            />
            <input
              type="date"
              aria-label="To date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="px-3 py-2 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-card text-xs min-h-[40px]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter insights by branch"
              value={branchCode}
              onChange={(e) => setBranchCode(e.target.value)}
              className="px-3 py-2 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-card text-xs min-h-[40px]"
            >
              <option value="">All branches</option>
              {(data?.branches || [{ code: 'MAIN', name: 'Main OPD Campus' }]).map((b: any) => (
                <option key={b.code} value={b.code}>{b.code} — {b.name}</option>
              ))}
            </select>

            <div className="inline-flex rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-card p-1 text-xs">
              <button
                type="button"
                onClick={() => setTelemetry('live')}
                className={`px-2.5 py-1 rounded-lg font-medium ${
                  telemetry === 'live'
                    ? 'bg-primary text-white dark:bg-dark-primary dark:text-dark-bg'
                    : 'text-ink/75 dark:text-dark-ink/75'
                }`}
              >
                Live clinic only
              </button>
              <button
                type="button"
                onClick={() => setTelemetry('all')}
                className={`px-2.5 py-1 rounded-lg font-medium ${
                  telemetry === 'all'
                    ? 'bg-primary text-white dark:bg-dark-primary dark:text-dark-bg'
                    : 'text-ink/75 dark:text-dark-ink/75'
                }`}
              >
                Include demo seed
              </button>
            </div>
            <Button variant="secondary" size="sm" icon={<FileBarChart size={15} />} onClick={() => navigate('/pilot-report')}>
              Pilot report
            </Button>
            <a
              href={getInsightsCsvUrl(rangeParams)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium bg-primary text-white hover:bg-primary/90 min-h-[40px]"
            >
              <Download size={15} />
              Export CSV
            </a>
          </div>
        </div>

        {q.isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <Skeleton className="h-28" /><Skeleton className="h-28" /><Skeleton className="h-28" /><Skeleton className="h-28" />
          </div>
        ) : q.isError ? (
          <ErrorState message={(q.error as Error)?.message || 'Failed to load insights.'} retry={() => q.refetch()} />
        ) : !data || data.summary.totalVisits === 0 ? (
          <Card padding="lg">
            <EmptyState
              title="Needs more data"
              description={
                telemetry === 'live' && data?.demoSeedCounts?.visits > 0
                  ? `No live clinic visits yet in this range. Switch to "Include demo seed" above to inspect the ${data.demoSeedCounts.visits} synthetic demo visits.`
                  : 'No visits exist in this date range yet. All insights are calculated strictly from recorded visits.'
              }
              icon={<BarChart3 size={48} strokeWidth={1.5} />}
            />
          </Card>
        ) : (
          <>
            {/* KPI cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
              <StatCard label="Total visits" value={data.summary.totalVisits} change={`${data.summary.completedVisits} completed`} icon={<Users size={18} />} />
              <StatCard
                label="Patients / hour"
                value={data.summary.patientsPerHour !== null ? data.summary.patientsPerHour : 'Needs more data'}
                icon={<BarChart3 size={18} />}
              />
              <StatCard
                label="Avg queue wait"
                value={fmtSec(data.summary.avgQueueWaitSec)}
                change={`n = ${data.summary.queueWaitSampleSize} transitions`}
                icon={<Clock size={18} />}
              />
              <StatCard
                label="Voice vs typed"
                value={data.voiceVsTyped.voicePct !== null ? `${data.voiceVsTyped.voicePct}% voice` : 'Needs more data'}
                change={`${data.voiceVsTyped.voiceVitals} voice / ${data.voiceVsTyped.typedVitals} typed`}
                icon={<Mic size={18} />}
              />
              <StatCard
                label="AI correction rate"
                value={data.voiceVsTyped.correctionRatePct !== null ? `${data.voiceVsTyped.correctionRatePct}%` : 'Needs more data'}
                change={`${data.voiceVsTyped.totalEditedFields} edited / ${data.voiceVsTyped.totalExtractedFields} fields`}
                icon={<Sparkles size={18} />}
              />
              <StatCard
                label="Safety flags caught"
                value={data.safetyFlags.total}
                change={`${data.safetyFlags.criticalVitalsVisits} critical vitals · ${data.safetyFlags.safetyOverrides} overrides`}
                icon={<ShieldAlert size={18} />}
              />
              <StatCard
                label="Forms replaced by voice"
                value={`${data.voiceVsTyped.totalTapsSaved ?? 0} taps`}
                change={`${data.voiceVsTyped.wisprFlowEvents ?? 0} Wispr Flow · ~${data.voiceVsTyped.estimatedMinutesSaved ?? 0}m saved`}
                icon={<Sparkles size={18} />}
              />
            </div>

            {/* Per-desk timing bar chart + Voice / Stock breakdown */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <Card padding="lg" className="lg:col-span-7">
                <CardTitle>Average time per desk stage</CardTitle>
                <p className="text-xs text-ink/75 dark:text-dark-ink/75 mt-1">
                  Computed from Visit.timestamps transitions; stages with 0 transitions show Needs more data.
                </p>
                <div className="mt-5 space-y-4">
                  {data.deskTimes.map((d: any) => {
                    const pct = d.avgSec ? Math.max(4, Math.round((d.avgSec / maxDeskSec) * 100)) : 0;
                    return (
                      <div key={d.key} className="space-y-1.5">
                        <div className="flex items-center justify-between text-sm">
                          <span className="font-medium">{d.label}</span>
                          <span className="tabular-nums text-xs text-ink/75 dark:text-dark-ink/75">
                            {fmtSec(d.avgSec)} <span className="text-ink/75 dark:text-dark-ink/75">(n={d.sampleSize})</span>
                          </span>
                        </div>
                        <div className="h-3 rounded-full bg-ink/5 dark:bg-dark-ink/10 overflow-hidden">
                          {d.avgSec !== null && (
                            <div
                              className="h-full rounded-full bg-primary dark:bg-dark-primary transition-all duration-700"
                              style={{ width: `${pct}%` }}
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Card>

              <div className="lg:col-span-5 space-y-6">
                <Card padding="lg">
                  <div className="flex items-center justify-between mb-3">
                    <CardTitle>Stock health</CardTitle>
                    <PackageCheck size={18} className="text-primary dark:text-dark-primary" />
                  </div>
                  <div className="grid grid-cols-3 gap-3 text-center">
                    <div className="p-3 rounded-xl bg-success-light/60 dark:bg-success/15">
                      <p className="font-display text-lg font-bold text-success-dark dark:text-emerald-300">{data.stockHealth.healthyCount}</p>
                      <p className="text-xs text-ink/75 dark:text-dark-ink/75">Healthy</p>
                    </div>
                    <div className="p-3 rounded-xl bg-warning-light/60 dark:bg-amber/15">
                      <p className="font-display text-lg font-bold text-warning-dark dark:text-amber-300">{data.stockHealth.lowStockCount}</p>
                      <p className="text-xs text-ink/75 dark:text-dark-ink/75">Low stock</p>
                    </div>
                    <div className="p-3 rounded-xl bg-danger-light/60 dark:bg-danger/15">
                      <p className="font-display text-lg font-bold text-danger-dark dark:text-red-300">{data.stockHealth.outOfStockCount}</p>
                      <p className="text-xs text-ink/75 dark:text-dark-ink/75">Out</p>
                    </div>
                  </div>
                  {data.stockHealth.lowStockItems?.length > 0 && (
                    <div className="mt-4 space-y-2">
                      {data.stockHealth.lowStockItems.map((item: any) => (
                        <div key={item.code} className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-ink/5 dark:bg-dark-ink/5">
                          <span className="font-medium">{item.name}</span>
                          <Badge variant={item.stock === 0 ? 'danger' : 'warning'}>
                            {item.stock} left (min {item.reorderLevel})
                          </Badge>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex items-center justify-between text-xs mt-3 text-ink/75 dark:text-dark-ink/75">
                    <span>
                      Formulary verified: {data.stockHealth.verifiedCount ?? 0} / {data.stockHealth.totalDrugs}
                      {data.stockHealth.verifiedPct != null ? ` (${data.stockHealth.verifiedPct}%)` : ''}
                    </span>
                    {data.stockHealth.deprecatedCount > 0 && (
                      <span>{data.stockHealth.deprecatedCount} deprecated</span>
                    )}
                  </div>
                  {(data.stockHealth.unverifiedCount ?? 0) > 0 && (
                    <p className="text-[11px] text-warning-dark dark:text-amber-300 mt-1">
                      {data.stockHealth.unverifiedCount} drug(s) still carry demo_unverified safety rules.
                    </p>
                  )}
                </Card>

                {/* Honest Turn Tracker Wait-Promise Accuracy */}
                <Card padding="lg">
                  <div className="flex items-center justify-between mb-2">
                    <CardTitle>Wait-promise accuracy (Turn Tracker)</CardTitle>
                    <Badge variant={data.waitPromiseAccuracy?.withinP80Pct !== null && data.waitPromiseAccuracy?.withinP80Pct !== undefined && data.waitPromiseAccuracy.withinP80Pct >= 80 ? 'success' : 'warning'}>
                      {data.waitPromiseAccuracy?.withinP80Pct !== null && data.waitPromiseAccuracy?.withinP80Pct !== undefined
                        ? `${data.waitPromiseAccuracy.withinP80Pct}% within P80`
                        : 'Needs more data'}
                    </Badge>
                  </div>
                  <p className="text-xs text-ink/75 dark:text-dark-ink/75">
                    Measured settled consult calls vs promised p50–p80 band (minimum n = 30 required before reporting accuracy %).
                  </p>
                  <div className="mt-3 flex items-center justify-between text-xs border-t border-border/50 dark:border-dark-border/50 pt-2.5">
                    <span className="font-medium">
                      Settled samples: <span className="font-mono font-bold">{data.waitPromiseAccuracy?.sampleSize ?? 0}</span> / 30
                    </span>
                    <span className="text-ink/75 dark:text-dark-ink/75">
                      {data.waitPromiseAccuracy?.meanAbsErrorMin !== null && data.waitPromiseAccuracy?.meanAbsErrorMin !== undefined
                        ? `Mean abs error: ${data.waitPromiseAccuracy.meanAbsErrorMin}m`
                        : 'Accumulating sample snapshots'}
                    </span>
                  </div>
                </Card>

                <Card padding="lg">
                  <CardTitle>Safety &amp; triage signals</CardTitle>
                  <dl className="mt-3 space-y-2 text-sm">
                    <div className="flex justify-between"><dt className="text-ink/75 dark:text-dark-ink/75">Critical vitals flagged</dt><dd className="font-semibold text-danger-dark dark:text-red-300">{data.safetyFlags.criticalVitalsVisits}</dd></div>
                    <div className="flex justify-between"><dt className="text-ink/75 dark:text-dark-ink/75">Urgent vitals flagged</dt><dd className="font-semibold text-warning-dark dark:text-amber-300">{data.safetyFlags.urgentVitalsVisits}</dd></div>
                    <div className="flex justify-between"><dt className="text-ink/75 dark:text-dark-ink/75">Abnormal lab results</dt><dd className="font-semibold">{data.safetyFlags.abnormalLabResults}</dd></div>
                    <div className="flex justify-between"><dt className="text-ink/75 dark:text-dark-ink/75">Critical lab results</dt><dd className="font-semibold text-danger-dark dark:text-red-300">{data.safetyFlags.criticalLabResults}</dd></div>
                    <div className="flex justify-between"><dt className="text-ink/75 dark:text-dark-ink/75">Logged safety overrides</dt><dd className="font-semibold">{data.safetyFlags.safetyOverrides}</dd></div>
                  </dl>
                </Card>
              </div>
            </div>

            {data.voiceBenchmarks && (
              <Card padding="lg">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <CardTitle>Voice &amp; AI extraction benchmarks</CardTitle>
                    <p className="text-xs text-ink/75 dark:text-dark-ink/75 mt-1">
                      Measured per language and desk from VoiceEvent telemetry (never fabricated for 0-sample buckets).
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="success">{data.voiceVsTyped.wisprFlowEvents ?? 0} Wispr Flow</Badge>
                    <Badge variant="default">{data.voiceVsTyped.browserSttEvents ?? 0} Browser Mic</Badge>
                    <Badge variant="primary">{data.voiceVsTyped.totalVoiceEvents} events</Badge>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mt-4">
                  <div tabIndex={0} className="overflow-x-auto focus:outline-none">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-ink/75 dark:text-dark-ink/75 mb-2">
                      By language (EN / HI / TE)
                    </h4>
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-border dark:border-dark-border text-left text-ink/75 dark:text-dark-ink/75">
                          <th className="py-2 pr-3 font-medium">Language</th>
                          <th className="py-2 pr-3 font-medium">Events</th>
                          <th className="py-2 pr-3 font-medium">Avg latency</th>
                          <th className="py-2 font-medium">Correction rate</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(data.voiceBenchmarks.byLanguage || []).map((row: any) => (
                          <tr key={row.language} className="border-b border-border/40 dark:border-dark-border/40">
                            <td className="py-2 pr-3 font-medium uppercase">{row.language}</td>
                            <td className="py-2 pr-3 tabular-nums">{row.events}</td>
                            <td className="py-2 pr-3 tabular-nums">
                              {row.avgLatencyMs !== null ? `${row.avgLatencyMs}ms` : 'Needs more data'}
                            </td>
                            <td className="py-2 tabular-nums">
                              {row.correctionRatePct !== null ? `${row.correctionRatePct}%` : 'Needs more data'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div tabIndex={0} className="overflow-x-auto focus:outline-none">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-ink/75 dark:text-dark-ink/75 mb-2">
                      By OPD desk
                    </h4>
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-border dark:border-dark-border text-left text-ink/75 dark:text-dark-ink/75">
                          <th className="py-2 pr-3 font-medium">Desk</th>
                          <th className="py-2 pr-3 font-medium">Events</th>
                          <th className="py-2 pr-3 font-medium">Avg latency</th>
                          <th className="py-2 font-medium">Low-conf</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(data.voiceBenchmarks.byDesk || []).map((row: any) => (
                          <tr key={row.desk} className="border-b border-border/40 dark:border-dark-border/40">
                            <td className="py-2 pr-3 font-medium capitalize">{row.desk}</td>
                            <td className="py-2 pr-3 tabular-nums">{row.events}</td>
                            <td className="py-2 pr-3 tabular-nums">
                              {row.avgLatencyMs !== null ? `${row.avgLatencyMs}ms` : 'Needs more data'}
                            </td>
                            <td className="py-2 tabular-nums">{row.lowConfidenceEvents}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </Card>
            )}

            {/* Dawa Saathi Medication Adherence & Kit Stratification */}
            {data.dawaSaathi && (
              <Card padding="lg">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <CardTitle>Dawa Saathi Medication Kits &amp; Follow-Through</CardTitle>
                    <p className="text-xs text-ink/75 dark:text-dark-ink/75 mt-0.5">
                      {data.dawaSaathi.adherenceNote}
                    </p>
                  </div>
                  <Badge variant="primary" className="font-mono">
                    Kit A {data.dawaSaathi.kitMix?.A ?? 0} · B {data.dawaSaathi.kitMix?.B ?? 0} · C {data.dawaSaathi.kitMix?.C ?? 0}
                  </Badge>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                  <div className="p-3 rounded-xl bg-ink/5 dark:bg-dark-ink/5">
                    <p className="text-xs text-ink/75 dark:text-dark-ink/75">Teach-back pass %</p>
                    <p className="font-display text-lg font-bold mt-0.5">
                      {data.dawaSaathi.teachBackFirstAttemptPct !== null
                        ? `${data.dawaSaathi.teachBackFirstAttemptPct}%`
                        : 'Needs more data'}
                    </p>
                    <p className="text-[11px] text-ink/75 dark:text-dark-ink/75">
                      n={data.dawaSaathi.teachBackEligible} (min 10)
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-ink/5 dark:bg-dark-ink/5">
                    <p className="text-xs text-ink/75 dark:text-dark-ink/75">Dose reminder ack %</p>
                    <p className="font-display text-lg font-bold mt-0.5">
                      {data.dawaSaathi.reminderAckPct !== null
                        ? `${data.dawaSaathi.reminderAckPct}%`
                        : 'Needs more data'}
                    </p>
                    <p className="text-[11px] text-ink/75 dark:text-dark-ink/75">
                      n={data.dawaSaathi.remindersSentOrAcked} (min 10)
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-ink/5 dark:bg-dark-ink/5">
                    <p className="text-xs text-ink/75 dark:text-dark-ink/75">Caregiver escalations</p>
                    <p className="font-display text-lg font-bold mt-0.5">
                      {data.dawaSaathi.caregiverEscalations}
                    </p>
                    <p className="text-[11px] text-ink/75 dark:text-dark-ink/75">After 90m unacked</p>
                  </div>

                  <div className="p-3 rounded-xl bg-ink/5 dark:bg-dark-ink/5">
                    <p className="text-xs text-ink/75 dark:text-dark-ink/75">IVR med recoveries</p>
                    <p className="font-display text-lg font-bold mt-0.5">
                      {data.dawaSaathi.ivrMedicationRecoveries}
                    </p>
                    <p className="text-[11px] text-ink/75 dark:text-dark-ink/75">Lost-bag voice readouts</p>
                  </div>
                </div>
              </Card>
            )}

            {/* Investor Impact Economics: No-Show Recovery & Modelled Messaging Unit Cost */}
            {(data.noShowStats || data.modelledMessagingCost) && (
              <Card padding="lg">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <CardTitle>Impact Economics · Turn Recovery &amp; Notification Unit Cost</CardTitle>
                    <p className="text-xs text-ink/80 dark:text-dark-ink/80 mt-0.5">
                      {data.modelledMessagingCost?.disclaimer || 'Estimated from public India rate cards; not carrier invoices.'}
                    </p>
                  </div>
                  <Badge variant="default" className="font-mono">
                    {data.modelledMessagingCost?.costPerVisitInr !== null && data.modelledMessagingCost?.costPerVisitInr !== undefined
                      ? `~₹${data.modelledMessagingCost.costPerVisitInr} / visit`
                      : 'Needs more data'}
                  </Badge>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                  <div className="p-3 rounded-xl bg-ink/5 dark:bg-dark-ink/5">
                    <p className="text-xs text-ink/80 dark:text-dark-ink/80">No-shows / Re-queued</p>
                    <p className="font-display text-lg font-bold mt-0.5">
                      {data.noShowStats?.noShowCount ?? 0} / {data.noShowStats?.recoveredCount ?? 0}
                    </p>
                    <p className="text-[11px] text-ink/75 dark:text-dark-ink/75">
                      Recovery: {data.noShowStats?.recoveryRatePct !== null && data.noShowStats?.recoveryRatePct !== undefined ? `${data.noShowStats.recoveryRatePct}%` : 'Needs more data (min 5)'}
                    </p>
                  </div>

                  <div className="p-3 rounded-xl bg-ink/5 dark:bg-dark-ink/5">
                    <p className="text-xs text-ink/80 dark:text-dark-ink/80">WhatsApp Sent</p>
                    <p className="font-display text-lg font-bold mt-0.5">{data.modelledMessagingCost?.whatsappSent ?? 0}</p>
                    <p className="text-[11px] text-ink/75 dark:text-dark-ink/75">Est. ₹{data.modelledMessagingCost?.unitRatesInr?.whatsapp ?? 0.15}/msg</p>
                  </div>

                  <div className="p-3 rounded-xl bg-ink/5 dark:bg-dark-ink/5">
                    <p className="text-xs text-ink/80 dark:text-dark-ink/80">DLT SMS / IVR Calls</p>
                    <p className="font-display text-lg font-bold mt-0.5">
                      {data.modelledMessagingCost?.smsSent ?? 0} / {data.modelledMessagingCost?.voiceCallsSent ?? 0}
                    </p>
                    <p className="text-[11px] text-ink/75 dark:text-dark-ink/75">Est. ₹0.18 SMS · ₹0.60 IVR</p>
                  </div>

                  <div className="p-3 rounded-xl bg-ink/5 dark:bg-dark-ink/5">
                    <p className="text-xs text-ink/80 dark:text-dark-ink/80">Modelled Total Spend</p>
                    <p className="font-display text-lg font-bold mt-0.5">
                      ₹{data.modelledMessagingCost?.totalEstimatedInr ?? 0}
                    </p>
                    <p className="text-[11px] text-ink/75 dark:text-dark-ink/75">Rate-card estimate only</p>
                  </div>
                </div>
              </Card>
            )}

            {/* System Observability & Priority-Gaming Security Monitor */}
            {sysMetrics && (
              <Card padding="lg">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <CardTitle>System Observability &amp; Priority-Gaming Monitor</CardTitle>
                    <p className="text-xs text-ink/80 dark:text-dark-ink/80 mt-0.5">
                      Live API p95 latency, outbox lag, PII encryption, and rolling 24h clinician priority/override anomaly alerts.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Badge variant="primary" className="font-mono">
                      p95 {sysMetrics.http?.latencyP95Ms ?? 0}ms
                    </Badge>
                    <Badge variant={sysMetrics.security?.alerts?.length ? 'danger' : 'success'}>
                      {sysMetrics.security?.alerts?.length ?? 0} Security Alert(s)
                    </Badge>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm mb-4">
                  <div className="p-3 rounded-xl bg-ink/5 dark:bg-dark-ink/5">
                    <p className="text-xs text-ink/80 dark:text-dark-ink/80">Queue depth</p>
                    <p className="font-display text-lg font-bold mt-0.5">{sysMetrics.queue?.activeDepth ?? 0}</p>
                  </div>
                  <div className="p-3 rounded-xl bg-ink/5 dark:bg-dark-ink/5">
                    <p className="text-xs text-ink/80 dark:text-dark-ink/80">Outbox lag / DLQ</p>
                    <p className="font-display text-lg font-bold mt-0.5">
                      {sysMetrics.outbox?.lagMs ?? 0}ms / {sysMetrics.outbox?.deadLetter ?? 0}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-ink/5 dark:bg-dark-ink/5">
                    <p className="text-xs text-ink/80 dark:text-dark-ink/80">Socket / Redis</p>
                    <p className="font-display text-base font-bold mt-0.5 font-mono">
                      {sysMetrics.socket?.adapterMode}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-ink/5 dark:bg-dark-ink/5">
                    <p className="text-xs text-ink/80 dark:text-dark-ink/80">PII Rest Storage</p>
                    <p className="font-display text-base font-bold mt-0.5">
                      {sysMetrics.encryption?.enabled ? 'AES-256-GCM' : 'Plaintext'}
                    </p>
                  </div>
                </div>

                {(sysMetrics.security?.alerts || []).length === 0 ? (
                  <p className="text-xs text-ink/80 dark:text-dark-ink/80">
                    No priority-gaming (&gt;30% P1/P2 across &ge;10 visits in 24h) or excessive shift overrides (&ge;3 in 8h) detected.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {sysMetrics.security.alerts.map((al: any, idx: number) => (
                      <div
                        key={`${al.clinicianId}-${al.rule}-${idx}`}
                        className="p-3 rounded-xl border border-danger/35 bg-danger/10 text-xs flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <p className="font-semibold text-danger-dark dark:text-red-300">
                            {al.rule}: {al.clinicianName} ({al.clinicianRole})
                          </p>
                          <p className="text-ink/80 dark:text-dark-ink/80">{al.details}</p>
                        </div>
                        <Badge variant="danger">{al.thresholdLabel}</Badge>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            )}

            {sysMetrics?.rum && (
              <Card padding="lg" className="mt-6">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <CardTitle>Real User Speed (RUM Web Vitals &amp; Cache)</CardTitle>
                    <p className="text-xs text-ink/75 dark:text-dark-ink/75">
                      Captured from real client browsers &amp; server response telemetry
                    </p>
                  </div>
                  <Badge variant="info">
                    Cache: {sysMetrics.cache?.backend || 'memory'} ({sysMetrics.cache?.entries ?? 0} keys)
                  </Badge>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                  <div className="rounded-xl border border-border dark:border-dark-border p-3">
                    <p className="text-ink/75 dark:text-dark-ink/75">LCP (p75)</p>
                    <p className="font-bold text-base mt-0.5">{sysMetrics.rum.lcpP75Ms != null ? `${sysMetrics.rum.lcpP75Ms} ms` : 'Waiting'}</p>
                  </div>
                  <div className="rounded-xl border border-border dark:border-dark-border p-3">
                    <p className="text-ink/75 dark:text-dark-ink/75">INP (p75)</p>
                    <p className="font-bold text-base mt-0.5">{sysMetrics.rum.inpP75Ms != null ? `${sysMetrics.rum.inpP75Ms} ms` : 'Waiting'}</p>
                  </div>
                  <div className="rounded-xl border border-border dark:border-dark-border p-3">
                    <p className="text-ink/75 dark:text-dark-ink/75">CLS (p75)</p>
                    <p className="font-bold text-base mt-0.5">{sysMetrics.rum.clsP75 != null ? sysMetrics.rum.clsP75 : 'Waiting'}</p>
                  </div>
                  <div className="rounded-xl border border-border dark:border-dark-border p-3">
                    <p className="text-ink/75 dark:text-dark-ink/75">TTFB (p75)</p>
                    <p className="font-bold text-base mt-0.5">{sysMetrics.rum.ttfbP75Ms != null ? `${sysMetrics.rum.ttfbP75Ms} ms` : 'Waiting'}</p>
                  </div>
                  <div className="rounded-xl border border-border dark:border-dark-border p-3">
                    <p className="text-ink/75 dark:text-dark-ink/75">RUM Samples</p>
                    <p className="font-bold text-base mt-0.5">{sysMetrics.rum.sampleCount ?? 0}</p>
                  </div>
                </div>
              </Card>
            )}
          </>
        )}
      </div>
    </AppLayout>
  );
}

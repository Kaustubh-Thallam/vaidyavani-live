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
import { getInsights, getInsightsCsvUrl } from '../lib/api-actions';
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
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const rangeParams = (() => {
    if (customFrom || customTo) return { from: customFrom || undefined, to: customTo || undefined };
    const now = new Date();
    if (preset === 'today') {
      const start = new Date(); start.setHours(0, 0, 0, 0);
      return { from: start.toISOString(), to: now.toISOString() };
    }
    if (preset === '7d') {
      return { from: new Date(now.getTime() - 7 * 86400_000).toISOString(), to: now.toISOString() };
    }
    if (preset === '30d') {
      return { from: new Date(now.getTime() - 30 * 86400_000).toISOString(), to: now.toISOString() };
    }
    return {};
  })();

  const q = useQuery({
    queryKey: ['admin-insights', rangeParams],
    queryFn: () => getInsights(rangeParams) as Promise<any>,
  });

  const data = q.data;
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

          <div className="flex gap-2">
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
              description="No visits exist in this date range yet. All insights are calculated strictly from recorded visits."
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
                    <span>Formulary verified: {data.stockHealth.verifiedCount ?? 0} / {data.stockHealth.totalDrugs}</span>
                    {data.stockHealth.deprecatedCount > 0 && (
                      <span>{data.stockHealth.deprecatedCount} deprecated</span>
                    )}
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
                  <div className="overflow-x-auto">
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

                  <div className="overflow-x-auto">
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
          </>
        )}
      </div>
    </AppLayout>
  );
}

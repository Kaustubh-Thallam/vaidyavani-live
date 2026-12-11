import { useState, useEffect, useMemo, type FormEvent } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AppLayout } from '../components/AppLayout';
import { Card, CardTitle } from '../components/Card';
import { Button } from '../components/Button';
import { Badge } from '../components/Badge';
import { Input } from '../components/Input';
import { Skeleton } from '../components/Skeleton';
import { FlagBanner } from '../components/FlagBanner';
import { toast } from '../components/Toast';
import { getPilotReport, updatePilotBaseline } from '../lib/api-actions';
import { Calculator, Printer, Save } from 'lucide-react';

function fmtSec(sec: number | null): string {
  if (sec === null || sec === undefined) return 'Needs more data';
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s ? `${m}m ${s}s` : `${m}m`;
}

const SUBSCRIPTION_TIERS = [
  { id: 'starter', label: 'Starter Single-Clinic (₹4,999/mo est.)', priceInr: 4999 },
  { id: 'growth', label: 'Growth Polyclinic (₹12,999/mo est.)', priceInr: 12999 },
  { id: 'edge', label: 'Multi-Branch + Clinic-Edge (₹24,999/mo est.)', priceInr: 24999 },
] as const;

export function PilotReportPage() {
  const queryClient = useQueryClient();
  const [branchCode, setBranchCode] = useState<string>('');
  const [telemetry, setTelemetry] = useState<'live' | 'all'>('live');
  const [dailyOpdInput, setDailyOpdInput] = useState<string>('');
  const [workingDays, setWorkingDays] = useState<number>(26);
  const [staffHourlyWageInr, setStaffHourlyWageInr] = useState<number>(350);
  const [selectedTier, setSelectedTier] = useState<'starter' | 'growth' | 'edge'>('starter');

  const q = useQuery({
    queryKey: ['pilot-report', telemetry, branchCode],
    queryFn: () => getPilotReport({ telemetry, ...(branchCode ? { branchCode } : {}) }) as Promise<any>,
  });

  const [baselineForm, setBaselineForm] = useState<Record<string, string>>({});

  useEffect(() => {
    if (q.data?.baseline) {
      const next: Record<string, string> = {};
      for (const r of q.data.rows || []) {
        next[r.key] = q.data.baseline[r.key] != null ? String(q.data.baseline[r.key]) : '';
      }
      setBaselineForm(next);
    }
  }, [q.data]);

  const saveBaseline = useMutation({
    mutationFn: (payload: Record<string, number | undefined>) => updatePilotBaseline(payload),
    onSuccess: () => {
      toast.success('Paper baseline updated.');
      queryClient.invalidateQueries({ queryKey: ['pilot-report'] });
    },
    onError: (err: any) => toast.error(err.message || 'Failed to save baseline.'),
  });

  function handleSave(e: FormEvent) {
    e.preventDefault();
    const payload: Record<string, number | undefined> = {};
    for (const [k, v] of Object.entries(baselineForm)) {
      if (v !== '') payload[k] = Number(v);
    }
    saveBaseline.mutate(payload);
  }

  const report = q.data;

  // Strictly measured ROI: sum savedSec ONLY across rows that have BOTH baselineSec and measuredSec
  const roiStats = useMemo(() => {
    if (!report?.rows) return null;
    const comparableRows = (report.rows as any[]).filter(
      (r) => typeof r.savedSec === 'number' && typeof r.sampleSize === 'number' && r.sampleSize > 0,
    );
    if (comparableRows.length === 0 || (report.summary?.totalVisits ?? 0) === 0) {
      return { hasMeasuredData: false as const, comparableStages: 0 };
    }

    const totalSavedSecPerVisit = comparableRows.reduce((sum, r) => sum + r.savedSec, 0);
    const savedMinutesPerVisit = Math.round((totalSavedSecPerVisit / 60) * 10) / 10;
    const effectiveDailyVisits = dailyOpdInput ? Math.max(1, Number(dailyOpdInput)) : Math.max(1, report.summary.totalVisits);
    const monthlyVisits = effectiveDailyVisits * workingDays;
    const monthlyHoursSaved = Math.round(((savedMinutesPerVisit * monthlyVisits) / 60) * 10) / 10;
    const monthlyGrossStaffSavingsInr = Math.round(monthlyHoursSaved * staffHourlyWageInr);
    const msgCostPerVisit = report.modelledMessagingCost?.costPerVisitInr ?? 0;
    const monthlyMsgCostInr = Math.round(msgCostPerVisit * monthlyVisits);
    const tierPrice = SUBSCRIPTION_TIERS.find((t) => t.id === selectedTier)?.priceInr || 4999;
    const netMonthlyBenefitInr = monthlyGrossStaffSavingsInr - monthlyMsgCostInr - tierPrice;

    return {
      hasMeasuredData: true as const,
      comparableStages: comparableRows.length,
      savedMinutesPerVisit,
      effectiveDailyVisits,
      monthlyVisits,
      monthlyHoursSaved,
      monthlyGrossStaffSavingsInr,
      monthlyMsgCostInr,
      tierPrice,
      netMonthlyBenefitInr,
    };
  }, [report, dailyOpdInput, workingDays, staffHourlyWageInr, selectedTier]);

  return (
    <AppLayout title="Pilot report" subtitle="Measured VaidyaVani desk times vs admin-entered paper baseline & ROI calculator">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Branch filter"
              value={branchCode}
              onChange={(e) => setBranchCode(e.target.value)}
              className="px-3 py-2 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-card text-xs min-h-[40px]"
            >
              <option value="">All branches</option>
              {(report?.branches || [{ code: 'MAIN', name: 'Main OPD Campus' }]).map((b: any) => (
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
          </div>
          <Button variant="secondary" icon={<Printer size={16} />} onClick={() => window.print()}>
            Print report
          </Button>
        </div>

        {/* Printable header */}
        <div className="hidden print:block border-b pb-4 mb-4">
          <h1 className="font-display text-2xl font-bold">{report?.hospitalName} — OPD Pilot Report</h1>
          <p className="text-sm">Generated {report ? new Date(report.generatedAt).toLocaleString() : ''}</p>
        </div>

        {q.isLoading ? (
          <Skeleton className="h-64" />
        ) : (
          <>
            <Card padding="lg">
              <CardTitle>Desk-by-desk baseline comparison</CardTitle>
              <p className="text-xs text-ink/80 dark:text-dark-ink/80 mt-1">
                Enter your hospital&apos;s stopwatch paper-OPD times (in seconds) to compare against real measured durations.
              </p>
              <form onSubmit={handleSave} className="mt-4 space-y-4">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border dark:border-dark-border text-left">
                        <th className="pb-3 pr-4 font-medium text-ink/75 dark:text-dark-ink/75">Desk Stage</th>
                        <th className="pb-3 pr-4 font-medium text-ink/75 dark:text-dark-ink/75">Paper Baseline (sec)</th>
                        <th className="pb-3 pr-4 font-medium text-ink/75 dark:text-dark-ink/75">Measured (VaidyaVani)</th>
                        <th className="pb-3 pr-4 font-medium text-ink/75 dark:text-dark-ink/75">Difference</th>
                        <th className="pb-3 font-medium text-ink/75 dark:text-dark-ink/75">Sample Size</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(report?.rows || []).map((row: any) => (
                        <tr key={row.key} className="border-b border-border/50 dark:border-dark-border/50">
                          <td className="py-3 pr-4 font-medium">{row.label}</td>
                          <td className="py-3 pr-4">
                            <input
                              type="number"
                              aria-label={`Baseline seconds for ${row.label}`}
                              min={0}
                              value={baselineForm[row.key] ?? ''}
                              onChange={(e) => setBaselineForm((b) => ({ ...b, [row.key]: e.target.value }))}
                              placeholder="sec"
                              className="w-28 px-3 py-1.5 rounded-lg border border-border dark:border-dark-border bg-cream dark:bg-dark-bg text-sm print:border-none print:bg-transparent"
                            />
                          </td>
                          <td className="py-3 pr-4 font-semibold tabular-nums">{fmtSec(row.measuredSec)}</td>
                          <td className="py-3 pr-4">
                            {row.savedSec === null ? (
                              <span className="text-xs text-ink/75 dark:text-dark-ink/75">Needs more data</span>
                            ) : row.savedSec >= 0 ? (
                              <Badge variant="success">-{fmtSec(row.savedSec)} ({row.savedPct}% faster)</Badge>
                            ) : (
                              <Badge variant="warning">+{fmtSec(Math.abs(row.savedSec))}</Badge>
                            )}
                          </td>
                          <td className="py-3 tabular-nums text-ink/75 dark:text-dark-ink/75">n = {row.sampleSize}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex justify-end print:hidden">
                  <Button type="submit" loading={saveBaseline.isPending} icon={<Save size={15} />}>
                    Save paper baseline
                  </Button>
                </div>
              </form>
            </Card>

            {/* Measured Pilot ROI Calculator */}
            <Card padding="lg">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <Calculator size={18} className="text-primary dark:text-dark-primary" />
                  <CardTitle>Measured-ROI &amp; Clinic Unit-Economics Calculator</CardTitle>
                </div>
                <Badge variant={roiStats?.hasMeasuredData ? 'success' : 'warning'}>
                  {roiStats?.hasMeasuredData
                    ? `Anchored on ${roiStats.comparableStages} measured desk stage(s)`
                    : 'Needs measured baseline & live visit data'}
                </Badge>
              </div>
              <p className="text-xs text-ink/80 dark:text-dark-ink/80 mb-4">
                Computes staff time savings strictly from measured desk transition differences above (never synthetic assumptions). Pricing tiers &amp; messaging costs are rate-card estimates.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 mb-5 print:hidden">
                <Input
                  label="Daily OPD Visits (optional override)"
                  type="number"
                  min={1}
                  placeholder={String(report?.summary?.totalVisits || 'Measured visits')}
                  value={dailyOpdInput}
                  onChange={(e) => setDailyOpdInput(e.target.value)}
                />
                <Input
                  label="Clinic Days / Month"
                  type="number"
                  min={1}
                  max={31}
                  value={workingDays}
                  onChange={(e) => setWorkingDays(Math.max(1, Number(e.target.value) || 26))}
                />
                <Input
                  label="Blended Staff Wage (₹/hr)"
                  type="number"
                  min={50}
                  value={staffHourlyWageInr}
                  onChange={(e) => setStaffHourlyWageInr(Math.max(0, Number(e.target.value) || 0))}
                />
                <div>
                  <label htmlFor="roi-tier-select" className="block text-sm font-medium mb-1">Plan Tier (Estimate)</label>
                  <select
                    id="roi-tier-select"
                    value={selectedTier}
                    onChange={(e) => setSelectedTier(e.target.value as any)}
                    className="w-full px-3 py-2.5 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-bg text-xs min-h-[44px]"
                  >
                    {SUBSCRIPTION_TIERS.map((t) => (
                      <option key={t.id} value={t.id}>{t.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              {!roiStats || !roiStats.hasMeasuredData ? (
                <FlagBanner variant="info" title="Needs measured baseline & live visit data">
                  Save stopwatch baseline values above and complete visits (or switch to &quot;Include demo seed&quot; for sandbox inspection) to compute measured ROI.
                </FlagBanner>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
                  <div className="p-3 rounded-xl bg-ink/5 dark:bg-dark-ink/5">
                    <p className="text-xs text-ink/80 dark:text-dark-ink/80">Measured Time Saved / Visit</p>
                    <p className="font-display text-lg font-bold mt-0.5">{roiStats.savedMinutesPerVisit} min</p>
                    <p className="text-[11px] text-ink/75 dark:text-dark-ink/75">
                      Plus {report.voiceVsTyped?.estimatedMinutesSaved ?? 0}m dictation saved
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-ink/5 dark:bg-dark-ink/5">
                    <p className="text-xs text-ink/80 dark:text-dark-ink/80">Monthly Hours Reclaimed</p>
                    <p className="font-display text-lg font-bold mt-0.5">{roiStats.monthlyHoursSaved} hrs</p>
                    <p className="text-[11px] text-ink/75 dark:text-dark-ink/75">
                      {roiStats.monthlyVisits} visits/mo ({roiStats.effectiveDailyVisits}/day)
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-ink/5 dark:bg-dark-ink/5">
                    <p className="text-xs text-ink/80 dark:text-dark-ink/80">Est. Staff Cost Saved</p>
                    <p className="font-display text-lg font-bold mt-0.5">₹{roiStats.monthlyGrossStaffSavingsInr.toLocaleString()}</p>
                    <p className="text-[11px] text-ink/75 dark:text-dark-ink/75">
                      Messaging est: -₹{roiStats.monthlyMsgCostInr.toLocaleString()}
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-success-light/60 dark:bg-success/15">
                    <p className="text-xs text-ink/80 dark:text-dark-ink/80">Net Monthly Value (Est.)</p>
                    <p className="font-display text-lg font-bold mt-0.5 text-success-dark dark:text-emerald-300">
                      ₹{roiStats.netMonthlyBenefitInr.toLocaleString()}
                    </p>
                    <p className="text-[11px] text-ink/75 dark:text-dark-ink/75">
                      After ₹{roiStats.tierPrice.toLocaleString()} plan &amp; messaging
                    </p>
                  </div>
                </div>
              )}
            </Card>
          </>
        )}
      </div>
    </AppLayout>
  );
}

import { useState, useEffect, type FormEvent } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AppLayout } from '../components/AppLayout';
import { Card, CardTitle } from '../components/Card';
import { Button } from '../components/Button';
import { Badge } from '../components/Badge';
import { Skeleton } from '../components/Skeleton';
import { toast } from '../components/Toast';
import { getPilotReport, updatePilotBaseline } from '../lib/api-actions';
import { Printer, Save } from 'lucide-react';

function fmtSec(sec: number | null): string {
  if (sec === null || sec === undefined) return 'Needs more data';
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s ? `${m}m ${s}s` : `${m}m`;
}

export function PilotReportPage() {
  const queryClient = useQueryClient();
  const q = useQuery({
    queryKey: ['pilot-report'],
    queryFn: () => getPilotReport() as Promise<any>,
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

  return (
    <AppLayout title="Pilot report" subtitle="Measured VaidyaVani desk times vs admin-entered paper baseline">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <p className="text-sm text-ink/75 dark:text-dark-ink/75">
            Enter your hospital&apos;s stopwatch paper-OPD times (in seconds) to compare against real measured durations.
          </p>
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
          <Card padding="lg">
            <CardTitle>Desk-by-desk baseline comparison</CardTitle>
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
        )}
      </div>
    </AppLayout>
  );
}


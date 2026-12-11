import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { formatPatientAge, formatShortOpToken, getCurrentStateWaitMinutes, isCarryoverVisit } from '@vaidyavani/shared';
import { AppLayout } from '../components/AppLayout';
import { Card, CardTitle } from '../components/Card';
import { StatCard } from '../components/StatCard';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { Skeleton } from '../components/Skeleton';
import { WisprArchitectureModal } from '../components/WisprArchitectureModal';
import { toast } from '../components/Toast';
import { GuidedDemoRunner } from '../features/GuidedDemoRunner';
import { useAuthStore } from '../lib/auth-store';
import { useSocketQueue } from '../hooks/useSocketQueue';
import { getPipeline, getInsights, getQueueHealth, refreshDemoTimestamps, resetDemoData, triggerChaosDay } from '../lib/api-actions';
import { Users, Clock, Stethoscope, AlertTriangle, Activity, User, RotateCcw, Sparkles, Tv, Zap, RefreshCw, Flame, BellRing, UserCheck } from 'lucide-react';

const STATE_ORDER = ['REGISTERED', 'TRIAGED', 'WITH_DOCTOR', 'LAB_PENDING', 'DOCTOR_REVIEW', 'PHARMACY', 'BILLING', 'COMPLETED'];

const STATE_LABELS: Record<string, string> = {
  REGISTERED: 'Reception',
  TRIAGED: 'Triaged',
  WITH_DOCTOR: 'With Doctor',
  LAB_PENDING: 'Lab Pending',
  DOCTOR_REVIEW: 'Doctor Review',
  PHARMACY: 'Pharmacy',
  BILLING: 'Billing',
  COMPLETED: 'Completed',
  ABANDONED: 'Abandoned',
};

const STATE_COLORS: Record<string, string> = {
  REGISTERED: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
  TRIAGED: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
  WITH_DOCTOR: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-300',
  LAB_PENDING: 'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300',
  DOCTOR_REVIEW: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/30 dark:text-indigo-300',
  PHARMACY: 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300',
  BILLING: 'bg-pink-100 text-pink-800 dark:bg-pink-900/30 dark:text-pink-300',
  COMPLETED: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300',
  ABANDONED: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300',
};

export function OverviewPage() {
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const { recentVisitId } = useSocketQueue();
  const [wisprGuideOpen, setWisprGuideOpen] = useState(false);
  const [telemetryMode, setTelemetryMode] = useState<'live' | 'all'>('live');
  const greeting = getGreeting();

  const pipelineQ = useQuery({
    queryKey: ['pipeline'],
    queryFn: getPipeline,
    refetchInterval: 5000,
  });

  const insightsQ = useQuery({
    queryKey: ['overview-voice-insights', telemetryMode],
    queryFn: () => getInsights({ telemetry: telemetryMode }) as Promise<any>,
    enabled: user?.role === 'admin',
    refetchInterval: 20000,
  });

  const healthQ = useQuery({
    queryKey: ['queue-health'],
    queryFn: getQueueHealth,
    refetchInterval: 8000,
  });

  const chaosMut = useMutation({
    mutationFn: triggerChaosDay,
    onSuccess: (res) => {
      toast.warning(`Chaos Day injected: ${res.emergencyShortToken} P1 Emergency + ${res.doctorDelayMinutes}m delay (${res.affectedWaitingCount} trackers shifted).`);
      queryClient.invalidateQueries();
    },
    onError: (err: any) => toast.error(err.message || 'Chaos Day demo trigger failed.'),
  });

  const refreshTsMut = useMutation({
    mutationFn: refreshDemoTimestamps,
    onSuccess: (res) => {
      toast.success(`Refreshed timestamps for ${res.updatedVisits} demo visits and ${res.updatedVoiceEvents} voice events.`);
      queryClient.invalidateQueries();
    },
    onError: (err: any) => toast.error(err.message || 'Timestamp refresh failed.'),
  });

  const resetMut = useMutation({
    mutationFn: resetDemoData,
    onSuccess: () => {
      toast.success('Demo hospital data reset cleanly.');
      queryClient.invalidateQueries();
    },
    onError: (err: any) => toast.error(err.message || 'Demo reset failed.'),
  });

  const nowMs = Date.now();
  const pipeline = (pipelineQ.data || {}) as Record<string, any[]>;
  const allVisits = Object.values(pipeline).flat();
  const carryoverVisits = allVisits.filter((v) => isCarryoverVisit(v, nowMs) && v.state !== 'COMPLETED' && v.state !== 'ABANDONED' && v.state !== 'NO_SHOW');
  const totalToday = allVisits.length;
  const completed = (pipeline['COMPLETED'] || []).length;
  const inProgress = totalToday - completed - (pipeline['ABANDONED'] || []).length - (pipeline['NO_SHOW'] || []).length;
  const criticalCount = allVisits.filter(
    (v) => v.priority === 'CRITICAL' || v.priorityLevel === 'P1' || v.priorityLevel === 'P2',
  ).length;
  const activeStates = STATE_ORDER.filter((s) => s !== 'COMPLETED' && s !== 'ABANDONED');

  return (
    <AppLayout title={`${greeting}, ${user?.name?.split(' ')[0] || 'there'}`} subtitle="Here's your hospital at a glance">
      {/* Subtle gradient accent for Overview */}
      <div className="relative">
        <div className="pointer-events-none absolute -top-6 right-0 w-72 h-72 rounded-full bg-primary/5 blur-3xl -z-10" />

        {user?.role === 'admin' && (
          <div className="space-y-2">
            <GuidedDemoRunner />
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="secondary" icon={<Sparkles size={14} />} onClick={() => setWisprGuideOpen(true)}>
                  How Wispr Flow works
                </Button>
                <Link
                  to="/display"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border border-border dark:border-dark-border bg-white/80 dark:bg-dark-card hover:border-primary/40 min-h-[36px]"
                >
                  <Tv size={14} /> Open Lobby TV
                </Link>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  loading={refreshTsMut.isPending}
                  onClick={() => refreshTsMut.mutate()}
                  icon={<RefreshCw size={14} />}
                >
                  Refresh demo timestamps
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  loading={resetMut.isPending}
                  onClick={() => resetMut.mutate()}
                  icon={<RotateCcw size={14} />}
                >
                  Reset demo data
                </Button>
              </div>
            </div>
            {carryoverVisits.length > 0 && (
              <div className="mb-4 px-3.5 py-2.5 rounded-xl border border-amber/40 bg-amber/10 text-xs flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong>{carryoverVisits.length}</strong> carryover visit{carryoverVisits.length === 1 ? '' : 's'} (&gt;24h old) in active queue.
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  loading={refreshTsMut.isPending}
                  onClick={() => refreshTsMut.mutate()}
                  icon={<RefreshCw size={13} />}
                >
                  Refresh demo timestamps to now
                </Button>
              </div>
            )}
          </div>
        )}

        {/* Voice-First / Wispr Flow ROI Strip */}
        <Card padding="md" className="mb-6 clinic-ambient border-primary/20 dark:border-dark-primary/25">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary/10 dark:bg-dark-primary/15 text-primary dark:text-dark-primary flex items-center justify-center shrink-0">
                <Zap size={20} />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-display font-semibold text-base">Voice-First OPD · Wispr Flow</p>
                  <Badge variant="primary">Press W on any desk</Badge>
                  {user?.role === 'admin' && (
                    <div className="inline-flex rounded-lg border border-border dark:border-dark-border bg-white/70 dark:bg-dark-card p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setTelemetryMode('live')}
                        className={`px-2 py-0.5 rounded-md font-medium ${
                          telemetryMode === 'live'
                            ? 'bg-primary text-white dark:bg-dark-primary dark:text-dark-bg'
                            : 'text-ink/70 dark:text-dark-ink/70'
                        }`}
                      >
                        Live clinic only
                      </button>
                      <button
                        type="button"
                        onClick={() => setTelemetryMode('all')}
                        className={`px-2 py-0.5 rounded-md font-medium ${
                          telemetryMode === 'all'
                            ? 'bg-primary text-white dark:bg-dark-primary dark:text-dark-bg'
                            : 'text-ink/70 dark:text-dark-ink/70'
                        }`}
                      >
                        Include demo seed
                      </button>
                    </div>
                  )}
                </div>
                <p className="text-xs text-ink/75 dark:text-dark-ink/75 mt-0.5">
                  Staff speak once in EN / HI / TE instead of manually filling 25+ OPD form fields across 6 hospital desks.
                  {user?.role === 'admin' && insightsQ.data?.demoSeedCounts?.voiceEvents > 0 && telemetryMode === 'live' && (
                    <span className="ml-1 text-ink/75 dark:text-dark-ink/75">
                      (Excludes {insightsQ.data.demoSeedCounts.voiceEvents} seeded demo voice logs.)
                    </span>
                  )}
                </p>
              </div>
            </div>

            {insightsQ.data?.voiceVsTyped ? (
              <div className="flex flex-wrap items-center gap-4 text-right">
                <div>
                  <p className="font-display text-lg font-bold text-primary dark:text-dark-primary tabular-nums">
                    {insightsQ.data.voiceVsTyped.totalTapsSaved ?? 0}
                  </p>
                  <p className="text-[11px] text-ink/70 dark:text-dark-ink/70">Form taps saved</p>
                </div>
                <div>
                  <p className="font-display text-lg font-bold text-ink dark:text-dark-ink tabular-nums">
                    {insightsQ.data.voiceVsTyped.wisprFlowEvents ?? 0}
                  </p>
                  <p className="text-[11px] text-ink/70 dark:text-dark-ink/70">Wispr Flow sessions</p>
                </div>
                <div>
                  <p className="font-display text-lg font-bold text-success-dark dark:text-emerald-300 tabular-nums">
                    ~{insightsQ.data.voiceVsTyped.estimatedMinutesSaved ?? 0}m
                  </p>
                  <p className="text-[11px] text-ink/70 dark:text-dark-ink/70">Staff typing saved</p>
                </div>
              </div>
            ) : (
              <Button size="sm" variant="secondary" icon={<Sparkles size={14} />} onClick={() => setWisprGuideOpen(true)}>
                View Wispr Flow Architecture
              </Button>
            )}
          </div>
        </Card>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <StatCard
            label="Patients today"
            value={pipelineQ.isLoading ? '—' : totalToday}
            icon={<Users size={20} />}
            change={completed > 0 ? `${completed} completed` : undefined}
            trend={completed > 0 ? 'up' : 'neutral'}
          />
          <StatCard
            label="In progress"
            value={pipelineQ.isLoading ? '—' : inProgress}
            icon={<Clock size={20} />}
            change={inProgress > 0 ? 'Currently in pipeline' : 'No active visits'}
            trend="neutral"
          />
          <StatCard
            label="Completed"
            value={pipelineQ.isLoading ? '—' : completed}
            icon={<Stethoscope size={20} />}
            change={totalToday > 0 ? `${Math.round((completed / totalToday) * 100)}% completion rate` : undefined}
            trend={completed > 0 ? 'up' : 'neutral'}
          />
          <StatCard
            label="Critical / Urgent"
            value={pipelineQ.isLoading ? '—' : criticalCount}
            icon={<AlertTriangle size={20} />}
            change={criticalCount === 0 ? 'No critical patients' : `${criticalCount} need attention`}
            trend={criticalCount > 0 ? 'down' : 'up'}
          />
        </div>

        {/* Turn Tracker Queue Health Panel + Chaos Day Trigger */}
        <Card padding="md" className="mb-8">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5 flex-wrap">
              <CardTitle>Queue Health &amp; Turn Tracker Pulse</CardTitle>
              {healthQ.data?.p1ActiveCount ? (
                <Badge variant="danger">{healthQ.data.p1ActiveCount} P1 Emergency Active</Badge>
              ) : (
                <Badge variant="success">Normal Flow</Badge>
              )}
              {(healthQ.data?.idleConsults?.length || 0) > 0 && (
                <Badge variant="warning">{healthQ.data!.idleConsults.length} consult &gt;25m</Badge>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {['admin', 'attendant', 'nurse', 'receptionist'].includes(user?.role || '') && (
                <Link
                  to="/attendant"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border dark:border-dark-border text-xs font-medium hover:border-primary/40"
                >
                  <UserCheck size={13} /> Floor Marshal
                </Link>
              )}
              {user?.role === 'admin' && (
                <>
                  <Link
                    to="/admin/outbox"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border dark:border-dark-border text-xs font-medium hover:border-primary/40"
                  >
                    <BellRing size={13} /> Outbox ({(healthQ.data?.outboxSummary?.delivered || 0) + (healthQ.data?.outboxSummary?.sent || 0)} sent)
                  </Link>
                  <Button
                    size="sm"
                    variant="danger"
                    loading={chaosMut.isPending}
                    onClick={() => chaosMut.mutate()}
                    icon={<Flame size={13} />}
                  >
                    Chaos Day Demo
                  </Button>
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-cream/70 dark:bg-dark-bg border border-border/50 dark:border-dark-border/50">
              <p className="text-ink/75 dark:text-dark-ink/75">Pre-doctor waiting</p>
              <p className="font-display text-lg font-bold tabular-nums">{healthQ.data?.waitingCount ?? 0}</p>
            </div>
            <div className="p-3 rounded-xl bg-cream/70 dark:bg-dark-bg border border-border/50 dark:border-dark-border/50">
              <p className="text-ink/75 dark:text-dark-ink/75">Oldest waiter</p>
              <p className="font-display text-lg font-bold tabular-nums">{healthQ.data?.oldestWaitMinutes ?? 0}m</p>
            </div>
            <div className="p-3 rounded-xl bg-cream/70 dark:bg-dark-bg border border-border/50 dark:border-dark-border/50">
              <p className="text-ink/75 dark:text-dark-ink/75">Stepped out (20m)</p>
              <p className="font-display text-lg font-bold tabular-nums">{healthQ.data?.steppedOutCount ?? 0}</p>
            </div>
            <div className="p-3 rounded-xl bg-cream/70 dark:bg-dark-bg border border-border/50 dark:border-dark-border/50">
              <p className="text-ink/75 dark:text-dark-ink/75">Bump locked (≥3)</p>
              <p className="font-display text-lg font-bold tabular-nums">{healthQ.data?.bumpProtectedCount ?? 0}</p>
            </div>
            <div className="p-3 rounded-xl bg-cream/70 dark:bg-dark-bg border border-border/50 dark:border-dark-border/50">
              <p className="text-ink/75 dark:text-dark-ink/75">Absent / No-show</p>
              <p className="font-display text-lg font-bold tabular-nums">{healthQ.data?.noShowCount ?? 0}</p>
            </div>
            <div className="p-3 rounded-xl bg-cream/70 dark:bg-dark-bg border border-border/50 dark:border-dark-border/50">
              <p className="text-ink/75 dark:text-dark-ink/75">Cabin delays</p>
              <p className="font-display text-lg font-bold tabular-nums">
                {(healthQ.data?.doctors || []).filter((d) => d.runningLateMinutes >= 5).length}
              </p>
            </div>
          </div>
        </Card>

        <Card padding="lg">
          <div className="flex items-center justify-between mb-6">
            <CardTitle>Live pipeline</CardTitle>
            {totalToday > 0 && <Badge variant="primary">{totalToday} visits today</Badge>}
          </div>

          {pipelineQ.isLoading ? (
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
              {Array.from({ length: 7 }).map((_, i) => (
                <div key={i} className="space-y-2">
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-20 w-full" />
                </div>
              ))}
            </div>
          ) : totalToday === 0 ? (
            <EmptyState
              title="No visits yet"
              description="Register your first patient at the reception desk to see the live pipeline."
              icon={<Activity size={48} strokeWidth={1.5} />}
            />
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
              {activeStates.map((state) => {
                const visits = pipeline[state] || [];
                return (
                  <div key={state} className="min-w-0">
                    <div className={`rounded-lg px-3 py-2 mb-2 text-center ${STATE_COLORS[state] || 'bg-ink/5 text-ink/80'}`}>
                      <p className="text-xs font-semibold truncate">{STATE_LABELS[state]}</p>
                      <p className="text-lg font-display font-bold tabular-nums">{visits.length}</p>
                    </div>
                    <div
                      tabIndex={0}
                      aria-label={`${STATE_LABELS[state]} visits`}
                      className="space-y-1.5 max-h-[400px] overflow-y-auto pr-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded-lg"
                    >
                      {visits.map((v: any) => {
                        const shortToken = v.shortToken || formatShortOpToken(v.opNumber, v.dailyToken || v.patientId?.token);
                        const ageLabel = formatPatientAge(v.patientId?.age, v.patientId?.ageMonths);
                        const isCarryover = typeof v.isCarryover === 'boolean' ? v.isCarryover : isCarryoverVisit(v, nowMs);
                        const waitMins = getCurrentStateWaitMinutes(v, nowMs);
                        return (
                        <motion.div
                          key={v._id}
                          layout
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.22 }}
                          className={`p-2.5 rounded-xl bg-white dark:bg-dark-card border shadow-sm hover:shadow-md transition-all ${
                            recentVisitId === v._id
                              ? 'border-primary ring-2 ring-primary/30'
                              : isCarryover
                                ? 'border-amber/60'
                                : 'border-border/50 dark:border-dark-border/50'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-1">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 mb-0.5">
                                <span className="font-mono text-[10px] font-bold text-primary dark:text-dark-primary">
                                  {shortToken}
                                </span>
                                <span className="text-[10px] text-ink/75 dark:text-dark-ink/75 tabular-nums">
                                  {isCarryover ? '>24h' : `${waitMins}m`}
                                </span>
                              </div>
                              <p
                                title={v.patientId?.name || 'Unknown'}
                                className="text-xs font-medium line-clamp-2 break-words"
                              >
                                {v.patientId?.name || 'Unknown'}
                              </p>
                              <p className="text-[10px] text-ink/75 dark:text-dark-ink/75 mt-0.5">
                                {ageLabel} {v.patientId?.sex?.[0]?.toUpperCase()}
                              </p>
                            </div>
                            {(v.priority === 'CRITICAL' || v.priorityLevel === 'P1' || v.priorityLevel === 'P2') && (
                              <span className="flex-shrink-0 w-2 h-2 rounded-full bg-danger animate-pulse mt-1" title="Critical" />
                            )}
                            {(v.priority === 'URGENT' || v.priorityLevel === 'P3') && (
                              <span className="flex-shrink-0 w-2 h-2 rounded-full bg-amber mt-1" title="Urgent" />
                            )}
                          </div>
                          {v.assignedDoctor?.name && (
                            <p className="text-[10px] text-primary dark:text-dark-primary mt-1 break-words">
                              Dr. {v.assignedDoctor.name.split(' ').pop()}
                              {v.assignedDoctor.roomNumber ? ` · ${v.assignedDoctor.roomNumber}` : ''}
                            </p>
                          )}
                        </motion.div>
                        );
                      })}
                      {visits.length === 0 && (
                        <div className="py-4 text-center">
                          <p className="text-[10px] text-ink/75 dark:text-dark-ink/75">Empty</p>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {completed > 0 && (
          <Card padding="lg" className="mt-4">
            <div className="flex items-center justify-between mb-4">
              <CardTitle>Completed today</CardTitle>
              <Badge variant="success">{completed}</Badge>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
              {(pipeline['COMPLETED'] || []).slice(0, 12).map((v: any) => (
                <div key={v._id} className="flex items-center gap-3 p-3 rounded-xl bg-success/5 dark:bg-success/10 border border-success/20">
                  <div className="w-8 h-8 rounded-full bg-success/20 flex items-center justify-center">
                    <User size={14} className="text-success" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate">{v.patientId?.name}</p>
                    <p className="text-xs text-ink/75 dark:text-dark-ink/75">{v.patientId?.token}</p>
                  </div>
                </div>
              ))}
              {completed > 12 && (
                <div className="flex items-center justify-center p-3 rounded-xl border border-border/50 dark:border-dark-border/50">
                  <p className="text-sm text-ink/75 dark:text-dark-ink/75">+{completed - 12} more</p>
                </div>
              )}
            </div>
          </Card>
        )}
      </div>
      <WisprArchitectureModal open={wisprGuideOpen} onClose={() => setWisprGuideOpen(false)} />
    </AppLayout>
  );
}

function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

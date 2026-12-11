import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { formatPatientAge, formatShortOpToken } from '@vaidyavani/shared';
import { AppLayout } from '../components/AppLayout';
import { Card, CardTitle } from '../components/Card';
import { Button } from '../components/Button';
import { Badge, getPriorityBadgeInfo } from '../components/Badge';
import { StatCard } from '../components/StatCard';
import { EmptyState } from '../components/EmptyState';
import { toast } from '../components/Toast';
import { useSocketQueue } from '../hooks/useSocketQueue';
import {
  getMarshalBoard,
  markPatientAbsent,
  recallVisit,
  requeueVisit,
  reassignVisitDoctor,
  setDoctorDelay,
} from '../lib/api-actions';
import { Users, Volume2, RotateCcw, BellRing, UserX, Clock, ExternalLink, Stethoscope } from 'lucide-react';

function speakCallout(token: string, name: string, room: string, lang: string) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    toast.info(`Callout: ${token} (${name}) to ${room}`);
    return;
  }
  const text =
    lang === 'hi'
      ? `टोकन ${token}, ${name}, कृपया ${room} पर आएं`
      : lang === 'te'
        ? `టోకెన్ ${token}, ${name}, దయచేసి ${room} వద్దకు రండి`
        : `Token ${token}, ${name}, please come to ${room}`;
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = lang === 'hi' ? 'hi-IN' : lang === 'te' ? 'te-IN' : 'en-IN';
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utter);
}

function outboxStatusBadge(status?: string | null, channel?: string | null) {
  if (!status) return <Badge variant="default">No notice yet</Badge>;
  if (status === 'delivered' || status === 'sent') {
    return <Badge variant="success">{status.toUpperCase()} · {(channel || 'sms').toUpperCase()}</Badge>;
  }
  if (status === 'failed') return <Badge variant="danger">DELIVERY FAILED</Badge>;
  if (status === 'stopped' || status === 'skipped') return <Badge variant="warning">NO SMS / OPTED OUT</Badge>;
  return <Badge variant="info">{status.toUpperCase()}</Badge>;
}

export function AttendantMarshalPage() {
  useSocketQueue();
  const queryClient = useQueryClient();

  const boardQ = useQuery({
    queryKey: ['marshal-board'],
    queryFn: getMarshalBoard,
    refetchInterval: 5000,
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['marshal-board'] });
    queryClient.invalidateQueries({ queryKey: ['queue'] });
  };

  const absentMut = useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) => markPatientAbsent(id, version),
    onSuccess: () => { toast.info('Patient marked NO_SHOW. Ready for quick requeue if they return.'); refresh(); },
    onError: (err: any) => toast.error(err.message),
  });

  const requeueMut = useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) => requeueVisit(id, version),
    onSuccess: () => { toast.success('Patient restored back into live queue.'); refresh(); },
    onError: (err: any) => toast.error(err.message),
  });

  const recallMut = useMutation({
    mutationFn: (id: string) => recallVisit(id),
    onSuccess: (res) => toast.success(`Recall alert triggered for ${res.shortToken}${res.notificationQueued ? ' (SMS/WhatsApp queued)' : ''}.`),
    onError: (err: any) => toast.error(err.message),
  });

  const reassignMut = useMutation({
    mutationFn: ({ visitId, doctorId }: { visitId: string; doctorId: string }) => reassignVisitDoctor(visitId, doctorId),
    onSuccess: () => { toast.success('Patient reassigned to selected cabin.'); refresh(); },
    onError: (err: any) => toast.error(err.message),
  });

  const delayMut = useMutation({
    mutationFn: ({ doctorId, delayMinutes }: { doctorId: string; delayMinutes: number }) =>
      setDoctorDelay({ doctorId, delayMinutes, reason: delayMinutes > 0 ? `Floor Marshal flagged +${delayMinutes}m delay` : '' }),
    onSuccess: (res) => { toast.info(`${res.doctorName}: delay set to ${res.delayMinutes}m`); refresh(); },
    onError: (err: any) => toast.error(err.message),
  });

  const data = boardQ.data;
  const waitingQueue = data?.waitingQueue || [];
  const steppedOutList = data?.steppedOutList || [];
  const noShowList = data?.noShowList || [];
  const doctors = data?.doctors || [];

  return (
    <AppLayout
      title="Floor Queue Marshal"
      subtitle="Manage cabin lines, stepped-out holds, delivery checks, audio callouts & no-show recovery"
    >
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="Waiting in hall" value={waitingQueue.length} icon={<Users size={18} />} />
          <StatCard label="Stepped out (20m)" value={steppedOutList.length} icon={<Clock size={18} />} />
          <StatCard label="Absent / No-Show" value={noShowList.length} icon={<UserX size={18} />} />
          <StatCard label="Active cabins" value={doctors.length} icon={<Stethoscope size={18} />} />
        </div>

        {/* Doctor Cabins & Delays */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {doctors.map((doc) => (
            <Card key={doc._id} padding="md">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{doc.name}</p>
                  <p className="text-xs text-ink/75 dark:text-dark-ink/75">{doc.roomNumber} · {doc.department}</p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <Badge variant={(doc as any).availabilityStatus === 'STOPPED' ? 'danger' : (doc as any).availabilityStatus === 'ON_BREAK' ? 'warning' : 'success'}>
                    {(doc as any).availabilityStatus || 'AVAILABLE'}
                  </Badge>
                  <Badge variant={doc.runningLateMinutes >= 5 ? 'warning' : 'success'}>
                    {doc.runningLateMinutes >= 5 ? `+${doc.runningLateMinutes}m late` : `${doc.waitingCount} waiting`}
                  </Badge>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 mt-3">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => delayMut.mutate({ doctorId: doc._id, delayMinutes: (doc.runningLateMinutes || 0) + 10 })}
                >
                  +10m late
                </Button>
                {doc.runningLateMinutes > 0 && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => delayMut.mutate({ doctorId: doc._id, delayMinutes: 0 })}
                  >
                    Clear delay
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Active Waiting Queue Table */}
          <Card padding="lg" className="lg:col-span-8">
            <div className="flex items-center justify-between mb-4">
              <CardTitle>Ordered Waiting Queue</CardTitle>
              <span className="text-xs text-ink/75 dark:text-dark-ink/75">Sorted by P1–P5 &amp; fairness aging</span>
            </div>

            {waitingQueue.length === 0 ? (
              <EmptyState title="Waiting hall clear" description="No patients currently queued before consultation." icon={<Users size={36} />} />
            ) : (
              <div className="space-y-3">
                {waitingQueue.map((v: any, idx: number) => {
                  const shortToken = v.shortToken || formatShortOpToken(v.opNumber, v.dailyToken || v.patientId?.token);
                  const prio = getPriorityBadgeInfo(v.priority, v.priorityLevel);
                  const room = v.assignedDoctor?.roomNumber || 'OPD Cabin';
                  return (
                    <div
                      key={v._id}
                      className="rounded-xl border border-border dark:border-dark-border p-3.5 flex flex-col gap-3 bg-white dark:bg-dark-card"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-mono px-2 py-0.5 rounded bg-ink/5 dark:bg-dark-ink/10 font-bold">#{idx + 1}</span>
                            <span className="font-mono font-bold text-primary dark:text-dark-primary">{shortToken}</span>
                            <span className="font-semibold">{v.patientId?.name}</span>
                            <Badge variant={prio.variant}>{prio.label}</Badge>
                            {v.bumpProtected && <Badge variant="warning">Bump Locked</Badge>}
                            {v.isSteppedOut && <Badge variant="info">Stepped Out</Badge>}
                          </div>
                          <p className="text-xs text-ink/75 dark:text-dark-ink/75">
                            {formatPatientAge(v.patientId?.age, v.patientId?.ageMonths)} · Wait {v.waitMinutes}m ·{' '}
                            {v.etaCache ? `ETA ${v.etaCache.p50Minutes}–${v.etaCache.p80Minutes}m` : 'Calculating ETA'} ·{' '}
                            {v.assignedDoctor?.name ? `${v.assignedDoctor.name} (${room})` : 'Pool / Unassigned'}
                          </p>
                          {Array.isArray(v.boostReasons) && v.boostReasons.length > 0 && (
                            <p className="text-xs text-primary dark:text-dark-primary font-medium">
                              Care boost: {v.boostReasons.join(', ')}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-col items-end gap-1.5">
                          {outboxStatusBadge(v.outboxStatus, v.outboxChannel)}
                          {v.trackerCode && (
                            <a
                              href={`/t/${v.trackerCode}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-mono text-primary dark:text-dark-primary hover:underline"
                            >
                              /t/{v.trackerCode} <ExternalLink size={11} />
                            </a>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/50 dark:border-dark-border/50">
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="secondary"
                            icon={<Volume2 size={14} />}
                            onClick={() => speakCallout(shortToken, v.patientId?.name || '', room, v.patientId?.preferredLanguage || 'en')}
                          >
                            Call name
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            icon={<BellRing size={14} />}
                            onClick={() => recallMut.mutate(v._id)}
                          >
                            Recall alert
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={<UserX size={14} />}
                            onClick={() => absentMut.mutate({ id: v._id, version: v.version ?? 0 })}
                          >
                            Mark absent
                          </Button>
                        </div>

                        <select
                          aria-label={`Reassign cabin for ${shortToken}`}
                          value={v.assignedDoctor?._id || ''}
                          onChange={(e) => {
                            if (e.target.value) reassignMut.mutate({ visitId: v._id, doctorId: e.target.value });
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-border dark:border-dark-border bg-white dark:bg-dark-card text-xs min-h-[36px]"
                        >
                          <option value="">Assign doctor cabin…</option>
                          {doctors.map((d) => (
                            <option key={d._id} value={d._id}>{d.name} ({d.roomNumber})</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {/* Right: Stepped Out & No-Show Recovery */}
          <div className="lg:col-span-4 space-y-6">
            <Card padding="lg">
              <CardTitle>Absent / No-Show Recovery ({noShowList.length})</CardTitle>
              <p className="text-xs text-ink/75 dark:text-dark-ink/75 mt-1 mb-3">
                Restore returning patients without losing their day&apos;s OP token.
              </p>
              {noShowList.length === 0 ? (
                <p className="text-xs text-ink/75 dark:text-dark-ink/75">No absent patients right now.</p>
              ) : (
                <div className="space-y-2.5">
                  {noShowList.map((v: any) => (
                    <div key={v._id} className="rounded-xl border border-danger/30 bg-danger/5 p-3 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-mono text-sm font-bold">{v.shortToken} · {v.patientId?.name}</p>
                        <p className="text-xs text-ink/75 dark:text-dark-ink/75">Marked absent</p>
                      </div>
                      <Button
                        size="sm"
                        icon={<RotateCcw size={13} />}
                        onClick={() => requeueMut.mutate({ id: v._id, version: v.version ?? 0 })}
                      >
                        Re-queue
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card padding="lg">
              <CardTitle>Stepped Out ({steppedOutList.length})</CardTitle>
              <p className="text-xs text-ink/75 dark:text-dark-ink/75 mt-1 mb-3">
                Held for up to 20 min via Turn Tracker. Rejoin manually if they return without a phone.
              </p>
              {steppedOutList.length === 0 ? (
                <p className="text-xs text-ink/75 dark:text-dark-ink/75">No stepped-out tokens active.</p>
              ) : (
                <div className="space-y-2.5">
                  {steppedOutList.map((v: any) => (
                    <div key={v._id} className="rounded-xl border border-primary/30 bg-primary/5 p-3 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-mono text-sm font-bold">{v.shortToken} · {v.patientId?.name}</p>
                        <p className="text-xs text-ink/75 dark:text-dark-ink/75">
                          Until {v.steppedOut?.untilAt ? new Date(v.steppedOut.untilAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => requeueMut.mutate({ id: v._id, version: v.version ?? 0 })}
                      >
                        Mark returned
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}

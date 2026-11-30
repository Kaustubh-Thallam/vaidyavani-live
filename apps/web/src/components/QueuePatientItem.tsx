import { useEffect, useState } from 'react';
import { clsx } from 'clsx';
import { Clock, Stethoscope, Lock, AlertCircle } from 'lucide-react';
import { Badge } from './Badge';

export interface QueuePatientItemProps {
  visit: any;
  selected?: boolean;
  onClick: () => void;
  currentUserId?: string;
  showState?: boolean;
  isRecent?: boolean;
  subtitleExtra?: string;
}

function getWaitMinutes(visit: any, nowMs: number): number {
  const ts =
    (visit?.state && visit?.timestamps?.[visit.state]) ||
    visit?.updatedAt ||
    visit?.createdAt;
  if (!ts) return 0;
  const parsed = new Date(ts).getTime();
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.floor((nowMs - parsed) / 60000));
}

function formatWaitDuration(mins: number): string {
  if (mins < 1) return '<1m';
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export function QueuePatientItem({
  visit,
  selected = false,
  onClick,
  currentUserId,
  showState = false,
  isRecent = false,
  subtitleExtra,
}: QueuePatientItemProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const priority = (visit?.priority || 'ROUTINE') as 'CRITICAL' | 'URGENT' | 'ROUTINE';
  const waitMins = getWaitMinutes(visit, nowMs);
  const waitLabel = formatWaitDuration(waitMins);
  const waitVariant = waitMins > 30 ? 'danger' : waitMins > 15 ? 'warning' : 'default';

  const patient = visit?.patientId || {};
  const token = visit?.dailyToken || patient?.token || '—';
  const allergies: string[] = Array.isArray(patient?.allergies) ? patient.allergies : [];

  const assignedDocObj = visit?.assignedDoctor;
  const assignedDocId = typeof assignedDocObj === 'object' ? assignedDocObj?._id : assignedDocObj;
  const assignedDocName = typeof assignedDocObj === 'object' ? assignedDocObj?.name : undefined;
  const isMine = Boolean(currentUserId && assignedDocId && String(assignedDocId) === String(currentUserId));
  const isClaimedByOther = Boolean(currentUserId && assignedDocId && String(assignedDocId) !== String(currentUserId));

  const stripeClass =
    priority === 'CRITICAL'
      ? 'border-l-4 border-l-danger'
      : priority === 'URGENT'
        ? 'border-l-4 border-l-amber'
        : 'border-l-4 border-l-primary dark:border-l-dark-primary';

  const priorityBadgeVariant =
    priority === 'CRITICAL' ? 'critical' : priority === 'URGENT' ? 'urgent' : 'routine';

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={clsx(
        'w-full text-left p-3 rounded-xl border transition-all duration-150 space-y-1.5',
        stripeClass,
        selected
          ? 'border-primary/50 bg-primary/10 ring-2 ring-primary/35 dark:border-dark-primary/60 dark:bg-dark-primary/15 dark:ring-dark-primary/35 shadow-sm'
          : isRecent
            ? 'border-primary/40 bg-primary/5 dark:bg-dark-primary/10 ring-1 ring-primary/25'
            : 'border-border/70 dark:border-dark-border bg-ink/[0.03] dark:bg-dark-ink/[0.04] hover:bg-ink/[0.07] dark:hover:bg-dark-ink/[0.08]',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink dark:text-dark-ink truncate">
            {patient?.name || 'Unknown patient'}
          </p>
          <p className="text-xs text-ink/75 dark:text-dark-ink/75 mt-0.5 truncate">
            <span className="font-mono">{token}</span>
            {patient?.uhid ? ` · ${patient.uhid}` : ''}
            {patient?.age != null ? ` · ${patient.age}y` : ''}
            {patient?.sex ? ` ${String(patient.sex)[0].toUpperCase()}` : ''}
            {showState && visit?.state ? ` · ${String(visit.state).replace(/_/g, ' ')}` : ''}
            {subtitleExtra ? ` · ${subtitleExtra}` : ''}
          </p>
        </div>
        <Badge variant={priorityBadgeVariant} dot className="shrink-0">
          {priority}
        </Badge>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
        <Badge variant={waitVariant} className="text-[11px] px-2 py-0.5 tabular-nums">
          <Clock size={11} />
          {waitLabel}
        </Badge>

        {assignedDocName && (
          <Badge
            variant={isClaimedByOther ? 'warning' : isMine ? 'success' : 'info'}
            className="text-[11px] px-2 py-0.5"
          >
            {isClaimedByOther ? <Lock size={11} /> : <Stethoscope size={11} />}
            {isMine ? 'You' : `Dr. ${assignedDocName.split(' ').slice(-1)[0]}`}
          </Badge>
        )}

        {allergies.length > 0 && (
          <Badge variant="danger" className="text-[11px] px-2 py-0.5">
            <AlertCircle size={11} />
            {allergies.length} {allergies.length === 1 ? 'allergy' : 'allergies'}
          </Badge>
        )}
      </div>
    </button>
  );
}

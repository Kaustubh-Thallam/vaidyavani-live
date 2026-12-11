import { memo, useEffect, useState } from 'react';
import { clsx } from 'clsx';
import { Clock, Stethoscope, Lock, AlertCircle, BookOpen } from 'lucide-react';
import {
  formatPatientAge,
  formatShortOpToken,
  getCurrentStateWaitMinutes,
  isCarryoverVisit,
} from '@vaidyavani/shared';
import { Badge, getPriorityBadgeInfo } from './Badge';

export interface QueuePatientItemProps {
  visit: any;
  selected?: boolean;
  onClick: () => void;
  currentUserId?: string;
  showState?: boolean;
  isRecent?: boolean;
  subtitleExtra?: string;
}

function formatWaitDuration(mins: number): string {
  if (mins < 1) return '<1m';
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export const QueuePatientItem = memo(function QueuePatientItem({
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

  const priorityInfo = getPriorityBadgeInfo(visit?.priority, visit?.priorityLevel);
  const waitMins = getCurrentStateWaitMinutes(visit, nowMs);
  const isCarryover = typeof visit?.isCarryover === 'boolean' ? visit.isCarryover : isCarryoverVisit(visit, nowMs);
  const waitLabel = formatWaitDuration(waitMins);
  const waitVariant = isCarryover || waitMins > 30 ? 'danger' : waitMins > 15 ? 'warning' : 'default';

  const patient = visit?.patientId || {};
  const token = visit?.dailyToken || patient?.token || '—';
  const shortToken = visit?.shortToken || formatShortOpToken(visit?.opNumber, token);
  const ageLabel = formatPatientAge(patient?.age, patient?.ageMonths);
  const allergies: string[] = Array.isArray(patient?.allergies) ? patient.allergies : [];
  const needsReadingHelp = patient?.readingHelp && patient.readingHelp !== 'no';

  const assignedDocObj = visit?.assignedDoctor;
  const assignedDocId = typeof assignedDocObj === 'object' ? assignedDocObj?._id : assignedDocObj;
  const assignedDocName = typeof assignedDocObj === 'object' ? assignedDocObj?.name : undefined;
  const assignedRoom = typeof assignedDocObj === 'object' ? assignedDocObj?.roomNumber : undefined;
  const isMine = Boolean(currentUserId && assignedDocId && String(assignedDocId) === String(currentUserId));
  const isClaimedByOther = Boolean(currentUserId && assignedDocId && String(assignedDocId) !== String(currentUserId));

  const stripeClass =
    priorityInfo.level === 'P1'
      ? 'border-l-4 border-l-[#B91C1C]'
      : priorityInfo.level === 'P2'
        ? 'border-l-4 border-l-[#C2410C]'
        : priorityInfo.level === 'P3'
          ? 'border-l-4 border-l-amber'
          : 'border-l-4 border-l-primary dark:border-l-dark-primary';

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
          <div className="flex items-start gap-2">
            <span className="font-mono text-xs font-bold text-primary dark:text-teal-200 bg-primary/10 dark:bg-dark-bg/85 px-1.5 py-0.5 rounded shrink-0">
              {shortToken}
            </span>
            <p
              title={patient?.name || 'Unknown patient'}
              className="text-sm font-semibold text-ink dark:text-dark-ink line-clamp-2 break-words"
            >
              {patient?.name || 'Unknown patient'}
            </p>
          </div>
          <p className="text-xs text-ink/75 dark:text-dark-ink/75 mt-1 break-words">
            <span className="font-mono">{token}</span>
            {patient?.uhid ? ` · ${patient.uhid}` : ''}
            {ageLabel !== '—' ? ` · ${ageLabel}` : ''}
            {patient?.sex ? ` ${String(patient.sex)[0].toUpperCase()}` : ''}
            {showState && visit?.state ? ` · ${String(visit.state).replace(/_/g, ' ')}` : ''}
            {subtitleExtra ? ` · ${subtitleExtra}` : ''}
          </p>
        </div>
        <Badge variant={priorityInfo.variant} dot className="shrink-0">
          {priorityInfo.label}
        </Badge>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
        <Badge variant={waitVariant} className="text-[11px] px-2 py-0.5 tabular-nums">
          <Clock size={11} />
          {isCarryover ? `Carryover (>24h) · ${waitLabel}` : waitLabel}
        </Badge>

        {assignedDocName && (
          <Badge
            variant={isClaimedByOther ? 'warning' : isMine ? 'success' : 'info'}
            className="text-[11px] px-2 py-0.5"
          >
            {isClaimedByOther ? <Lock size={11} /> : <Stethoscope size={11} />}
            {isMine ? 'You' : `Dr. ${assignedDocName.split(' ').slice(-1)[0]}`}
            {assignedRoom ? ` (${assignedRoom})` : ''}
          </Badge>
        )}

        {needsReadingHelp && (
          <Badge variant="info" className="text-[11px] px-2 py-0.5">
            <BookOpen size={11} />
            Needs reading help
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
});

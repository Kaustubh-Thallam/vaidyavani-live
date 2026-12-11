import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Coffee, PauseCircle, PlayCircle, Megaphone, ArrowRightLeft, Send } from 'lucide-react';
import { Badge, Button, Card, Modal, toast } from './index';
import {
  broadcastToTriageQueue,
  getPublicClinicRoster,
  reassignDoctorQueueBatch,
  setDoctorAvailability,
} from '../lib/api-actions';

interface DoctorCabinControlBarProps {
  currentDoctorId?: string;
}

const QUICK_BROADCASTS = [
  'Running 10 min behind due to complex case — stay near OPD',
  'Short break for rounds — resuming Cabin soon',
  'Please keep old lab reports and medicine strips ready before entering',
];

export function DoctorCabinControlBar({ currentDoctorId }: DoctorCabinControlBarProps) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<'AVAILABLE' | 'ON_BREAK' | 'STOPPED'>('AVAILABLE');
  const [busy, setBusy] = useState(false);
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [broadcastText, setBroadcastText] = useState(QUICK_BROADCASTS[0]);
  const [reassignOpen, setReassignOpen] = useState(false);
  const [targetDoctorId, setTargetDoctorId] = useState('');

  const rosterQ = useQuery({
    queryKey: ['doctor-cabin-roster'],
    queryFn: () => getPublicClinicRoster(),
    staleTime: 10_000,
  });

  const meInRoster = (rosterQ.data?.doctors || []).find((d) => d.id === currentDoctorId);
  const effectiveStatus = meInRoster?.availabilityStatus || status;
  const colleagueDoctors = (rosterQ.data?.doctors || []).filter(
    (d) => d.id !== currentDoctorId && d.availabilityStatus !== 'STOPPED',
  );

  async function updateAvailability(nextStatus: 'AVAILABLE' | 'ON_BREAK' | 'STOPPED', breakMinutes?: number) {
    setBusy(true);
    setStatus(nextStatus); // Optimistic UI
    try {
      const res = await setDoctorAvailability({
        status: nextStatus,
        breakMinutes,
        reason:
          nextStatus === 'ON_BREAK'
            ? `Doctor short break (${breakMinutes || 15} min)`
            : nextStatus === 'STOPPED'
              ? 'Consultations paused for today'
              : 'Cabin open & calling patients',
      });
      setStatus(res.availabilityStatus);
      toast.success(`Cabin status updated: ${res.availabilityStatus}`);
      queryClient.invalidateQueries({ queryKey: ['doctor-cabin-roster'] });
      queryClient.invalidateQueries({ queryKey: ['queue'] });
    } catch (e: any) {
      toast.error(e?.message || 'Could not update doctor availability.');
    } finally {
      setBusy(false);
    }
  }

  async function handleBroadcast() {
    if (broadcastText.trim().length < 2) return;
    setBusy(true);
    try {
      const res = await broadcastToTriageQueue({
        message: broadcastText.trim(),
        notifyTriageNurse: true,
      });
      toast.success(`Broadcast sent to triage team + ${res.notifiedPatients} waiting patients on WhatsApp.`);
      setBroadcastOpen(false);
    } catch (e: any) {
      toast.error(e?.message || 'Unable to send triage broadcast.');
    } finally {
      setBusy(false);
    }
  }

  async function handleBatchReassign() {
    const pick = targetDoctorId || colleagueDoctors[0]?.id;
    if (!pick) {
      toast.warning('No other active doctor available for transfer.');
      return;
    }
    setBusy(true);
    try {
      const res = await reassignDoctorQueueBatch({
        toDoctorId: pick,
        reason: 'Transferred by Doctor during break / stop',
      });
      toast.success(`Moved ${res.reassignedCount} waiting patients to ${res.toDoctor.name} (${res.toDoctor.roomNumber || 'OPD'}).`);
      setReassignOpen(false);
      queryClient.invalidateQueries({ queryKey: ['queue'] });
      queryClient.invalidateQueries({ queryKey: ['doctor-cabin-roster'] });
    } catch (e: any) {
      toast.error(e?.message || 'Could not reassign queue.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Card className="p-3.5 border border-primary/20 dark:border-dark-primary/25 bg-cream/70 dark:bg-dark-card/70">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-ink/70 dark:text-dark-ink/70">Cabin Availability:</span>
            <Badge
              variant={
                effectiveStatus === 'AVAILABLE'
                  ? 'success'
                  : effectiveStatus === 'ON_BREAK'
                    ? 'warning'
                    : 'danger'
              }
            >
              {effectiveStatus}
            </Badge>
            {meInRoster?.breakUntil && effectiveStatus === 'ON_BREAK' && (
              <span className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                Until {new Date(meInRoster.breakUntil).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              size="sm"
              variant={effectiveStatus === 'AVAILABLE' ? 'primary' : 'secondary'}
              disabled={busy}
              onClick={() => updateAvailability('AVAILABLE')}
            >
              <PlayCircle className="w-3.5 h-3.5 mr-1" /> Available
            </Button>
            <Button
              size="sm"
              variant={effectiveStatus === 'ON_BREAK' ? 'primary' : 'secondary'}
              disabled={busy}
              onClick={() => updateAvailability('ON_BREAK', 15)}
            >
              <Coffee className="w-3.5 h-3.5 mr-1" /> Break (15m)
            </Button>
            <Button
              size="sm"
              variant={effectiveStatus === 'STOPPED' ? 'danger' : 'secondary'}
              disabled={busy}
              onClick={() => updateAvailability('STOPPED')}
            >
              <PauseCircle className="w-3.5 h-3.5 mr-1" /> Stop Consult
            </Button>
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => setBroadcastOpen(true)}>
              <Megaphone className="w-3.5 h-3.5 mr-1" /> Message Triage Queue
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy || colleagueDoctors.length === 0}
              onClick={() => {
                setTargetDoctorId(colleagueDoctors[0]?.id || '');
                setReassignOpen(true);
              }}
            >
              <ArrowRightLeft className="w-3.5 h-3.5 mr-1" /> Reassign Queue
            </Button>
          </div>
        </div>
      </Card>

      {/* Broadcast Message to Triage Queue & Nurses */}
      <Modal
        open={broadcastOpen}
        onClose={() => setBroadcastOpen(false)}
        title="Message Patients in Triage Queue & Nurses"
      >
        <div className="space-y-3 text-xs">
          <p className="text-ink/70 dark:text-dark-ink/70">
            Sends an instant alert to Triage Nurses / Attendants and broadcasts a WhatsApp update to every waiting patient in your triage queue.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_BROADCASTS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => setBroadcastText(q)}
                className="rounded-lg border border-border dark:border-dark-border bg-white dark:bg-dark-bg px-2.5 py-1 text-[11px] hover:border-primary"
              >
                {q}
              </button>
            ))}
          </div>
          <textarea
            rows={3}
            value={broadcastText}
            onChange={(e) => setBroadcastText(e.target.value)}
            className="w-full rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-bg px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={() => setBroadcastOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" disabled={busy || broadcastText.trim().length < 2} onClick={handleBroadcast}>
              <Send className="w-3.5 h-3.5 mr-1" /> Broadcast Now
            </Button>
          </div>
        </div>
      </Modal>

      {/* Batch Reassign Queue Modal */}
      <Modal
        open={reassignOpen}
        onClose={() => setReassignOpen(false)}
        title="Transfer Waiting Patients to Another Doctor"
      >
        <div className="space-y-3 text-xs">
          <p className="text-ink/70 dark:text-dark-ink/70">
            Moves all waiting REGISTERED / TRIAGED patients assigned to you to another available doctor and updates their WhatsApp cabin + ETA automatically.
          </p>
          <select
            value={targetDoctorId}
            onChange={(e) => setTargetDoctorId(e.target.value)}
            className="w-full rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-bg px-3 py-2 text-sm"
          >
            {colleagueDoctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.department} · {d.roomNumber || 'OPD'} · {d.waitingCount} waiting)
              </option>
            ))}
          </select>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={() => setReassignOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" disabled={busy || !targetDoctorId} onClick={handleBatchReassign}>
              Reassign Waiting Queue
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MessageCircle, RefreshCw, ExternalLink, Send, ShieldCheck, Pill, Clock, CheckCheck } from 'lucide-react';
import { Modal } from './Modal';
import { Badge } from './Badge';
import { Button } from './Button';
import { Skeleton } from './Skeleton';
import { getPublicBookingStatus, getVisitWhatsappFeed, simulateInboundWebhook } from '../lib/api-actions';

interface WhatsAppThreadModalProps {
  open: boolean;
  onClose: () => void;
  visitId?: string;
  bookingCode?: string;
  title?: string;
  staffMode?: boolean;
}

function fmtMsgTime(iso?: string): string {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

export function WhatsAppThreadModal({
  open,
  onClose,
  visitId,
  bookingCode,
  title,
  staffMode = true,
}: WhatsAppThreadModalProps) {
  const [replyText, setReplyText] = useState('');
  const [simReplyResult, setSimReplyResult] = useState<string | null>(null);
  const [simBusy, setSimBusy] = useState(false);

  const feedQuery = useQuery({
    queryKey: ['whatsapp-thread', visitId || '', bookingCode || ''],
    queryFn: async () => {
      if (visitId) {
        return getVisitWhatsappFeed(visitId);
      }
      if (bookingCode) {
        const pub = await getPublicBookingStatus(bookingCode);
        return {
          visitId: pub.appointment?.linkedVisit?.visitId,
          shortToken: pub.appointment?.linkedVisit?.shortToken || pub.appointment?.bookingCode,
          trackerCode: pub.appointment?.linkedVisit?.trackerCode,
          medicineCode: pub.appointment?.linkedVisit?.medicineCode,
          bookingCode: pub.appointment?.bookingCode,
          patient: {
            initials: pub.appointment?.patientInitials || 'PT',
            maskedPhone: pub.appointment?.maskedPhone || '******',
            language: pub.appointment?.preferredLanguage || 'en',
            readingHelp: pub.appointment?.readingHelp || 'no',
          },
          items: pub.whatsappThread || [],
        };
      }
      return null;
    },
    enabled: open && Boolean(visitId || bookingCode),
    refetchInterval: open ? 6000 : false,
  });

  useEffect(() => {
    if (!open) setSimReplyResult(null);
  }, [open]);

  const data = feedQuery.data as any;
  const items: any[] = data?.items || [];

  async function handleSimulateReply(cmd: string) {
    if (!staffMode || !cmd.trim()) return;
    setSimBusy(true);
    setSimReplyResult(null);
    try {
      const from = data?.patient?.maskedPhone?.includes('*') ? '+919876543210' : (data?.patient?.maskedPhone || '+919876543210');
      const res = (await simulateInboundWebhook({ mode: 'sms', from, text: cmd.trim() })) as any;
      setSimReplyResult(res.replyText || `Simulated ${cmd} (${res.action})`);
      setReplyText('');
      await feedQuery.refetch();
    } catch (e: any) {
      setSimReplyResult(e?.message || 'Unable to simulate inbound reply.');
    } finally {
      setSimBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={title || `WhatsApp E2E Patient Updates ${data?.shortToken ? `· ${data.shortToken}` : ''}`}
    >
      <div className="space-y-3">
        {/* WhatsApp Business Official Header Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#075E54] text-white px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-1.5 font-semibold text-sm">
                <span>VaidyaVani Clinic Desk</span>
                <ShieldCheck className="w-4 h-4 text-emerald-300" aria-label="Verified Clinic Channel" />
              </div>
              <p className="text-[11px] text-white/80">
                {data?.patient ? `${data.patient.initials} · ${data.patient.maskedPhone} · Lang: ${(data.patient.language || 'en').toUpperCase()}` : 'DPDP Privacy-Safe Channel'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="success">{items.length} updates</Badge>
            <Button
              size="sm"
              variant="ghost"
              className="!text-white hover:!bg-white/15"
              onClick={() => feedQuery.refetch()}
              aria-label="Refresh WhatsApp thread"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${feedQuery.isFetching ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        </div>

        {/* Thread Canvas */}
        <div className="max-h-[400px] overflow-y-auto rounded-xl border border-border dark:border-dark-border bg-[#EFEAE2] dark:bg-[#0B141A] p-3 space-y-2.5">
          {feedQuery.isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-16 w-3/4" variant="rectangular" />
              <Skeleton className="h-16 w-2/3" variant="rectangular" />
            </div>
          ) : items.length === 0 ? (
            <div className="text-center py-8 text-xs text-ink/75 dark:text-dark-ink/75">
              No WhatsApp updates queued yet for this record. Updates appear automatically at every stage transition.
            </div>
          ) : (
            items.map((msg: any) => {
              const isMedCard = msg.eventType === 'MEDICINE_CARD';
              const cardUrl = msg.metadata?.medicineCardUrl || data?.medicineCardSvgUrl;
              const trackerUrl = msg.metadata?.trackerUrl;
              const hubUrl = msg.metadata?.medicineHubUrl || msg.metadata?.medicineCardUrl;
              return (
                <div
                  key={msg._id || msg.idempotencyKey}
                  className="max-w-[92%] rounded-xl rounded-tl-sm bg-white dark:bg-[#1F2C34] px-3.5 py-2.5 shadow-sm border border-black/5 dark:border-white/5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-primary dark:text-dark-primary">
                      {isMedCard ? <Pill className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                      {msg.eventType}
                    </span>
                    <span className="text-[10px] text-ink/75 dark:text-dark-ink/75">
                      {msg.status} · {msg.channel?.toUpperCase() || 'WHATSAPP'}
                    </span>
                  </div>

                  <p className="text-xs leading-relaxed text-ink dark:text-dark-ink whitespace-pre-wrap">
                    {msg.message}
                  </p>
                  {msg.status === 'failed' && msg.lastError && (
                    <p className="mt-1.5 rounded-xl bg-danger-light dark:bg-danger/20 border border-danger/30 px-2.5 py-1.5 text-[11px] font-medium text-danger-dark dark:text-red-300">
                      Delivery note: {msg.lastError}
                    </p>
                  )}

                  {isMedCard && cardUrl && (
                    <div className="mt-2 rounded-xl border border-border dark:border-dark-border bg-cream dark:bg-dark-bg p-2">
                      <p className="text-[10px] font-semibold text-primary dark:text-dark-primary mb-1">
                        Pictorial Medicine Card (Audio &amp; Visual Schedule)
                      </p>
                      <img
                        src={cardUrl}
                        alt="Pictorial Medicine Schedule Card"
                        loading="lazy"
                        className="w-full rounded-lg border border-border bg-white"
                      />
                    </div>
                  )}

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-ink/75 dark:text-dark-ink/75">
                    <div className="flex flex-wrap gap-2">
                      {trackerUrl && (
                        <a
                          href={trackerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-primary dark:text-dark-primary font-semibold hover:underline"
                        >
                          Live Turn Tracker <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      )}
                      {data?.medicineCode && (
                        <a
                          href={hubUrl?.startsWith('/m/') ? hubUrl : `/m/${data.medicineCode}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-primary dark:text-dark-primary font-semibold hover:underline"
                        >
                          Medicine Hub Guide <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1">
                      {fmtMsgTime(msg.sentAt || msg.createdAt)}
                      <CheckCheck className={`w-3 h-3 ${msg.status === 'failed' ? 'text-danger' : 'text-info'}`} />
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Simulated WhatsApp Quick Reply Bar (Staff Demo / Prototype Verification) */}
        {staffMode && (
          <div className="rounded-xl border border-border dark:border-dark-border bg-cream/60 dark:bg-dark-card/60 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-ink/75 dark:text-dark-ink/75">
                Patient Reply Simulator (Inbound WhatsApp Webhook)
              </span>
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="secondary" disabled={simBusy} onClick={() => handleSimulateReply('1')}>
                  Reply &ldquo;1&rdquo; (Rejoin)
                </Button>
                {data?.trackerCode && (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={simBusy}
                    onClick={() => handleSimulateReply(`TRACK ${data.trackerCode}`)}
                  >
                    TRACK {data.trackerCode}
                  </Button>
                )}
              </div>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSimulateReply(replyText);
                }}
                placeholder="Simulate patient WhatsApp reply (e.g. TRACK CODE or 1)…"
                className="flex-1 rounded-lg border border-border dark:border-dark-border bg-white dark:bg-dark-bg px-3 py-1.5 text-xs text-ink dark:text-dark-ink"
              />
              <Button size="sm" disabled={simBusy || !replyText.trim()} onClick={() => handleSimulateReply(replyText)}>
                <Send className="w-3.5 h-3.5 mr-1" /> Send
              </Button>
            </div>
            {simReplyResult && (
              <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">{simReplyResult}</p>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

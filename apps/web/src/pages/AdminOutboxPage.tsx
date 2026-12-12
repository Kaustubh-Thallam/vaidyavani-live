import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppLayout } from '../components/AppLayout';
import { Card, CardTitle } from '../components/Card';
import { StatCard } from '../components/StatCard';
import { Button } from '../components/Button';
import { Badge } from '../components/Badge';
import { Modal } from '../components/Modal';
import { toast } from '../components/Toast';
import {
  getAdminOutbox,
  retryOutboxItem,
  triggerDryRunOutbox,
  simulateInboundWebhook,
  triggerChaosDay,
  getLiveCommsStatus,
  syncLiveWebhooks,
  sendLiveTestWhatsapp,
  triggerLiveTestVoiceCall,
} from '../lib/api-actions';
import { BellRing, RotateCcw, RefreshCw, Send, PhoneCall, MessageSquare, Flame, Code, Volume2, MessageCircle, Globe, Radio } from 'lucide-react';
import { WhatsAppThreadModal } from '../components/WhatsAppThreadModal';

export function AdminOutboxPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState('');
  const [selectedPayload, setSelectedPayload] = useState<any | null>(null);
  const [waTarget, setWaTarget] = useState<{ visitId?: string; bookingCode?: string } | null>(null);
  const [livePhone, setLivePhone] = useState('+919000746870');
  const [liveLang, setLiveLang] = useState<'en' | 'hi' | 'te'>('en');
  const [liveResult, setLiveResult] = useState<string | null>(null);

  // Dry-run sender state
  const [dryPhone, setDryPhone] = useState('+919900011223');
  const [dryChannel, setDryChannel] = useState<'whatsapp' | 'sms' | 'voice'>('whatsapp');
  const [dryEvent, setDryEvent] = useState('HEADS_UP');
  const [dryLang, setDryLang] = useState<'en' | 'hi' | 'te'>('en');

  // Inbound SMS / IVR simulator state
  const [simPhone, setSimPhone] = useState('+919876543210');
  const [simText, setSimText] = useState('TRACK DEMO0001');
  const [simSmsResult, setSimSmsResult] = useState<any | null>(null);

  const [ivrPhone, setIvrPhone] = useState('+919876543210');
  const [ivrCode, setIvrCode] = useState('');
  const [ivrLang, setIvrLang] = useState<'en' | 'hi' | 'te'>('hi');
  const [simIvrResult, setSimIvrResult] = useState<any | null>(null);

  const outboxQ = useQuery({
    queryKey: ['admin-outbox', statusFilter, channelFilter],
    queryFn: () => getAdminOutbox({ status: statusFilter || undefined, channel: channelFilter || undefined, limit: 60 }),
    refetchInterval: 8000,
  });

  const retryMut = useMutation({
    mutationFn: (id: string) => retryOutboxItem(id),
    onSuccess: () => { toast.success('Notification re-dispatched.'); queryClient.invalidateQueries({ queryKey: ['admin-outbox'] }); },
    onError: (err: any) => toast.error(err.message),
  });

  const dryRunMut = useMutation({
    mutationFn: () => triggerDryRunOutbox({ phone: dryPhone, channel: dryChannel, eventType: dryEvent, language: dryLang }),
    onSuccess: () => {
      toast.success(`Dry-run ${dryChannel.toUpperCase()} payload logged in Outbox.`);
      queryClient.invalidateQueries({ queryKey: ['admin-outbox'] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  const simSmsMut = useMutation({
    mutationFn: () => simulateInboundWebhook({ mode: 'sms', from: simPhone, text: simText }) as Promise<any>,
    onSuccess: (res: any) => {
      setSimSmsResult(res);
      queryClient.invalidateQueries({ queryKey: ['admin-outbox'] });
      toast.success(`Inbound SMS handled (${res?.action || 'ok'}).`);
    },
    onError: (err: any) => toast.error(err.message),
  });

  const simIvrMut = useMutation({
    mutationFn: () => simulateInboundWebhook({ mode: 'ivr', from: ivrPhone, trackerCode: ivrCode || undefined, language: ivrLang }) as Promise<any>,
    onSuccess: (res: any) => {
      setSimIvrResult(res);
      toast.success('IVR missed-call voice readout generated.');
    },
    onError: (err: any) => toast.error(err.message),
  });

  const chaosMut = useMutation({
    mutationFn: triggerChaosDay,
    onSuccess: (res) => {
      toast.warning(`Chaos Day active: ${res.emergencyShortToken} P1 Emergency + ${res.doctorDelayMinutes}m delay affecting ${res.affectedWaitingCount} trackers.`);
      queryClient.invalidateQueries();
    },
    onError: (err: any) => toast.error(err.message),
  });

  const liveStatusQ = useQuery({
    queryKey: ['admin-live-comms-status'],
    queryFn: () => getLiveCommsStatus(true),
    staleTime: 30_000,
  });

  const liveWaMut = useMutation({
    mutationFn: () => sendLiveTestWhatsapp({ phone: livePhone, language: liveLang, includeCardImage: true }),
    onSuccess: (res) => {
      setLiveResult(`Accepted by ${res.delivery.provider} (${res.delivery.badge}) ID ${res.delivery.messageId} for ${res.delivery.to} — confirm webhook status below in ~5s`);
      toast.success(`Dispatched to ${res.delivery.provider}; watch Outbox table below for async delivery confirmation.`);
      queryClient.invalidateQueries({ queryKey: ['admin-outbox'] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  const liveCallMut = useMutation({
    mutationFn: () => triggerLiveTestVoiceCall({ phone: livePhone, language: liveLang }),
    onSuccess: (res) => {
      setLiveResult(`PSTN Voice Call ${res.call.callSid} (${res.call.status}) to ${res.call.to}`);
      toast.success(`Live voice call queued (${res.call.status}).`);
    },
    onError: (err: any) => toast.error(err.message),
  });

  const syncWebhooksMut = useMutation({
    mutationFn: () => syncLiveWebhooks(),
    onSuccess: (res) => {
      if (res.skipped) {
        toast.info(res.reason || 'Webhook auto-sync skipped.');
      } else {
        setLiveResult(`Synced Twilio + Meta webhooks to ${res.baseUrl}`);
        toast.success('Twilio & Meta webhooks synced to live public origin.');
      }
    },
    onError: (err: any) => toast.error(err.message),
  });

  const summary = outboxQ.data?.summary || {};
  const rows = outboxQ.data?.data || [];

  return (
    <AppLayout
      title="Notification Outbox & IVR Lab"
      subtitle="Inspect Meta/DLT/IVR payloads, simulate inbound patient SMS/calls & trigger Chaos Day live demo"
    >
      <div className="space-y-6">
        <div className="flex justify-end">
          <Button
            size="sm"
            variant="danger"
            loading={chaosMut.isPending}
            onClick={() => chaosMut.mutate()}
            icon={<Flame size={15} />}
          >
            Trigger Chaos Day Demo
          </Button>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          <StatCard label="Delivered" value={summary.delivered || 0} icon={<BellRing size={16} />} />
          <StatCard label="Sent (Simulated)" value={summary.sent || 0} icon={<Send size={16} />} />
          <StatCard label="Pending / Retry" value={summary.pending || 0} icon={<RotateCcw size={16} />} />
          <StatCard label="Failed" value={summary.failed || 0} icon={<BellRing size={16} />} />
          <StatCard label="Opted Out / Skipped" value={(summary.stopped || 0) + (summary.skipped || 0)} icon={<MessageSquare size={16} />} />
        </div>

        {/* Live Meta WhatsApp & Twilio PSTN Gateway */}
        <Card padding="lg" className="space-y-4 clinic-ambient">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Live WhatsApp Cloud &amp; Twilio Voice Gateway</CardTitle>
              <p className="text-xs text-ink/75 dark:text-dark-ink/75 mt-0.5">
                Permanent cloud webhook routing for real phone callbacks and PNG Medicine Cards.
              </p>
            </div>
            {liveStatusQ.data && (
              <div className="flex flex-wrap gap-1.5">
                <Badge variant={liveStatusQ.data.messagingSimulated ? 'warning' : 'success'}>
                  <Radio size={11} className="mr-1" />
                  WhatsApp: {liveStatusQ.data.activeMessagingProvider}
                </Badge>
                {liveStatusQ.data.metaHealth && (
                  <Badge variant={liveStatusQ.data.metaHealth.canSendMessage === 'AVAILABLE' ? 'success' : 'danger'}>
                    Meta WABA: {liveStatusQ.data.metaHealth.canSendMessage}
                  </Badge>
                )}
                <Badge variant={liveStatusQ.data.twilioVoiceConfigured ? 'success' : 'warning'}>
                  <PhoneCall size={11} className="mr-1" />
                  PSTN Voice: {liveStatusQ.data.twilioVoiceConfigured ? 'Ready' : 'Needs TWILIO_*'}
                </Badge>
                <Badge variant={liveStatusQ.data.isPublicHttps ? 'success' : 'warning'}>
                  <Globe size={11} className="mr-1" />
                  {liveStatusQ.data.isPublicHttps ? 'HTTPS Public' : 'Local URL'}
                </Badge>
              </div>
            )}
          </div>

          {liveStatusQ.data?.metaHealth && liveStatusQ.data.metaHealth.canSendMessage !== 'AVAILABLE' && (
            <div className="rounded-xl border border-danger/40 bg-danger-light/60 dark:bg-danger/15 px-3 py-2 text-xs text-danger-dark dark:text-red-200 space-y-0.5">
              <p className="font-semibold">
                Meta Cloud API Health: {liveStatusQ.data.metaHealth.canSendMessage} ({liveStatusQ.data.metaHealth.displayPhoneNumber || 'WABA'})
              </p>
              {liveStatusQ.data.metaHealth.errors.map((e, idx) => (
                <p key={idx} className="text-[11px]">
                  • {e.entityType} #{e.code}: {e.description}
                </p>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
            <div className="space-y-1.5 rounded-xl bg-cream/70 dark:bg-dark-bg p-3 border border-border dark:border-dark-border font-mono text-[11px] break-all text-ink/80 dark:text-dark-ink/80">
              <p><strong>Twilio Voice:</strong> {liveStatusQ.data?.webhookUrls.twilioVoiceInbound || '/api/v1/webhooks/twilio/voice'}</p>
              <p><strong>Twilio WhatsApp:</strong> {liveStatusQ.data?.webhookUrls.twilioWhatsappInbound || '/api/v1/webhooks/twilio/whatsapp'}</p>
              <p><strong>Meta Cloud Webhook:</strong> {liveStatusQ.data?.webhookUrls.metaWhatsappWebhook || '/api/v1/webhooks/meta-whatsapp'}</p>
            </div>

            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  value={livePhone}
                  onChange={(e) => setLivePhone(e.target.value)}
                  aria-label="Live destination phone number"
                  placeholder="+919000746870"
                  className="sm:col-span-2 px-3 py-2 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-card text-sm"
                />
                <select
                  aria-label="Live test language"
                  value={liveLang}
                  onChange={(e) => setLiveLang(e.target.value as any)}
                  className="px-2.5 py-2 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-card text-xs"
                >
                  <option value="en">English (EN)</option>
                  <option value="hi">हिन्दी (HI)</option>
                  <option value="te">తెలుగు (TE)</option>
                </select>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" loading={liveWaMut.isPending} onClick={() => liveWaMut.mutate()} icon={<MessageCircle size={14} />}>
                  Send Test WhatsApp + PNG Card
                </Button>
                <Button size="sm" variant="secondary" loading={liveCallMut.isPending} onClick={() => liveCallMut.mutate()} icon={<PhoneCall size={14} />}>
                  Place Live AI Voice Call
                </Button>
                <Button size="sm" variant="outline" loading={syncWebhooksMut.isPending} onClick={() => syncWebhooksMut.mutate()} icon={<RefreshCw size={14} />}>
                  Sync Webhooks
                </Button>
              </div>
              {liveResult && (
                <p className="text-[11px] font-medium text-ink dark:text-dark-ink bg-cream dark:bg-dark-bg px-3 py-1.5 rounded-xl border border-border dark:border-dark-border">
                  {liveResult}
                </p>
              )}
            </div>
          </div>
        </Card>

        {/* Interactive Simulators Row */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* 1. Dry-Run Sender */}
          <Card padding="lg" className="space-y-3">
            <CardTitle>Dry-Run Vendor Outbox Test</CardTitle>
            <p className="text-xs text-ink/75 dark:text-dark-ink/75">
              Builds and persists a realistic Meta WhatsApp, DLT SMS, or IVR payload without external billing.
            </p>
            <div className="space-y-2.5 text-xs">
              <label className="block space-y-1">
                <span className="font-medium">Target Phone</span>
                <input
                  value={dryPhone}
                  onChange={(e) => setDryPhone(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-card text-sm"
                />
              </label>
              <div className="grid grid-cols-3 gap-2">
                <select aria-label="Dry-run channel" value={dryChannel} onChange={(e) => setDryChannel(e.target.value as any)} className="px-2 py-2 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-card">
                  <option value="whatsapp">WhatsApp</option>
                  <option value="sms">DLT SMS</option>
                  <option value="voice">IVR Voice</option>
                </select>
                <select aria-label="Dry-run event" value={dryEvent} onChange={(e) => setDryEvent(e.target.value)} className="px-2 py-2 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-card">
                  <option value="REGISTERED">REGISTERED</option>
                  <option value="HEADS_UP">HEADS_UP</option>
                  <option value="NEXT_IN_LINE">NEXT_IN_LINE</option>
                  <option value="DELAY">DELAY</option>
                  <option value="AFTER_CONSULT">AFTER_CONSULT</option>
                </select>
                <select aria-label="Dry-run language" value={dryLang} onChange={(e) => setDryLang(e.target.value as any)} className="px-2 py-2 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-card">
                  <option value="en">EN</option>
                  <option value="hi">HI</option>
                  <option value="te">TE</option>
                </select>
              </div>
              <Button fullWidth size="sm" loading={dryRunMut.isPending} onClick={() => dryRunMut.mutate()} icon={<Send size={14} />}>
                Send Dry-Run Message
              </Button>
            </div>
          </Card>

          {/* 2. Inbound SMS Simulator (TRACK / 1 / STOP) */}
          <Card padding="lg" className="space-y-3">
            <CardTitle>Inbound SMS Webhook Simulator</CardTitle>
            <p className="text-xs text-ink/75 dark:text-dark-ink/75">
              Test zero-data patient replies: <code>TRACK CODE</code>, <code>1</code> (back in line), or <code>STOP</code>.
            </p>
            <div className="space-y-2.5 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={simPhone}
                  onChange={(e) => setSimPhone(e.target.value)}
                  aria-label="Inbound caller phone"
                  placeholder="Phone"
                  className="px-3 py-2 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-card text-sm"
                />
                <input
                  value={simText}
                  onChange={(e) => setSimText(e.target.value)}
                  aria-label="Inbound SMS text"
                  placeholder="TRACK CODE / 1 / STOP"
                  className="px-3 py-2 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-card text-sm"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {['TRACK DEMO0001', '1', 'STOP'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setSimText(preset)}
                    className="px-2.5 py-1 rounded-lg border border-border dark:border-dark-border hover:border-primary/40 font-mono"
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <Button fullWidth size="sm" variant="secondary" loading={simSmsMut.isPending} onClick={() => simSmsMut.mutate()} icon={<MessageSquare size={14} />}>
                Simulate Inbound SMS
              </Button>
              {simSmsResult && (
                <div className="rounded-xl bg-cream dark:bg-dark-bg border border-border dark:border-dark-border p-2.5 space-y-1">
                  <div className="flex items-center justify-between">
                    <Badge variant={simSmsResult.matched ? 'success' : 'warning'}>{simSmsResult.action}</Badge>
                    <span className="font-mono">{simSmsResult.trackerCode || ''}</span>
                  </div>
                  <p className="text-xs text-ink dark:text-dark-ink">{simSmsResult.replyText}</p>
                </div>
              )}
            </div>
          </Card>

          {/* 3. Missed-Call IVR Simulator */}
          <Card padding="lg" className="space-y-3">
            <CardTitle>Missed-Call IVR Voice Simulator</CardTitle>
            <p className="text-xs text-ink/75 dark:text-dark-ink/75">
              Simulates a patient giving a missed call to hear live OP queue position in EN, HI, or TE.
            </p>
            <div className="space-y-2.5 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <input
                  value={ivrPhone}
                  onChange={(e) => setIvrPhone(e.target.value)}
                  aria-label="IVR phone number"
                  placeholder="Caller phone"
                  className="px-3 py-2 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-card text-sm"
                />
                <input
                  value={ivrCode}
                  onChange={(e) => setIvrCode(e.target.value.toUpperCase())}
                  aria-label="IVR optional tracker code"
                  placeholder="Code (optional)"
                  className="px-3 py-2 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-card text-sm font-mono"
                />
                <select aria-label="IVR voice language" value={ivrLang} onChange={(e) => setIvrLang(e.target.value as any)} className="px-2 py-2 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-card">
                  <option value="en">EN</option>
                  <option value="hi">HI</option>
                  <option value="te">TE</option>
                </select>
              </div>
              <Button fullWidth size="sm" variant="secondary" loading={simIvrMut.isPending} onClick={() => simIvrMut.mutate()} icon={<PhoneCall size={14} />}>
                Simulate Missed Call Readout
              </Button>
              {simIvrResult && (
                <div className="rounded-xl bg-cream dark:bg-dark-bg border border-border dark:border-dark-border p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Badge variant={simIvrResult.matched ? 'success' : 'warning'}>
                      {simIvrResult.matched ? 'MATCHED TOKEN' : 'NO MATCH'} · {String(simIvrResult.language).toUpperCase()}
                    </Badge>
                    {typeof window !== 'undefined' && 'speechSynthesis' in window && (
                      <button
                        type="button"
                        onClick={() => {
                          const u = new SpeechSynthesisUtterance(simIvrResult.speechScript);
                          u.lang = simIvrResult.language === 'hi' ? 'hi-IN' : simIvrResult.language === 'te' ? 'te-IN' : 'en-IN';
                          window.speechSynthesis.speak(u);
                        }}
                        className="inline-flex items-center gap-1 text-primary dark:text-dark-primary font-semibold"
                      >
                        <Volume2 size={13} /> Speak
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-ink dark:text-dark-ink">{simIvrResult.speechScript}</p>
                </div>
              )}
            </div>
          </Card>
        </div>

        {/* Outbox Delivery Log */}
        <Card padding="lg">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <CardTitle>Notification Outbox Log ({rows.length})</CardTitle>
            <div className="flex flex-wrap gap-2 text-xs">
              <select aria-label="Filter outbox status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-1.5 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-card">
                <option value="">All statuses</option>
                <option value="delivered">Delivered</option>
                <option value="sent">Sent</option>
                <option value="pending">Pending</option>
                <option value="failed">Failed</option>
                <option value="stopped">Stopped / Opted out</option>
                <option value="skipped">Skipped</option>
              </select>
              <select aria-label="Filter outbox channel" value={channelFilter} onChange={(e) => setChannelFilter(e.target.value)} className="px-3 py-1.5 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-card">
                <option value="">All channels</option>
                <option value="whatsapp">WhatsApp</option>
                <option value="sms">SMS</option>
                <option value="voice">IVR Voice</option>
              </select>
            </div>
          </div>

          <div
            tabIndex={0}
            role="region"
            aria-label="Notification outbox log table"
            className="overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded-lg"
          >
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-border dark:border-dark-border text-xs text-ink/75 dark:text-dark-ink/75">
                  <th className="py-2 pr-3">Event / Token</th>
                  <th className="py-2 pr-3">Channel</th>
                  <th className="py-2 pr-3">Target</th>
                  <th className="py-2 pr-3">Message</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50 dark:divide-dark-border/50">
                {rows.map((item: any) => (
                  <tr key={item._id}>
                    <td className="py-2.5 pr-3 align-top whitespace-nowrap">
                      <p className="font-semibold">{item.eventType}</p>
                      <p className="text-xs font-mono text-ink/75 dark:text-dark-ink/75">
                        {item.visitId?.shortToken || '—'} · {String(item.language || 'en').toUpperCase()}
                      </p>
                    </td>
                    <td className="py-2.5 pr-3 align-top font-mono text-xs uppercase">{item.channel}</td>
                    <td className="py-2.5 pr-3 align-top text-xs">
                      <p className="font-mono">{item.recipientPhone || '—'}</p>
                      <p className="text-ink/75 dark:text-dark-ink/75">{item.recipientLabel || ''}</p>
                    </td>
                    <td className="py-2.5 pr-3 align-top max-w-md">
                      <p className="text-xs line-clamp-2">{item.message}</p>
                      {item.lastError && <p className="text-xs text-danger-dark dark:text-red-300 mt-0.5">{item.lastError}</p>}
                    </td>
                    <td className="py-2.5 pr-3 align-top whitespace-nowrap">
                      <Badge variant={item.status === 'delivered' || item.status === 'sent' ? 'success' : item.status === 'failed' ? 'danger' : 'warning'}>
                        {item.status}
                      </Badge>
                    </td>
                    <td className="py-2.5 align-top text-right whitespace-nowrap space-x-1">
                      {(item.visitId?._id || item.visitId || item.metadata?.bookingCode) && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setWaTarget({
                            visitId: typeof item.visitId === 'object' ? item.visitId?._id : item.visitId,
                            bookingCode: item.metadata?.bookingCode,
                          })}
                          icon={<MessageCircle size={13} />}
                        >
                          Thread
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => setSelectedPayload(item)} icon={<Code size={13} />}>
                        Payload
                      </Button>
                      {(item.status === 'failed' || item.status === 'pending') && (
                        <Button size="sm" variant="secondary" onClick={() => retryMut.mutate(item._id)}>
                          Retry
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>

      <Modal open={Boolean(selectedPayload)} onClose={() => setSelectedPayload(null)} title="Vendor Dispatch Payload (Simulated Adapter)">
        {selectedPayload && (
          <div className="space-y-3">
            <div className="text-xs text-ink/75 dark:text-dark-ink/75 space-y-1">
              <p><strong>Idempotency Key:</strong> <code>{selectedPayload.idempotencyKey}</code></p>
              <p><strong>Template ID:</strong> <code>{selectedPayload.templateId || '—'}</code></p>
              <p><strong>Provider Badge:</strong> {selectedPayload.badge || 'Simulated adapter'}</p>
            </div>
            <pre
              tabIndex={0}
              className="p-3 rounded-xl bg-ink/5 dark:bg-dark-bg border border-border dark:border-dark-border text-xs font-mono overflow-x-auto max-h-80 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              {JSON.stringify(selectedPayload.vendorPayload || { note: 'No vendor payload (opted out or dry text only)' }, null, 2)}
            </pre>
          </div>
        )}
      </Modal>
      <WhatsAppThreadModal
        open={Boolean(waTarget)}
        onClose={() => setWaTarget(null)}
        visitId={waTarget?.visitId}
        bookingCode={waTarget?.bookingCode}
        staffMode
      />
    </AppLayout>
  );
}

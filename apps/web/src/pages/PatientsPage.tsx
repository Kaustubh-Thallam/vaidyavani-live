import { useState, useEffect, type FormEvent } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { formatPatientAge } from '@vaidyavani/shared';
import { AppLayout } from '../components/AppLayout';
import { Card, CardTitle } from '../components/Card';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { Badge } from '../components/Badge';
import { Modal } from '../components/Modal';
import { FlagBanner } from '../components/FlagBanner';
import { EmptyState } from '../components/EmptyState';
import { Skeleton } from '../components/Skeleton';
import { toast } from '../components/Toast';
import { useAuthStore } from '../lib/auth-store';
import {
  listPatients, getPatientTimeline, linkPatientAbha, getVisitFhir,
  generateCareCardLink, sendCareCard, exportPatientData, deletePatientData,
} from '../lib/api-actions';
import {
  Search, FileText, Download, ExternalLink, Send, ShieldCheck,
  Trash2, Link2, Code2, Copy,
} from 'lucide-react';
import { BookFlip } from '../motion';

export function PatientsPage() {
  const { id: routePatientId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const isAdmin = user?.role === 'admin';

  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(routePatientId || null);
  const [abhaInput, setAbhaInput] = useState('');
  const [fhirBundle, setFhirBundle] = useState<any>(null);
  const [fhirVisitId, setFhirVisitId] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  useEffect(() => {
    if (routePatientId) setSelectedId(routePatientId);
  }, [routePatientId]);

  const patientsQ = useQuery({
    queryKey: ['patients', search, page],
    queryFn: () => listPatients(search || undefined, page) as Promise<{ data: any[]; pagination: any }>,
  });

  const timelineQ = useQuery({
    queryKey: ['patient-timeline', selectedId],
    queryFn: () => getPatientTimeline(selectedId!) as Promise<{ patient: any; timeline: any[] }>,
    enabled: !!selectedId,
  });

  const abhaMutation = useMutation({
    mutationFn: () => linkPatientAbha(selectedId!, abhaInput),
    onSuccess: (res: any) => {
      toast.success(`ABHA linked (${res.abha?.badge}): ${res.abha?.abhaId}`);
      setAbhaInput('');
      queryClient.invalidateQueries({ queryKey: ['patient-timeline', selectedId] });
      queryClient.invalidateQueries({ queryKey: ['patients'] });
    },
    onError: (err: any) => toast.error(err.message || 'Failed to link ABHA.'),
  });

  const deleteMutation = useMutation({
    mutationFn: () => deletePatientData(selectedId!),
    onSuccess: () => {
      toast.success('Patient PII anonymized per DPDP workflow.');
      setConfirmDeleteOpen(false);
      queryClient.invalidateQueries({ queryKey: ['patient-timeline', selectedId] });
      queryClient.invalidateQueries({ queryKey: ['patients'] });
    },
    onError: (err: any) => toast.error(err.message || 'Erasure failed.'),
  });

  async function handleViewFhir(visitId: string) {
    try {
      const bundle = await getVisitFhir(visitId);
      setFhirBundle(bundle);
      setFhirVisitId(visitId);
    } catch (err: any) {
      toast.error(err.message || 'Failed to build FHIR R4 bundle.');
    }
  }

  function handleDownloadFhir() {
    if (!fhirBundle || !fhirVisitId) return;
    const blob = new Blob([JSON.stringify(fhirBundle, null, 2)], { type: 'application/fhir+json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vaidyavani-fhir-${fhirVisitId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleExportDpdp() {
    if (!selectedId) return;
    try {
      const data = await exportPatientData(selectedId);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `dpdp-patient-export-${selectedId}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Patient data exported & logged in audit trail.');
    } catch (err: any) {
      toast.error(err.message || 'Export failed.');
    }
  }

  async function handleOpenCareCard(visitId: string) {
    try {
      const res = await generateCareCardLink(visitId);
      window.open(res.url, '_blank', 'noopener,noreferrer');
    } catch (err: any) {
      toast.error(err.message || 'Could not generate Care Card link.');
    }
  }

  async function handleSendCareCard(visitId: string) {
    try {
      const res = await sendCareCard(visitId, { channel: 'whatsapp' });
      toast.success(`Care card sent via ${res.delivery.channel.toUpperCase()} (${res.delivery.badge}) to ${res.delivery.to}`);
    } catch (err: any) {
      toast.error(err.message || 'Dispatch failed.');
    }
  }

  function handleLinkAbhaSubmit(e: FormEvent) {
    e.preventDefault();
    if (!abhaInput.trim()) return;
    abhaMutation.mutate();
  }

  const patients = patientsQ.data?.data || [];
  const pagination = patientsQ.data?.pagination;
  const record = timelineQ.data;

  return (
    <AppLayout title="Patient records" subtitle="Visit timelines, ABHA linking, Care Cards, and FHIR R4 export">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Patient list */}
        <div className="lg:col-span-4 space-y-4">
          <Card padding="md">
            <div className="flex items-center gap-2 mb-3">
              <div className="flex-1">
                <Input
                  aria-label="Search patients"
                  placeholder="Search name, token, phone…"
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                  icon={<Search size={16} />}
                />
              </div>
            </div>

            {patientsQ.isLoading ? (
              <div className="space-y-2"><Skeleton className="h-14" /><Skeleton className="h-14" /></div>
            ) : patients.length === 0 ? (
              <p className="text-sm text-ink/75 dark:text-dark-ink/75 py-4 text-center">No matching patients found.</p>
            ) : (
              <div className="space-y-1.5">
                {patients.map((p: any) => (
                  <button
                    key={p._id}
                    onClick={() => { setSelectedId(p._id); navigate(`/patients/${p._id}`, { replace: true }); }}
                    className={`w-full text-left p-3 rounded-xl transition-colors ${
                      selectedId === p._id ? 'bg-primary/10 border border-primary/30' : 'hover:bg-ink/5 dark:hover:bg-dark-ink/5'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p title={p.name} className="text-sm font-semibold line-clamp-2 break-words">{p.name}</p>
                      <Badge variant="default" className="shrink-0">{p.token}</Badge>
                    </div>
                    <p className="text-xs text-ink/75 dark:text-dark-ink/75 mt-0.5">
                      {formatPatientAge(p.age, p.ageMonths)} {p.sex}{p.abhaId ? ` · ABHA: ${p.abhaId}` : ''}
                    </p>
                  </button>
                ))}
              </div>
            )}

            {pagination && pagination.totalPages > 1 && (
              <div className="flex items-center justify-between mt-4 pt-3 border-t border-border dark:border-dark-border text-xs">
                <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Prev</Button>
                <span>Page {page} / {pagination.totalPages}</span>
                <Button size="sm" variant="ghost" disabled={page >= pagination.totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
              </div>
            )}
          </Card>
        </div>

        {/* Selected Patient Record */}
        <div className="lg:col-span-8 space-y-4">
          {!selectedId ? (
            <Card padding="lg">
              <EmptyState
                title="Select a patient"
                description="Choose a patient from the list to view consent, timeline, ABHA status, Care Card links, and FHIR R4 exports."
                icon={<FileText size={48} strokeWidth={1.5} />}
              />
            </Card>
          ) : timelineQ.isLoading ? (
            <Card padding="lg" className="space-y-4"><Skeleton className="h-24" /><Skeleton className="h-48" /></Card>
          ) : !record ? (
            <Card padding="lg"><EmptyState title="Record unavailable" description="Could not load this patient." /></Card>
          ) : (
            <>
              {/* Profile + Consent + ABHA */}
              <Card padding="lg">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <CardTitle>{record.patient.name}</CardTitle>
                      <Badge variant="primary">{record.patient.token}</Badge>
                      {record.patient.consent && (
                        <Badge variant="success">
                          <ShieldCheck size={12} className="inline mr-1" />
                          Consent v{record.patient.consent.version} ({record.patient.consent.method})
                        </Badge>
                      )}
                    </div>
                    <p className="text-sm text-ink/75 dark:text-dark-ink/75 mt-1">
                      {formatPatientAge(record.patient.age, record.patient.ageMonths)} · {record.patient.sex} · Lang: {record.patient.preferredLanguage?.toUpperCase()}
                      {record.patient.phone ? ` · ${record.patient.phone}` : ''}
                    </p>
                    {(record.patient.readingHelp && record.patient.readingHelp !== 'no') || record.patient.caregiver?.name ? (
                      <div className="flex flex-wrap gap-2 mt-2">
                        {record.patient.readingHelp && record.patient.readingHelp !== 'no' && (
                          <Badge variant="info">Needs reading help</Badge>
                        )}
                        {record.patient.caregiver?.name && (
                          <Badge variant="default">
                            Caregiver: {record.patient.caregiver.name}
                            {record.patient.caregiver.relationship ? ` (${record.patient.caregiver.relationship})` : ''}
                          </Badge>
                        )}
                      </div>
                    ) : null}
                  </div>

                  {isAdmin && (
                    <div className="flex gap-2">
                      <Button size="sm" variant="secondary" icon={<Download size={14} />} onClick={handleExportDpdp}>
                        Export DPDP JSON
                      </Button>
                      <Button size="sm" variant="danger" icon={<Trash2 size={14} />} onClick={() => setConfirmDeleteOpen(true)}>
                        Erase PII
                      </Button>
                    </div>
                  )}
                </div>

                {record.patient.allergies?.length > 0 && (
                  <FlagBanner variant="danger" title="Allergies" className="mt-4">
                    {record.patient.allergies.join(', ')}
                  </FlagBanner>
                )}

                {/* Simulated ABHA Linking */}
                <div className="mt-5 pt-4 border-t border-border dark:border-dark-border">
                  <div className="flex items-center gap-2 mb-2">
                    <Link2 size={15} className="text-primary dark:text-dark-primary" />
                    <span className="text-sm font-medium">ABHA Health ID</span>
                    <Badge variant="info">Simulated adapter</Badge>
                  </div>
                  {record.patient.abhaId ? (
                    <p className="text-sm">
                      Linked ABHA: <span className="font-mono font-semibold text-primary dark:text-dark-primary">{record.patient.abhaId}</span>
                    </p>
                  ) : (
                    <form onSubmit={handleLinkAbhaSubmit} className="flex flex-col sm:flex-row gap-2">
                      <div className="flex-1">
                        <Input
                          aria-label="ABHA Health ID or address"
                          placeholder="14-digit ABHA (e.g. 91-1234-5678-9012) or name@sbx"
                          value={abhaInput}
                          onChange={(e) => setAbhaInput(e.target.value)}
                        />
                      </div>
                      <Button type="submit" variant="secondary" loading={abhaMutation.isPending}>
                        Link ABHA (Simulated)
                      </Button>
                    </form>
                  )}
                </div>
              </Card>

              {/* Visit Timeline ("Flip through past visits" via BookFlip) */}
              <div className="space-y-3">
                <h3 className="font-display font-bold text-lg">Visit Timeline ({record.timeline.length})</h3>
                {record.timeline.length === 0 ? (
                  <Card padding="md"><p className="text-sm text-ink/75 dark:text-dark-ink/75">No OPD visits recorded yet.</p></Card>
                ) : (
                  <BookFlip
                    label="Patient visit history"
                    defaultMode="vertical"
                    pages={record.timeline.map((item: any, idx: number) => ({
                      id: item.visit._id,
                      title: `Visit ${idx + 1} · ${item.visit.state}`,
                      subtitle: new Date(item.visit.createdAt).toLocaleString(),
                      badge: item.visit.priorityLevel || item.visit.priority,
                      content: (
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Badge variant={item.visit.state === 'COMPLETED' ? 'success' : item.visit.state === 'ABANDONED' ? 'danger' : 'primary'}>
                                {item.visit.state}
                              </Badge>
                              <Badge variant={item.visit.priority === 'CRITICAL' ? 'critical' : item.visit.priority === 'URGENT' ? 'urgent' : 'routine'} dot>
                                {item.visit.priority}
                              </Badge>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <Button size="sm" variant="secondary" icon={<Code2 size={14} />} onClick={() => handleViewFhir(item.visit._id)}>
                                FHIR R4 Bundle
                              </Button>
                              <Button size="sm" variant="secondary" icon={<ExternalLink size={14} />} onClick={() => handleOpenCareCard(item.visit._id)}>
                                Care Card
                              </Button>
                              <Button size="sm" variant="ghost" icon={<Send size={14} />} onClick={() => handleSendCareCard(item.visit._id)}>
                                Send (Simulated)
                              </Button>
                            </div>
                          </div>

                          {item.consultation && (
                            <div className="text-sm space-y-1 bg-ink/5 dark:bg-dark-ink/5 p-3 rounded-xl">
                              <p><span className="font-medium">Complaint:</span> {item.consultation.complaint}</p>
                              {item.consultation.diagnosis && <p><span className="font-medium">Diagnosis:</span> {item.consultation.diagnosis}</p>}
                              {item.consultation.medications?.length > 0 && (
                                <p>
                                  <span className="font-medium">Medicines:</span>{' '}
                                  {item.consultation.medications.map((m: any) => `${m.name} (${m.doseMg}mg ${m.frequency} × ${m.days}d)`).join(', ')}
                                </p>
                              )}
                            </div>
                          )}

                          {item.vitals && (
                            <p className="text-xs text-ink/75 dark:text-dark-ink/75">
                              Vitals: {item.vitals.systolic ? `BP ${item.vitals.systolic}/${item.vitals.diastolic} mmHg · ` : ''}
                              {item.vitals.pulse ? `Pulse ${item.vitals.pulse} bpm · ` : ''}
                              {item.vitals.temperatureF ? `Temp ${item.vitals.temperatureF}°F · ` : ''}
                              {item.vitals.spo2 ? `SpO2 ${item.vitals.spo2}%` : ''}
                            </p>
                          )}

                          {item.labResults?.length > 0 && (
                            <p className="text-xs text-ink/75 dark:text-dark-ink/75">
                              Labs: {item.labResults.map((l: any) => `${l.test}: ${l.value} ${l.unit} (${l.flag})`).join(' · ')}
                            </p>
                          )}
                        </div>
                      ),
                    }))}
                  />
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* FHIR R4 Bundle Modal */}
      <Modal
        open={!!fhirBundle}
        onClose={() => { setFhirBundle(null); setFhirVisitId(null); }}
        title="FHIR R4 Bundle Export"
        size="lg"
      >
        {fhirBundle && (
          <div className="space-y-4">
            <FlagBanner variant="warning" title="ABDM Validation Notice">
              {fhirBundle.meta?.profileNote || 'Not validated against ABDM NRCES FHIR profiles.'}
            </FlagBanner>

            <div className="flex flex-wrap gap-2">
              {Object.entries(
                fhirBundle.entry.reduce((acc: Record<string, number>, e: any) => {
                  const rt = e.resource?.resourceType || 'Unknown';
                  acc[rt] = (acc[rt] || 0) + 1;
                  return acc;
                }, {}),
              ).map(([rt, count]) => (
                <Badge key={rt} variant="primary">{rt}: {String(count)}</Badge>
              ))}
            </div>

            <pre className="p-4 rounded-xl bg-ink/5 dark:bg-dark-bg border border-border dark:border-dark-border text-xs overflow-auto max-h-96 font-mono">
              {JSON.stringify(fhirBundle, null, 2)}
            </pre>

            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                icon={<Copy size={14} />}
                onClick={async () => {
                  await navigator.clipboard.writeText(JSON.stringify(fhirBundle, null, 2));
                  toast.success('FHIR JSON copied.');
                }}
              >
                Copy JSON
              </Button>
              <Button icon={<Download size={14} />} onClick={handleDownloadFhir}>
                Download .json
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Admin DPDP Delete Confirmation Modal */}
      <Modal
        open={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        title="Erase patient personal data?"
      >
        <div className="space-y-4">
          <p className="text-sm text-ink/70 dark:text-dark-ink/70">
            This anonymizes the patient&apos;s name, phone, ABHA ID, and allergies for DPDP compliance while preserving audit logs. This action is logged and cannot be reversed.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmDeleteOpen(false)}>Cancel</Button>
            <Button variant="danger" loading={deleteMutation.isPending} onClick={() => deleteMutation.mutate()}>
              Confirm erasure
            </Button>
          </div>
        </div>
      </Modal>
    </AppLayout>
  );
}

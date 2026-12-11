import { useState, useEffect, type FormEvent } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { DEFAULT_HOSPITAL_TIMEZONE, LANGUAGES, LANGUAGE_LABELS, type Language } from '@vaidyavani/shared';
import { AppLayout } from '../components/AppLayout';
import { Card, CardTitle } from '../components/Card';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { Badge } from '../components/Badge';
import { FlagBanner } from '../components/FlagBanner';
import { DataTable, type ColumnDef } from '../components/DataTable';
import { toast } from '../components/Toast';
import {
  getHospitalSettings, updateHospitalSettings, listDrugs, updateDrugStock,
  createAdminDrug, reviewAdminDrug, runFollowUpReminders, getSystemMetrics,
} from '../lib/api-actions';
import { Save, Plus, ShieldCheck, Ban, Plug, Tv, BellRing, ExternalLink, Lock } from 'lucide-react';

export function AdminSettingsPage() {
  const queryClient = useQueryClient();

  const settingsQ = useQuery({
    queryKey: ['admin-settings'],
    queryFn: () => getHospitalSettings() as Promise<any>,
  });
  const drugsQ = useQuery({
    queryKey: ['drugs'],
    queryFn: () => listDrugs() as Promise<any[]>,
  });
  const metricsQ = useQuery({
    queryKey: ['admin-metrics'],
    queryFn: () => getSystemMetrics() as Promise<any>,
  });

  const [hospForm, setHospForm] = useState({
    name: '', address: '', phone: '',
    consultationFee: '300', triageFee: '50', defaultLabFee: '150', followUpFreeDays: '7', taxRatePercent: '0',
    displayToken: 'VV-DEMO-DISPLAY',
    timezone: DEFAULT_HOSPITAL_TIMEZONE,
    languagesEnabled: ['en', 'hi', 'te'] as Language[], currency: 'INR',
    features: {
      turnTracker: true,
      kitWorkflow: true,
      ivrReminders: true,
      lobby3d: true,
    },
  });

  const [newDrug, setNewDrug] = useState({
    code: '', name: '', drugClass: '', stock: '100', reorderLevel: '20', unitPrice: '10',
  });

  useEffect(() => {
    if (settingsQ.data) {
      const h = settingsQ.data;
      const tariff = h.settings?.tariff || {};
      const features = h.settings?.features || {};
      setHospForm({
        name: h.name || '',
        address: h.address || '',
        phone: h.phone || '',
        consultationFee: String(tariff.consultationFee ?? h.settings?.consultationFee ?? 300),
        triageFee: String(tariff.triageFee ?? 50),
        defaultLabFee: String(tariff.defaultLabFee ?? 150),
        followUpFreeDays: String(tariff.followUpFreeDays ?? 7),
        taxRatePercent: String(tariff.taxRatePercent ?? 0),
        displayToken: h.settings?.displayToken || 'VV-DEMO-DISPLAY',
        timezone: h.settings?.timezone || DEFAULT_HOSPITAL_TIMEZONE,
        languagesEnabled: h.settings?.languagesEnabled || ['en'],
        currency: h.settings?.currency || 'INR',
        features: {
          turnTracker: features.turnTracker !== false,
          kitWorkflow: features.kitWorkflow !== false,
          ivrReminders: features.ivrReminders !== false,
          lobby3d: features.lobby3d !== false,
        },
      });
    }
  }, [settingsQ.data]);

  const saveSettingsMut = useMutation({
    mutationFn: () => updateHospitalSettings({
      name: hospForm.name,
      address: hospForm.address,
      phone: hospForm.phone,
      consultationFee: Number(hospForm.consultationFee),
      languagesEnabled: hospForm.languagesEnabled,
      currency: hospForm.currency,
      timezone: hospForm.timezone.trim() || DEFAULT_HOSPITAL_TIMEZONE,
      displayToken: hospForm.displayToken.trim() || undefined,
      tariff: {
        consultationFee: Number(hospForm.consultationFee),
        triageFee: Number(hospForm.triageFee),
        defaultLabFee: Number(hospForm.defaultLabFee),
        followUpFreeDays: Number(hospForm.followUpFreeDays),
        taxRatePercent: Number(hospForm.taxRatePercent),
      },
      features: hospForm.features,
    }),
    onSuccess: () => {
      toast.success('Hospital settings & tariff schedule saved.');
      queryClient.invalidateQueries({ queryKey: ['admin-settings'] });
      queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
    },
    onError: (err: any) => toast.error(err.message || 'Save failed.'),
  });

  const reminderMut = useMutation({
    mutationFn: runFollowUpReminders,
    onSuccess: (res) => {
      toast.success(`Follow-up check complete: ${res.sentCount} reminder(s) dispatched (${res.checkedCount} checked).`);
    },
    onError: (err: any) => toast.error(err.message || 'Follow-up run failed.'),
  });

  const stockMut = useMutation({
    mutationFn: ({ id, stock }: { id: string; stock: number }) => updateDrugStock(id, { stock }),
    onSuccess: () => {
      toast.success('Stock updated.');
      queryClient.invalidateQueries({ queryKey: ['drugs'] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  const addDrugMut = useMutation({
    mutationFn: () => createAdminDrug({
      code: newDrug.code,
      name: newDrug.name,
      class: newDrug.drugClass || undefined,
      stock: Number(newDrug.stock),
      reorderLevel: Number(newDrug.reorderLevel),
      unitPrice: Number(newDrug.unitPrice),
    }),
    onSuccess: () => {
      toast.success(`Drug ${newDrug.name} added to formulary.`);
      setNewDrug({ code: '', name: '', drugClass: '', stock: '100', reorderLevel: '20', unitPrice: '10' });
      queryClient.invalidateQueries({ queryKey: ['drugs'] });
    },
    onError: (err: any) => toast.error(err.message || 'Failed to add drug.'),
  });

  const reviewDrugMut = useMutation({
    mutationFn: ({ id, clinicalStatus }: { id: string; clinicalStatus: 'verified' | 'deprecated' | 'demo_unverified' }) =>
      reviewAdminDrug(id, {
        clinicalStatus,
        formularySource: clinicalStatus === 'verified' ? 'Hospital P&T Committee' : undefined,
      }),
    onSuccess: (_res, vars) => {
      toast.success(`Formulary status updated to ${vars.clinicalStatus}.`);
      queryClient.invalidateQueries({ queryKey: ['drugs'] });
    },
    onError: (err: any) => toast.error(err.message || 'Formulary review failed.'),
  });

  const allDrugs = drugsQ.data || [];
  const verifiedDrugs = allDrugs.filter((d: any) => d.clinicalStatus === 'verified').length;
  const deprecatedDrugs = allDrugs.filter((d: any) => d.clinicalStatus === 'deprecated').length;
  const demoUnverifiedDrugs = allDrugs.length - verifiedDrugs - deprecatedDrugs;
  const verifiedPct = allDrugs.length > 0 ? Math.round((verifiedDrugs / allDrugs.length) * 100) : 0;
  const adapterModes = settingsQ.data?.adapterModes;

  function toggleLang(lang: Language) {
    setHospForm((f) => {
      const exists = f.languagesEnabled.includes(lang);
      if (exists && f.languagesEnabled.length === 1) return f;
      return {
        ...f,
        languagesEnabled: exists
          ? f.languagesEnabled.filter((l) => l !== lang)
          : [...f.languagesEnabled, lang],
      };
    });
  }

  const drugColumns: ColumnDef<any>[] = [
    {
      key: 'name',
      header: 'Medication',
      sortValue: (d) => d.name,
      render: (d) => {
        const firstBatch = Array.isArray(d.batches) && d.batches.length > 0 ? d.batches[0] : null;
        return (
          <div>
            <p className="font-medium">{d.name}</p>
            <p className="text-xs text-ink/75 dark:text-dark-ink/75 font-mono">
              {d.code}{d.class ? ` · ${d.class}` : ''}
              {firstBatch ? ` · ${firstBatch.batchNumber}` : ''}
            </p>
          </div>
        );
      },
    },
    {
      key: 'clinicalStatus',
      header: 'Governance',
      render: (d) => (
        <div className="space-y-1">
          <Badge variant={d.clinicalStatus === 'verified' ? 'success' : d.clinicalStatus === 'deprecated' ? 'danger' : 'warning'}>
            {d.clinicalStatus === 'verified' ? 'Verified' : d.clinicalStatus === 'deprecated' ? 'Deprecated' : 'Demo unverified'}
          </Badge>
          {d.reviewedByName && (
            <p className="text-[11px] text-ink/75 dark:text-dark-ink/75">By {d.reviewedByName}</p>
          )}
        </div>
      ),
    },
    {
      key: 'unitPrice',
      header: 'Price (₹)',
      sortValue: (d) => d.unitPrice,
      render: (d) => <span className="tabular-nums">₹{d.unitPrice}</span>,
    },
    {
      key: 'stock',
      header: 'Stock',
      sortValue: (d) => d.stock,
      render: (d) => (
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={0}
            aria-label={`Stock for ${d.name}`}
            defaultValue={d.stock}
            onBlur={(e) => {
              const val = Number(e.target.value);
              if (val !== d.stock && val >= 0) stockMut.mutate({ id: d._id, stock: val });
            }}
            className="w-20 px-2 py-1 rounded-lg border border-border dark:border-dark-border bg-cream dark:bg-dark-bg text-sm text-center min-h-[36px]"
          />
          {d.stock <= d.reorderLevel && <Badge variant={d.stock === 0 ? 'danger' : 'warning'}>Low</Badge>}
        </div>
      ),
    },
    {
      key: 'reorderLevel',
      header: 'Reorder at',
      render: (d) => <span className="tabular-nums text-xs text-ink/75 dark:text-dark-ink/75">{d.reorderLevel}</span>,
    },
    {
      key: 'actions',
      header: 'Review',
      render: (d) => (
        <div className="flex items-center gap-1.5">
          {d.clinicalStatus !== 'verified' && (
            <Button
              size="sm"
              variant="secondary"
              icon={<ShieldCheck size={13} />}
              onClick={() => reviewDrugMut.mutate({ id: d._id, clinicalStatus: 'verified' })}
            >
              Verify
            </Button>
          )}
          {d.clinicalStatus !== 'deprecated' && (
            <Button
              size="sm"
              variant="ghost"
              icon={<Ban size={13} />}
              onClick={() => reviewDrugMut.mutate({ id: d._id, clinicalStatus: 'deprecated' })}
            >
              Deprecate
            </Button>
          )}
        </div>
      ),
    },
  ];

  const displayUrl = `/display?token=${encodeURIComponent(hospForm.displayToken || 'VV-DEMO-DISPLAY')}`;

  return (
    <AppLayout title="Hospital settings" subtitle="Configure tariffs, waiting TV, follow-up reminders, and formulary">
      <div className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card padding="lg" className="lg:col-span-6">
            <CardTitle>Facility &amp; Tariff Schedule</CardTitle>
            <form onSubmit={(e: FormEvent) => { e.preventDefault(); saveSettingsMut.mutate(); }} className="mt-4 space-y-4">
              <Input label="Hospital name" required value={hospForm.name} onChange={(e) => setHospForm({ ...hospForm, name: e.target.value })} />
              <Input label="Address" value={hospForm.address} onChange={(e) => setHospForm({ ...hospForm, address: e.target.value })} />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Input label="Phone" value={hospForm.phone} onChange={(e) => setHospForm({ ...hospForm, phone: e.target.value })} />
                <Input label="Display TV token" value={hospForm.displayToken} onChange={(e) => setHospForm({ ...hospForm, displayToken: e.target.value })} />
                <Input label="Clinic timezone (IANA)" value={hospForm.timezone} onChange={(e) => setHospForm({ ...hospForm, timezone: e.target.value })} placeholder="Asia/Kolkata" />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
                <Input label="Consult fee (₹)" type="number" min={0} value={hospForm.consultationFee} onChange={(e) => setHospForm({ ...hospForm, consultationFee: e.target.value })} />
                <Input label="Triage fee (₹)" type="number" min={0} value={hospForm.triageFee} onChange={(e) => setHospForm({ ...hospForm, triageFee: e.target.value })} />
                <Input label="Lab fee (₹)" type="number" min={0} value={hospForm.defaultLabFee} onChange={(e) => setHospForm({ ...hospForm, defaultLabFee: e.target.value })} />
                <Input label="Free follow-up (d)" type="number" min={0} value={hospForm.followUpFreeDays} onChange={(e) => setHospForm({ ...hospForm, followUpFreeDays: e.target.value })} />
                <Input label="Tax (%)" type="number" min={0} max={28} step="0.5" value={hospForm.taxRatePercent} onChange={(e) => setHospForm({ ...hospForm, taxRatePercent: e.target.value })} />
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-medium">Enabled languages</label>
                <div className="flex flex-wrap gap-2">
                  {LANGUAGES.map((l) => {
                    const active = hospForm.languagesEnabled.includes(l);
                    return (
                      <button
                        key={l}
                        type="button"
                        onClick={() => toggleLang(l)}
                        aria-pressed={active}
                        className={`px-3 py-2 rounded-xl border text-xs font-medium min-h-[40px] ${
                          active
                            ? 'border-primary bg-primary/10 text-primary dark:text-dark-primary'
                            : 'border-border dark:border-dark-border text-ink/75 dark:text-dark-ink/75'
                        }`}
                      >
                        {LANGUAGE_LABELS[l]}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-sm font-medium">Hospital modules &amp; feature flags</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {(
                    [
                      { key: 'turnTracker', label: 'Turn Tracker (/t/<code>)' },
                      { key: 'kitWorkflow', label: 'Dawa Saathi Kit A/B/C & Labels' },
                      { key: 'ivrReminders', label: 'IVR Recovery & Voice Reminders' },
                      { key: 'lobby3d', label: '3D Reception Lobby View' },
                    ] as const
                  ).map((item) => {
                    const enabled = hospForm.features[item.key];
                    return (
                      <label
                        key={item.key}
                        className="flex items-center gap-2 px-3 py-2 rounded-xl border border-border dark:border-dark-border bg-cream/50 dark:bg-dark-bg/50 cursor-pointer min-h-[40px]"
                      >
                        <input
                          type="checkbox"
                          checked={enabled}
                          onChange={(e) =>
                            setHospForm((f) => ({
                              ...f,
                              features: { ...f.features, [item.key]: e.target.checked },
                            }))
                          }
                          className="h-4 w-4 rounded accent-primary"
                        />
                        <span className="font-medium text-ink dark:text-dark-ink">{item.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <Button type="submit" loading={saveSettingsMut.isPending} icon={<Save size={15} />}>
                Save settings &amp; tariffs
              </Button>
            </form>
          </Card>

          <div className="lg:col-span-6 space-y-6">
            <Card padding="lg">
              <CardTitle>Lobby TV &amp; Automated Follow-Ups</CardTitle>
              <div className="mt-4 space-y-4">
                <div className="p-3.5 rounded-xl bg-ink/5 dark:bg-dark-ink/5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold flex items-center gap-1.5">
                      <Tv size={15} className="text-primary dark:text-dark-primary" />
                      Waiting Room TV Display
                    </p>
                    <p className="text-xs text-ink/75 dark:text-dark-ink/75 mt-0.5 font-mono">
                      Token: {hospForm.displayToken}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    icon={<ExternalLink size={14} />}
                    onClick={() => window.open(displayUrl, '_blank', 'noopener,noreferrer')}
                  >
                    Open TV Display
                  </Button>
                </div>

                <div className="p-3.5 rounded-xl bg-ink/5 dark:bg-dark-ink/5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold flex items-center gap-1.5">
                      <BellRing size={15} className="text-primary dark:text-dark-primary" />
                      Care Card Follow-Up Reminders
                    </p>
                    <p className="text-xs text-ink/75 dark:text-dark-ink/75 mt-0.5">
                      Dispatches Care Card reminders for visits due within 24 hours.
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    loading={reminderMut.isPending}
                    onClick={() => reminderMut.mutate()}
                  >
                    Run Reminders Now
                  </Button>
                </div>
              </div>
            </Card>

            <Card padding="lg">
              <CardTitle>Add formulary medication</CardTitle>
              <p className="text-xs text-ink/75 dark:text-dark-ink/75 mt-1">New entries default to demo unverified until reviewed by clinical governance.</p>
              <form onSubmit={(e: FormEvent) => { e.preventDefault(); addDrugMut.mutate(); }} className="mt-4 grid grid-cols-2 gap-3">
                <Input label="Drug code" required value={newDrug.code} onChange={(e) => setNewDrug({ ...newDrug, code: e.target.value })} placeholder="AZITH500" />
                <Input label="Name" required value={newDrug.name} onChange={(e) => setNewDrug({ ...newDrug, name: e.target.value })} placeholder="Azithromycin 500mg" />
                <Input label="Class" value={newDrug.drugClass} onChange={(e) => setNewDrug({ ...newDrug, drugClass: e.target.value })} placeholder="Macrolide" />
                <Input label="Unit price (₹)" type="number" min={0} value={newDrug.unitPrice} onChange={(e) => setNewDrug({ ...newDrug, unitPrice: e.target.value })} />
                <Input label="Initial stock" type="number" min={0} value={newDrug.stock} onChange={(e) => setNewDrug({ ...newDrug, stock: e.target.value })} />
                <Input label="Reorder level" type="number" min={0} value={newDrug.reorderLevel} onChange={(e) => setNewDrug({ ...newDrug, reorderLevel: e.target.value })} />
                <div className="col-span-2 pt-1">
                  <Button type="submit" variant="secondary" loading={addDrugMut.isPending} icon={<Plus size={15} />}>
                    Add medication
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        </div>

        {adapterModes && (
          <Card padding="md">
            <div className="flex items-center gap-2 mb-3">
              <Plug size={16} className="text-primary dark:text-dark-primary" />
              <CardTitle>External integration adapters</CardTitle>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              {(['messaging', 'abha', 'payment'] as const).map((k) => {
                const m = adapterModes[k];
                return (
                  <div key={k} className="p-3 rounded-xl bg-ink/5 dark:bg-dark-ink/5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold uppercase">{k}</p>
                      <p className="text-ink/75 dark:text-dark-ink/75">Provider: {m?.provider}</p>
                    </div>
                    <Badge variant={m?.simulated ? 'info' : 'success'}>{m?.badge}</Badge>
                  </div>
                );
              })}
            </div>
          </Card>
        )}

        {metricsQ.data && (
          <Card padding="md">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Lock size={16} className="text-primary dark:text-dark-primary" />
                <CardTitle>Hardening, Scale &amp; Encryption Status</CardTitle>
              </div>
              <Badge variant={metricsQ.data.clinicEdgeMode ? 'warning' : 'success'}>
                {metricsQ.data.clinicEdgeMode ? 'Clinic-Edge LAN Mode' : 'Connected Mode'}
              </Badge>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-ink/5 dark:bg-dark-ink/5">
                <p className="text-ink/80 dark:text-dark-ink/80">PII Encryption</p>
                <p className="font-semibold mt-0.5">{metricsQ.data.encryption?.algorithm || 'AES-256-GCM'}</p>
              </div>
              <div className="p-3 rounded-xl bg-ink/5 dark:bg-dark-ink/5">
                <p className="text-ink/80 dark:text-dark-ink/80">Transactions</p>
                <p className="font-semibold mt-0.5 font-mono">{metricsQ.data.database?.transactionMode}</p>
              </div>
              <div className="p-3 rounded-xl bg-ink/5 dark:bg-dark-ink/5">
                <p className="text-ink/80 dark:text-dark-ink/80">Socket Adapter</p>
                <p className="font-semibold mt-0.5 font-mono">{metricsQ.data.socket?.adapterMode} ({metricsQ.data.socket?.redisStatus})</p>
              </div>
              <div className="p-3 rounded-xl bg-ink/5 dark:bg-dark-ink/5">
                <p className="text-ink/80 dark:text-dark-ink/80">Security Alerts (24h)</p>
                <p className="font-semibold mt-0.5">{metricsQ.data.security?.alerts?.length ?? 0} active</p>
              </div>
            </div>
          </Card>
        )}

        <div className="grid grid-cols-3 gap-3">
          <div className="p-3 rounded-xl bg-success-light/60 dark:bg-success/15 text-center">
            <p className="font-display text-lg font-bold text-success-dark dark:text-emerald-300">{verifiedDrugs} ({verifiedPct}%)</p>
            <p className="text-xs text-ink/75 dark:text-dark-ink/75">Clinically verified</p>
          </div>
          <div className="p-3 rounded-xl bg-warning-light/60 dark:bg-amber/15 text-center">
            <p className="font-display text-lg font-bold text-warning-dark dark:text-amber-300">{demoUnverifiedDrugs}</p>
            <p className="text-xs text-ink/75 dark:text-dark-ink/75">Unverified demo</p>
          </div>
          <div className="p-3 rounded-xl bg-danger-light/60 dark:bg-danger/15 text-center">
            <p className="font-display text-lg font-bold text-danger-dark dark:text-red-300">{deprecatedDrugs}</p>
            <p className="text-xs text-ink/75 dark:text-dark-ink/75">Deprecated</p>
          </div>
        </div>

        <FlagBanner variant="info" title="Demo formulary notice">
          Seeded medication dosages, FEFO batches, interactions, and prices are synthetic demo data. Deprecated drugs block prescribing.
        </FlagBanner>

        <DataTable
          data={drugsQ.data || []}
          columns={drugColumns}
          rowKey={(d) => d._id}
          searchPlaceholder="Filter drugs by name, code, or class…"
          searchFilter={(d, q) =>
            d.name.toLowerCase().includes(q) ||
            d.code.toLowerCase().includes(q) ||
            (d.class || '').toLowerCase().includes(q)
          }
          pageSize={10}
        />
      </div>
    </AppLayout>
  );
}

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ROLES, LANGUAGES, DEFAULT_HOSPITAL_TIMEZONE, type Role, type Language } from '@vaidyavani/shared';
import { AppLayout } from '../components/AppLayout';
import { Card, CardTitle } from '../components/Card';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { Badge } from '../components/Badge';
import { FlagBanner } from '../components/FlagBanner';
import { Skeleton } from '../components/Skeleton';
import { toast } from '../components/Toast';
import {
  completeClinicOnboarding,
  createAdminUser,
  getHospitalSettings,
  importFormularyCsv,
  listAdminUsers,
  updateHospitalSettings,
} from '../lib/api-actions';
import {
  Building2,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Globe2,
  Plus,
  Receipt,
  Rocket,
  Stethoscope,
  Trash2,
  Tv,
} from 'lucide-react';

const SAMPLE_FORMULARY_CSV = [
  'code,name,class,dosageForm,strengthLabel,unit,stockUnit,packSize,unitPrice,stock,reorderLevel,maxSingleDoseMg,maxDailyDoseMg,allergyClasses',
  'PARA500,Paracetamol 500mg,Analgesic,tablet,500mg,tablet,tablet,1,2,300,40,1000,4000,',
  'AMOX500,Amoxicillin 500mg,Penicillin,capsule,500mg,capsule,capsule,1,8,200,30,1000,3000,penicillin',
  'PARA_SYR,Paracetamol Syrup 125mg/5ml,Analgesic,syrup,125mg/5ml,ml,bottle,60,35,30,6,500,2000,',
].join('\n');

const LANGUAGE_LABELS: Record<Language, string> = {
  en: 'English',
  hi: 'हिन्दी (Hindi)',
  te: 'తెలుగు (Telugu)',
};

const STEPS = [
  { id: 1, title: 'Hospital & Branches', icon: Building2 },
  { id: 2, title: 'Languages & Modules', icon: Globe2 },
  { id: 3, title: 'Doctors & Cabins', icon: Stethoscope },
  { id: 4, title: 'Tariffs & Billing', icon: Receipt },
  { id: 5, title: 'Formulary CSV', icon: FileSpreadsheet },
  { id: 6, title: 'Lobby TV & Go-Live', icon: Tv },
] as const;

export function OnboardingPage() {
  const queryClient = useQueryClient();
  const [step, setStep] = useState<number>(1);
  const [startedAt] = useState<number>(() => Date.now());
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowTick(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);

  const settingsQ = useQuery({
    queryKey: ['admin-settings'],
    queryFn: () => getHospitalSettings() as Promise<any>,
  });

  const usersQ = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => listAdminUsers() as Promise<any[]>,
  });

  const healthQ = useQuery({
    queryKey: ['onboarding-health-probe'],
    queryFn: async () => {
      const res = await fetch('/api/v1/health');
      return res.json();
    },
  });

  const [profileForm, setProfileForm] = useState({
    name: '',
    address: '',
    phone: '',
    timezone: DEFAULT_HOSPITAL_TIMEZONE,
    currency: 'INR',
    languagesEnabled: ['en', 'hi', 'te'] as Language[],
    features: {
      turnTracker: true,
      kitWorkflow: true,
      ivrReminders: true,
      lobby3d: true,
    },
    tariff: {
      consultationFee: 300,
      triageFee: 50,
      defaultLabFee: 150,
      followUpFreeDays: 7,
      taxRatePercent: 0,
    },
    branches: [
      { code: 'MAIN', name: 'Main OPD Campus', address: '', active: true },
    ] as Array<{ code: string; name: string; address?: string; active: boolean }>,
  });

  const [newBranch, setNewBranch] = useState({ code: '', name: '', address: '' });
  const [staffForm, setStaffForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'doctor' as Role,
    roomNumber: '',
    department: '',
    branchCode: 'MAIN',
  });
  const [csvText, setCsvText] = useState(SAMPLE_FORMULARY_CSV);
  const [csvSourceLabel, setCsvSourceLabel] = useState('Hospital Formulary Import');
  const [importResult, setImportResult] = useState<any>(null);

  useEffect(() => {
    if (settingsQ.data) {
      const s = settingsQ.data;
      setProfileForm({
        name: s.name || '',
        address: s.address || '',
        phone: s.phone || '',
        timezone: s.settings?.timezone || DEFAULT_HOSPITAL_TIMEZONE,
        currency: s.settings?.currency || 'INR',
        languagesEnabled: s.settings?.languagesEnabled?.length ? s.settings.languagesEnabled : ['en'],
        features: {
          turnTracker: s.settings?.features?.turnTracker ?? true,
          kitWorkflow: s.settings?.features?.kitWorkflow ?? true,
          ivrReminders: s.settings?.features?.ivrReminders ?? true,
          lobby3d: s.settings?.features?.lobby3d ?? true,
        },
        tariff: {
          consultationFee: s.settings?.tariff?.consultationFee ?? s.settings?.consultationFee ?? 300,
          triageFee: s.settings?.tariff?.triageFee ?? 50,
          defaultLabFee: s.settings?.tariff?.defaultLabFee ?? 150,
          followUpFreeDays: s.settings?.tariff?.followUpFreeDays ?? 7,
          taxRatePercent: s.settings?.tariff?.taxRatePercent ?? 0,
        },
        branches: s.settings?.branches?.length
          ? s.settings.branches
          : [{ code: 'MAIN', name: 'Main OPD Campus', address: s.address || '', active: true }],
      });
    }
  }, [settingsQ.data]);

  const saveSettingsMut = useMutation({
    mutationFn: (payload: Record<string, unknown>) => updateHospitalSettings(payload),
    onSuccess: () => {
      toast.success('Hospital configuration saved.');
      queryClient.invalidateQueries({ queryKey: ['admin-settings'] });
      queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
    },
    onError: (err: any) => toast.error(err.message || 'Failed to save configuration.'),
  });

  const addStaffMut = useMutation({
    mutationFn: () => createAdminUser({
      ...staffForm,
      roomNumber: staffForm.roomNumber.trim() || undefined,
      department: staffForm.department.trim() || undefined,
      branchCode: staffForm.branchCode || 'MAIN',
    }),
    onSuccess: () => {
      toast.success(`Added ${staffForm.name}.`);
      setStaffForm({
        name: '',
        email: '',
        password: '',
        role: 'doctor',
        roomNumber: '',
        department: '',
        branchCode: profileForm.branches[0]?.code || 'MAIN',
      });
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (err: any) => toast.error(err.message || 'Failed to add staff member.'),
  });

  const importCsvMut = useMutation({
    mutationFn: () => importFormularyCsv({ csv: csvText, formularySource: csvSourceLabel }),
    onSuccess: (res) => {
      setImportResult(res);
      toast.success(`Imported ${res.importedCount} formulary item(s) (${res.createdCount} new, ${res.updatedCount} updated).`);
      queryClient.invalidateQueries({ queryKey: ['admin-drugs'] });
    },
    onError: (err: any) => toast.error(err.message || 'CSV import failed.'),
  });

  const completeMut = useMutation({
    mutationFn: () => completeClinicOnboarding(),
    onSuccess: () => {
      toast.success('Clinic onboarding marked complete!');
      queryClient.invalidateQueries({ queryKey: ['admin-settings'] });
    },
    onError: (err: any) => toast.error(err.message || 'Failed to finalize onboarding.'),
  });

  const elapsedMinutes = Math.max(1, Math.round((nowTick - startedAt) / 60_000));
  const displayToken = settingsQ.data?.settings?.displayToken || 'VV-DEMO-DISPLAY';
  const displayUrl = `${window.location.origin}/display?token=${encodeURIComponent(displayToken)}`;
  const completedAt = settingsQ.data?.settings?.onboardingCompletedAt;
  const doctorsCount = useMemo(
    () => (usersQ.data || []).filter((u: any) => u.role === 'doctor' && u.active !== false).length,
    [usersQ.data],
  );

  function addBranchItem() {
    const code = newBranch.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const name = newBranch.name.trim();
    if (!code || !name) {
      toast.error('Enter both branch code (e.g. WEST) and branch name.');
      return;
    }
    if (profileForm.branches.some((b) => b.code === code)) {
      toast.error(`Branch code ${code} already exists.`);
      return;
    }
    setProfileForm((p) => ({
      ...p,
      branches: [...p.branches, { code, name, address: newBranch.address.trim() || undefined, active: true }],
    }));
    setNewBranch({ code: '', name: '', address: '' });
  }

  function downloadSampleCsv() {
    const blob = new Blob([SAMPLE_FORMULARY_CSV], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'vaidyavani-sample-formulary.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleCsvFile(file?: File | null) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCsvText(reader.result);
      }
    };
    reader.readAsText(file);
  }

  function saveStepProfile(e: FormEvent) {
    e.preventDefault();
    saveSettingsMut.mutate({
      name: profileForm.name,
      address: profileForm.address,
      phone: profileForm.phone,
      timezone: profileForm.timezone,
      currency: profileForm.currency,
      branches: profileForm.branches,
    });
  }

  return (
    <AppLayout
      title="Clinic Onboarding Wizard"
      subtitle="Configure hospital profile, branches, doctor cabins, tariffs, formulary CSV, and TV board in under 30 minutes"
    >
      <div className="space-y-6">
        {/* Progress & Target Status Bar */}
        <Card padding="md">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 flex-wrap">
              <Badge variant="primary" className="gap-1.5">
                <Clock size={12} /> Target &lt; 30m · Session: {elapsedMinutes}m
              </Badge>
              {completedAt ? (
                <Badge variant="success" className="gap-1.5">
                  <CheckCircle2 size={12} /> Completed {new Date(completedAt).toLocaleString()}
                </Badge>
              ) : (
                <Badge variant="warning">Setup in progress</Badge>
              )}
              <span className="text-xs text-ink/80 dark:text-dark-ink/80">
                Branches: <strong>{profileForm.branches.length}</strong> · Active Doctors: <strong>{doctorsCount}</strong>
              </span>
            </div>
            <div className="text-xs font-medium text-ink/80 dark:text-dark-ink/80">
              Step {step} of {STEPS.length}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2" role="tablist" aria-label="Onboarding steps">
            {STEPS.map((s) => {
              const Icon = s.icon;
              const active = step === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStep(s.id)}
                  className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs font-medium border text-left transition-colors min-h-[44px] ${
                    active
                      ? 'bg-primary text-white border-primary dark:bg-dark-primary dark:text-dark-bg dark:border-dark-primary'
                      : 'border-border dark:border-dark-border hover:border-primary/40 text-ink/85 dark:text-dark-ink/85'
                  }`}
                >
                  <Icon size={14} className="shrink-0" />
                  <span>{s.id}. {s.title}</span>
                </button>
              );
            })}
          </div>
        </Card>

        {settingsQ.isLoading ? (
          <Skeleton className="h-72" />
        ) : (
          <>
            {/* Step 1: Hospital Profile & Multi-Branch */}
            {step === 1 && (
              <Card padding="lg">
                <CardTitle>Step 1 · Hospital Profile &amp; Branches</CardTitle>
                <form onSubmit={saveStepProfile} className="mt-4 space-y-5">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Input
                      label="Hospital / Clinic Name"
                      value={profileForm.name}
                      onChange={(e) => setProfileForm((p) => ({ ...p, name: e.target.value }))}
                      required
                    />
                    <Input
                      label="Helpline Phone"
                      value={profileForm.phone}
                      onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))}
                    />
                    <Input
                      label="Primary Address"
                      value={profileForm.address}
                      onChange={(e) => setProfileForm((p) => ({ ...p, address: e.target.value }))}
                    />
                    <div className="grid grid-cols-2 gap-3">
                      <Input
                        label="Timezone"
                        value={profileForm.timezone}
                        onChange={(e) => setProfileForm((p) => ({ ...p, timezone: e.target.value }))}
                      />
                      <Input
                        label="Currency"
                        value={profileForm.currency}
                        onChange={(e) => setProfileForm((p) => ({ ...p, currency: e.target.value }))}
                      />
                    </div>
                  </div>

                  <div className="border-t border-border/60 dark:border-dark-border/60 pt-4 space-y-3">
                    <h3 className="text-sm font-semibold">Hospital Branches / OP Campuses</h3>
                    <div className="space-y-2">
                      {profileForm.branches.map((b, idx) => (
                        <div key={b.code} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-ink/5 dark:bg-dark-ink/5 text-xs">
                          <div>
                            <span className="font-mono font-bold text-primary dark:text-dark-primary mr-2">{b.code}</span>
                            <span className="font-semibold">{b.name}</span>
                            {b.address && <span className="text-ink/75 dark:text-dark-ink/75 ml-2">· {b.address}</span>}
                          </div>
                          {profileForm.branches.length > 1 && b.code !== 'MAIN' && (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              icon={<Trash2 size={13} />}
                              onClick={() =>
                                setProfileForm((p) => ({
                                  ...p,
                                  branches: p.branches.filter((_, i) => i !== idx),
                                }))
                              }
                            >
                              Remove
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                      <Input
                        label="Branch code"
                        placeholder="NORTH"
                        value={newBranch.code}
                        onChange={(e) => setNewBranch((n) => ({ ...n, code: e.target.value }))}
                      />
                      <Input
                        label="Branch name"
                        placeholder="North Polyclinic"
                        value={newBranch.name}
                        onChange={(e) => setNewBranch((n) => ({ ...n, name: e.target.value }))}
                      />
                      <Input
                        label="Branch address (optional)"
                        placeholder="Secunderabad"
                        value={newBranch.address}
                        onChange={(e) => setNewBranch((n) => ({ ...n, address: e.target.value }))}
                      />
                      <Button type="button" variant="secondary" icon={<Plus size={14} />} onClick={addBranchItem}>
                        Add branch
                      </Button>
                    </div>
                  </div>

                  <div className="flex flex-wrap justify-between gap-2 pt-2">
                    <Button type="submit" loading={saveSettingsMut.isPending}>
                      Save Profile &amp; Branches
                    </Button>
                    <Button type="button" variant="secondary" onClick={() => setStep(2)}>
                      Next: Languages &amp; Modules →
                    </Button>
                  </div>
                </form>
              </Card>
            )}

            {/* Step 2: Languages & Features */}
            {step === 2 && (
              <Card padding="lg">
                <CardTitle>Step 2 · Enabled Languages &amp; Clinic Modules</CardTitle>
                <div className="mt-4 space-y-5">
                  <div className="space-y-2">
                    <p className="text-sm font-medium">Supported Patient &amp; Voice Languages</p>
                    <div className="flex flex-wrap gap-2">
                      {LANGUAGES.map((l) => {
                        const active = profileForm.languagesEnabled.includes(l);
                        return (
                          <button
                            key={l}
                            type="button"
                            aria-pressed={active}
                            onClick={() =>
                              setProfileForm((p) => {
                                const next = p.languagesEnabled.includes(l)
                                  ? p.languagesEnabled.filter((x) => x !== l)
                                  : [...p.languagesEnabled, l];
                                return { ...p, languagesEnabled: next.length ? next : ['en'] };
                              })
                            }
                            className={`px-3.5 py-2 rounded-xl border text-xs font-medium min-h-[42px] ${
                              active
                                ? 'border-primary bg-primary/10 text-primary dark:text-dark-primary'
                                : 'border-border dark:border-dark-border text-ink/80 dark:text-dark-ink/80'
                            }`}
                          >
                            {LANGUAGE_LABELS[l]}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className="text-sm font-medium">Per-Hospital Modules</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      {(
                        [
                          { key: 'turnTracker', label: 'Turn Tracker (/t/<code>) & Queue ETA' },
                          { key: 'kitWorkflow', label: 'Dawa Saathi Kit A/B/C & Slot Labels' },
                          { key: 'ivrReminders', label: 'IVR Lost-Bag Recovery & Reminders' },
                          { key: 'lobby3d', label: '3D Reception Lobby (with Calm fallback)' },
                        ] as const
                      ).map((item) => (
                        <label
                          key={item.key}
                          className="flex items-center gap-2.5 p-3 rounded-xl border border-border dark:border-dark-border cursor-pointer min-h-[44px]"
                        >
                          <input
                            type="checkbox"
                            checked={profileForm.features[item.key]}
                            onChange={(e) =>
                              setProfileForm((p) => ({
                                ...p,
                                features: { ...p.features, [item.key]: e.target.checked },
                              }))
                            }
                            className="h-4 w-4 accent-primary"
                          />
                          <span className="font-medium">{item.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap justify-between gap-2 pt-2">
                    <div className="flex gap-2">
                      <Button type="button" variant="ghost" onClick={() => setStep(1)}>← Back</Button>
                      <Button
                        type="button"
                        loading={saveSettingsMut.isPending}
                        onClick={() =>
                          saveSettingsMut.mutate({
                            languagesEnabled: profileForm.languagesEnabled,
                            features: profileForm.features,
                          })
                        }
                      >
                        Save Languages &amp; Modules
                      </Button>
                    </div>
                    <Button type="button" variant="secondary" onClick={() => setStep(3)}>
                      Next: Doctors &amp; Cabins →
                    </Button>
                  </div>
                </div>
              </Card>
            )}

            {/* Step 3: Doctors, Cabins & Staff */}
            {step === 3 && (
              <Card padding="lg">
                <CardTitle>Step 3 · Doctors, Cabins &amp; Desk Staff</CardTitle>
                <div className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-6">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      addStaffMut.mutate();
                    }}
                    className="lg:col-span-5 space-y-3"
                  >
                    <Input label="Staff full name" value={staffForm.name} onChange={(e) => setStaffForm((s) => ({ ...s, name: e.target.value }))} required />
                    <Input label="Email" type="email" value={staffForm.email} onChange={(e) => setStaffForm((s) => ({ ...s, email: e.target.value }))} required />
                    <Input label="Temporary password (min 8 chars)" type="password" value={staffForm.password} onChange={(e) => setStaffForm((s) => ({ ...s, password: e.target.value }))} required minLength={8} />
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="onb-staff-role" className="block text-sm font-medium mb-1">Role</label>
                        <select
                          id="onb-staff-role"
                          value={staffForm.role}
                          onChange={(e) => setStaffForm((s) => ({ ...s, role: e.target.value as Role }))}
                          className="w-full px-3 py-2.5 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-bg text-sm min-h-[44px]"
                        >
                          {ROLES.map((r) => (
                            <option key={r} value={r}>{r.replace('_', ' ')}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label htmlFor="onb-staff-branch" className="block text-sm font-medium mb-1">Branch</label>
                        <select
                          id="onb-staff-branch"
                          value={staffForm.branchCode}
                          onChange={(e) => setStaffForm((s) => ({ ...s, branchCode: e.target.value }))}
                          className="w-full px-3 py-2.5 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-bg text-sm min-h-[44px]"
                        >
                          {profileForm.branches.map((b) => (
                            <option key={b.code} value={b.code}>{b.code} — {b.name}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <Input label="Cabin / Room #" placeholder="Cabin 4" value={staffForm.roomNumber} onChange={(e) => setStaffForm((s) => ({ ...s, roomNumber: e.target.value }))} />
                      <Input label="Department" placeholder="Pediatrics" value={staffForm.department} onChange={(e) => setStaffForm((s) => ({ ...s, department: e.target.value }))} />
                    </div>
                    <Button type="submit" loading={addStaffMut.isPending} icon={<Plus size={14} />}>
                      Add Staff Account
                    </Button>
                  </form>

                  <div className="lg:col-span-7 space-y-2">
                    <h3 className="text-sm font-semibold">Active Staff &amp; Doctor Cabins ({(usersQ.data || []).length})</h3>
                    <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                      {(usersQ.data || []).map((u: any) => (
                        <div key={u._id} className="p-3 rounded-xl bg-ink/5 dark:bg-dark-ink/5 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div>
                            <p className="font-semibold">{u.name} <span className="font-normal text-ink/75 dark:text-dark-ink/75">({u.email})</span></p>
                            <p className="text-ink/75 dark:text-dark-ink/75">
                              {u.role.replace('_', ' ')} {u.roomNumber ? `· ${u.roomNumber}` : ''} {u.department ? `· ${u.department}` : ''}
                            </p>
                          </div>
                          <Badge variant="default" className="font-mono">{u.branchCode || 'MAIN'}</Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap justify-between gap-2 mt-5 pt-3 border-t border-border/60 dark:border-dark-border/60">
                  <Button type="button" variant="ghost" onClick={() => setStep(2)}>← Back</Button>
                  <Button type="button" variant="secondary" onClick={() => setStep(4)}>Next: Tariffs &amp; Billing →</Button>
                </div>
              </Card>
            )}

            {/* Step 4: Tariffs */}
            {step === 4 && (
              <Card padding="lg">
                <CardTitle>Step 4 · OPD Tariffs &amp; Follow-Up Waiver Window</CardTitle>
                <div className="mt-4 grid grid-cols-2 sm:grid-cols-5 gap-4">
                  <Input
                    label="Consultation Fee"
                    type="number"
                    min={0}
                    value={profileForm.tariff.consultationFee}
                    onChange={(e) => setProfileForm((p) => ({ ...p, tariff: { ...p.tariff, consultationFee: Number(e.target.value) } }))}
                  />
                  <Input
                    label="Triage Fee"
                    type="number"
                    min={0}
                    value={profileForm.tariff.triageFee}
                    onChange={(e) => setProfileForm((p) => ({ ...p, tariff: { ...p.tariff, triageFee: Number(e.target.value) } }))}
                  />
                  <Input
                    label="Default Lab Fee"
                    type="number"
                    min={0}
                    value={profileForm.tariff.defaultLabFee}
                    onChange={(e) => setProfileForm((p) => ({ ...p, tariff: { ...p.tariff, defaultLabFee: Number(e.target.value) } }))}
                  />
                  <Input
                    label="Free Follow-Up Days"
                    type="number"
                    min={0}
                    value={profileForm.tariff.followUpFreeDays}
                    onChange={(e) => setProfileForm((p) => ({ ...p, tariff: { ...p.tariff, followUpFreeDays: Number(e.target.value) } }))}
                  />
                  <Input
                    label="Tax %"
                    type="number"
                    min={0}
                    max={28}
                    value={profileForm.tariff.taxRatePercent}
                    onChange={(e) => setProfileForm((p) => ({ ...p, tariff: { ...p.tariff, taxRatePercent: Number(e.target.value) } }))}
                  />
                </div>
                <div className="flex flex-wrap justify-between gap-2 mt-5 pt-3 border-t border-border/60 dark:border-dark-border/60">
                  <div className="flex gap-2">
                    <Button type="button" variant="ghost" onClick={() => setStep(3)}>← Back</Button>
                    <Button
                      type="button"
                      loading={saveSettingsMut.isPending}
                      onClick={() => saveSettingsMut.mutate({ tariff: profileForm.tariff })}
                    >
                      Save Tariffs
                    </Button>
                  </div>
                  <Button type="button" variant="secondary" onClick={() => setStep(5)}>Next: Formulary CSV →</Button>
                </div>
              </Card>
            )}

            {/* Step 5: Formulary CSV Import */}
            {step === 5 && (
              <Card padding="lg">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div>
                    <CardTitle>Step 5 · Formulary CSV Import</CardTitle>
                    <p className="text-xs text-ink/75 dark:text-dark-ink/75 mt-1">
                      Imported formulary entries start as <code className="px-1 py-0.5 rounded bg-ink/5 dark:bg-dark-ink/10">demo_unverified</code> until reviewed by a licensed pharmacist under Settings.
                    </p>
                  </div>
                  <Button type="button" size="sm" variant="secondary" icon={<Download size={14} />} onClick={downloadSampleCsv}>
                    Download sample CSV
                  </Button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-3">
                  <Input
                    label="Formulary source / approval reference"
                    value={csvSourceLabel}
                    onChange={(e) => setCsvSourceLabel(e.target.value)}
                  />
                  <div>
                    <label htmlFor="onb-csv-file" className="block text-sm font-medium mb-1">Upload .csv file (optional)</label>
                    <input
                      id="onb-csv-file"
                      type="file"
                      accept=".csv,text/csv"
                      onChange={(e) => handleCsvFile(e.target.files?.[0])}
                      className="block w-full text-xs text-ink/80 dark:text-dark-ink/80 file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border file:border-border dark:file:border-dark-border file:bg-cream dark:file:bg-dark-bg"
                    />
                  </div>
                </div>

                <label htmlFor="onb-csv-textarea" className="block text-sm font-medium mb-1">
                  CSV rows (header requires <code>code,name</code>)
                </label>
                <textarea
                  id="onb-csv-textarea"
                  rows={6}
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  className="w-full rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-bg p-3 text-xs font-mono"
                />

                {importResult && (
                  <div className="mt-3 p-3 rounded-xl bg-success-light/60 dark:bg-success/15 text-xs space-y-1">
                    <p className="font-semibold">
                      Processed: {importResult.importedCount} imported ({importResult.createdCount} new, {importResult.updatedCount} updated, {importResult.skippedCount} skipped)
                    </p>
                    {(importResult.errors || []).map((err: any, i: number) => (
                      <p key={i} className="text-danger-dark dark:text-red-300">
                        Row {err.row} ({err.code || 'unknown'}): {err.message}
                      </p>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap justify-between gap-2 mt-5 pt-3 border-t border-border/60 dark:border-dark-border/60">
                  <div className="flex gap-2">
                    <Button type="button" variant="ghost" onClick={() => setStep(4)}>← Back</Button>
                    <Button type="button" loading={importCsvMut.isPending} onClick={() => importCsvMut.mutate()}>
                      Import Formulary CSV
                    </Button>
                  </div>
                  <Button type="button" variant="secondary" onClick={() => setStep(6)}>Next: Lobby TV &amp; Go-Live →</Button>
                </div>
              </Card>
            )}

            {/* Step 6: Lobby TV Pairing & Complete */}
            {step === 6 && (
              <Card padding="lg">
                <CardTitle>Step 6 · Lobby TV Pairing &amp; Go-Live Verification</CardTitle>
                <div className="mt-4 space-y-4">
                  <div className="p-4 rounded-xl bg-ink/5 dark:bg-dark-ink/5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold">Paired Waiting Room TV Token</p>
                      <p className="text-xs font-mono text-ink/80 dark:text-dark-ink/80 mt-1">{displayUrl}</p>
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

                  {healthQ.data && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div className="p-3 rounded-xl border border-border dark:border-dark-border">
                        <p className="text-ink/75 dark:text-dark-ink/75">API &amp; MongoDB</p>
                        <p className="font-semibold mt-0.5">{healthQ.data.database || 'connected'}</p>
                      </div>
                      <div className="p-3 rounded-xl border border-border dark:border-dark-border">
                        <p className="text-ink/75 dark:text-dark-ink/75">PII At Rest</p>
                        <p className="font-semibold mt-0.5">{healthQ.data.encryption?.enabled ? 'AES-256-GCM' : 'Plaintext'}</p>
                      </div>
                      <div className="p-3 rounded-xl border border-border dark:border-dark-border">
                        <p className="text-ink/75 dark:text-dark-ink/75">Messaging / ABHA / Pay</p>
                        <p className="font-semibold mt-0.5">{healthQ.data.adapters?.messaging?.provider} (default)</p>
                      </div>
                      <div className="p-3 rounded-xl border border-border dark:border-dark-border">
                        <p className="text-ink/75 dark:text-dark-ink/75">Clinic-Edge LAN</p>
                        <p className="font-semibold mt-0.5">{healthQ.data.clinicEdgeMode ? 'Enabled' : 'Connected'}</p>
                      </div>
                    </div>
                  )}

                  <FlagBanner variant="warning" title="Clinical governance & simulated adapter reminder">
                    Before live OPD use, verify imported drugs under Admin Settings and configure licensed messaging/ABHA/payment credentials.
                  </FlagBanner>

                  <div className="flex flex-wrap justify-between gap-2 pt-2">
                    <Button type="button" variant="ghost" onClick={() => setStep(5)}>← Back</Button>
                    <Button
                      type="button"
                      icon={<Rocket size={15} />}
                      loading={completeMut.isPending}
                      onClick={() => completeMut.mutate()}
                    >
                      Complete Clinic Onboarding
                    </Button>
                  </div>
                </div>
              </Card>
            )}
          </>
        )}
      </div>
    </AppLayout>
  );
}

import { useState, type FormEvent } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ROLES, type Role } from '@vaidyavani/shared';
import { AppLayout } from '../components/AppLayout';
import { Card, CardTitle } from '../components/Card';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { Badge } from '../components/Badge';
import { DataTable, type ColumnDef } from '../components/DataTable';
import { Skeleton } from '../components/Skeleton';
import { toast } from '../components/Toast';
import { useAuthStore } from '../lib/auth-store';
import { listAdminUsers, createAdminUser, updateAdminUser, getHospitalSettings } from '../lib/api-actions';
import { UserPlus } from 'lucide-react';

export function AdminUsersPage() {
  const queryClient = useQueryClient();
  const currentUser = useAuthStore((s) => s.user);
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'doctor' as Role,
    roomNumber: '',
    department: '',
    branchCode: 'MAIN',
  });
  const [branchFilter, setBranchFilter] = useState('');

  const settingsQ = useQuery({
    queryKey: ['admin-settings'],
    queryFn: () => getHospitalSettings() as Promise<any>,
  });
  const branches: Array<{ code: string; name: string }> = settingsQ.data?.settings?.branches || [
    { code: 'MAIN', name: 'Main OPD Campus' },
  ];

  const usersQ = useQuery({
    queryKey: ['admin-users', branchFilter],
    queryFn: () => listAdminUsers(branchFilter || undefined) as Promise<any[]>,
  });

  const createMut = useMutation({
    mutationFn: () => createAdminUser({
      ...form,
      roomNumber: form.roomNumber.trim() || undefined,
      department: form.department.trim() || undefined,
      branchCode: form.branchCode || 'MAIN',
    }),
    onSuccess: () => {
      toast.success(`User ${form.name} created.`);
      setForm({ name: '', email: '', password: '', role: 'doctor', roomNumber: '', department: '', branchCode: 'MAIN' });
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (err: any) => toast.error(err.message || 'Failed to create user.'),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) => updateAdminUser(id, data),
    onSuccess: () => {
      toast.success('User updated.');
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (err: any) => toast.error(err.message || 'Failed to update user.'),
  });

  function handleCreate(e: FormEvent) {
    e.preventDefault();
    createMut.mutate();
  }

  const columns: ColumnDef<any>[] = [
    {
      key: 'name',
      header: 'Staff member',
      sortValue: (u) => u.name,
      render: (u) => (
        <div>
          <p className="font-medium">{u.name}</p>
          <p className="text-xs text-ink/75 dark:text-dark-ink/75">{u.email}</p>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      sortValue: (u) => u.role,
      render: (u) => (
        <select
          aria-label={`Role for ${u.name}`}
          value={u.role}
          onChange={(e) => updateMut.mutate({ id: u._id, data: { role: e.target.value } })}
          className="px-3 py-1.5 rounded-lg border border-border dark:border-dark-border bg-cream dark:bg-dark-bg text-xs font-medium"
        >
          {ROLES.map((r) => (
            <option key={r} value={r}>{r.replace('_', ' ')}</option>
          ))}
        </select>
      ),
    },
    {
      key: 'roomNumber',
      header: 'Cabin / Dept',
      render: (u) => (
        <div className="space-y-1">
          <input
            aria-label={`Cabin for ${u.name}`}
            defaultValue={u.roomNumber || ''}
            placeholder="Cabin #"
            onBlur={(e) => {
              const val = e.target.value.trim();
              if (val !== (u.roomNumber || '')) {
                updateMut.mutate({ id: u._id, data: { roomNumber: val } });
              }
            }}
            className="w-28 px-2 py-1 rounded-lg border border-border dark:border-dark-border bg-cream dark:bg-dark-bg text-xs"
          />
          {u.department && (
            <p className="text-[11px] text-ink/75 dark:text-dark-ink/75">{u.department}</p>
          )}
          <span className="inline-block text-[10px] font-mono px-1.5 py-0.5 rounded bg-ink/5 dark:bg-dark-ink/10">
            {u.branchCode || 'MAIN'}
          </span>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (u) => (u.active ? 1 : 0),
      render: (u) => (
        <Badge variant={u.active ? 'success' : 'danger'} dot>
          {u.active ? 'Active' : 'Inactive'}
        </Badge>
      ),
    },
    {
      key: 'lastLoginAt',
      header: 'Last login',
      render: (u) => (
        <span className="text-xs text-ink/75 dark:text-dark-ink/75">
          {u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : 'Never'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Action',
      render: (u) => (
        <Button
          size="sm"
          variant={u.active ? 'ghost' : 'secondary'}
          disabled={u._id === currentUser?.id && u.active}
          onClick={() => updateMut.mutate({ id: u._id, data: { active: !u.active } })}
        >
          {u.active ? 'Deactivate' : 'Reactivate'}
        </Button>
      ),
    },
  ];

  return (
    <AppLayout title="Users & roles" subtitle="Create staff accounts, assign roles, and control access">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card padding="lg" className="lg:col-span-4 h-fit">
          <CardTitle>Create staff account</CardTitle>
          <form onSubmit={handleCreate} className="mt-4 space-y-3">
            <Input label="Full name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Dr. Meera Nair" />
            <Input label="Email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="meera@hospital.org" />
            <Input label="Temporary password" type="password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Min 8 characters" />
            <div className="space-y-1.5">
              <label htmlFor="create-user-role" className="block text-sm font-medium">Role</label>
              <select
                id="create-user-role"
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value as Role })}
                className="w-full px-4 py-3 rounded-xl border border-border dark:border-dark-border bg-cream dark:bg-dark-bg text-sm"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>{r.replace('_', ' ')}</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Room / Cabin"
                value={form.roomNumber}
                onChange={(e) => setForm({ ...form, roomNumber: e.target.value })}
                placeholder="Cabin 2"
              />
              <Input
                label="Department"
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
                placeholder="Pediatrics"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="create-user-branch" className="block text-sm font-medium">Branch</label>
              <select
                id="create-user-branch"
                value={form.branchCode}
                onChange={(e) => setForm({ ...form, branchCode: e.target.value })}
                className="w-full px-4 py-3 rounded-xl border border-border dark:border-dark-border bg-cream dark:bg-dark-bg text-sm"
              >
                {branches.map((b) => (
                  <option key={b.code} value={b.code}>{b.code} — {b.name}</option>
                ))}
              </select>
            </div>
            <Button type="submit" className="w-full" loading={createMut.isPending} icon={<UserPlus size={16} />}>
              Create user
            </Button>
          </form>
        </Card>

        <div className="lg:col-span-8 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-ink/75 dark:text-dark-ink/75">Branch view</span>
            <select
              aria-label="Filter users by branch"
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-card text-xs min-h-[38px]"
            >
              <option value="">All branches</option>
              {branches.map((b) => (
                <option key={b.code} value={b.code}>{b.code} — {b.name}</option>
              ))}
            </select>
          </div>
          {usersQ.isLoading ? (
            <Skeleton className="h-64" />
          ) : (
            <DataTable
              data={usersQ.data || []}
              columns={columns}
              rowKey={(u) => u._id}
              searchPlaceholder="Filter staff by name, email, role…"
              searchFilter={(u, q) =>
                u.name.toLowerCase().includes(q) ||
                u.email.toLowerCase().includes(q) ||
                u.role.toLowerCase().includes(q)
              }
            />
          )}
        </div>
      </div>
    </AppLayout>
  );
}

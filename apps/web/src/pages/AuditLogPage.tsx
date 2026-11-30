import { useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { AUDIT_ACTIONS, ENTITY_TYPES, ROLES, type AuditVerifyResult } from '@vaidyavani/shared';
import { AppLayout } from '../components/AppLayout';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { Modal } from '../components/Modal';
import { FlagBanner } from '../components/FlagBanner';
import { Skeleton } from '../components/Skeleton';
import { DataTable, type ColumnDef } from '../components/DataTable';
import { listAuditLogs, verifyAuditChain } from '../lib/api-actions';
import { Search, Shield, ShieldCheck, ShieldAlert } from 'lucide-react';

export function AuditLogPage() {
  const [page, setPage] = useState(1);
  const [action, setAction] = useState('');
  const [entityType, setEntityType] = useState('');
  const [role, setRole] = useState('');
  const [search, setSearch] = useState('');
  const [selectedEntry, setSelectedEntry] = useState<any>(null);
  const [verifyResult, setVerifyResult] = useState<AuditVerifyResult | null>(null);

  const q = useQuery({
    queryKey: ['admin-audit', page, action, entityType, role, search],
    queryFn: () => listAuditLogs({ page, limit: 25, action, entityType, role, search }) as Promise<{ data: any[]; pagination: any }>,
  });

  const verifyMut = useMutation({
    mutationFn: verifyAuditChain,
    onSuccess: (res) => setVerifyResult(res),
  });

  const columns: ColumnDef<any>[] = [
    {
      key: 'createdAt',
      header: 'Timestamp',
      sortValue: (a) => a.createdAt,
      render: (a) => <span className="text-xs tabular-nums">{new Date(a.createdAt).toLocaleString()}</span>,
    },
    {
      key: 'actor',
      header: 'Actor',
      render: (a) => (
        <div>
          <p className="text-sm font-medium">{a.actorId?.name || 'System'}</p>
          <p className="text-xs text-ink/75 dark:text-dark-ink/75">{a.role}</p>
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      render: (a) => (
        <Badge variant={a.action === 'OVERRIDE' || a.action === 'DELETE' ? 'warning' : a.action === 'APPROVE' ? 'success' : 'primary'}>
          {a.action}
        </Badge>
      ),
    },
    {
      key: 'entityType',
      header: 'Entity',
      render: (a) => (
        <span className="text-xs font-mono">
          {a.entityType}{a.entityId ? ` (${String(a.entityId).slice(-6)})` : ''}
        </span>
      ),
    },
    {
      key: 'hash',
      header: 'Chain',
      render: (a) => (
        <span className="text-[11px] font-mono text-ink/70 dark:text-dark-ink/70">
          {a.seq != null ? `#${a.seq}` : '—'}
          {a.entryHash ? ` · ${String(a.entryHash).slice(0, 8)}…` : ''}
        </span>
      ),
    },
    {
      key: 'diff',
      header: 'Diff',
      render: (a) => (
        <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); setSelectedEntry(a); }}>
          Inspect
        </Button>
      ),
    },
  ];

  const rows = q.data?.data || [];
  const pagination = q.data?.pagination;

  return (
    <AppLayout title="Audit log" subtitle="Cryptographically hash-chained trail of clinical actions and overrides">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 flex-1">
            <div className="flex-1 min-w-[220px]">
              <Input
                aria-label="Search audit logs"
                placeholder="Search reason, entity, role…"
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                icon={<Search size={16} />}
              />
            </div>
            <select
              aria-label="Filter by action"
              value={action}
              onChange={(e) => { setAction(e.target.value); setPage(1); }}
              className="px-3 py-2.5 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-card text-sm min-h-[44px]"
            >
              <option value="">All actions</option>
              {AUDIT_ACTIONS.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
            <select
              aria-label="Filter by entity type"
              value={entityType}
              onChange={(e) => { setEntityType(e.target.value); setPage(1); }}
              className="px-3 py-2.5 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-card text-sm min-h-[44px]"
            >
              <option value="">All entities</option>
              {ENTITY_TYPES.map((e) => <option key={e} value={e}>{e}</option>)}
            </select>
            <select
              aria-label="Filter by role"
              value={role}
              onChange={(e) => { setRole(e.target.value); setPage(1); }}
              className="px-3 py-2.5 rounded-xl border border-border dark:border-dark-border bg-white dark:bg-dark-card text-sm min-h-[44px]"
            >
              <option value="">All roles</option>
              {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </div>

          <Button
            type="button"
            variant="secondary"
            loading={verifyMut.isPending}
            icon={<ShieldCheck size={15} />}
            onClick={() => verifyMut.mutate()}
          >
            Verify Integrity Chain
          </Button>
        </div>

        {verifyResult && (
          <FlagBanner
            variant={verifyResult.intact ? 'success' : 'danger'}
            title={
              verifyResult.intact
                ? `SHA-256 Chain Intact (${verifyResult.verifiedCount} entries verified)`
                : `Chain Tamper Detected at seq #${verifyResult.brokenAtSeq}`
            }
          >
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
              {verifyResult.intact ? <ShieldCheck size={14} /> : <ShieldAlert size={14} />}
              <span>Latest hash: {verifyResult.latestHash || 'N/A'}</span>
            </div>
          </FlagBanner>
        )}

        <p className="text-xs text-ink/75 dark:text-dark-ink/75 flex items-center gap-1.5">
          <Shield size={13} /> Append-only SHA-256 hash-chained audit log (updates and deletes are blocked on the server).
        </p>

        {q.isLoading ? (
          <Skeleton className="h-72" />
        ) : (
          <DataTable
            data={rows}
            columns={columns}
            rowKey={(a) => a._id}
            pageSize={25}
            onRowClick={(a) => setSelectedEntry(a)}
            emptyMessage="No matching audit entries found."
          />
        )}

        {pagination && pagination.totalPages > 1 && (
          <div className="flex items-center justify-between text-xs text-ink/75 dark:text-dark-ink/75">
            <span>Total entries: {pagination.total}</span>
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Prev</Button>
              <span>Page {page} / {pagination.totalPages}</span>
              <Button size="sm" variant="ghost" disabled={page >= pagination.totalPages} onClick={() => setPage((p) => p + 1)}>Next</Button>
            </div>
          </div>
        )}
      </div>

      {/* Before / After Diff Modal */}
      <Modal
        open={!!selectedEntry}
        onClose={() => setSelectedEntry(null)}
        title="Audit entry details"
        size="lg"
      >
        {selectedEntry && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-sm bg-ink/5 dark:bg-dark-ink/5 p-3 rounded-xl">
              <div><span className="text-ink/75 dark:text-dark-ink/75">Actor:</span> {selectedEntry.actorId?.name || 'System'} ({selectedEntry.role})</div>
              <div><span className="text-ink/75 dark:text-dark-ink/75">Action:</span> {selectedEntry.action} {selectedEntry.entityType}</div>
              <div><span className="text-ink/75 dark:text-dark-ink/75">Time:</span> {new Date(selectedEntry.createdAt).toLocaleString()}</div>
              <div><span className="text-ink/75 dark:text-dark-ink/75">Seq:</span> {selectedEntry.seq ?? '—'}</div>
              {selectedEntry.entryHash && (
                <div className="col-span-2 text-xs font-mono break-all">
                  <span className="text-ink/75 dark:text-dark-ink/75">SHA-256:</span> {selectedEntry.entryHash}
                </div>
              )}
              {selectedEntry.reason && (
                <div className="col-span-2"><span className="text-ink/75 dark:text-dark-ink/75">Reason:</span> {selectedEntry.reason}</div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-danger-dark dark:text-red-300 mb-1">Before</p>
                <pre className="p-3 rounded-xl bg-danger/5 border border-danger/20 text-xs overflow-auto max-h-64 font-mono">
                  {selectedEntry.before ? JSON.stringify(selectedEntry.before, null, 2) : '— (new record)'}
                </pre>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-success-dark dark:text-emerald-300 mb-1">After</p>
                <pre className="p-3 rounded-xl bg-success/5 border border-success/20 text-xs overflow-auto max-h-64 font-mono">
                  {selectedEntry.after ? JSON.stringify(selectedEntry.after, null, 2) : '—'}
                </pre>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </AppLayout>
  );
}

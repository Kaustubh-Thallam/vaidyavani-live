import { useState, useMemo, type ReactNode } from 'react';
import { clsx } from 'clsx';
import { ArrowUpDown, Search, ChevronLeft, ChevronRight } from 'lucide-react';
import { Input } from './Input';
import { Button } from './Button';
import { useDebouncedValue } from '../hooks/usePerformance';

export interface ColumnDef<T> {
  key: string;
  header: string;
  sortValue?: (row: T) => string | number;
  render: (row: T) => ReactNode;
  className?: string;
}

interface DataTableProps<T> {
  data: T[];
  columns: ColumnDef<T>[];
  rowKey: (row: T) => string;
  searchPlaceholder?: string;
  searchFilter?: (row: T, query: string) => boolean;
  pageSize?: number;
  onRowClick?: (row: T) => void;
  emptyMessage?: string;
}

export function DataTable<T>({
  data,
  columns,
  rowKey,
  searchPlaceholder = 'Filter records…',
  searchFilter,
  pageSize = 15,
  onRowClick,
  emptyMessage = 'No records match your filters.',
}: DataTableProps<T>) {
  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query, 180);
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    if (!q || !searchFilter) return data;
    return data.filter((row) => searchFilter(row, q));
  }, [data, debouncedQuery, searchFilter]);

  const sorted = useMemo(() => {
    if (!sortKey) return filtered;
    const col = columns.find((c) => c.key === sortKey);
    if (!col?.sortValue) return filtered;
    const fn = col.sortValue;
    return [...filtered].sort((a, b) => {
      const av = fn(a);
      const bv = fn(b);
      if (av < bv) return sortDir === 'asc' ? -1 : 1;
      if (av > bv) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });
  }, [filtered, sortKey, sortDir, columns]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = sorted.slice((safePage - 1) * pageSize, safePage * pageSize);

  function toggleSort(key: string) {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  }

  return (
    <div className="space-y-3">
      {searchFilter && (
        <div className="max-w-sm">
          <Input
            aria-label={searchPlaceholder || 'Filter table rows'}
            value={query}
            onChange={(e) => { setQuery(e.target.value); setPage(1); }}
            placeholder={searchPlaceholder}
            icon={<Search size={16} />}
          />
        </div>
      )}

      <div tabIndex={0} className="overflow-x-auto rounded-2xl border border-border dark:border-dark-border bg-white dark:bg-dark-card focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border dark:border-dark-border text-left bg-cream/50 dark:bg-dark-bg/50">
              {columns.map((col) => (
                <th key={col.key} className={clsx('px-4 py-3 font-medium text-ink/75 dark:text-dark-ink/75', col.className)}>
                  {col.sortValue ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(col.key)}
                      className="inline-flex items-center gap-1 hover:text-ink dark:hover:text-dark-ink"
                    >
                      {col.header}
                      <ArrowUpDown size={13} className={sortKey === col.key ? 'text-primary' : 'opacity-40'} />
                    </button>
                  ) : (
                    col.header
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pageRows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-4 py-8 text-center text-ink/75 dark:text-dark-ink/75">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              pageRows.map((row) => (
                <tr
                  key={rowKey(row)}
                  onClick={() => onRowClick?.(row)}
                  className={clsx(
                    'border-b border-border/50 dark:border-dark-border/50 last:border-none',
                    onRowClick && 'cursor-pointer hover:bg-primary/5 dark:hover:bg-dark-primary/10 transition-colors',
                  )}
                >
                  {columns.map((col) => (
                    <td key={col.key} className={clsx('px-4 py-3', col.className)}>
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-ink/75 dark:text-dark-ink/75">
          <span>Showing {pageRows.length} of {sorted.length}</span>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="ghost" disabled={safePage <= 1} onClick={() => setPage((p) => p - 1)} icon={<ChevronLeft size={14} />}>
              Prev
            </Button>
            <span>Page {safePage} of {totalPages}</span>
            <Button size="sm" variant="ghost" disabled={safePage >= totalPages} onClick={() => setPage((p) => p + 1)} icon={<ChevronRight size={14} />}>
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}


export function normalizeBranchCode(raw?: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().toUpperCase().slice(0, 24);
  if (!trimmed || trimmed === 'ALL') return undefined;
  return trimmed;
}

/**
 * Applies optional multi-branch filtering safely without clobbering existing $or clauses.
 */
export function applyBranchFilter(filter: Record<string, any>, rawBranch?: unknown): Record<string, any> {
  const code = normalizeBranchCode(rawBranch);
  if (!code) return filter;

  if (code === 'MAIN') {
    const mainCond = { $or: [{ branchCode: 'MAIN' }, { branchCode: { $exists: false } }, { branchCode: null }] };
    if (filter.$or) {
      filter.$and = [...(Array.isArray(filter.$and) ? filter.$and : []), mainCond];
    } else {
      Object.assign(filter, mainCond);
    }
    return filter;
  }

  filter.branchCode = code;
  return filter;
}

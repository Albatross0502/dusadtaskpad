export type PageSizeOption = 10 | 25 | 50 | 'all';

export const PAGE_SIZE_OPTIONS: PageSizeOption[] = [10, 25, 50, 'all'];

export interface PaginationMeta {
  page: number;
  totalPages: number;
  totalItems: number;
  startIndex: number;
  endIndex: number;
  rangeStart: number;
  rangeEnd: number;
}

export function computePaginationMeta(
  totalItems: number,
  requestedPage: number,
  pageSize: PageSizeOption
): PaginationMeta {
  const safeTotal = Math.max(0, Math.floor(totalItems));
  if (safeTotal === 0) {
    return {
      page: 1,
      totalPages: 1,
      totalItems: 0,
      startIndex: 0,
      endIndex: 0,
      rangeStart: 0,
      rangeEnd: 0,
    };
  }
  if (pageSize === 'all') {
    return {
      page: 1,
      totalPages: 1,
      totalItems: safeTotal,
      startIndex: 0,
      endIndex: safeTotal,
      rangeStart: 1,
      rangeEnd: safeTotal,
    };
  }
  const safeSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(safeTotal / safeSize));
  const page = Math.min(Math.max(1, Math.floor(requestedPage)), totalPages);
  const startIndex = (page - 1) * safeSize;
  const endIndex = Math.min(safeTotal, startIndex + safeSize);
  return {
    page,
    totalPages,
    totalItems: safeTotal,
    startIndex,
    endIndex,
    rangeStart: startIndex + 1,
    rangeEnd: endIndex,
  };
}

export function paginateRows<T>(
  rows: T[],
  requestedPage: number,
  pageSize: PageSizeOption
): { items: T[]; meta: PaginationMeta } {
  const meta = computePaginationMeta(rows.length, requestedPage, pageSize);
  return {
    items: pageSize === 'all' ? rows : rows.slice(meta.startIndex, meta.endIndex),
    meta,
  };
}

export function readHiddenColumns(storageKey: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export function writeHiddenColumns(storageKey: string, hiddenIds: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(hiddenIds));
  } catch {
    // Ignore storage quota errors
  }
}

export function toggleColumnVisibility(
  hiddenIds: string[],
  columnId: string,
  allColumnIds: string[]
): string[] {
  if (hiddenIds.includes(columnId)) {
    return hiddenIds.filter((id) => id !== columnId);
  }
  // Keep at least one column visible
  const nextHidden = [...hiddenIds, columnId];
  const remainingVisible = allColumnIds.filter((id) => !nextHidden.includes(id));
  if (remainingVisible.length === 0) {
    return hiddenIds;
  }
  return nextHidden;
}

export type SortValue = number | string | null;
export type SortDirection = 'asc' | 'desc';

export interface Sort {
  readonly column: number;
  readonly direction: SortDirection;
}

export interface Page<T> {
  readonly rows: readonly T[];
  /** The page shown, 0-based, clamped into range. */
  readonly page: number;
  readonly pages: number;
}

/** One page of `items`; an out-of-range page (after a filter shrinks the list) shows the last. */
export function paginate<T>(items: readonly T[], page: number, size: number): Page<T> {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(0, page), pages - 1);
  return { rows: items.slice(current * size, (current + 1) * size), page: current, pages };
}

/** A header click cycles ascending, descending, then back to the original order. */
export function nextSort(current: Sort | null, column: number): Sort | null {
  if (current?.column !== column) {
    return { column, direction: 'asc' };
  }
  return current.direction === 'asc' ? { column, direction: 'desc' } : null;
}

function compare(a: SortValue, b: SortValue): number {
  return typeof a === 'number' && typeof b === 'number'
    ? a - b
    : String(a).localeCompare(String(b), 'en', { numeric: true, sensitivity: 'base' });
}

/** A stable sort on one column; missing values stay last in both directions. */
export function sortRows<T extends { readonly sort: readonly SortValue[] }>(
  rows: readonly T[],
  sort: Sort | null,
): readonly T[] {
  if (sort === null) {
    return rows;
  }
  const sign = sort.direction === 'asc' ? 1 : -1;
  return rows.toSorted((left, right) => {
    const a = left.sort[sort.column] ?? null;
    const b = right.sort[sort.column] ?? null;
    return a === null || b === null
      ? Number(a === null) - Number(b === null)
      : sign * compare(a, b);
  });
}

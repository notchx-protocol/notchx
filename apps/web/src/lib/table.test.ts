import { describe, expect, it } from 'vitest';

import { nextSort, paginate, sortRows } from './table.ts';

const items = Array.from({ length: 23 }, (_, index) => index);
const ids = (sorted: readonly { id: string }[]) => sorted.map((row) => row.id);

describe('paginate', () => {
  it('slices one page and counts the pages', () => {
    expect(paginate(items, 1, 10)).toStrictEqual({
      rows: [10, 11, 12, 13, 14, 15, 16, 17, 18, 19],
      page: 1,
      pages: 3,
    });
  });

  it('clamps a page past the end to the last page', () => {
    expect(paginate(items, 9, 10)).toMatchObject({ rows: [20, 21, 22], page: 2 });
  });

  it('keeps one empty page for an empty list', () => {
    expect(paginate([], 0, 10)).toStrictEqual({ rows: [], page: 0, pages: 1 });
  });
});

describe('nextSort', () => {
  it('cycles ascending, descending, then none', () => {
    const asc = nextSort(null, 2);
    const desc = nextSort(asc, 2);

    expect(asc).toStrictEqual({ column: 2, direction: 'asc' });
    expect(desc).toStrictEqual({ column: 2, direction: 'desc' });
    expect(nextSort(desc, 2)).toBeNull();
    expect(nextSort(desc, 0)).toStrictEqual({ column: 0, direction: 'asc' });
  });
});

describe('sortRows', () => {
  const rows = [
    { id: 'a', sort: [3, 'beta'] },
    { id: 'b', sort: [null, 'Alpha'] },
    { id: 'c', sort: [1, 'gamma'] },
    { id: 'd', sort: [3, 'delta'] },
  ];
  it('sorts numbers both ways, stable, with missing values last', () => {
    expect(ids(sortRows(rows, { column: 0, direction: 'asc' }))).toStrictEqual([
      'c',
      'a',
      'd',
      'b',
    ]);
    expect(ids(sortRows(rows, { column: 0, direction: 'desc' }))).toStrictEqual([
      'a',
      'd',
      'c',
      'b',
    ]);
  });

  it('sorts text case-insensitively and keeps the original order without a sort', () => {
    expect(ids(sortRows(rows, { column: 1, direction: 'asc' }))).toStrictEqual([
      'b',
      'a',
      'd',
      'c',
    ]);
    expect(ids(sortRows(rows, null))).toStrictEqual(['a', 'b', 'c', 'd']);
  });
});

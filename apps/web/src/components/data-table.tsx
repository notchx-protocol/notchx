'use client';

import { useState } from 'react';

import { nextSort, paginate, sortRows } from '@/lib/table';

import type { Sort, SortValue } from '@/lib/table';
import type { ReactNode } from 'react';

export interface Column {
  readonly label: string;
  readonly sortable?: boolean;
  readonly align?: 'right';
}

export interface TableRow {
  readonly key: string;
  /** The row's `<th>` and `<td>` cells, rendered on the server. */
  readonly cells: ReactNode;
  /** One value per column to sort by; null sorts last. */
  readonly sort: readonly SortValue[];
  /** Text the filter box matches, such as symbol, name and address. */
  readonly search?: string;
  /** The filter button this row belongs to. */
  readonly facet?: string;
  readonly className?: string;
}

export interface Facet {
  readonly id: string;
  readonly label: string;
}

const ARROW = 'M4 8h8M8.5 4.5 12 8l-3.5 3.5';
const ARIA_SORT = { asc: 'ascending', desc: 'descending', none: 'none' } as const;

function Arrow({ className }: { readonly className: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={`size-4 fill-none stroke-current ${className}`}
      aria-hidden="true"
    >
      <path d={ARROW} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function FilterIcon() {
  return (
    <svg viewBox="0 0 16 16" className="size-4 fill-none stroke-current" aria-hidden="true">
      <path d="M3 5h10M5 8h6M7 11h2" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

/** Which way a column is sorted, drawn beside its header. */
function SortMark({ direction }: { readonly direction: Sort['direction'] | undefined }) {
  if (direction === undefined) {
    return (
      <svg
        viewBox="0 0 16 16"
        className="size-3 fill-none stroke-current opacity-30 transition group-hover:opacity-80"
        aria-hidden="true"
      >
        <path
          d="m5 6 3-3 3 3M5 10l3 3 3-3"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 16 16"
      className={`size-3 fill-none stroke-current ${direction === 'desc' ? 'rotate-180' : ''}`}
      aria-hidden="true"
    >
      <path
        d="M8 13V3M4.5 6.5 8 3l3.5 3.5"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Previous and next buttons around the page number, as under Morpho's tables. */
export function Pagination({
  page,
  pages,
  onChange,
}: {
  readonly page: number;
  readonly pages: number;
  readonly onChange: (page: number) => void;
}) {
  if (pages <= 1) {
    return null;
  }
  const button =
    'grid size-8 place-items-center rounded-lg border-[0.5px] border-white/[0.07] bg-white/10 transition hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white disabled:pointer-events-none disabled:opacity-50';
  return (
    <nav aria-label="Pages" className="mt-4 flex items-center justify-center gap-3">
      <button
        type="button"
        className={button}
        disabled={page === 0}
        onClick={() => {
          onChange(page - 1);
        }}
        aria-label="Previous page"
      >
        <Arrow className="rotate-180" />
      </button>
      <span className="rounded-full bg-white/[0.08] px-3 py-1 text-[10px] leading-[10px] tabular-nums">
        <span className="sr-only">Page </span>
        {page + 1}
        <span className="text-white/45"> / {pages}</span>
      </span>
      <button
        type="button"
        className={button}
        disabled={page === pages - 1}
        onClick={() => {
          onChange(page + 1);
        }}
        aria-label="Next page"
      >
        <Arrow className="" />
      </button>
    </nav>
  );
}

/**
 * A table that filters, sorts and pages rows rendered on the server, laid out as Morpho's:
 * filter buttons and a search pill above, sortable headers, page buttons below.
 * A header click sorts ascending, then descending, then restores the original order.
 */
export function DataTable({
  columns,
  rows,
  caption,
  pageSize = 10,
  facets,
  facetLabel = 'Filter',
  searchPlaceholder,
  empty = 'Nothing matches this filter.',
  className = '',
  cardClassName = 'surface',
}: {
  readonly columns: readonly Column[];
  readonly rows: readonly TableRow[];
  readonly caption: string;
  readonly pageSize?: number;
  readonly facets?: readonly Facet[];
  readonly facetLabel?: string;
  readonly searchPlaceholder?: string;
  readonly empty?: string;
  readonly className?: string;
  readonly cardClassName?: string;
}) {
  const [facet, setFacet] = useState('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort | null>(null);
  const [page, setPage] = useState(0);

  const needle = query.trim().toLowerCase();
  const matching = rows.filter(
    (row) =>
      (facet === 'all' || row.facet === facet) &&
      (needle === '' || (row.search ?? '').toLowerCase().includes(needle)),
  );
  const shown = paginate(sortRows(matching, sort), page, pageSize);
  const hasToolbar = facets !== undefined || searchPlaceholder !== undefined;

  return (
    <div>
      <div className={`overflow-hidden ${cardClassName}`}>
        {hasToolbar && (
          <div className="flex flex-wrap items-center gap-3 p-5">
            {facets !== undefined && (
              <div role="group" aria-label={facetLabel} className="flex flex-wrap gap-1">
                {[{ id: 'all', label: 'All' }, ...facets].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={facet === item.id}
                    onClick={() => {
                      setFacet(item.id);
                      setPage(0);
                    }}
                    className={`flex h-7 items-center gap-1.5 rounded-lg py-[3px] pr-2.5 pl-[5px] text-[13px] transition focus-visible:outline-2 focus-visible:outline-white ${
                      facet === item.id
                        ? 'bg-white/10 text-white'
                        : 'text-white/80 hover:bg-white/5'
                    }`}
                  >
                    <FilterIcon />
                    {item.label}
                    <span className="text-[11px] text-white/45">
                      {item.id === 'all'
                        ? rows.length
                        : rows.filter((row) => row.facet === item.id).length}
                    </span>
                  </button>
                ))}
              </div>
            )}
            {searchPlaceholder !== undefined && (
              <label className="flex h-[26px] w-full items-center gap-1.5 rounded-full bg-white/[0.08] py-[3px] pr-2.5 pl-[5px] text-[13px] focus-within:ring-1 focus-within:ring-white/25 sm:ml-auto sm:w-[229px]">
                <svg
                  viewBox="0 0 16 16"
                  className="size-4 shrink-0 fill-none stroke-white/60"
                  aria-hidden="true"
                >
                  <circle cx="7.5" cy="7.5" r="4" strokeWidth="1.3" />
                  <path d="m10.5 10.5 3 3" strokeWidth="1.3" strokeLinecap="round" />
                </svg>
                <span className="sr-only">{searchPlaceholder}</span>
                <input
                  type="search"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setPage(0);
                  }}
                  placeholder={searchPlaceholder}
                  className="w-full bg-transparent placeholder:text-white/50 focus:outline-none"
                />
              </label>
            )}
          </div>
        )}
        <div className="overflow-x-auto">
          <table className={`data-table ${className}`}>
            <caption className="sr-only">{caption}</caption>
            <thead>
              <tr>
                {columns.map((column, index) => {
                  const direction = sort?.column === index ? sort.direction : undefined;
                  return (
                    <th
                      key={column.label}
                      scope="col"
                      aria-sort={
                        column.sortable === true ? ARIA_SORT[direction ?? 'none'] : undefined
                      }
                      className={column.align === 'right' ? 'text-right' : undefined}
                    >
                      {column.sortable === true ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSort(nextSort(sort, index));
                            setPage(0);
                          }}
                          className={`group inline-flex items-center gap-1 rounded transition hover:text-white focus-visible:outline-2 focus-visible:outline-white ${
                            direction === undefined ? '' : 'text-white'
                          }`}
                        >
                          {column.label}
                          <SortMark direction={direction} />
                        </button>
                      ) : (
                        column.label
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {shown.rows.map((row) => (
                <tr key={row.key} className={row.className}>
                  {row.cells}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {matching.length === 0 && (
          <p className="px-5 py-10 text-center text-[13px] text-white/55">{empty}</p>
        )}
      </div>
      <Pagination page={shown.page} pages={shown.pages} onChange={setPage} />
    </div>
  );
}

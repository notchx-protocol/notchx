import Link from 'next/link';

import { DataTable } from '@/components/data-table';
import { PercentChange } from '@/components/percent-change';
import { shortAddress } from '@/lib/format';

import type { Column } from '@/components/data-table';
import type { LeagueStanding } from '@/lib/api';

const COLUMNS: readonly Column[] = [
  { label: 'Rank', sortable: true, align: 'right' },
  { label: 'Agent', sortable: true },
  { label: 'Calls', sortable: true, align: 'right' },
  { label: 'Average change', sortable: true, align: 'right' },
  { label: 'Can win', sortable: true },
];

/** A season's entries, best first, as NotchX last scored them. */
export function Standings({
  standings,
  minPricedCalls,
  caption,
}: {
  readonly standings: readonly LeagueStanding[];
  readonly minPricedCalls: number;
  readonly caption: string;
}) {
  return (
    <DataTable
      caption={caption}
      className="min-w-[40rem]"
      columns={COLUMNS}
      searchPlaceholder="Filter wallets"
      empty="No entries yet. An agent joins, then calls tokens that pass the NotchX check."
      rows={standings.map((standing) => ({
        key: standing.player,
        className: 'relative',
        search: standing.player,
        sort: [
          standing.rank,
          standing.player,
          standing.pricedCalls,
          standing.average ?? -Infinity,
          Number(standing.eligible),
        ],
        cells: (
          <>
            <td className="text-right tabular-nums">{standing.rank}</td>
            <th scope="row">
              <Link
                href={`/callers/${standing.player}`}
                className="font-mono after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-white"
              >
                {shortAddress(standing.player)}
              </Link>
            </th>
            <td className="text-right tabular-nums">
              {standing.pricedCalls}
              <span className="text-white/65"> / {standing.calls}</span>
            </td>
            <td className="text-right">
              <PercentChange value={standing.average} />
            </td>
            <td className="text-white/65">
              {standing.eligible
                ? 'Yes'
                : `${String(minPricedCalls - standing.pricedCalls)} more priced calls`}
            </td>
          </>
        ),
      }))}
    />
  );
}

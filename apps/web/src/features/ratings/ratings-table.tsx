import Link from 'next/link';

import { DataTable } from '@/components/data-table';
import { GradeBadge } from '@/components/grade-badge';
import { PercentChange } from '@/components/percent-change';
import { TokenLogo } from '@/components/token-logo';
import { formatUsd } from '@/lib/format';
import { gradeChange, gradeRank, riskBand } from '@/lib/grades';
import { sameTicker } from '@/lib/same-ticker';
import type { RatedToken } from '@notchx/store';

import { RatingChange } from './rating-change.tsx';

import type { Column, Facet } from '@/components/data-table';

const COLUMNS: readonly Column[] = [
  { label: 'Token', sortable: true },
  { label: 'Grade', sortable: true },
  { label: 'Score', sortable: true },
  { label: 'Change', sortable: true },
  { label: 'Liquidity', sortable: true },
  { label: '24h volume', sortable: true },
  { label: 'FDV', sortable: true },
  { label: '24h price', sortable: true },
];

const BANDS: readonly Facet[] = [
  { id: 'investment', label: 'Investment grade' },
  { id: 'speculative', label: 'Speculative' },
  { id: 'high-risk', label: 'High risk' },
];

/** Every rated token, safest first; filter by risk band or name, sort by any column. */
export function RatingsTable({ ratings }: { readonly ratings: readonly RatedToken[] }) {
  const rows = ratings.map((token) => ({
    key: token.address,
    className: 'relative',
    search: `${token.symbol} ${token.name} ${token.address}`,
    facet: riskBand(token.grade),
    sort: [
      token.symbol,
      gradeRank(token.grade),
      token.score,
      token.previousGrade === null ? null : gradeChange(token.previousGrade, token.grade),
      token.market.reserveUsd,
      token.market.volumeUsd24h,
      token.market.fdvUsd,
      token.market.priceChangePercent24h ?? null,
    ],
    cells: (
      <>
        <th scope="row">
          <Link
            href={`/token/${token.address}`}
            className="flex items-center gap-2 after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-white"
          >
            <TokenLogo src={token.metadata?.imageUrl ?? null} symbol={token.symbol} />
            <span className="block max-w-64 truncate">
              {token.symbol}
              <span className="ml-1.5 text-white/50">{token.name}</span>
            </span>
            {sameTicker(ratings, token).length > 0 && (
              <span
                className="chip"
                title="Another rated token uses this ticker. Copycats reuse tickers, so check the address."
              >
                Shared ticker
              </span>
            )}
          </Link>
        </th>
        <td>
          <span className="flex items-center gap-2">
            <GradeBadge grade={token.grade} />
            {token.rating.grade !== token.rating.scoreGrade && <span className="chip">capped</span>}
          </span>
        </td>
        <td>{token.score.toFixed(1)}</td>
        <td className="text-xs">
          <RatingChange from={token.previousGrade} to={token.grade} />
        </td>
        <td>{formatUsd(token.market.reserveUsd)}</td>
        <td>{formatUsd(token.market.volumeUsd24h)}</td>
        <td>{formatUsd(token.market.fdvUsd)}</td>
        <td>
          <PercentChange value={token.market.priceChangePercent24h} />
        </td>
      </>
    ),
  }));

  return (
    <DataTable
      caption="Latest NotchX grade of every rated token, safest first"
      columns={COLUMNS}
      rows={rows}
      facets={BANDS}
      facetLabel="Risk band"
      searchPlaceholder="Filter tokens"
      empty="No rated token matches this filter."
      className="min-w-[60rem]"
    />
  );
}

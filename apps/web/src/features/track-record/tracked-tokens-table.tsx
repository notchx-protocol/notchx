import Link from 'next/link';

import { DataTable } from '@/components/data-table';
import { GradeBadge } from '@/components/grade-badge';
import { PercentChange } from '@/components/percent-change';
import { TokenLogo } from '@/components/token-logo';
import { formatHours, shortAddress } from '@/lib/format';
import { gradeRank } from '@/lib/grades';
import type { TrackedToken } from '@notchx/store';

import type { Facet } from '@/components/data-table';

const STATUS: readonly Facet[] = [
  { id: 'rated', label: 'Still rated' },
  { id: 'left', label: 'Left the universe' },
];

export function TrackedTokensTable({
  tokens,
  horizonHours,
}: {
  readonly tokens: readonly TrackedToken[];
  readonly horizonHours: number;
}) {
  const columns = [
    'Token',
    'First grade',
    'Grade now',
    'Tracked',
    'Since first grade',
    'Worst fall since',
    `First ${String(horizonHours)} h`,
  ].map((label) => ({ label, sortable: true }));

  return (
    <DataTable
      caption="Every graded token with its first committed grade and its price outcome since"
      className="min-w-[52rem]"
      columns={columns}
      facets={STATUS}
      facetLabel="Status"
      searchPlaceholder="Filter tokens"
      empty="No graded token matches this filter."
      rows={tokens.map((token) => ({
        key: token.address,
        search: `${token.symbol} ${token.address}`,
        facet: token.currentGrade === null ? 'left' : 'rated',
        sort: [
          token.symbol,
          gradeRank(token.initial.grade),
          token.currentGrade === null ? null : gradeRank(token.currentGrade),
          token.hoursTracked,
          token.sinceRating?.returnPercent ?? null,
          token.sinceRating?.maxDrawdownPercent ?? null,
          token.horizon?.returnPercent ?? null,
        ],
        cells: (
          <>
            <th scope="row">
              <Link
                href={`/token/${token.address}`}
                className="group flex items-center gap-3 rounded focus-visible:outline-2 focus-visible:outline-white"
              >
                <TokenLogo src={token.imageUrl} symbol={token.symbol} size="md" />
                <span>
                  <span className="font-medium group-hover:underline">{token.symbol}</span>
                  <span className="block font-mono text-[11px] text-white/40">
                    {shortAddress(token.address)}
                  </span>
                </span>
              </Link>
            </th>
            <td>
              <GradeBadge grade={token.initial.grade} />
              <Link
                href={`/runs/${String(token.initial.runId)}`}
                className="ml-2 text-xs text-white/45 underline-offset-4 hover:text-white hover:underline"
              >
                run {token.initial.runId}
              </Link>
            </td>
            <td>
              {token.currentGrade === null ? (
                <span className="chip">Left</span>
              ) : (
                <GradeBadge grade={token.currentGrade} />
              )}
            </td>
            <td className="text-white/65">{formatHours(token.hoursTracked)}</td>
            <td>
              <PercentChange value={token.sinceRating?.returnPercent} />
            </td>
            <td>
              <PercentChange value={token.sinceRating?.maxDrawdownPercent} />
            </td>
            <td>
              <PercentChange value={token.horizon?.returnPercent} />
            </td>
          </>
        ),
      }))}
    />
  );
}

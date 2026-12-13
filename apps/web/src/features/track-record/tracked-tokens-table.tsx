import Link from 'next/link';

import { GradeBadge } from '@/components/grade-badge';
import { PercentChange } from '@/components/percent-change';
import { TokenLogo } from '@/components/token-logo';
import { formatHours, shortAddress } from '@/lib/format';
import type { TrackedToken } from '@notchx/store';

export function TrackedTokensTable({
  tokens,
  horizonHours,
}: {
  readonly tokens: readonly TrackedToken[];
  readonly horizonHours: number;
}) {
  const headers = [
    'Token',
    'First grade',
    'Grade now',
    'Tracked',
    'Since first grade',
    'Worst fall since',
    `First ${String(horizonHours)} h`,
  ];
  return (
    <div className="overflow-x-auto surface">
      <table className="data-table min-w-[52rem]">
        <caption className="sr-only">
          Every graded token with its first committed grade and its price outcome since
        </caption>
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header} scope="col">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {tokens.map((token) => (
            <tr key={token.address}>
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
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

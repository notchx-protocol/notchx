import Link from 'next/link';

import { GradeBadge } from '@/components/grade-badge';
import { TokenLogo } from '@/components/token-logo';
import { formatHours, shortAddress } from '@/lib/format';
import type { TrackedToken } from '@notchx/store';

import { PercentChange } from './percent-change.tsx';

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
    <div className="overflow-x-auto rounded-2xl border border-white/10">
      <table className="w-full min-w-[52rem] text-left text-sm">
        <caption className="sr-only">
          Every graded token with its first committed grade and its price outcome since
        </caption>
        <thead className="border-b border-white/10 text-xs text-zinc-400">
          <tr>
            {headers.map((header) => (
              <th key={header} scope="col" className="px-4 py-3 font-medium">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-white/5">
          {tokens.map((token) => (
            <tr key={token.address} className="transition hover:bg-white/[0.03]">
              <th scope="row" className="px-4 py-3 font-normal">
                <Link
                  href={`/token/${token.address}`}
                  className="group flex items-center gap-3 rounded focus-visible:outline-2 focus-visible:outline-white"
                >
                  <TokenLogo src={token.imageUrl} symbol={token.symbol} size="md" />
                  <span>
                    <span className="font-semibold group-hover:underline">{token.symbol}</span>
                    <span className="block font-mono text-xs text-zinc-600">
                      {shortAddress(token.address)}
                    </span>
                  </span>
                </Link>
              </th>
              <td className="px-4 py-3">
                <GradeBadge grade={token.initial.grade} />
                <Link
                  href={`/runs/${String(token.initial.runId)}`}
                  className="ml-2 text-xs text-zinc-500 underline-offset-4 hover:text-zinc-300 hover:underline"
                >
                  run {token.initial.runId}
                </Link>
              </td>
              <td className="px-4 py-3">
                {token.currentGrade === null ? (
                  <span className="text-xs text-zinc-500">Left</span>
                ) : (
                  <GradeBadge grade={token.currentGrade} />
                )}
              </td>
              <td className="px-4 py-3 font-mono text-zinc-400">
                {formatHours(token.hoursTracked)}
              </td>
              <td className="px-4 py-3">
                <PercentChange value={token.sinceRating?.returnPercent} />
              </td>
              <td className="px-4 py-3">
                <PercentChange value={token.sinceRating?.maxDrawdownPercent} />
              </td>
              <td className="px-4 py-3">
                <PercentChange value={token.horizon?.returnPercent} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

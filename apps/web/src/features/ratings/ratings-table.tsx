import Link from 'next/link';

import { GradeBadge } from '@/components/grade-badge';
import { TokenLogo } from '@/components/token-logo';
import { formatPercent, formatUsd, shortAddress } from '@/lib/format';
import type { RatedToken } from '@notchx/store';

import { RatingChange } from './rating-change.tsx';

const HEADERS = [
  'Token',
  'Grade',
  'Score',
  'Change',
  'Liquidity',
  '24h volume',
  'FDV',
  '24h price',
];

export function RatingsTable({ ratings }: { readonly ratings: readonly RatedToken[] }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-white/10">
      <table className="w-full min-w-[56rem] text-left text-sm">
        <caption className="sr-only">
          Latest NotchX grade of every rated token, safest first
        </caption>
        <thead className="border-b border-white/10 text-xs text-zinc-400">
          <tr>
            {HEADERS.map((header) => (
              <th key={header} scope="col" className="px-4 py-3 font-medium">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-white/5">
          {ratings.map((token) => (
            <tr key={token.address} className="transition hover:bg-white/[0.03]">
              <th scope="row" className="px-4 py-3 font-normal">
                <Link
                  href={`/token/${token.address}`}
                  className="group flex items-center gap-3 rounded focus-visible:outline-2 focus-visible:outline-white"
                >
                  <TokenLogo
                    src={token.metadata?.imageUrl ?? null}
                    symbol={token.symbol}
                    size="md"
                  />
                  <span>
                    <span className="font-semibold group-hover:underline">{token.symbol}</span>
                    <span className="ml-2 text-zinc-500">{token.name}</span>
                    <span className="block font-mono text-xs text-zinc-600">
                      {shortAddress(token.address)}
                    </span>
                  </span>
                </Link>
              </th>
              <td className="px-4 py-3">
                <GradeBadge grade={token.grade} />
                {token.rating.grade !== token.rating.scoreGrade && (
                  <span className="ml-2 text-xs text-zinc-500">capped</span>
                )}
              </td>
              <td className="px-4 py-3 font-mono">{token.score.toFixed(1)}</td>
              <td className="px-4 py-3 text-xs">
                <RatingChange from={token.previousGrade} to={token.grade} />
              </td>
              <td className="px-4 py-3 font-mono">{formatUsd(token.market.reserveUsd)}</td>
              <td className="px-4 py-3 font-mono">{formatUsd(token.market.volumeUsd24h)}</td>
              <td className="px-4 py-3 font-mono">{formatUsd(token.market.fdvUsd)}</td>
              <td className="px-4 py-3 font-mono">
                {formatPercent(token.market.priceChangePercent24h)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

'use client';

import Link from 'next/link';
import { useState } from 'react';

import { GradeBadge } from '@/components/grade-badge';
import { PercentChange } from '@/components/percent-change';
import { TokenLogo } from '@/components/token-logo';
import { formatUsd, shortAddress } from '@/lib/format';
import { riskBand } from '@/lib/grades';
import type { RatedToken } from '@notchx/store';

import { RatingChange } from './rating-change.tsx';

import type { RiskBand } from '@/lib/grades';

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

const BANDS: readonly { readonly id: RiskBand | 'all'; readonly label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'investment', label: 'Investment grade' },
  { id: 'speculative', label: 'Speculative' },
  { id: 'high-risk', label: 'High risk' },
];

function isMatch(token: RatedToken, query: string): boolean {
  const needle = query.trim().toLowerCase();
  return [token.symbol, token.name, token.address].some((field) =>
    field.toLowerCase().includes(needle),
  );
}

/** Every rated token, safest first, filterable by risk band and by name or address. */
export function RatingsTable({ ratings }: { readonly ratings: readonly RatedToken[] }) {
  const [band, setBand] = useState<RiskBand | 'all'>('all');
  const [query, setQuery] = useState('');
  const shown = ratings.filter(
    (token) => (band === 'all' || riskBand(token.grade) === band) && isMatch(token, query),
  );

  return (
    <section aria-label="Ratings" className="overflow-hidden surface">
      <div className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
        <div role="group" aria-label="Risk band" className="flex flex-wrap gap-1">
          {BANDS.map((item) => {
            const count =
              item.id === 'all'
                ? ratings.length
                : ratings.filter((token) => riskBand(token.grade) === item.id).length;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={band === item.id}
                onClick={() => {
                  setBand(item.id);
                }}
                className={`flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] transition focus-visible:outline-2 focus-visible:outline-white ${
                  band === item.id
                    ? 'bg-white/10 text-white'
                    : 'text-white/65 hover:bg-white/5 hover:text-white'
                }`}
              >
                {item.label}
                <span className="text-[11px] text-white/45">{count}</span>
              </button>
            );
          })}
        </div>
        <label className="flex h-8 w-full items-center gap-2 rounded-lg bg-white/5 px-3 text-[13px] focus-within:ring-1 focus-within:ring-white/30 sm:ml-auto sm:w-64">
          <svg
            viewBox="0 0 16 16"
            className="size-3.5 shrink-0 fill-none stroke-white/50"
            aria-hidden="true"
          >
            <circle cx="7" cy="7" r="5" strokeWidth="1.5" />
            <path d="m11 11 3.5 3.5" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <span className="sr-only">Filter tokens by name, symbol or address</span>
          <input
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
            }}
            placeholder="Filter tokens"
            className="w-full bg-transparent placeholder:text-white/40 focus:outline-none"
          />
        </label>
      </div>

      <div className="overflow-x-auto">
        <table className="data-table min-w-[60rem]">
          <caption className="sr-only">
            Latest NotchX grade of every rated token, safest first
          </caption>
          <thead className="bg-panel">
            <tr>
              {HEADERS.map((header) => (
                <th key={header} scope="col">
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((token) => (
              <tr key={token.address} className="relative">
                <th scope="row">
                  <Link
                    href={`/token/${token.address}`}
                    className="flex items-center gap-3 after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-white"
                  >
                    <TokenLogo
                      src={token.metadata?.imageUrl ?? null}
                      symbol={token.symbol}
                      size="md"
                    />
                    <span className="min-w-0">
                      <span className="block max-w-56 truncate">
                        <span className="font-medium">{token.symbol}</span>
                        <span className="ml-1.5 text-white/55">{token.name}</span>
                      </span>
                      <span className="block font-mono text-[11px] text-white/40">
                        {shortAddress(token.address)}
                      </span>
                    </span>
                  </Link>
                </th>
                <td>
                  <span className="flex items-center gap-2">
                    <GradeBadge grade={token.grade} />
                    {token.rating.grade !== token.rating.scoreGrade && (
                      <span className="chip">capped</span>
                    )}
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
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {shown.length === 0 && (
        <p className="border-t border-white/[0.07] px-5 py-10 text-center text-[13px] text-white/55">
          No rated token matches this filter.
        </p>
      )}
    </section>
  );
}

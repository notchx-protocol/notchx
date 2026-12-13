'use client';

import Link from 'next/link';
import { useState } from 'react';

import { GradeBadge } from '@/components/grade-badge';
import { PercentChange } from '@/components/percent-change';
import { TokenLogo } from '@/components/token-logo';
import { formatUsd } from '@/lib/format';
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
      <div className="flex flex-wrap items-center gap-3 p-5">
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
                className={`flex h-7 items-center gap-1.5 rounded-lg py-[3px] pr-2.5 pl-[5px] text-[13px] transition focus-visible:outline-2 focus-visible:outline-white ${
                  band === item.id ? 'bg-white/10 text-white' : 'text-white/80 hover:bg-white/5'
                }`}
              >
                <svg
                  viewBox="0 0 16 16"
                  className="size-4 fill-none stroke-current"
                  aria-hidden="true"
                >
                  <path d="M3 5h10M5 8h6M7 11h2" strokeWidth="1.3" strokeLinecap="round" />
                </svg>
                {item.label}
                <span className="text-[11px] text-white/45">{count}</span>
              </button>
            );
          })}
        </div>
        <label className="flex h-[26px] w-full items-center gap-1.5 rounded-full bg-white/[0.08] py-[3px] pr-2.5 pl-[5px] text-[13px] focus-within:ring-1 focus-within:ring-white/25 sm:ml-auto sm:w-[229px]">
          <svg
            viewBox="0 0 16 16"
            className="size-4 shrink-0 fill-none stroke-white/60"
            aria-hidden="true"
          >
            <circle cx="7.5" cy="7.5" r="4" strokeWidth="1.3" />
            <path d="m10.5 10.5 3 3" strokeWidth="1.3" strokeLinecap="round" />
          </svg>
          <span className="sr-only">Filter tokens by name, symbol or address</span>
          <input
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
            }}
            placeholder="Filter tokens"
            className="w-full bg-transparent placeholder:text-white/50 focus:outline-none"
          />
        </label>
      </div>

      <div className="max-h-[30rem] overflow-auto">
        <table className="data-table min-w-[60rem]">
          <caption className="sr-only">
            Latest NotchX grade of every rated token, safest first
          </caption>
          <thead className="sticky top-0 z-10 bg-panel">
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
                    className="flex items-center gap-2 after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-white"
                  >
                    <TokenLogo src={token.metadata?.imageUrl ?? null} symbol={token.symbol} />
                    <span className="block max-w-64 truncate">
                      {token.symbol}
                      <span className="ml-1.5 text-white/50">{token.name}</span>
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
        <p className="px-5 py-10 text-center text-[13px] text-white/55">
          No rated token matches this filter.
        </p>
      )}
    </section>
  );
}

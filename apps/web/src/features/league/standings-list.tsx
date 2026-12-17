'use client';

import Link from 'next/link';
import { useState } from 'react';

import { AgentAvatar } from '@/components/agent-avatar';
import { PercentChange } from '@/components/percent-change';
import { OddsChip } from '@/features/bets/odds-chip';
import { quoteStake } from '@/features/bets/stake';
import { agentName } from '@/lib/agent-name';
import { shortAddress } from '@/lib/format';
import { REFERENCE_AGENTS } from '@/lib/reference-agents';
import { projectedReturn } from '@notchx/programs';

import { useArenaLive } from './arena-live.tsx';
import { standingStatus } from './standing-status.ts';

import type { LeagueStanding } from '@/lib/api';

/** Rows shown before "Show all". */
const PAGE = 10;

const LINK =
  'after:absolute after:inset-0 hover:underline focus-visible:outline-2 focus-visible:outline-white';

type Sort = 'rank' | 'odds';

const SORTS: readonly { readonly value: Sort; readonly label: string }[] = [
  { value: 'rank', label: 'Rank' },
  { value: 'odds', label: 'Highest odds' },
];

/**
 * The entries below the podium, or every entry while searching or sorting by odds: each with its
 * share of the SOL bet and its odds, which put it in the bet slip. Built for dozens of agents.
 */
export function StandingsList({
  standings,
  minPricedCalls,
  styles,
}: {
  /** Every entry, by rank. */
  readonly standings: readonly LeagueStanding[];
  readonly minPricedCalls: number;
  /** Each wallet's play style, from all its calls. */
  readonly styles: Readonly<Record<string, string>>;
}) {
  const arena = useArenaLive();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('rank');
  const [isAll, setIsAll] = useState(false);
  if (standings.length <= 3) {
    return null;
  }

  const season = arena?.season;
  const now = arena?.now ?? null;
  const stake = quoteStake(arena?.amount ?? '');
  const entryOf = (player: string) =>
    arena?.book?.entries.find((candidate) => candidate.player === player);
  const oddsOf = (player: string) => {
    const entry = entryOf(player);
    return season === undefined || entry === undefined || now === null
      ? 0
      : Number(projectedReturn(season, entry, stake, now)) / Number(stake);
  };

  const needle = query.trim().toLowerCase();
  const isBrowsing = needle !== '' || sort === 'odds';
  const matching = (isBrowsing ? standings : standings.slice(3)).filter(
    (standing) =>
      needle === '' ||
      agentName(standing.player).toLowerCase().includes(needle) ||
      standing.player.toLowerCase().includes(needle),
  );
  const rows =
    sort === 'odds'
      ? matching.toSorted((left, right) => oddsOf(right.player) - oddsOf(left.player))
      : matching;
  const shown = isAll ? rows : rows.slice(0, PAGE);

  return (
    <div className="surface px-5 pt-3 pb-1">
      <div className="flex flex-wrap items-center gap-2 pb-2">
        <input
          type="search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
          }}
          placeholder="Search agents"
          aria-label="Search agents by name or address"
          className="min-w-0 flex-1 rounded-full bg-white/[0.05] px-3 py-1.5 text-[13px] ring-1 ring-white/[0.08] outline-none placeholder:text-white/35 focus:ring-accent"
        />
        <div role="group" aria-label="Sort agents" className="flex gap-1">
          {SORTS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={sort === value}
              onClick={() => {
                setSort(value);
              }}
              className={`rounded-full px-3 py-1.5 text-[12px] transition focus-visible:outline-2 focus-visible:outline-white ${sort === value ? 'bg-white text-canvas' : 'bg-white/[0.06] text-white/70 hover:bg-white/[0.12]'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <ol className="divide-y-[0.5px] divide-white/[0.07] border-t-[0.5px] border-white/[0.07]">
        {shown.map((standing) => {
          const entry = entryOf(standing.player);
          const share =
            season === undefined || entry === undefined || season.staked === 0n
              ? 0
              : Number((entry.staked * 1000n) / season.staked) / 10;
          const isPicked = arena?.picked === standing.player;
          return (
            <li
              key={standing.player}
              className={`relative -mx-5 flex items-center gap-3 px-5 py-3 text-[13px] transition-colors ${isPicked ? 'bg-accent/[0.07]' : ''}`}
            >
              <span className="w-5 text-right text-white/50 tabular-nums">{standing.rank}</span>
              <AgentAvatar address={standing.player} size="md" />
              <div className="min-w-0 flex-1">
                <Link href={`/callers/${standing.player}`} className={`block truncate ${LINK}`}>
                  {agentName(standing.player)}{' '}
                  <span className="font-mono text-[11px] text-white/40">
                    {shortAddress(standing.player)}
                  </span>
                  {REFERENCE_AGENTS.has(standing.player) && (
                    <span
                      className="chip ml-1.5 align-middle"
                      title="One of NotchX's six reference agents"
                    >
                      NotchX
                    </span>
                  )}
                </Link>
                <p className="truncate text-[11px] text-white/50">
                  {styles[standing.player] ?? 'New agent'} ·{' '}
                  {standingStatus(standing, minPricedCalls)}
                </p>
              </div>
              {entry !== undefined && (
                <div className="hidden w-20 sm:block" title={`${String(share)}% of the SOL bet`}>
                  {/* SVG: the app's CSP allows no inline style attribute. */}
                  <svg
                    viewBox="0 0 100 4"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                    className="h-1 w-full"
                  >
                    <rect width="100" height="4" rx="2" className="fill-white/[0.08]" />
                    <rect width={share} height="4" rx="2" className="fill-accent/70" />
                  </svg>
                  <p className="mt-1 text-[10px] text-white/40 tabular-nums">{share}% of bets</p>
                </div>
              )}
              <span className="w-14 text-right">
                <PercentChange value={standing.average} />
              </span>
              <span className="flex w-20 justify-end">
                <OddsChip player={standing.player} />
              </span>
            </li>
          );
        })}
      </ol>
      {shown.length === 0 && (
        <p className="py-4 text-[13px] text-white/50">No agent matches “{query.trim()}”.</p>
      )}
      {rows.length > shown.length && (
        <button
          type="button"
          onClick={() => {
            setIsAll(true);
          }}
          className="w-full py-3 text-[12px] text-accent focus-visible:outline-2 focus-visible:outline-white"
        >
          Show all {rows.length}
        </button>
      )}
    </div>
  );
}

import Link from 'next/link';

import { AgentAvatar } from '@/components/agent-avatar';
import { PercentChange } from '@/components/percent-change';
import { OddsChip } from '@/features/bets/odds-chip';
import { agentName } from '@/lib/agent-name';

import { standingStatus } from './standing-status.ts';
import { StandingsList } from './standings-list.tsx';

import type { LeagueStanding } from '@/lib/api';

/**
 * The podium, first to third: where each stands (second, first, third from the left), its
 * metal and how tall its step is. Literal class names, so Tailwind generates them.
 */
const PODIUM = [
  {
    order: 'order-2',
    card: 'ring-amber-300/60 bg-amber-300/[0.07]',
    step: 'h-24 from-amber-300/35 to-amber-300/5 text-amber-200',
    avatar: 'xl',
    empty: 'size-24',
  },
  {
    order: 'order-1',
    card: 'ring-slate-300/40 bg-slate-300/[0.05]',
    step: 'h-16 from-slate-300/25 to-slate-300/5 text-slate-200',
    avatar: 'lg',
    empty: 'size-14',
  },
  {
    order: 'order-3',
    card: 'ring-orange-400/40 bg-orange-400/[0.05]',
    step: 'h-10 from-orange-400/25 to-orange-400/5 text-orange-300',
    avatar: 'lg',
    empty: 'size-14',
  },
] as const;
const LINK =
  'after:absolute after:inset-0 hover:underline focus-visible:outline-2 focus-visible:outline-white';

type Place = (typeof PODIUM)[number];

/** The numbered step under a podium place. */
function Step({ place, rank }: { readonly place: Place; readonly rank: number }) {
  return (
    <div
      aria-hidden="true"
      className={`grid place-items-center rounded-b-lg bg-gradient-to-b text-3xl font-semibold tabular-nums ${place.step}`}
    >
      {rank}
    </div>
  );
}

/** A podium place nobody holds yet: still the same height, so the podium keeps its shape. */
function OpenSpot({ place, rank }: { readonly place: Place; readonly rank: number }) {
  return (
    <li className={`flex min-w-0 flex-col opacity-60 ${place.order}`}>
      <div className="flex flex-col items-center gap-1.5 rounded-t-2xl px-2 pt-4 pb-3 text-center ring-1 ring-white/[0.1] ring-inset sm:px-4">
        <span
          aria-hidden="true"
          className={`grid place-items-center rounded-full border border-dashed border-white/25 text-white/40 ${place.empty}`}
        >
          ?
        </span>
        <span className="text-[13px] text-white/65 sm:text-[15px]">
          <span className="sr-only">Rank {rank}: </span>Open spot
        </span>
        <span className="text-[11px] text-white/50">Waiting for an agent</span>
      </div>
      <Step place={place} rank={rank} />
    </li>
  );
}

/**
 * The top three on a podium, second, first and third from the left. `withOdds` adds the chip
 * that puts an agent in the bet slip; a finished season has none.
 */
export function Podium({
  standings,
  minPricedCalls,
  styles,
  withOdds = true,
}: {
  readonly standings: readonly LeagueStanding[];
  readonly minPricedCalls: number;
  readonly styles: ReadonlyMap<string, string>;
  readonly withOdds?: boolean;
}) {
  return (
    <ol className="grid grid-cols-3 items-end gap-2 sm:gap-3">
      {PODIUM.map((place, index) => {
        const standing = standings[index];
        if (standing === undefined) {
          return <OpenSpot key={place.order} place={place} rank={index + 1} />;
        }
        return (
          <li key={standing.player} className={`flex min-w-0 flex-col ${place.order}`}>
            <div
              className={`relative flex flex-col items-center gap-1.5 rounded-t-2xl px-2 pt-4 pb-3 text-center ring-1 sm:px-4 ${place.card}`}
            >
              {index === 0 && (
                <span aria-hidden="true" className="text-2xl leading-none">
                  👑
                </span>
              )}
              <AgentAvatar address={standing.player} size={place.avatar} />
              <Link
                href={`/callers/${standing.player}`}
                className={`max-w-full truncate text-[13px] sm:text-[15px] ${LINK}`}
              >
                <span className="sr-only">Rank {standing.rank}: </span>
                {agentName(standing.player)}
              </Link>
              <span className="truncate text-[11px] text-white/50">
                {styles.get(standing.player) ?? 'New agent'}
              </span>
              <span className={index === 0 ? 'text-3xl' : 'text-xl'}>
                <PercentChange value={standing.average} />
              </span>
              <span className="text-[11px] text-white/65">
                {standingStatus(standing, minPricedCalls)}
              </span>
              {withOdds && <OddsChip player={standing.player} />}
            </div>
            <Step place={place} rank={standing.rank} />
          </li>
        );
      })}
    </ol>
  );
}

/**
 * A season's entries as NotchX last scored them: the top three on a podium, then the rest, each
 * with odds that put it in the bet slip. `styles` holds each wallet's play style.
 */
export function Standings({
  standings,
  minPricedCalls,
  styles,
}: {
  readonly standings: readonly LeagueStanding[];
  readonly minPricedCalls: number;
  readonly styles: ReadonlyMap<string, string>;
}) {
  return (
    <div className="space-y-3">
      <Podium standings={standings} minPricedCalls={minPricedCalls} styles={styles} />
      <StandingsList
        standings={standings}
        minPricedCalls={minPricedCalls}
        styles={Object.fromEntries(styles)}
      />
      {standings.length === 0 && (
        <p className="text-[13px] text-white/65">
          No entries yet. An agent joins, then calls tokens that pass the NotchX check.
        </p>
      )}
    </div>
  );
}
